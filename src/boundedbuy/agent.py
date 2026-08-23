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
from .models import AuditEntry, Decision, Transaction, TxnStatus, new_id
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
                     guard: BudgetGuard, gateway: PaymentGateway, storage: Storage) -> Observation:
    txn = Transaction(
        txn_id=new_id("txn"), budget_id=budget_id, principal_id=principal_id,
        tool_name=action.tool_name, args=action.args, proposed_cost=action.cost,
        platform_ref=None, status=TxnStatus.PROPOSED,
    )
    storage.create_transaction(txn)

    proposed = ProposedAction(principal_id=principal_id, tool_name=action.tool_name,
                               args=action.args, cost=action.cost)
    guard_decision = guard.authorize(budget_id, proposed)

    if not guard_decision.approved:
        storage.update_transaction_status(txn.txn_id, TxnStatus.REFUSED)
        storage.append_audit(AuditEntry(
            entry_id=new_id("aud"), txn_id=txn.txn_id, actor=principal_id,
            action=f"{action.tool_name}({action.args})", cost=action.cost,
            remaining_after=None, decision=Decision.REFUSE, reason=guard_decision.reason,
            extra={"budget_id": budget_id},
        ))
        return Observation(approved_by_guard=False, guard_reason=guard_decision.reason)

    storage.update_transaction_status(txn.txn_id, TxnStatus.APPROVED)
    gw_result = gateway.create_order(action.cost, notes={"txn_id": txn.txn_id, **action.args})

    if gw_result.ok:
        storage.update_transaction_status(txn.txn_id, TxnStatus.EXECUTED, platform_ref=gw_result.platform_ref)
        reason = f"{guard_decision.reason}; gateway: {gw_result.detail}"
    else:
        # Guard approved it -- the *money authorization* was legitimate --
        # but the external gateway itself failed (e.g. a simulated card
        # decline). This is a different failure mode from a guard refusal
        # and is logged as such: the audit trail should never conflate
        # "we said no" with "the bank said no."
        storage.update_transaction_status(txn.txn_id, TxnStatus.FAILED)
        reason = f"{guard_decision.reason}; gateway FAILED: {gw_result.detail}"

    storage.append_audit(AuditEntry(
        entry_id=new_id("aud"), txn_id=txn.txn_id, actor=principal_id,
        action=f"{action.tool_name}({action.args})", cost=action.cost,
        remaining_after=guard_decision.remaining_after, decision=Decision.APPROVE, reason=reason,
        extra={"budget_id": budget_id, "gateway_ok": gw_result.ok},
    ))
    return Observation(approved_by_guard=True, guard_reason=guard_decision.reason,
                        gateway_ok=gw_result.ok, gateway_detail=gw_result.detail)
