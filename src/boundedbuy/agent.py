"""The ReAct loop: Listing 1 of the design report, executable.

    Thought -> Action -> Budget Guard -> (gateway call | refusal) -> Audit -> Observation -> next Thought

is implemented literally below as run_session(). Two properties are worth
calling out because they are the entire reason this project exists
rather than being "a chatbot that can also call an API":

1. The Budget Guard runs *before* the gateway, every time, with no
   exception path. A policy (scripted or real LLM) can propose anything;
   it can never make it to a real payment call unless guard.authorize()
   said yes first.
2. Every iteration writes to the audit log -- approvals and refusals
   alike -- before the loop moves on. audit_trail() (storage.py) can
   reconstruct exactly what happened and why from that log alone,
   without re-running the agent or reading a prompt transcript.
"""
from __future__ import annotations

from dataclasses import dataclass

from .guard import BudgetGuard, ProposedAction
from .llm.base import Action, AgentState, FinalResponse, HistoryStep, Observation, Policy
from .mcp.base import PaymentGateway
from .models import AuditEntry, Decision, Transaction, TxnStatus, format_inr, new_id
from .storage import Storage


@dataclass
class SessionResult:
    budget_id: str
    principal_id: str
    final_message: str
    steps: int
    remaining: int
    history: list[HistoryStep]


def run_session(
    *,
    goal: str,
    principal_id: str,
    budget_id: str,
    policy: Policy,
    guard: BudgetGuard,
    gateway: PaymentGateway,
    storage: Storage,
    max_steps: int = 8,
) -> SessionResult:
    """RUN_AGENT from Listing 1. Synchronous and single-threaded by
    design: the Budget Guard's atomicity guarantees (storage.py) are what
    make this safe under real concurrency, not any locking in this
    function -- two callers can run run_session() against the same
    budget_id from separate processes and neither can push it negative.
    """
    budget = storage.get_budget(budget_id)
    if budget is None:
        raise ValueError(f"unknown budget {budget_id}")

    state = AgentState(goal=goal, principal_id=principal_id, budget_id=budget_id,
                        remaining=budget.remaining)

    for _ in range(max_steps):
        decision = policy.decide(state)

        if isinstance(decision, FinalResponse):
            return SessionResult(
                budget_id=budget_id, principal_id=principal_id,
                final_message=decision.message, steps=len(state.history),
                remaining=state.remaining, history=state.history,
            )

        assert isinstance(decision, Action)
        step_result = _execute_action(
            action=decision, principal_id=principal_id, budget_id=budget_id,
            guard=guard, gateway=gateway, storage=storage,
        )
        # Re-read remaining from storage rather than threading it through
        # Observation: storage is the single source of truth for B_t (the
        # atomic decrement happened there, in guard.authorize), and
        # re-reading it avoids two copies of "what's left" ever disagreeing.
        state.remaining = storage.get_budget(budget_id).remaining
        state.history.append(HistoryStep(thought=decision.thought, action=decision,
                                          observation=step_result))

    # Ran out of steps without the policy calling FinalResponse itself --
    # still a well-defined, logged outcome (design goal G5: no silent or
    # undefined behavior), not a crash.
    return SessionResult(
        budget_id=budget_id, principal_id=principal_id,
        final_message=f"Stopped after {max_steps} steps without a final response.",
        steps=len(state.history), remaining=state.remaining, history=state.history,
    )


