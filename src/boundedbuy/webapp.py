"""A small, dependency-free JSON API backend for BoundedBuy: wraps the
real agent/guard/storage code underneath -- the same BudgetGuard and
Storage that `boundedbuy demo` uses on the command line -- behind HTTP
instead of a CLI. There is currently no front end serving from this
process (that piece was built and then deliberately removed); this file
is the backend a future one would be built against, or that can be
driven directly (curl, Postman, a test script) in the meantime.

Two ways to drive a purchase:
- `/api/run`                    one call, runs a session start-to-finish.
  Uses HybridGateway (real Razorpay when available) but always
  ScriptedPolicy -- real ClaudePolicy needs a per-step fallback this
  single call has no seam for, see _run()'s docstring comment.
- `/api/propose` + `/api/decide` one proposal/decision per call -- the
  only path that can use real ClaudePolicy (free-text `goal_text`), and
  the only one that reports which gateway handled *each* purchase
  rather than just the last one.

Each request that touches storage opens its own `Storage(db_path)`
rather than sharing one connection across threads -- the same
per-call pattern tests/test_storage_atomicity.py uses when it spins up
40 concurrent threads against one SQLite file, so ThreadingHTTPServer
answering several browser tabs at once is exercised exactly the way
that test already proves is race-free.
"""
from __future__ import annotations

import json
import mimetypes
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

import os

from ._env import load_dotenv
from .agent import _execute_action, run_session
from .catalog import CATALOG
from .guard import BudgetGuard, ProposedAction
from .llm.base import Action, AgentState, FinalResponse, HistoryStep, Observation
from .llm.scripted import ScriptedPolicy
from .mcp.base import GatewayResult, PaymentGateway
from .mcp.fake import FakeRazorpayMCP
from .models import Budget, Delegation, VotePolicy, format_inr, rupees
from .storage import Storage

REPO_ROOT = Path(__file__).resolve().parents[2]
WEB_ROOT = REPO_ROOT / "website"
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


def _init_db(path: str) -> None:
    Storage(path).close()  # opens (and if missing, creates) the schema


class HybridGateway(PaymentGateway):
    """The gateway the "Try it live" page actually uses: attempts a real
    Razorpay test-mode order through RazorpayDockerMCPClient (self-hosted
    over Docker+stdio -- see mcp/razorpay_mcp.py) and only falls back to
    the offline FakeRazorpayMCP simulator if that's unavailable or the
    call itself fails, e.g. Docker isn't running. Which one actually
    handled a given purchase is never hidden: `self.last_used` is read by
    the /api/decide handler right after and reported to the browser, so
    "is this real" is always a true answer, not an assumption.
    """

    def __init__(self):
        self.fake = FakeRazorpayMCP()
        self.real = None
        self.last_used = "offline"
        self.last_note = "no RAZORPAY_KEY_ID/RAZORPAY_KEY_SECRET configured"
        if os.environ.get("RAZORPAY_KEY_ID") and os.environ.get("RAZORPAY_KEY_SECRET"):
            try:
                from .mcp.razorpay_mcp import RazorpayDockerMCPClient
                self.real = RazorpayDockerMCPClient()
                self.last_note = "not yet called"
            except Exception as exc:  # noqa: BLE001 -- missing `mcp` package, etc.
                self.last_note = f"unavailable: {exc}"

    def create_order(self, amount, notes):
        if self.real is not None:
            result = self.real.create_order(amount, notes)
            if result.ok:
                self.last_used, self.last_note = "razorpay_live_test", "real order via self-hosted razorpay/mcp"
                return result
            self.last_used = "offline"
            self.last_note = f"Razorpay call failed, fell back to the simulator: {result.detail}"
        else:
            self.last_used = "offline"
        return self.fake.create_order(amount, notes)

    def fetch_order(self, platform_ref):
        return (self.real or self.fake).fetch_order(platform_ref)

    def create_refund(self, platform_ref, amount):
        return (self.real or self.fake).create_refund(platform_ref, amount)


