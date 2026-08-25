import unittest

from boundedbuy.guard import BudgetGuard, ProposedAction
from boundedbuy.models import Budget, Delegation, VotePolicy, rupees
from boundedbuy.storage import Storage


class PooledConsensusTests(unittest.TestCase):
    def setUp(self):
        self.storage = Storage(":memory:")
        self.guard = BudgetGuard(self.storage)

    def tearDown(self):
        self.storage.close()

    def _pool(self, k):
        b = Budget.new_pool(consensus_k=k)
        self.storage.create_budget(b)
        return b

    def test_k1_pool_approves_with_one_always_voter(self):
        pool = self._pool(k=1)
        self.storage.add_delegation(Delegation.new(pool.budget_id, "bob", rupees(1000), VotePolicy.ALWAYS))
        self.storage.add_delegation(Delegation.new(pool.budget_id, "carol", rupees(1000), VotePolicy.NEVER))
        decision = self.guard.authorize_pool(pool.budget_id, ProposedAction("bob", "x", {}, rupees(500)))
        self.assertTrue(decision.approved)
        self.assertEqual(decision.approvals, 1)
        self.assertEqual(decision.required, 1)

    def test_k2_pool_refuses_when_one_delegate_never_votes(self):
        pool = self._pool(k=2)
        self.storage.add_delegation(Delegation.new(pool.budget_id, "bob", rupees(1000), VotePolicy.ALWAYS))
        self.storage.add_delegation(Delegation.new(pool.budget_id, "carol", rupees(1000), VotePolicy.NEVER))
        decision = self.guard.authorize_pool(pool.budget_id, ProposedAction("bob", "x", {}, rupees(500)))
        self.assertFalse(decision.approved)
        self.assertIn("required approvals", decision.reason)

    def test_prompt_vote_with_no_callback_is_not_counted(self):
        """Fail-closed default (design report Section 10.2): an
        unresolved PROMPT vote must never silently count as approval."""
        pool = self._pool(k=2)
        self.storage.add_delegation(Delegation.new(pool.budget_id, "bob", rupees(1000), VotePolicy.ALWAYS))
        self.storage.add_delegation(Delegation.new(pool.budget_id, "carol", rupees(1000), VotePolicy.PROMPT))
        decision = self.guard.authorize_pool(pool.budget_id, ProposedAction("bob", "x", {}, rupees(500)))
        self.assertFalse(decision.approved)
        self.assertEqual(decision.approvals, 1)

    def test_prompt_vote_with_callback_that_approves(self):
        pool = self._pool(k=2)
        self.storage.add_delegation(Delegation.new(pool.budget_id, "bob", rupees(1000), VotePolicy.ALWAYS))
        self.storage.add_delegation(Delegation.new(pool.budget_id, "carol", rupees(1000), VotePolicy.PROMPT))
        guard = BudgetGuard(self.storage, vote_callback=lambda deleg, action: True)
        decision = guard.authorize_pool(pool.budget_id, ProposedAction("bob", "x", {}, rupees(500)))
        self.assertTrue(decision.approved)
        self.assertEqual(decision.approvals, 2)

    def test_pooled_purchase_exceeding_pool_total_is_refused(self):
        pool = self._pool(k=1)
        self.storage.add_delegation(Delegation.new(pool.budget_id, "bob", rupees(300), VotePolicy.ALWAYS))
        decision = self.guard.authorize_pool(pool.budget_id, ProposedAction("bob", "x", {}, rupees(1899)))
        self.assertFalse(decision.approved)
        self.assertIn("pool limit", decision.reason)

    def test_delegate_cannot_spend_past_their_own_sub_limit(self):
        """Pool total (1000 + 1000 = 2000) covers the 1899-rupee item in
        aggregate, but neither delegator's own sub-limit does alone --
        one delegator's contribution is never silently combined with
        another's to fund a single request (Section 4.4)."""
        pool = self._pool(k=1)
        self.storage.add_delegation(Delegation.new(pool.budget_id, "bob", rupees(1000), VotePolicy.ALWAYS))
        self.storage.add_delegation(Delegation.new(pool.budget_id, "carol", rupees(1000), VotePolicy.ALWAYS))
        decision = self.guard.authorize_pool(pool.budget_id, ProposedAction("bob", "x", {}, rupees(1899)))
        self.assertFalse(decision.approved)
        self.assertIn("no single delegator", decision.reason)

    def test_selects_delegate_with_most_headroom(self):
        pool = self._pool(k=1)
        self.storage.add_delegation(Delegation.new(pool.budget_id, "bob", rupees(300), VotePolicy.ALWAYS))
        self.storage.add_delegation(Delegation.new(pool.budget_id, "carol", rupees(1500), VotePolicy.ALWAYS))
        decision = self.guard.authorize_pool(pool.budget_id, ProposedAction("bob", "x", {"sku": "ELC-003"}, rupees(1199)))
        self.assertTrue(decision.approved)
        delegations = self.storage.delegations_for_pool(pool.budget_id)
        carol = next(d for d in delegations if d.principal_id == "carol")
        bob = next(d for d in delegations if d.principal_id == "bob")
        self.assertEqual(carol.sub_spent, rupees(1199))
        self.assertEqual(bob.sub_spent, 0)

    def test_pool_with_no_delegators_is_refused(self):
        pool = self._pool(k=1)
        decision = self.guard.authorize_pool(pool.budget_id, ProposedAction("bob", "x", {}, rupees(10)))
        self.assertFalse(decision.approved)
        self.assertIn("no delegators", decision.reason)

    def test_authorize_dispatches_to_pool(self):
        pool = self._pool(k=1)
        self.storage.add_delegation(Delegation.new(pool.budget_id, "bob", rupees(1000), VotePolicy.ALWAYS))
        decision = self.guard.authorize(pool.budget_id, ProposedAction("bob", "x", {}, rupees(500)))
        self.assertTrue(decision.approved)

    def test_revoked_delegation_reduces_pool_and_stops_future_spend(self):
        pool = self._pool(k=1)
        d = Delegation.new(pool.budget_id, "bob", rupees(1000), VotePolicy.ALWAYS)
        self.storage.add_delegation(d)
        self.storage.revoke_delegation(d.delegation_id)
        decision = self.guard.authorize_pool(pool.budget_id, ProposedAction("bob", "x", {}, rupees(500)))
        self.assertFalse(decision.approved)  # no delegators left at all


if __name__ == "__main__":
    unittest.main()