def _execute_action(*, action: Action, principal_id: str, budget_id: str,
                     guard: BudgetGuard, gateway: PaymentGateway, storage: Storage,
                     capture: bool = True, spend_token: str = "") -> Observation:
    txn = Transaction(
        txn_id=new_id("txn"), budget_id=budget_id, principal_id=principal_id,
        tool_name=action.tool_name, args=action.args, proposed_cost=action.cost,
        platform_ref=None, status=TxnStatus.PROPOSED,
    )
    storage.create_transaction(txn)

    proposed = ProposedAction(principal_id=principal_id, tool_name=action.tool_name,
                               args=action.args, cost=action.cost)
    if action.tool_name != "create_order":
        storage.update_transaction_status(txn.txn_id, TxnStatus.REFUSED)
        storage.append_audit(AuditEntry(
            entry_id=new_id("aud"), txn_id=txn.txn_id, actor=principal_id,
            action=f"{action.tool_name}({action.args})", cost=action.cost,
            remaining_after=None, decision=Decision.REFUSE, reason="unknown tool",
            extra={"budget_id": budget_id}, budget_id=budget_id,
        ))
        return Observation(approved_by_guard=False, guard_reason="unknown tool")

    guard_decision = guard.authorize(budget_id, proposed)

    if not guard_decision.approved:
        storage.update_transaction_status(txn.txn_id, TxnStatus.REFUSED)
        storage.append_audit(AuditEntry(
            entry_id=new_id("aud"), txn_id=txn.txn_id, actor=principal_id,
            action=f"{action.tool_name}({action.args})", cost=action.cost,
            remaining_after=None, decision=Decision.REFUSE, reason=guard_decision.reason,
            extra={"budget_id": budget_id}, budget_id=budget_id,
        ))
        return Observation(approved_by_guard=False, guard_reason=guard_decision.reason)

    storage.update_transaction_status(txn.txn_id, TxnStatus.APPROVED)
    if not capture:
        payment_id = storage.create_payment_intent(
            txn_id=txn.txn_id, budget_id=budget_id, spend_token=spend_token,
            sku=str(action.args.get("sku", "")), name=str(action.args.get("name", "")),
            cost=action.cost, payer_delegation_id=guard_decision.payer_delegation_id,
        )
        storage.append_audit(AuditEntry(
            entry_id=new_id("aud"), txn_id=txn.txn_id, actor=principal_id,
            action="hold", cost=action.cost,
            remaining_after=guard_decision.remaining_after, decision=Decision.APPROVE,
            reason=f"{guard_decision.reason}; awaiting checkout",
            extra={"budget_id": budget_id, "payment_id": payment_id,
                   "sku": action.args.get("sku"), "name": action.args.get("name")},
            budget_id=budget_id,
        ))
        return Observation(approved_by_guard=True, guard_reason=guard_decision.reason,
                            gateway_ok=None, gateway_detail="requires_payment",
                            payment_id=payment_id)

    gw_result = gateway.create_order(action.cost, notes={"txn_id": txn.txn_id, **action.args})

    if gw_result.ok:
        storage.update_transaction_status(txn.txn_id, TxnStatus.EXECUTED, platform_ref=gw_result.platform_ref)
        reason = f"{guard_decision.reason}; gateway: {gw_result.detail}"
        remaining_after = guard_decision.remaining_after
        decision = Decision.APPROVE
    else:
        _release_hold(storage, budget_id, action.cost, guard_decision.payer_delegation_id)
        storage.update_transaction_status(txn.txn_id, TxnStatus.FAILED)
        reason = f"{guard_decision.reason}; gateway FAILED: {gw_result.detail}; authorization released"
        remaining_after = storage.get_budget(budget_id).remaining
        decision = Decision.REFUSE

    storage.append_audit(AuditEntry(
        entry_id=new_id("aud"), txn_id=txn.txn_id, actor=principal_id,
        action=f"{action.tool_name}({action.args})", cost=action.cost,
        remaining_after=remaining_after, decision=decision, reason=reason,
        extra={"budget_id": budget_id, "gateway_ok": gw_result.ok}, budget_id=budget_id,
    ))
    return Observation(approved_by_guard=True, guard_reason=guard_decision.reason,
                        gateway_ok=gw_result.ok, gateway_detail=gw_result.detail)


def _rest_gateway(gateway: PaymentGateway):
    real = getattr(gateway, "real", None)
    if real is not None and hasattr(real, "verify_signature"):
        return real
    if hasattr(gateway, "verify_signature") and hasattr(gateway, "checkout_payload"):
        return gateway
    return None


