import unittest

from boundedbuy.guard import BudgetGuard, ProposedAction
from boundedbuy.models import Budget, rupees
from boundedbuy.storage import Storage


class SinglePartyGuardTests(unittest.TestCase):
    def setUp(self):
        self.storage = Storage(":memory:")
        self.guard = BudgetGuard(self.storage)

    def tearDown(self):
        self.storage.close()

    def _budget(self, limit_rupees, **kw):
        b = Budget.new_single(rupees(limit_rupees), **kw)
        self.storage.create_budget(b)
        return b

    def test_within_budget_is_approved(self):
        b = self._budget(2000)
        action = ProposedAction("alice", "create_order", {}, rupees(500))
        decision = self.guard.authorize_single(b.budget_id, action)
        self.assertTrue(decision.approved)
        self.assertEqual(decision.remaining_after, rupees(1500))

    def test_exceeding_budget_is_refused(self):
        b = self._budget(500)
        action = ProposedAction("alice", "create_order", {}, rupees(600))
        decision = self.guard.authorize_single(b.budget_id, action)
        self.assertFalse(decision.approved)
        self.assertIn("exceeds remaining budget", decision.reason)

    def test_exact_boundary_is_approved(self):
        """B_t >= 0 invariant: cost == remaining is legal, not a refusal."""
        b = self._budget(500)
        action = ProposedAction("alice", "create_order", {}, rupees(500))
        decision = self.guard.authorize_single(b.budget_id, action)
        self.assertTrue(decision.approved)
        self.assertEqual(decision.remaining_after, 0)

    def test_one_paisa_over_boundary_is_refused(self):
        b = self._budget(500)
        action = ProposedAction("alice", "create_order", {}, rupees(500) + 1)
        decision = self.guard.authorize_single(b.budget_id, action)
        self.assertFalse(decision.approved)

    def test_budget_never_goes_negative_across_sequential_calls(self):
        b = self._budget(1000)
        first = self.guard.authorize_single(b.budget_id, ProposedAction("a", "x", {}, rupees(600)))
        second = self.guard.authorize_single(b.budget_id, ProposedAction("a", "x", {}, rupees(600)))
        third = self.guard.authorize_single(b.budget_id, ProposedAction("a", "x", {}, rupees(300)))
        self.assertTrue(first.approved)
        self.assertFalse(second.approved)  # 600 > 400 remaining
        self.assertTrue(third.approved)     # 300 <= 400 remaining
        final = self.storage.get_budget(b.budget_id)
        self.assertGreaterEqual(final.remaining, 0)
        self.assertEqual(final.remaining, rupees(100))

    def test_risk_threshold_refuses_even_within_budget(self):
        b = self._budget(5000, risk_threshold=0.5)
        guard = BudgetGuard(self.storage, risk_scorer=lambda tool, args, cost: 0.9)
        decision = guard.authorize_single(b.budget_id, ProposedAction("a", "x", {}, rupees(10)))
        self.assertFalse(decision.approved)
        self.assertIn("risk score", decision.reason)

    def test_unknown_budget_is_refused_not_an_exception(self):
        decision = self.guard.authorize_single("bud_doesnotexist", ProposedAction("a", "x", {}, 100))
        self.assertFalse(decision.approved)

    def test_negative_cost_is_refused(self):
        b = self._budget(2000)
        decision = self.guard.authorize_single(b.budget_id, ProposedAction("a", "create_order", {}, -50))
        self.assertFalse(decision.approved)
        self.assertEqual(self.storage.get_budget(b.budget_id).remaining, rupees(2000))

    def test_catalog_mismatch_is_refused(self):
        b = self._budget(2000)
        decision = self.guard.authorize_single(
            b.budget_id, ProposedAction("a", "create_order", {"sku": "KIT-007"}, 1),
        )
        self.assertFalse(decision.approved)

    def test_expired_budget_is_refused(self):
        from boundedbuy.models import now
        b = Budget.new_single(rupees(2000))
        b.expires_at = now() - 10
        self.storage.create_budget(b)
        decision = self.guard.authorize_single(
            b.budget_id, ProposedAction("a", "create_order", {"sku": "KIT-007"}, rupees(199)),
        )
        self.assertFalse(decision.approved)
        self.assertIn("expired", decision.reason)


if __name__ == "__main__":
    unittest.main()
