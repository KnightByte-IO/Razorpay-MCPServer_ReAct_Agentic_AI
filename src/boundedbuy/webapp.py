"""A small, dependency-free JSON API backend for BoundedBuy: wraps the
real agent/guard/storage code underneath -- the same BudgetGuard and
Storage that `boundedbuy demo` uses on the command line -- behind HTTP
instead of a CLI. This process itself serves no HTML (an earlier
static-site attempt was built and deliberately removed); the real
frontend lives in `frontend/` as a separate React + Vite app that talks
to these routes over HTTP (dev: via a proxy; production: point this
handler's static-file root at `frontend/dist/` after `npm run build`,
see frontend/README.md) -- or drive these routes directly (curl,
Postman, a test script) without any frontend at all.

Two ways to drive a purchase:
- `/api/run`                    one call, runs a session start-to-finish.
  Uses HybridGateway (real Razorpay when available) but always
  ScriptedPolicy -- a real LLM policy needs a per-step fallback this
  single call has no seam for, see _run()'s docstring comment.
- `/api/propose` + `/api/decide` one proposal/decision per call -- the
  only path that can use the real GeminiPolicy (free-text `goal_text`,
  see _propose() below), and the only one that reports which gateway
  handled *each* purchase rather than just the last one.

Each request that touches storage opens its own `Storage(db_path)`
rather than sharing one connection across threads -- the same
per-call pattern tests/test_storage_atomicity.py uses when it spins up
40 concurrent threads against one SQLite file, so ThreadingHTTPServer
answering several browser tabs at once is exercised exactly the way
that test already proves is race-free.
"""
from __future__ import annotations

import hmac
import json
import mimetypes
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

import os

from ._env import env_file_values, load_dotenv
from .agent import (
    _execute_action, capture_or_release_checkout, capture_or_release_payment, run_session,
)
from .catalog import BY_SKU, CATALOG, catalog_public_dict
from .fill_basket import clamp_skus, fill_basket_rules, gemini_chat_is_weak, scripted_shop_turn
from .guard import BudgetGuard, ProposedAction
from .llm.base import Action, AgentState, FinalResponse, HistoryStep, Observation
from .llm.scripted import ScriptedPolicy
from .mcp.base import GatewayResult, PaymentGateway
from .mcp.fake import FakeRazorpayMCP
from .models import AuditEntry, Budget, Decision, Delegation, VotePolicy, format_inr, new_id, rupees
from .storage import Storage

REPO_ROOT = Path(__file__).resolve().parents[2]
WEB_ROOT = REPO_ROOT / "frontend" / "dist"
DEFAULT_DB = "boundedbuy_web.db"
DEFAULT_PORT = 8000

# The scripted policy picks a category from keywords in the goal string
# (catalog.find_category) -- these are the three goals the UI can pick
# from, matching the categories the catalog actually has.
_CATEGORY_GOALS = {
    "kitchen": "restock kitchen supplies",
    "stationery": "office stationery restock",
    "electronics": "electronics accessories restock",
}


def _note_audit(
    storage: Storage,
    *,
    budget_id: str,
    action: str,
    reason: str,
    cost: int = 0,
    decision: Decision = Decision.APPROVE,
    actor: str = "you",
    txn_id: str | None = None,
    extra: dict | None = None,
) -> None:
    """Append a wallet event (chat, fill, checkout open, hold, pay, cancel)."""
    remaining = storage.get_budget(budget_id).remaining
    payload = {"budget_id": budget_id, **(extra or {})}
    storage.append_audit(AuditEntry(
        entry_id=new_id("aud"),
        txn_id=txn_id,
        actor=actor,
        action=action,
        cost=cost,
        remaining_after=remaining,
        decision=decision,
        reason=reason,
        extra=payload,
        budget_id=budget_id,
    ))


def _init_db(path: str) -> None:
    Storage(path).close()  # opens (and if missing, creates) the schema


class HybridGateway(PaymentGateway):
    """Uses Razorpay test-mode REST (api.razorpay.com) when rzp_test_ keys
    are set. Otherwise the offline FakeRazorpayMCP. A failed live call is
    not silently simulated — last_used / last_note stay honest."""

    def __init__(self):
        self.fake = FakeRazorpayMCP()
        self.real = None
        self.last_used = "offline"
        self.last_note = "no RAZORPAY_KEY_ID/RAZORPAY_KEY_SECRET configured"
        file_vals = env_file_values()
        key_id = (file_vals.get("RAZORPAY_KEY_ID") or "").strip()
        key_secret = (file_vals.get("RAZORPAY_KEY_SECRET") or "").strip()
        if key_id and key_secret:
            try:
                from .mcp.razorpay_rest import RazorpayRestGateway
                self.real = RazorpayRestGateway(key_id=key_id, key_secret=key_secret)
                self.last_used = "razorpay_test"
                self.last_note = "Razorpay test-mode REST (Orders + Checkout)"
            except Exception as exc:  # noqa: BLE001
                self.last_note = f"unavailable: {exc}"
                self.last_used = "offline"

    def create_order(self, amount, notes):
        if self.real is not None:
            result = self.real.create_order(amount, notes)
            self.last_used, self.last_note = "razorpay_test", (
                "order via Razorpay test-mode REST" if result.ok
                else f"Razorpay REST failed (no simulator fallback): {result.detail}"
            )
            return result
        self.last_used = "offline"
        return self.fake.create_order(amount, notes)

    def fetch_order(self, platform_ref):
        return (self.real or self.fake).fetch_order(platform_ref)

    def create_refund(self, platform_ref, amount):
        return (self.real or self.fake).create_refund(platform_ref, amount)