def capture_or_release_payment(*, storage: Storage, gateway: PaymentGateway,
                                payment: dict, card_number: str = "", principal_id: str = "you",
                                razorpay_payment_id: str = "", razorpay_order_id: str = "",
                                razorpay_signature: str = "", cancel: bool = False) -> dict:
    """Capture a hold: Razorpay Checkout (test-mode REST) when keys are set;
    otherwise the offline PAN simulator (4242 capture / 4000…0002 decline)."""
    cost = payment["cost"]
    budget_id = payment["budget_id"]
    txn_id = payment["txn_id"]
    rest = _rest_gateway(gateway)

    def _fail(status: str, detail: str, reason: str) -> dict:
        _release_hold(storage, budget_id, cost, payment.get("payer_delegation_id"))
        storage.update_transaction_status(txn_id, TxnStatus.FAILED)
        storage.update_payment_status(payment["payment_id"], status)
        remaining = storage.get_budget(budget_id).remaining
        storage.append_audit(AuditEntry(
            entry_id=new_id("aud"), txn_id=txn_id, actor=principal_id,
            action="checkout", cost=cost, remaining_after=remaining,
            decision=Decision.REFUSE, reason=reason,
            extra={"budget_id": budget_id, "payment_id": payment["payment_id"]}, budget_id=budget_id,
        ))
        return {"ok": False, "status": status, "detail": detail,
                "remaining": remaining, "remaining_label": format_inr(remaining)}

    if cancel:
        return _fail("cancelled", "Checkout closed; hold released.",
                     "Razorpay Checkout dismissed; authorization released")

    if rest is not None and razorpay_payment_id and razorpay_signature:
        order_id = razorpay_order_id or payment.get("razorpay_order_id") or ""
        if not rest.verify_signature(order_id, razorpay_payment_id, razorpay_signature):
            return _fail("failed", "Razorpay signature mismatch.",
                         "Razorpay checkout signature invalid; authorization released")
        fetched = rest.fetch_payment(razorpay_payment_id)
        if not fetched.ok:
            return _fail("failed", fetched.detail,
                         f"Razorpay payment not captured ({fetched.status}); authorization released")
        storage.update_transaction_status(txn_id, TxnStatus.EXECUTED, platform_ref=razorpay_payment_id)
        storage.update_payment_status(payment["payment_id"], "captured")
        remaining = storage.get_budget(budget_id).remaining
        storage.append_audit(AuditEntry(
            entry_id=new_id("aud"), txn_id=txn_id, actor=principal_id,
            action="checkout", cost=cost, remaining_after=remaining,
            decision=Decision.APPROVE,
            reason=f"Razorpay test-mode captured {razorpay_payment_id} on {order_id}",
            extra={"budget_id": budget_id, "payment_id": payment["payment_id"],
                   "razorpay_payment_id": razorpay_payment_id},
            budget_id=budget_id,
        ))
        return {"ok": True, "status": "captured", "detail": fetched.detail,
                "platform_ref": razorpay_payment_id, "gateway_used": "razorpay_test",
                "remaining": remaining, "remaining_label": format_inr(remaining)}

    if rest is not None:
        order_id = payment.get("razorpay_order_id") or ""
        if order_id and not rest.order_reachable(order_id):
            order_id = ""
        if not order_id:
            created = rest.create_order(
                cost, notes={"txn_id": txn_id, "payment_id": payment["payment_id"],
                             "sku": payment.get("sku", "")},
            )
            if not created.ok or not created.platform_ref:
                return _fail("failed", created.detail,
                             f"Razorpay order create failed: {created.detail}; authorization released")
            order_id = created.platform_ref
            storage.set_payment_razorpay_order(payment["payment_id"], order_id)
        remaining = storage.get_budget(budget_id).remaining
        storage.append_audit(AuditEntry(
            entry_id=new_id("aud"), txn_id=txn_id, actor=principal_id,
            action="checkout_open", cost=cost, remaining_after=remaining,
            decision=Decision.APPROVE,
            reason=f"Razorpay Checkout opened for {payment.get('name') or payment.get('sku') or 'item'}",
            extra={"budget_id": budget_id, "payment_id": payment["payment_id"], "order_id": order_id},
            budget_id=budget_id,
        ))
        return {
            "ok": False,
            "status": "needs_checkout",
            "detail": "Open Razorpay Checkout (test mode) to pay this order.",
            "platform_ref": order_id,
            "gateway_used": "razorpay_test",
            "checkout": rest.checkout_payload(
                order_id=order_id, amount=cost, name=str(payment.get("sku") or ""),
                description=str(payment.get("name") or "BoundedBuy"),
                payment_id=payment["payment_id"],
            ),
            "remaining": remaining,
            "remaining_label": format_inr(remaining),
        }

    digits = "".join(ch for ch in card_number if ch.isdigit())
    declined = digits.startswith("4000000000000002") or digits == "4000000000000002"
    if declined:
        return _fail("declined", "Card declined (test PAN 4000…0002).",
                     "pseudo-acquirer declined card; authorization released")

    gw = gateway.create_order(cost, notes={"txn_id": txn_id, "payment_id": payment["payment_id"]})
    if not gw.ok:
        return _fail("failed", gw.detail, f"gateway FAILED: {gw.detail}; authorization released")

    storage.update_transaction_status(txn_id, TxnStatus.EXECUTED, platform_ref=gw.platform_ref)
    storage.update_payment_status(payment["payment_id"], "captured")
    remaining = storage.get_budget(budget_id).remaining
    storage.append_audit(AuditEntry(
        entry_id=new_id("aud"), txn_id=txn_id, actor=principal_id,
        action="checkout", cost=cost, remaining_after=remaining,
        decision=Decision.APPROVE, reason=f"offline simulator captured; {gw.detail}",
        extra={"budget_id": budget_id, "payment_id": payment["payment_id"]}, budget_id=budget_id,
    ))
    return {"ok": True, "status": "captured", "detail": gw.detail, "platform_ref": gw.platform_ref,
            "gateway_used": "offline",
            "remaining": remaining, "remaining_label": format_inr(remaining)}


