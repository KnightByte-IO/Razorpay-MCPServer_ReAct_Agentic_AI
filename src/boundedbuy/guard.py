"""The Budget Guard -- the non-LLM gate every proposed action must clear.

This is the implementation of G(a_t) and C(v_1..v_n) from the design
report (Sections 4.3-4.4, Listings 2-3). Nothing here calls a language
model. That is the entire point: an LLM can be *prompted* to respect a
budget, but a prompt is not an enforcement mechanism, and this project's
one non-negotiable safety property -- the agent can never spend past what
it was explicitly granted -- has to live in code an LLM cannot talk its
way around.

Callable(risk_score) -> float in [0, 1] is accepted as an injectable
dependency for the optional risk-adjusted-limit extension (Section 4.5).
The default is a constant zero, which recovers the plain "cost <=
remaining" rule and is the configuration used everywhere in this
codebase's own tests and demo -- the adaptive extension is real and
wired in, but off by default, exactly as the design report recommends
(get the static case fully correct first).
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Callable, Optional

from .models import Delegation, GuardDecision, Money, VotePolicy, now
from .storage import Storage
from .catalog import BY_SKU

RiskScorer = Callable[[str, dict, Money], float]


def zero_risk(tool_name: str, args: dict, cost: Money) -> float:
    return 0.0


@dataclass
class ProposedAction:
    principal_id: str
    tool_name: str
    args: dict
    cost: Money


class BudgetGuard:
    """Section 4.3 / 4.4 in code. Two entry points:

    - authorize_single: single-party budgets (Listing 2)
    - authorize_pool:   delegated, multi-party budgets (Listing 3)

    `guard()` dispatches to the right one based on the budget's owner_type,
    which is what agent.py actually calls -- callers should not need to
    know in advance whether a given budget_id is single-party or pooled.
    """

    def __init__(self, storage: Storage, risk_scorer: RiskScorer = zero_risk,
                 vote_callback: Optional[Callable[[Delegation, ProposedAction], bool]] = None):
        self.storage = storage
        self.risk_scorer = risk_scorer
        # vote_callback lets a caller (e.g. an interactive CLI) resolve a
        # VotePolicy.PROMPT delegation by actually asking. If none is
        # supplied, PROMPT delegations are treated as non-votes -- fail
        # closed (Section 10.2), never fail open.
        self.vote_callback = vote_callback

    def authorize(self, budget_id: str, action: ProposedAction) -> GuardDecision:
        """Dispatches to authorize_single or authorize_pool based on the
        budget's owner_type, so callers (agent.py) don't need to know in
        advance which kind of budget they're spending against."""
        budget = self.storage.get_budget(budget_id)
        if budget is None:
            return GuardDecision(approved=False, reason=f"unknown budget {budget_id}")
        from .models import OwnerType
        if budget.owner_type == OwnerType.POOL:
            return self.authorize_pool(budget_id, action)
        return self.authorize_single(budget_id, action)

    # ------------------------------------------------------ single-party --
    def authorize_single(self, budget_id: str, action: ProposedAction) -> GuardDecision:
        budget = self.storage.get_budget(budget_id)
        if budget is None:
            return GuardDecision(approved=False, reason=f"unknown budget {budget_id}")
        expired = self._expired(budget)
        if expired is not None:
            return expired
        catalog_issue = self._catalog_cost(action)
        if catalog_issue is not None:
            return catalog_issue
        if action.cost <= 0:
            return GuardDecision(approved=False, reason="cost must be a positive amount")

        risk = self.risk_scorer(action.tool_name, action.args, action.cost)
        if action.cost > budget.remaining:
            return GuardDecision(
                approved=False,
                reason=(f"exceeds remaining budget: cost {action.cost} > "
                        f"remaining {budget.remaining}"),
            )
        if risk > budget.risk_threshold:
            return GuardDecision(
                approved=False,
                reason=f"risk score {risk:.2f} exceeds threshold {budget.risk_threshold:.2f}",
            )

        ok = self.storage.atomic_decrement_budget(budget_id, action.cost)
        if not ok:
            # Lost a race to a concurrent request between the read above
            # and the atomic decrement -- this is exactly the case the
            # atomic UPDATE...WHERE exists to catch. Refuse, don't retry
            # silently: a silent retry could reorder two legitimate
            # requests in a way the audit trail wouldn't reflect.
            return GuardDecision(
                approved=False,
                reason="exceeds remaining budget (concurrent request consumed the headroom)",
            )
        remaining_after = self.storage.get_budget(budget_id).remaining
        return GuardDecision(approved=True, reason="within limit", remaining_after=remaining_after)

    # ------------------------------------------------------------ pooled --
    def authorize_pool(self, budget_id: str, action: ProposedAction) -> GuardDecision:
        budget = self.storage.get_budget(budget_id)
        if budget is None:
            return GuardDecision(approved=False, reason=f"unknown pool {budget_id}")
        expired = self._expired(budget)
        if expired is not None:
            return expired
        catalog_issue = self._catalog_cost(action)
        if catalog_issue is not None:
            return catalog_issue
        if action.cost <= 0:
            return GuardDecision(approved=False, reason="cost must be a positive amount")
        if budget.consensus_k is None:
            return GuardDecision(approved=False, reason="budget has no consensus threshold configured")

        delegations = self.storage.delegations_for_pool(budget_id)
        if not delegations:
            return GuardDecision(approved=False, reason="pool has no delegators")

        risk = self.risk_scorer(action.tool_name, action.args, action.cost)
        if risk > budget.risk_threshold:
            return GuardDecision(
                approved=False,
                reason=f"risk score {risk:.2f} exceeds threshold {budget.risk_threshold:.2f}",
            )
        if action.cost > budget.remaining:
            return GuardDecision(approved=False, reason="exceeds pool limit")

        approving: list[Delegation] = []
        for d in delegations:
            if d.vote_policy == VotePolicy.ALWAYS:
                approving.append(d)
            elif d.vote_policy == VotePolicy.PROMPT and self.vote_callback is not None:
                if self.vote_callback(d, action):
                    approving.append(d)
            # VotePolicy.NEVER, or an unresolved PROMPT with no callback,
            # simply doesn't add to approvals -- fail closed by omission.

        k = budget.consensus_k
        approvals = len(approving)
        if approvals < k:
            return GuardDecision(
                approved=False,
                reason=f"only {approvals}/{k} required approvals",
                approvals=approvals, required=k,
            )

        payer = self._select_delegation_with_headroom(approving, action.cost)
        if payer is None:
            return GuardDecision(
                approved=False,
                reason="consensus reached, but no single delegator has sufficient headroom",
                approvals=approvals, required=k,
            )

        ok = self.storage.try_pooled_debit_safe(budget_id, payer.delegation_id, action.cost)
        if not ok:
            return GuardDecision(
                approved=False,
                reason="exceeds pool or delegate limit (concurrent request consumed the headroom)",
                approvals=approvals, required=k,
            )
        remaining_after = self.storage.get_budget(budget_id).remaining
        return GuardDecision(
            approved=True,
            reason=f"consensus reached ({approvals}/{k}); funded by {payer.principal_id}",
            remaining_after=remaining_after, payer_delegation_id=payer.delegation_id,
            approvals=approvals, required=k,
        )

    @staticmethod
    def _expired(budget) -> Optional[GuardDecision]:
        if budget.expires_at is not None and now() >= budget.expires_at:
            return GuardDecision(approved=False, reason="budget has expired")
        return None

    @staticmethod
    def _catalog_cost(action: ProposedAction) -> Optional[GuardDecision]:
        sku = action.args.get("sku") if isinstance(action.args, dict) else None
        if not sku:
            return None
        item = BY_SKU.get(str(sku))
        if item is None:
            return None
        if action.cost != item.price:
            return GuardDecision(
                approved=False,
                reason=f"catalog price mismatch: {sku} costs {item.price}, proposal was {action.cost}",
            )
        return None

    @staticmethod
    def _select_delegation_with_headroom(delegations: list[Delegation], cost: Money) -> Optional[Delegation]:
        """Pick a delegator whose own sub-limit hasn't already been used
        up to fund this action. Simple greedy choice: whoever has the
        most headroom pays, so no single generous delegator's sub-limit
        gets exhausted first by unlucky ordering."""
        candidates = [d for d in delegations if d.headroom >= cost]
        if not candidates:
            return None
        return max(candidates, key=lambda d: d.headroom)