def _summarize_llm_error(exc: Exception) -> str:
    """GeminiPolicy failures surface as urllib.error.HTTPError with a
    JSON body carrying the real reason under error.message (e.g. a
    retired-model 404 or an invalid-key 400) -- pull that out instead of
    showing a generic error."""
    try:
        import urllib.error
        if isinstance(exc, urllib.error.HTTPError):
            body = json.loads(exc.read())
            return body.get("error", {}).get("message", str(exc))
    except Exception:  # noqa: BLE001 -- fall through to the generic message below
        pass
    return str(exc)


def _history_from_attempted(attempted: list) -> list[HistoryStep]:
    """Rebuild AgentState.history from a browser's per-step /api/propose
    calls. ScriptedPolicy.decide() only ever reads state.attempted_skus()
    and, on the final step, tallies approved vs. refused for the summary
    message; GeminiPolicy additionally replays thought + guard reason
    back into the conversation it sends the model (see
    llm/gemini_client.py._replay_history), so those are carried through
    too when present. `attempted` is the flat list the frontend
    accumulates across its own propose/decide loop -- the same
    "state.history *is* the conversation" statelessness
    llm/gemini_client.py's docstring describes for a stateless LLM call,
    applied here to a stateless HTTP handler."""
    steps = []
    for item in attempted:
        sku = str(item.get("sku", ""))
        name = str(item.get("name", sku))
        cost = int(item.get("cost", 0))
        approved = bool(item.get("approved", False))
        steps.append(HistoryStep(
            thought=str(item.get("thought", "")),
            action=Action(tool_name="create_order", args={"sku": sku, "name": name}, cost=cost,
                          thought=str(item.get("thought", ""))),
            observation=Observation(approved_by_guard=approved, guard_reason=str(item.get("reason", "")),
                                     gateway_ok=item.get("gateway_ok")),
        ))
    return steps