def capture_or_release_checkout(*, storage: Storage, gateway: PaymentGateway,
                                 payments: list[dict], card_number: str = "",
                                 principal_id: str = "you",
                                 razorpay_payment_id: str = "", razorpay_order_id: str = "",
                                 razorpay_signature: str = "", cancel: bool = False) -> dict:
    """One Razorpay order (or one offline capture) for the sum of held SKUs."""
    held = [p for p in payments if p.get("status") == "requires_payment"]
    if not held:
        return {"ok": False, "status": "failed", "detail": "No held items to charge.",
                "remaining": 0, "remaining_label": format_inr(0)}
    budget_id = held[0]["budget_id"]
    checkout_id = held[0].get("checkout_id") or ""
    total = sum(int(p["cost"]) for p in held)
    names = ", ".join(str(p.get("name") or p.get("sku") or "") for p in held)[:200]
    rest = _rest_gateway(gateway)

    def _fail_all(status: str, detail: str, reason: str) -> dict:
        for payment in held:
            if payment.get("status") != "requires_payment":
                continue
            _release_hold(storage, budget_id, payment["cost"], payment.get("payer_delegation_id"))
            storage.update_transaction_status(payment["txn_id"], TxnStatus.FAILED)
            storage.update_payment_status(payment["payment_id"], status)
            remaining = storage.get_budget(budget_id).remaining
            storage.append_audit(AuditEntry(
                entry_id=new_id("aud"), txn_id=payment["txn_id"], actor=principal_id,
                action="checkout", cost=payment["cost"], remaining_after=remaining,
                decision=Decision.REFUSE, reason=reason,
                extra={"budget_id": budget_id, "payment_id": payment["payment_id"],
                       "checkout_id": checkout_id},
                budget_id=budget_id,
            ))
            payment["status"] = status
        remaining = storage.get_budget(budget_id).remaining
        return {"ok": False, "status": status, "detail": detail,
                "checkout_id": checkout_id,
                "payment_ids": [p["payment_id"] for p in held],
                "remaining": remaining, "remaining_label": format_inr(remaining)}

    if cancel:
        return _fail_all("cancelled", "Checkout closed; all holds released.",
                         "Basket checkout dismissed; authorizations released")

    if rest is not None and razorpay_payment_id and razorpay_signature:
        order_id = razorpay_order_id or held[0].get("razorpay_order_id") or ""
        if not rest.verify_signature(order_id, razorpay_payment_id, razorpay_signature):
            return _fail_all("failed", "Razorpay signature mismatch.",
                             "Razorpay basket signature invalid; authorizations released")
        fetched = rest.fetch_payment(razorpay_payment_id)
        if not fetched.ok:
            return _fail_all("failed", fetched.detail,
                             f"Razorpay payment not captured ({fetched.status}); authorizations released")
        for payment in held:
            storage.update_transaction_status(
                payment["txn_id"], TxnStatus.EXECUTED, platform_ref=razorpay_payment_id)
            storage.update_payment_status(payment["payment_id"], "captured")
            remaining = storage.get_budget(budget_id).remaining
            storage.append_audit(AuditEntry(
                entry_id=new_id("aud"), txn_id=payment["txn_id"], actor=principal_id,
                action="checkout", cost=payment["cost"], remaining_after=remaining,
                decision=Decision.APPROVE,
                reason=f"Basket Razorpay captured {razorpay_payment_id} (share of {format_inr(total)})",
                extra={"budget_id": budget_id, "payment_id": payment["payment_id"],
                       "checkout_id": checkout_id, "razorpay_payment_id": razorpay_payment_id},
                budget_id=budget_id,
            ))
        remaining = storage.get_budget(budget_id).remaining
        return {
            "ok": True, "status": "captured", "detail": fetched.detail,
            "platform_ref": razorpay_payment_id, "gateway_used": "razorpay_test",
            "checkout_id": checkout_id,
            "payment_ids": [p["payment_id"] for p in held],
            "remaining": remaining, "remaining_label": format_inr(remaining),
        }

    if rest is not None:
        order_id = held[0].get("razorpay_order_id") or ""
        if order_id and not rest.order_reachable(order_id):
            order_id = ""
        if not order_id:
            created = rest.create_order(
                total,
                notes={"checkout_id": checkout_id, "n_items": str(len(held)), "skus": ",".join(
                    str(p.get("sku") or "") for p in held)[:200]},
            )
            if not created.ok or not created.platform_ref:
                return _fail_all("failed", created.detail,
                                 f"Razorpay basket order failed: {created.detail}; authorizations released")
            order_id = created.platform_ref
            for payment in held:
                storage.set_payment_razorpay_order(payment["payment_id"], order_id)
        remaining = storage.get_budget(budget_id).remaining
        storage.append_audit(AuditEntry(
            entry_id=new_id("aud"), txn_id=held[0]["txn_id"], actor=principal_id,
            action="checkout_open", cost=total, remaining_after=remaining,
            decision=Decision.APPROVE,
            reason=f"Razorpay Checkout opened for {len(held)} item(s) · {names}",
            extra={"budget_id": budget_id, "checkout_id": checkout_id,
                   "order_id": order_id, "payment_ids": [p["payment_id"] for p in held]},
            budget_id=budget_id,
        ))
        return {
            "ok": False,
            "status": "needs_checkout",
            "detail": "Open Razorpay Checkout once for the full basket total.",
            "platform_ref": order_id,
            "gateway_used": "razorpay_test",
            "checkout_id": checkout_id,
            "payment_ids": [p["payment_id"] for p in held],
            "checkout": rest.checkout_payload(
                order_id=order_id, amount=total, name="basket",
                description=f"{len(held)} items · {names}",
                payment_id=checkout_id or held[0]["payment_id"],
            ),
            "remaining": remaining,
            "remaining_label": format_inr(remaining),
        }

    digits = "".join(ch for ch in card_number if ch.isdigit())
    declined = digits.startswith("4000000000000002") or digits == "4000000000000002"
    if declined:
        return _fail_all("declined", "Card declined (test PAN 4000…0002).",
                         "pseudo-acquirer declined basket; authorizations released")

    gw = gateway.create_order(total, notes={"checkout_id": checkout_id, "n_items": str(len(held))})
    if not gw.ok:
        return _fail_all("failed", gw.detail, f"gateway FAILED: {gw.detail}; authorizations released")

    for payment in held:
        storage.update_transaction_status(payment["txn_id"], TxnStatus.EXECUTED, platform_ref=gw.platform_ref)
        storage.update_payment_status(payment["payment_id"], "captured")
        remaining = storage.get_budget(budget_id).remaining
        storage.append_audit(AuditEntry(
            entry_id=new_id("aud"), txn_id=payment["txn_id"], actor=principal_id,
            action="checkout", cost=payment["cost"], remaining_after=remaining,
            decision=Decision.APPROVE,
            reason=f"offline basket captured {format_inr(total)}; {gw.detail}",
            extra={"budget_id": budget_id, "payment_id": payment["payment_id"],
                   "checkout_id": checkout_id},
            budget_id=budget_id,
        ))
    remaining = storage.get_budget(budget_id).remaining
    return {
        "ok": True, "status": "captured", "detail": gw.detail, "platform_ref": gw.platform_ref,
        "gateway_used": "offline",
        "checkout_id": checkout_id,
        "payment_ids": [p["payment_id"] for p in held],
        "remaining": remaining, "remaining_label": format_inr(remaining),
    }


def _release_hold(storage: Storage, budget_id: str, cost: int, payer_delegation_id: str | None) -> None:
    if payer_delegation_id:
        storage.try_pooled_credit(budget_id, payer_delegation_id, cost)
    else:
        storage.atomic_increment_budget(budget_id, cost)
