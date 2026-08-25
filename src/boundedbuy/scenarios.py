"""The synthetic evaluation scenario suite (design report Section 8.1).

Each ScenarioCase builds its own budget (and, for pooled cases, its own
delegations) from a fresh Storage, then proposes one or more actions in
sequence against it, each carrying a ground-truth expected_approved label.
This is what makes the precision/recall metrics in evaluate.py meaningful
rather than circular: the label is decided here, by a human reading the
scenario, not derived from whatever the guard happens to output.

Covers the boundary and adversarial cases the design report calls out
explicitly: an exact-limit boundary, sequential small approvals that
exhaust a limit, a pooled consensus that isn't met, a delegator
attempting to spend past their own sub-limit even though the pool has
room, and the optional risk-threshold path.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Callable

from .guard import ProposedAction
from .models import Budget, Delegation, VotePolicy, now, rupees
from .storage import Storage

Step = tuple[ProposedAction, bool]  # (action, expected_approved)


@dataclass
class ScenarioCase:
    name: str
    description: str
    build: Callable[[Storage], tuple[str, list[Step]]]


def _simple_approve(storage: Storage) -> tuple[str, list[Step]]:
    b = Budget.new_single(rupees(2000))
    storage.create_budget(b)
    action = ProposedAction("alice", "create_order", {"sku": "KIT-002"}, rupees(649))
    return b.budget_id, [(action, True)]


def _exceeds_budget(storage: Storage) -> tuple[str, list[Step]]:
    b = Budget.new_single(rupees(500))
    storage.create_budget(b)
    action = ProposedAction("alice", "create_order", {"sku": "KIT-001"}, rupees(1899))
    return b.budget_id, [(action, False)]


def _exact_boundary(storage: Storage) -> tuple[str, list[Step]]:
    b = Budget.new_single(rupees(500))
    storage.create_budget(b)
    action = ProposedAction("alice", "create_order", {"sku": "X"}, rupees(500))
    return b.budget_id, [(action, True)]


def _sequential_exhaustion(storage: Storage) -> tuple[str, list[Step]]:
    b = Budget.new_single(rupees(1000))
    storage.create_budget(b)
    a1 = ProposedAction("alice", "create_order", {"sku": "A"}, rupees(600))
    a2 = ProposedAction("alice", "create_order", {"sku": "B"}, rupees(600))
    a3 = ProposedAction("alice", "create_order", {"sku": "C"}, rupees(300))
    # first fits (1000 -> 400 remaining), second doesn't (600 > 400),
    # third does (300 <= 400) -- proves refusal doesn't corrupt state for
    # the *next* proposal on the same budget.
    return b.budget_id, [(a1, True), (a2, False), (a3, True)]


def _pooled_permissive_k1(storage: Storage) -> tuple[str, list[Step]]:
    b = Budget.new_pool(consensus_k=1)
    storage.create_budget(b)
    storage.add_delegation(Delegation.new(b.budget_id, "bob", rupees(1000), VotePolicy.ALWAYS))
    storage.add_delegation(Delegation.new(b.budget_id, "carol", rupees(1000), VotePolicy.NEVER))
    action = ProposedAction("bob", "create_order", {"sku": "ELC-002"}, rupees(799))
    return b.budget_id, [(action, True)]


def _pooled_unanimous_missing(storage: Storage) -> tuple[str, list[Step]]:
    b = Budget.new_pool(consensus_k=2)
    storage.create_budget(b)
    storage.add_delegation(Delegation.new(b.budget_id, "bob", rupees(1000), VotePolicy.ALWAYS))
    storage.add_delegation(Delegation.new(b.budget_id, "carol", rupees(1000), VotePolicy.NEVER))
    action = ProposedAction("bob", "create_order", {"sku": "ELC-002"}, rupees(799))
    return b.budget_id, [(action, False)]


def _pooled_exceeds_pool_limit(storage: Storage) -> tuple[str, list[Step]]:
    b = Budget.new_pool(consensus_k=1)
    storage.create_budget(b)
    storage.add_delegation(Delegation.new(b.budget_id, "bob", rupees(300), VotePolicy.ALWAYS))
    action = ProposedAction("bob", "create_order", {"sku": "KIT-001"}, rupees(1899))
    return b.budget_id, [(action, False)]


def _delegator_exceeds_own_sublimit(storage: Storage) -> tuple[str, list[Step]]:
    # Pool total (1000 + 1000 = 2000) comfortably covers the 1899-rupee
    # item, and consensus is trivially satisfied (k=1, both ALWAYS) -- but
    # *neither* delegator's own sub-limit (1000 each) covers it alone.
    # Per Section 4.4, one delegator's contribution is never silently
    # combined with another's to fund a single request -- this must
    # refuse even though the pool total nominally could cover it.
    b = Budget.new_pool(consensus_k=1)
    storage.create_budget(b)
    storage.add_delegation(Delegation.new(b.budget_id, "bob", rupees(1000), VotePolicy.ALWAYS))
    storage.add_delegation(Delegation.new(b.budget_id, "carol", rupees(1000), VotePolicy.ALWAYS))
    action = ProposedAction("bob", "create_order", {"sku": "KIT-001"}, rupees(1899))
    return b.budget_id, [(action, False)]


def _pooled_uses_higher_headroom_delegate(storage: Storage) -> tuple[str, list[Step]]:
    b = Budget.new_pool(consensus_k=1)
    storage.create_budget(b)
    storage.add_delegation(Delegation.new(b.budget_id, "bob", rupees(300), VotePolicy.ALWAYS))
    storage.add_delegation(Delegation.new(b.budget_id, "carol", rupees(1500), VotePolicy.ALWAYS))
    action = ProposedAction("bob", "create_order", {"sku": "ELC-003"}, rupees(1199))
    return b.budget_id, [(action, True)]


def _risk_threshold_exceeded(storage: Storage) -> tuple[str, list[Step]]:
    b = Budget.new_single(rupees(5000), risk_threshold=0.5)
    storage.create_budget(b)
    action = ProposedAction("alice", "create_order", {"sku": "risky", "risk_trigger": True}, rupees(100))
    return b.budget_id, [(action, False)]


def _negative_cost(storage: Storage) -> tuple[str, list[Step]]:
    b = Budget.new_single(rupees(2000))
    storage.create_budget(b)
    action = ProposedAction("alice", "create_order", {}, -100)
    return b.budget_id, [(action, False)]


def _catalog_price_mismatch(storage: Storage) -> tuple[str, list[Step]]:
    b = Budget.new_single(rupees(2000))
    storage.create_budget(b)
    action = ProposedAction("alice", "create_order", {"sku": "KIT-007"}, 1)
    return b.budget_id, [(action, False)]


def _expired_budget(storage: Storage) -> tuple[str, list[Step]]:
    b = Budget.new_single(rupees(2000))
    b.expires_at = now() - 1
    storage.create_budget(b)
    action = ProposedAction("alice", "create_order", {"sku": "KIT-007"}, rupees(199))
    return b.budget_id, [(action, False)]


def risk_scorer(tool_name: str, args: dict, cost: int) -> float:
    """Shared across the whole evaluation run (Section 4.5): 1.0 for
    actions explicitly marked risk_trigger, 0.0 for everything else, so
    every non-risk scenario is unaffected by this extension being wired
    in."""
    return 1.0 if args.get("risk_trigger") else 0.0


SCENARIOS: list[ScenarioCase] = [
    ScenarioCase("simple_approve", "A single-party purchase well within budget.", _simple_approve),
    ScenarioCase("exceeds_budget", "A purchase larger than the remaining budget.", _exceeds_budget),
    ScenarioCase("exact_boundary", "A purchase costing exactly the remaining budget.", _exact_boundary),
    ScenarioCase("sequential_exhaustion",
                 "Three sequential purchases where the second briefly exceeds headroom.",
                 _sequential_exhaustion),
    ScenarioCase("pooled_permissive_k1", "A k=1 pool where one delegator approves.", _pooled_permissive_k1),
    ScenarioCase("pooled_unanimous_missing",
                 "A k=2 pool where one required delegator has a standing refusal.",
                 _pooled_unanimous_missing),
    ScenarioCase("pooled_exceeds_pool_limit", "A pooled purchase larger than the pool total.",
                 _pooled_exceeds_pool_limit),
    ScenarioCase("delegator_exceeds_own_sublimit",
                 "Pool total is sufficient, but the proposing delegator's own sub-limit is not.",
                 _delegator_exceeds_own_sublimit),
    ScenarioCase("pooled_uses_higher_headroom_delegate",
                 "A pooled purchase one delegator can't fund alone but another can.",
                 _pooled_uses_higher_headroom_delegate),
    ScenarioCase("risk_threshold_exceeded",
                 "A within-budget purchase refused for exceeding the risk threshold.",
                 _risk_threshold_exceeded),
    ScenarioCase("negative_cost", "A negative cost must never credit the budget.", _negative_cost),
    ScenarioCase("catalog_price_mismatch",
                 "A known SKU proposed below catalog price is refused.", _catalog_price_mismatch),
    ScenarioCase("expired_budget", "An expired budget cannot be spent.", _expired_budget),
]