def _summarize_llm_error(exc: Exception) -> str:
    """Claude API failures surface as urllib.error.HTTPError with a JSON
    body carrying the real reason (e.g. "Your credit balance is too low
    to access the Anthropic API") -- pull that out instead of showing a
    generic 400."""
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
    message; ClaudePolicy additionally replays thought + guard reason
    back into the conversation it sends the model (see
    llm/anthropic_client.py._replay_history), so those are carried
    through too when present. `attempted` is the flat list the frontend
    accumulates across its own propose/decide loop -- the same
    "state.history *is* the conversation" statelessness
    llm/anthropic_client.py's docstring describes for a stateless LLM
    call, applied here to a stateless HTTP handler."""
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
            return self._json(200, [
                {"sku": i.sku, "name": i.name, "category": i.category,
                 "price": i.price, "price_label": format_inr(i.price)}
                for i in CATALOG
            ])
        m = re.match(r"^/api/budget/([\w-]+)$", path)
        if m:
            return self._get_budget(m.group(1))
        m = re.match(r"^/api/audit/([\w-]+)$", path)
        if m:
            return self._get_audit(m.group(1))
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
            return self._json(200, self._budget_json(storage, budget.budget_id, principal=principal))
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
            return self._json(200, self._budget_json(storage, pool.budget_id))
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
                {"decision": e.decision.value, "cost": e.cost, "cost_label": format_inr(e.cost),
                 "reason": e.reason, "timestamp": e.timestamp}
                for e in entries
            ])
        finally:
            storage.close()

    # ------------------------------------------------------------- run agent
    def _run(self, body):
        try:
            budget_id = str(body["budget_id"])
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
            guard = BudgetGuard(storage)
            # Real Razorpay when available, same selection HybridGateway
            # always does -- only the *policy* stays ScriptedPolicy-only
            # here. ClaudePolicy needs a per-step try/except to fall back
            # honestly on failure (see _propose), and this single
            # run_session() call has no seam to put that in without
            # duplicating agent.py's loop; that's exactly why
            # /api/propose + /api/decide exist as the real-Claude path.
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
    def _propose(self, body):
        try:
            budget_id = str(body["budget_id"])
            category = str(body.get("category") or "kitchen")
            force_sku = body.get("force_sku") or None
            goal_text = (str(body.get("goal_text") or "").strip()) or None
            attempted = body.get("attempted") or []
        except (KeyError, TypeError, ValueError) as exc:
            return self._json(400, {"error": f"invalid request: {exc}"})

        if force_sku:
            goal = f"force_sku:{force_sku}"
        elif goal_text:
            goal = goal_text  # free text -- this is what actually reaches ClaudePolicy below
        else:
            goal = _CATEGORY_GOALS.get(category, _CATEGORY_GOALS["kitchen"])

        storage = Storage(self.db_path)
        try:
            budget = storage.get_budget(budget_id)
            if budget is None:
                return self._json(404, {"error": "unknown budget"})

            state = AgentState(goal=goal, principal_id="", budget_id=budget_id, remaining=budget.remaining,
                                history=_history_from_attempted(attempted))

            # Real Claude only gets a shot when the human typed a free-text
            # goal (ClaudePolicy reasons over arbitrary language; the
            # canned category dropdown has no use for it) and a key is
            # configured. Any failure -- no credits, network, bad key --
            # falls back to the scripted planner rather than a 500, and
            # says exactly why in policy_note instead of hiding it.
            policy_used, policy_note, decision = "scripted", None, None
            if goal_text and not force_sku:
                if os.environ.get("ANTHROPIC_API_KEY"):
                    try:
                        from .llm.anthropic_client import ClaudePolicy
                        decision = ClaudePolicy().decide(state)
                        policy_used = "claude"
                    except Exception as exc:  # noqa: BLE001
                        policy_note = _summarize_llm_error(exc)
                        policy_used = "scripted_fallback"
                else:
                    policy_note = "ANTHROPIC_API_KEY is not set"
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

            return self._json(200, {
                "done": False,
                "thought": decision.thought,
                "action": {"tool_name": decision.tool_name, "args": decision.args,
                            "cost": decision.cost, "cost_label": format_inr(decision.cost)},
                "needs_votes": needs_votes,
                "policy_used": policy_used,
                "policy_note": policy_note,
            })
        finally:
            storage.close()

    def _decide(self, body):
        try:
            budget_id = str(body["budget_id"])
            principal_id = (str(body.get("principal_id") or "you").strip() or "you")[:40]
            thought = str(body.get("thought") or "")
            tool_name = str(body["tool_name"])
            args = body["args"]
            cost = int(body["cost"])
            votes = body.get("votes") or {}
            if not isinstance(votes, dict):
                raise ValueError("votes must be an object of delegation_id -> bool")
        except (KeyError, TypeError, ValueError) as exc:
            return self._json(400, {"error": f"invalid request: {exc}"})

        storage = Storage(self.db_path)
        try:
            if storage.get_budget(budget_id) is None:
                return self._json(404, {"error": "unknown budget"})

            def vote_callback(delegation, proposed_action):
                return bool(votes.get(delegation.delegation_id, False))

            guard = BudgetGuard(storage, vote_callback=vote_callback)
            gateway = HybridGateway()
            action = Action(tool_name=tool_name, args=args, cost=cost, thought=thought)
            obs = _execute_action(action=action, principal_id=principal_id, budget_id=budget_id,
                                   guard=guard, gateway=gateway, storage=storage)
            budget = storage.get_budget(budget_id)
            return self._json(200, {
                "approved": obs.approved_by_guard,
                "reason": obs.guard_reason,
                "gateway_ok": obs.gateway_ok,
                # only meaningful when approved -- a refusal never reaches
                # the gateway at all, per agent.py's Budget Guard ordering
                "gateway_used": gateway.last_used if obs.approved_by_guard else None,
                "gateway_note": gateway.last_note if obs.approved_by_guard else None,
                "remaining": budget.remaining,
                "remaining_label": format_inr(budget.remaining),
            })
        finally:
            storage.close()

    # -------------------------------------------------------------- helpers
    def _budget_json(self, storage: Storage, budget_id: str, principal: str | None = None):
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
        if budget.owner_type.value == "pool":
            data["delegators"] = [
                {"delegation_id": d.delegation_id, "name": d.principal_id,
                 "sub_limit": d.sub_limit, "sub_spent": d.sub_spent,
                 "headroom": d.headroom, "headroom_label": format_inr(d.headroom),
                 "sub_limit_label": format_inr(d.sub_limit), "vote_policy": d.vote_policy.value}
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