class Handler(BaseHTTPRequestHandler):
    db_path = DEFAULT_DB
    server_version = "BoundedBuyWeb/0.1"

    def log_message(self, fmt, *args):  # quieter, one clean line per request
        print(f"  {self.address_string()} {fmt % args}")

    # ------------------------------------------------------------- routing
    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/api/catalog":
            return self._json(200, [catalog_public_dict(i) for i in CATALOG])
        m = re.match(r"^/api/budget/([\w-]+)$", path)
        if m:
            return self._get_budget(m.group(1))
        m = re.match(r"^/api/audit/([\w-]+)$", path)
        if m:
            return self._get_audit(m.group(1))
        m = re.match(r"^/api/pay/([\w-]+)$", path)
        if m:
            return self._get_pay(m.group(1))
        if path == "/api/razorpay/config":
            return self._razorpay_config()
        if path.startswith("/api/"):
            return self._json(404, {"error": "no such endpoint"})
        return self._serve_static(path)

    def do_POST(self):
        path = urlparse(self.path).path
        try:
            length = int(self.headers.get("Content-Length") or 0)
            raw = self.rfile.read(length) if length else b"{}"
            body = json.loads(raw or b"{}")
        except (ValueError, json.JSONDecodeError):
            return self._json(400, {"error": "malformed JSON body"})

        if path == "/api/budget/single":
            return self._create_single(body)
        if path == "/api/budget/pool":
            return self._create_pool(body)
        if path == "/api/run":
            return self._run(body)
        if path == "/api/propose":
            return self._propose(body)
        if path == "/api/decide":
            return self._decide(body)
        if path == "/api/pay/confirm":
            return self._pay_confirm(body)
        if path == "/api/pay/cancel":
            return self._pay_cancel(body)
        if path == "/api/basket":
            return self._fill_basket(body)
        if path == "/api/chat":
            return self._shop_chat(body)
        if path == "/api/basket/pay":
            return self._basket_pay(body)
        if path == "/api/basket/confirm":
            return self._basket_confirm(body)
        if path == "/api/basket/cancel":
            return self._basket_cancel(body)
        if path == "/api/audit/note":
            return self._audit_note(body)
        return self._json(404, {"error": "no such endpoint"})

    # ---------------------------------------------------------- create budgets
    def _create_single(self, body):
        try:
            principal = (str(body.get("principal") or "you").strip() or "you")[:40]
            amount = float(body["amount"])
            if not (0 < amount <= 10_000_000):
                raise ValueError("amount must be a positive number")
        except (KeyError, TypeError, ValueError) as exc:
            return self._json(400, {"error": f"invalid request: {exc}"})

        storage = Storage(self.db_path)
        try:
            budget = Budget.new_single(rupees(amount))
            storage.create_budget(budget)
            return self._json(200, self._budget_json(storage, budget.budget_id, principal=principal, secrets=True))
        finally:
            storage.close()

    def _create_pool(self, body):
        try:
            consensus_k = int(body.get("consensus_k", 2))
            delegators = body["delegators"]
            if not isinstance(delegators, list) or not delegators:
                raise ValueError("at least one delegator is required")
            parsed = []
            for d in delegators:
                name = str(d["name"]).strip()[:40]
                limit = float(d["limit"])
                # "prompt" = a real human must click Approve/Refuse for this
                # delegator on every proposed purchase (see /api/propose and
                # /api/decide below); "always" is a standing approval, same
                # as the CLI demo. Unset defaults to "prompt" so a pool
                # actually demonstrates human-in-the-loop by default.
                vote_raw = str(d.get("vote_policy", "prompt")).strip().lower()
                if vote_raw not in ("always", "prompt"):
                    raise ValueError("vote_policy must be 'always' or 'prompt'")
                if not name or not (0 < limit <= 10_000_000):
                    raise ValueError("each delegator needs a name and a positive limit")
                parsed.append((name, limit, VotePolicy(vote_raw)))
            if not (1 <= consensus_k <= len(parsed)):
                raise ValueError(f"consensus_k must be between 1 and {len(parsed)}")
        except (KeyError, TypeError, ValueError) as exc:
            return self._json(400, {"error": f"invalid request: {exc}"})

        storage = Storage(self.db_path)
        try:
            pool = Budget.new_pool(consensus_k=consensus_k)
            storage.create_budget(pool)
            for name, limit, vote_policy in parsed:
                storage.add_delegation(Delegation.new(pool.budget_id, name, rupees(limit), vote_policy))
            return self._json(200, self._budget_json(storage, pool.budget_id, secrets=True))
        finally:
            storage.close()

    # ------------------------------------------------------------------ read
    def _get_budget(self, budget_id):
        storage = Storage(self.db_path)
        try:
            data = self._budget_json(storage, budget_id)
            if data is None:
                return self._json(404, {"error": "unknown budget"})
            return self._json(200, data)
        finally:
            storage.close()

    def _get_audit(self, budget_id):
        storage = Storage(self.db_path)
        try:
            entries = storage.audit_trail(budget_id)
            return self._json(200, [
                {
                    "decision": e.decision.value,
                    "action": e.action,
                    "actor": e.actor,
                    "cost": e.cost,
                    "cost_label": format_inr(e.cost),
                    "reason": e.reason,
                    "timestamp": e.timestamp,
                    "remaining_after": e.remaining_after,
                    "remaining_label": format_inr(e.remaining_after) if e.remaining_after is not None else None,
                }
                for e in entries
            ])
        finally:
            storage.close()

    def _audit_note(self, body):
        try:
            budget_id = str(body["budget_id"])
            spend_token = str(body.get("spend_token") or "")
            action = (str(body.get("action") or "note").strip() or "note")[:40]
            reason = (str(body.get("reason") or "").strip() or "noted")[:400]
            cost = int(body.get("cost") or 0)
            if cost < 0:
                raise ValueError("cost must be >= 0")
        except (KeyError, TypeError, ValueError) as exc:
            return self._json(400, {"error": f"invalid request: {exc}"})
        storage = Storage(self.db_path)
        try:
            if storage.get_budget(budget_id) is None:
                return self._json(404, {"error": "unknown budget"})
            if not storage.verify_spend_token(budget_id, spend_token):
                return self._json(403, {"error": "invalid spend_token"})
            _note_audit(
                storage,
                budget_id=budget_id,
                action=action,
                reason=reason,
                cost=cost,
                actor=(str(body.get("principal_id") or "you").strip() or "you")[:40],
            )
            return self._json(200, {"ok": True})
        finally:
            storage.close()

    # ------------------------------------------------------------- run agent
    def _run(self, body):
        try:
            budget_id = str(body["budget_id"])
            spend_token = str(body.get("spend_token") or "")
            principal_id = (str(body.get("principal_id") or "you").strip() or "you")[:40]
            category = str(body.get("category") or "kitchen")
            force_sku = body.get("force_sku") or None
            max_steps = max(1, min(20, int(body.get("max_steps", 8))))
        except (KeyError, TypeError, ValueError) as exc:
            return self._json(400, {"error": f"invalid request: {exc}"})

        goal = f"force_sku:{force_sku}" if force_sku else _CATEGORY_GOALS.get(category, _CATEGORY_GOALS["kitchen"])

        storage = Storage(self.db_path)
        try:
            if storage.get_budget(budget_id) is None:
                return self._json(404, {"error": "unknown budget"})
            if not storage.verify_spend_token(budget_id, spend_token):
                return self._json(403, {"error": "invalid spend_token"})
            guard = BudgetGuard(storage)
            # Real Razorpay when available, same selection HybridGateway
            # always does -- only the *policy* stays ScriptedPolicy-only
            # here. A real LLM policy needs a per-step try/except to fall
            # back honestly on failure (see _propose), and this single
            # run_session() call has no seam to put that in without
            # duplicating agent.py's loop; that's exactly why
            # /api/propose + /api/decide exist as the real-LLM path.
            gateway = HybridGateway()
            policy = ScriptedPolicy()
            result = run_session(goal=goal, principal_id=principal_id, budget_id=budget_id,
                                  policy=policy, guard=guard, gateway=gateway, storage=storage,
                                  max_steps=max_steps)
            steps = []
            for s in result.history:
                obs = s.observation
                steps.append({
                    "thought": s.thought,
                    "action": ({"tool_name": s.action.tool_name, "args": s.action.args,
                                 "cost": s.action.cost, "cost_label": format_inr(s.action.cost)}
                                if s.action else None),
                    "approved": obs.approved_by_guard if obs else None,
                    "reason": obs.guard_reason if obs else None,
                    "gateway_ok": obs.gateway_ok if obs else None,
                })
            return self._json(200, {
                "final_message": result.final_message,
                "steps": steps,
                # last-step gateway used only -- run_session() doesn't
                # yield control per step, so a truly per-step gateway
                # label (like /api/decide's gateway_used) isn't
                # recoverable here; use /api/propose + /api/decide if
                # you need to know which gateway handled each purchase.
                "gateway_used_last": gateway.last_used,
                "remaining": result.remaining,
                "remaining_label": format_inr(result.remaining),
            })
        finally:
            storage.close()

    # ------------------------------------------------- step-by-step (human)
    # /api/propose + /api/decide split run_session()'s loop into two calls
    # so a real person can be asked to approve or refuse a pooled purchase
    # -- via VotePolicy.PROMPT and BudgetGuard's vote_callback (see
    # guard.py) -- between the agent proposing an action and the guard
    # deciding it. /api/run above still runs a session start-to-finish for
    # anyone who wants the one-call CLI-equivalent behavior; this pair is
    # what the "Try it live" page actually drives so a pool's delegators
    # can each click Approve/Refuse themselves.
    def _fill_basket(self, body):
        try:
            budget_id = str(body["budget_id"])
            spend_token = str(body.get("spend_token") or "")
            goal = (str(body.get("goal") or body.get("goal_text") or "").strip())
            category = (str(body.get("category") or "").strip() or None)
            seed_sku = (str(body.get("seed_sku") or "").strip() or None)
        except (KeyError, TypeError, ValueError) as exc:
            return self._json(400, {"error": f"invalid request: {exc}"})
        if not goal:
            return self._json(400, {"error": "goal is required"})

        storage = Storage(self.db_path)
        try:
            budget = storage.get_budget(budget_id)
            if budget is None:
                return self._json(404, {"error": "unknown budget"})
            if not storage.verify_spend_token(budget_id, spend_token):
                return self._json(403, {"error": "invalid spend_token"})

            planner, thought, items = "scripted", "Filled from your request.", []
            if os.environ.get("GEMINI_API_KEY"):
                try:
                    from .llm.gemini_client import GeminiPolicy
                    skus, thought = GeminiPolicy().plan_basket(goal, budget.remaining, seed_sku)
                    items = clamp_skus(skus, budget.remaining, seed_sku)
                    planner = "gemini"
                except Exception as exc:  # noqa: BLE001
                    thought = _summarize_llm_error(exc)
                    planner = "scripted_fallback"

            if not items:
                items = fill_basket_rules(budget.remaining, goal, category, seed_sku)
                if planner == "gemini":
                    planner = "scripted_fallback"
                    thought = (thought or "") + " Model returned no valid SKUs; used the catalog rules."

            names = ", ".join(i.name for i in items)[:180] or "(empty)"
            total = sum(i.price for i in items)
            _note_audit(
                storage,
                budget_id=budget_id,
                action="fill_basket",
                cost=total,
                reason=f"Filled basket ({planner}): {goal[:120]} → {len(items)} item(s): {names}",
                extra={"planner": planner, "skus": [i.sku for i in items]},
            )

            return self._json(200, {
                "planner": planner,
                "thought": thought,
                "items": [catalog_public_dict(i) for i in items],
            })
        finally:
            storage.close()

    def _shop_chat(self, body):
        try:
            budget_id = str(body["budget_id"])
            spend_token = str(body.get("spend_token") or "")
            raw_msgs = body.get("messages") or []
            current_skus = [str(s) for s in (body.get("current_skus") or [])]
        except (KeyError, TypeError, ValueError) as exc:
            return self._json(400, {"error": f"invalid request: {exc}"})
        messages = []
        for m in raw_msgs[-12:]:
            role = "user" if str(m.get("role") or "") == "user" else "assistant"
            text = str(m.get("text") or "").strip()[:2000]
            if text:
                messages.append({"role": role, "text": text})
        if not messages or messages[-1]["role"] != "user":
            return self._json(400, {"error": "send a user message"})

        storage = Storage(self.db_path)
        try:
            budget = storage.get_budget(budget_id)
            if budget is None:
                return self._json(404, {"error": "unknown budget"})
            if not storage.verify_spend_token(budget_id, spend_token):
                return self._json(403, {"error": "invalid spend_token"})

            planner, reply, items, place = "scripted", "", [], False
            last = messages[-1]["text"]
            used_gemini = False
            if os.environ.get("GEMINI_API_KEY"):
                try:
                    from .llm.gemini_client import GeminiPolicy
                    out = GeminiPolicy().shop_chat(messages, budget.remaining, current_skus)
                    items = clamp_skus(out.get("skus") or [], budget.remaining)
                    reply = str(out.get("reply") or "")
                    place = bool(out.get("place_order")) and bool(items)
                    planner = "gemini"
                    used_gemini = True
                except Exception as exc:  # noqa: BLE001
                    reply = _summarize_llm_error(exc)
                    planner = "scripted_fallback"

            if (not used_gemini) or gemini_chat_is_weak(last, reply, items, current_skus):
                reply, items, place = scripted_shop_turn(
                    last, budget.remaining, current_skus, messages)
                if used_gemini:
                    planner = "scripted_fallback"

            if place:
                reply = (reply.rstrip() + " Open Approve and pay to finish — nothing is charged until then.")

            try:
                names = ", ".join(i.name for i in items)[:160] if items else ""
                total = sum(i.price for i in items) if items else 0
                user_snip = last[:100]
                item_bit = (
                    f"{len(items)} item(s) on ticket" + (f": {names}" if names else "")
                    if items
                    else "no items yet"
                )
                _note_audit(
                    storage,
                    budget_id=budget_id,
                    action="shop_chat",
                    cost=total,
                    reason=f'Chat ({planner}): "{user_snip}" -> {item_bit}'
                    + ("; ready to place order" if place else ""),
                    extra={
                        "planner": planner,
                        "place_order": place,
                        "skus": [i.sku for i in items],
                        "reply": reply[:240],
                    },
                )
            except Exception as exc:  # noqa: BLE001
                print(f"shop_chat audit failed: {exc}")

            return self._json(200, {
                "planner": planner,
                "reply": reply,
                "place_order": place,
                "items": [catalog_public_dict(i) for i in items],
            })
        finally:
            storage.close()

    def _propose(self, body):
        try:
            budget_id = str(body["budget_id"])
            spend_token = str(body.get("spend_token") or "")
            category = str(body.get("category") or "kitchen")
            force_sku = body.get("force_sku") or None
            goal_text = (str(body.get("goal_text") or "").strip()) or None
            attempted = body.get("attempted") or []
        except (KeyError, TypeError, ValueError) as exc:
            return self._json(400, {"error": f"invalid request: {exc}"})

        if force_sku:
            goal = f"force_sku:{force_sku}"
        elif goal_text:
            goal = goal_text  # free text -- this is what actually reaches the real LLM policy below
        else:
            goal = _CATEGORY_GOALS.get(category, _CATEGORY_GOALS["kitchen"])

        storage = Storage(self.db_path)
        try:
            budget = storage.get_budget(budget_id)
            if budget is None:
                return self._json(404, {"error": "unknown budget"})
            if not storage.verify_spend_token(budget_id, spend_token):
                return self._json(403, {"error": "invalid spend_token"})

            state = AgentState(goal=goal, principal_id="", budget_id=budget_id, remaining=budget.remaining,
                                history=_history_from_attempted(attempted))

            # GeminiPolicy only gets a shot when the human typed a
            # free-text goal (it reasons over arbitrary language; the
            # canned category dropdown has no use for it) and a key is
            # configured. Any failure -- no key, network, bad key -- falls
            # back to the scripted planner rather than a 500, and says
            # exactly why in policy_note instead of hiding it.
            policy_used, policy_note, decision = "scripted", None, None
            if goal_text and not force_sku:
                if os.environ.get("GEMINI_API_KEY"):
                    try:
                        from .llm.gemini_client import GeminiPolicy
                        decision = GeminiPolicy().decide(state)
                        policy_used = "gemini"
                    except Exception as exc:  # noqa: BLE001
                        policy_note = _summarize_llm_error(exc)
                        policy_used = "scripted_fallback"
                else:
                    policy_note = "GEMINI_API_KEY is not set"
                    policy_used = "scripted_fallback"

            if decision is None:
                decision = ScriptedPolicy().decide(state)

            if isinstance(decision, FinalResponse):
                return self._json(200, {"done": True, "message": decision.message,
                                         "policy_used": policy_used, "policy_note": policy_note})

            needs_votes = []
            if budget.owner_type.value == "pool":
                needs_votes = [
                    {"delegation_id": d.delegation_id, "name": d.principal_id}
                    for d in storage.delegations_for_pool(budget_id)
                    if d.vote_policy == VotePolicy.PROMPT
                ]

            from .catalog import BY_SKU
            sku = str(decision.args.get("sku", ""))
            item = BY_SKU.get(sku)
            cost = item.price if item is not None else decision.cost
            name = item.name if item is not None else str(decision.args.get("name", sku))
            proposal_id = storage.create_proposal(budget_id, sku, name, decision.thought, cost)

            return self._json(200, {
                "done": False,
                "proposal_id": proposal_id,
                "thought": decision.thought,
                "action": {"tool_name": "create_order", "args": {"sku": sku, "name": name},
                            "cost": cost, "cost_label": format_inr(cost)},
                "needs_votes": needs_votes,
                "policy_used": policy_used,
                "policy_note": policy_note,
            })
        finally:
            storage.close()

    def _decide(self, body):
        try:
            budget_id = str(body["budget_id"])
            spend_token = str(body.get("spend_token") or "")
            proposal_id = str(body.get("proposal_id") or "")
            principal_id = (str(body.get("principal_id") or "you").strip() or "you")[:40]
            votes = body.get("votes") or {}
            if not isinstance(votes, dict):
                raise ValueError("votes must be an object of delegation_id -> bool or {approve, token}")
        except (KeyError, TypeError, ValueError) as exc:
            return self._json(400, {"error": f"invalid request: {exc}"})

        storage = Storage(self.db_path)
        try:
            if storage.get_budget(budget_id) is None:
                return self._json(404, {"error": "unknown budget"})
            if not storage.verify_spend_token(budget_id, spend_token):
                return self._json(403, {"error": "invalid spend_token"})
            proposal = storage.consume_proposal(proposal_id, budget_id)
            if proposal is None:
                return self._json(400, {"error": "unknown or already-consumed proposal_id"})

            def vote_callback(delegation, proposed_action):
                raw = votes.get(delegation.delegation_id)
                approved = False
                token = ""
                if isinstance(raw, dict):
                    approved = bool(raw.get("approve"))
                    token = str(raw.get("token") or "")
                elif raw is True:
                    return False
                else:
                    return False
                if not approved:
                    return False
                return storage.verify_vote_token(delegation.delegation_id, token)

            guard = BudgetGuard(storage, vote_callback=vote_callback)
            action = Action(
                tool_name="create_order",
                args={"sku": proposal["sku"], "name": proposal["name"]},
                cost=proposal["cost"],
                thought=proposal["thought"] or "",
            )
            obs = _execute_action(action=action, principal_id=principal_id, budget_id=budget_id,
                                   guard=guard, gateway=HybridGateway(), storage=storage,
                                   capture=False, spend_token=spend_token)
            budget = storage.get_budget(budget_id)
            return self._json(200, {
                "approved": obs.approved_by_guard,
                "reason": obs.guard_reason,
                "gateway_ok": obs.gateway_ok,
                "gateway_used": None,
                "gateway_note": "Pay at checkout to capture the hold." if obs.approved_by_guard else None,
                "payment_id": obs.payment_id,
                "payment_required": bool(obs.payment_id),
                "item": {"sku": proposal["sku"], "name": proposal["name"],
                         "cost": proposal["cost"], "cost_label": format_inr(proposal["cost"])},
                "remaining": budget.remaining,
                "remaining_label": format_inr(budget.remaining),
            })
        finally:
            storage.close()

    def _vote_callback(self, storage: Storage, votes: dict):
        def vote_callback(delegation, proposed_action):
            raw = votes.get(delegation.delegation_id)
            approved = False
            token = ""
            if isinstance(raw, dict):
                approved = bool(raw.get("approve"))
                token = str(raw.get("token") or "")
            elif raw is True:
                return False
            else:
                return False
            if not approved:
                return False
            return storage.verify_vote_token(delegation.delegation_id, token)
        return vote_callback

    def _basket_pay(self, body):
        try:
            budget_id = str(body["budget_id"])
            spend_token = str(body.get("spend_token") or "")
            principal_id = (str(body.get("principal_id") or "you").strip() or "you")[:40]
            skus = body.get("skus") or []
            if not isinstance(skus, list) or not skus:
                raise ValueError("skus must be a non-empty list")
            votes = body.get("votes") or {}
            if not isinstance(votes, dict):
                raise ValueError("votes must be an object")
        except (KeyError, TypeError, ValueError) as exc:
            return self._json(400, {"error": f"invalid request: {exc}"})

        storage = Storage(self.db_path)
        try:
            if storage.get_budget(budget_id) is None:
                return self._json(404, {"error": "unknown budget"})
            if not storage.verify_spend_token(budget_id, spend_token):
                return self._json(403, {"error": "invalid spend_token"})
            guard = BudgetGuard(storage, vote_callback=self._vote_callback(storage, votes))
            payment_ids = []
            for raw_sku in skus:
                sku = str(raw_sku)
                item = BY_SKU.get(sku)
                if item is None:
                    continue
                action = Action(
                    tool_name="create_order",
                    args={"sku": item.sku, "name": item.name},
                    cost=item.price,
                    thought="basket checkout",
                )
                obs = _execute_action(
                    action=action, principal_id=principal_id, budget_id=budget_id,
                    guard=guard, gateway=HybridGateway(), storage=storage,
                    capture=False, spend_token=spend_token,
                )
                if obs.payment_id:
                    payment_ids.append(obs.payment_id)
            if not payment_ids:
                budget = storage.get_budget(budget_id)
                return self._json(400, {
                    "error": "No items could be held under this wallet.",
                    "remaining": budget.remaining,
                    "remaining_label": format_inr(budget.remaining),
                })
            checkout_id = new_id("chk")
            storage.tag_checkout(payment_ids, checkout_id)
            payments = storage.payments_for_checkout(checkout_id)
            result = capture_or_release_checkout(
                storage=storage, gateway=HybridGateway(), payments=payments,
                card_number=str(body.get("card_number") or ""),
                principal_id=principal_id,
            )
            return self._json(200, {
                "payment_id": payment_ids[0],
                **result,
            })
        finally:
            storage.close()

    def _basket_confirm(self, body):
        try:
            checkout_id = str(body["checkout_id"])
            spend_token = str(body.get("spend_token") or "")
            principal_id = (str(body.get("principal_id") or "you").strip() or "you")[:40]
        except (KeyError, TypeError, ValueError) as exc:
            return self._json(400, {"error": f"invalid request: {exc}"})
        storage = Storage(self.db_path)
        try:
            payments = storage.payments_for_checkout(checkout_id)
            if not payments:
                return self._json(404, {"error": "unknown checkout"})
            stored, given = str(payments[0]["spend_token"]), spend_token
            if not stored or not given or len(stored) != len(given) or not hmac.compare_digest(stored, given):
                return self._json(403, {"error": "invalid spend_token"})
            result = capture_or_release_checkout(
                storage=storage, gateway=HybridGateway(), payments=payments,
                card_number=str(body.get("card_number") or ""),
                principal_id=principal_id,
                razorpay_payment_id=str(body.get("razorpay_payment_id") or ""),
                razorpay_order_id=str(body.get("razorpay_order_id") or ""),
                razorpay_signature=str(body.get("razorpay_signature") or ""),
            )
            return self._json(200, {"payment_id": payments[0]["payment_id"], **result})
        finally:
            storage.close()

    def _basket_cancel(self, body):
        try:
            checkout_id = str(body["checkout_id"])
            spend_token = str(body.get("spend_token") or "")
            principal_id = (str(body.get("principal_id") or "you").strip() or "you")[:40]
        except (KeyError, TypeError, ValueError) as exc:
            return self._json(400, {"error": f"invalid request: {exc}"})
        storage = Storage(self.db_path)
        try:
            payments = storage.payments_for_checkout(checkout_id)
            if not payments:
                return self._json(404, {"error": "unknown checkout"})
            stored, given = str(payments[0]["spend_token"]), spend_token
            if not stored or not given or len(stored) != len(given) or not hmac.compare_digest(stored, given):
                return self._json(403, {"error": "invalid spend_token"})
            result = capture_or_release_checkout(
                storage=storage, gateway=HybridGateway(), payments=payments,
                principal_id=principal_id, cancel=True,
            )
            return self._json(200, {"payment_id": payments[0]["payment_id"], **result})
        finally:
            storage.close()

    def _razorpay_config(self):
        gw = HybridGateway()
        configured = gw.real is not None
        key_id = gw.real.key_id if configured else None
        return self._json(200, {
            "configured": configured,
            "mode": "test" if configured else "offline",
            "key_id": key_id,
            "note": gw.last_note,
            "gateway_used": gw.last_used,
        })

    def _get_pay(self, payment_id):
        storage = Storage(self.db_path)
        try:
            pay = storage.get_payment_intent(payment_id)
            if pay is None:
                return self._json(404, {"error": "unknown payment"})
            payload = {
                "payment_id": pay["payment_id"],
                "status": pay["status"],
                "sku": pay["sku"],
                "name": pay["name"],
                "cost": pay["cost"],
                "cost_label": format_inr(pay["cost"]),
                "budget_id": pay["budget_id"],
                "razorpay_order_id": pay.get("razorpay_order_id"),
            }
            gw = HybridGateway()
            if gw.real is not None and pay["status"] == "requires_payment":
                order_id = pay.get("razorpay_order_id")
                if not order_id:
                    created = gw.real.create_order(
                        pay["cost"],
                        notes={"txn_id": pay["txn_id"], "payment_id": pay["payment_id"], "sku": pay["sku"]},
                    )
                    if created.ok and created.platform_ref:
                        order_id = created.platform_ref
                        storage.set_payment_razorpay_order(payment_id, order_id)
                if order_id:
                    payload["razorpay"] = gw.real.checkout_payload(
                        order_id=order_id, amount=pay["cost"], name=pay["sku"],
                        description=pay["name"], payment_id=pay["payment_id"],
                    )
                    payload["razorpay_order_id"] = order_id
            return self._json(200, payload)
        finally:
            storage.close()

    def _pay_confirm(self, body):
        try:
            payment_id = str(body["payment_id"])
            spend_token = str(body.get("spend_token") or "")
            card_number = str(body.get("card_number") or "")
            principal_id = (str(body.get("principal_id") or "you").strip() or "you")[:40]
            razorpay_payment_id = str(body.get("razorpay_payment_id") or "")
            razorpay_order_id = str(body.get("razorpay_order_id") or "")
            razorpay_signature = str(body.get("razorpay_signature") or "")
        except (KeyError, TypeError, ValueError) as exc:
            return self._json(400, {"error": f"invalid request: {exc}"})

        storage = Storage(self.db_path)
        try:
            pay = storage.get_payment_intent(payment_id)
            if pay is None:
                return self._json(404, {"error": "unknown payment"})
            if pay["status"] != "requires_payment":
                return self._json(400, {"error": f"payment already {pay['status']}"})
            stored, given = str(pay["spend_token"]), spend_token
            if not stored or not given or len(stored) != len(given) or not hmac.compare_digest(stored, given):
                return self._json(403, {"error": "invalid spend_token"})
            result = capture_or_release_payment(
                storage=storage, gateway=HybridGateway(), payment=pay,
                card_number=card_number, principal_id=principal_id,
                razorpay_payment_id=razorpay_payment_id,
                razorpay_order_id=razorpay_order_id,
                razorpay_signature=razorpay_signature,
            )
            return self._json(200, {
                "payment_id": payment_id,
                **result,
            })
        finally:
            storage.close()

    def _pay_cancel(self, body):
        try:
            payment_id = str(body["payment_id"])
            spend_token = str(body.get("spend_token") or "")
            principal_id = (str(body.get("principal_id") or "you").strip() or "you")[:40]
        except (KeyError, TypeError, ValueError) as exc:
            return self._json(400, {"error": f"invalid request: {exc}"})
        storage = Storage(self.db_path)
        try:
            pay = storage.get_payment_intent(payment_id)
            if pay is None:
                return self._json(404, {"error": "unknown payment"})
            if pay["status"] != "requires_payment":
                return self._json(400, {"error": f"payment already {pay['status']}"})
            stored, given = str(pay["spend_token"]), spend_token
            if not stored or not given or len(stored) != len(given) or not hmac.compare_digest(stored, given):
                return self._json(403, {"error": "invalid spend_token"})
            result = capture_or_release_payment(
                storage=storage, gateway=HybridGateway(), payment=pay,
                principal_id=principal_id, cancel=True,
            )
            return self._json(200, {"payment_id": payment_id, **result})
        finally:
            storage.close()

    # -------------------------------------------------------------- helpers
    def _budget_json(self, storage: Storage, budget_id: str, principal: str | None = None,
                     secrets: bool = False):
        budget = storage.get_budget(budget_id)
        if budget is None:
            return None
        data = {
            "budget_id": budget.budget_id,
            "owner_type": budget.owner_type.value,
            "total_limit": budget.total_limit,
            "remaining": budget.remaining,
            "total_limit_label": format_inr(budget.total_limit),
            "remaining_label": format_inr(budget.remaining),
            "consensus_k": budget.consensus_k,
        }
        if principal:
            data["principal"] = principal
        if secrets:
            data["spend_token"] = budget.spend_token
        if budget.owner_type.value == "pool":
            data["delegators"] = [
                {"delegation_id": d.delegation_id, "name": d.principal_id,
                 "sub_limit": d.sub_limit, "sub_spent": d.sub_spent,
                 "headroom": d.headroom, "headroom_label": format_inr(d.headroom),
                 "sub_limit_label": format_inr(d.sub_limit), "vote_policy": d.vote_policy.value,
                 **({"vote_token": d.vote_token} if secrets else {})}
                for d in storage.delegations_for_pool(budget_id)
            ]
        return data

    def _serve_static(self, path: str):
        if path == "/":
            path = "/index.html"
        rel = path.lstrip("/")
        target = (WEB_ROOT / rel).resolve()
        if WEB_ROOT != target and WEB_ROOT not in target.parents:
            return self._json(403, {"error": "forbidden"})
        if not target.is_file():
            # SPA fallback for /app, /pay/:id — never for files with an extension
            if "." in Path(rel).name:
                return self._json(404, {"error": "not found"})
            target = (WEB_ROOT / "index.html").resolve()
            if WEB_ROOT not in target.parents and target != WEB_ROOT / "index.html":
                return self._json(403, {"error": "forbidden"})
            if not target.is_file():
                return self._json(404, {"error": "not found"})
        ctype = mimetypes.guess_type(str(target))[0] or "application/octet-stream"
        data = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(data)

    def _json(self, status: int, payload) -> None:
        data = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


def serve(host: str = "127.0.0.1", port: int = DEFAULT_PORT, db_path: str = DEFAULT_DB) -> None:
    load_dotenv()  # so `python -m boundedbuy.webapp` picks up .env same as `boundedbuy serve`
    _init_db(db_path)
    Handler.db_path = db_path
    httpd = ThreadingHTTPServer((host, port), Handler)
    print(f"BoundedBuy is running at http://{host}:{port}")
    keys = env_file_values()
    kid = (keys.get("RAZORPAY_KEY_ID") or "").strip()
    secret = (keys.get("RAZORPAY_KEY_SECRET") or "").strip()
    if kid:
        print(f"Razorpay test key from .env: {kid} (secret length {len(secret)})")
    else:
        print("Razorpay: no RAZORPAY_KEY_ID in .env (offline simulator).")
    print(f"Every budget you create and every purchase you run is real -- persisted to {db_path}.")
    print("Press Ctrl+C to stop.")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping.")
    finally:
        httpd.server_close()


if __name__ == "__main__":
    serve()
