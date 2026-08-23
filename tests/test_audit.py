import unittest

from boundedbuy.agent import run_session
from boundedbuy.guard import BudgetGuard
from boundedbuy.llm.scripted import ScriptedPolicy
from boundedbuy.mcp.fake import FakeRazorpayMCP
from boundedbuy.models import Budget, rupees
from boundedbuy.storage import Storage


class AuditTrailTests(unittest.TestCase):
    """Design goal G3: the audit trail must be sufficient, on its own, to
    reconstruct what happened and why -- without re-running the agent."""

    def setUp(self):
        self.storage = Storage(":memory:")
        self.gateway = FakeRazorpayMCP()
        self.policy = ScriptedPolicy()
        self.budget = Budget.new_single(rupees(1500))
        self.storage.create_budget(self.budget)
        self.guard = BudgetGuard(self.storage)

    def tearDown(self):
        self.storage.close()

    def test_every_step_produces_an_audit_entry(self):
        result = run_session(
            goal="restock kitchen supplies", principal_id="alice", budget_id=self.budget.budget_id,
            policy=self.policy, guard=self.guard, gateway=self.gateway, storage=self.storage,
        )
        entries = self.storage.audit_trail(self.budget.budget_id)
        self.assertEqual(len(entries), len(result.history))
        self.assertGreater(len(entries), 0)

    def test_every_audit_entry_has_a_non_empty_reason(self):
        run_session(
            goal="restock kitchen supplies", principal_id="alice", budget_id=self.budget.budget_id,
            policy=self.policy, guard=self.guard, gateway=self.gateway, storage=self.storage,
        )
        entries = self.storage.audit_trail(self.budget.budget_id)
        for e in entries:
            self.assertTrue(e.reason and e.reason.strip(), f"blank reason on entry {e.entry_id}")

    def test_audit_entries_are_chronologically_ordered(self):
        run_session(
            goal="restock kitchen supplies", principal_id="alice", budget_id=self.budget.budget_id,
            policy=self.policy, guard=self.guard, gateway=self.gateway, storage=self.storage,
        )
        entries = self.storage.audit_trail(self.budget.budget_id)
        timestamps = [e.timestamp for e in entries]
        self.assertEqual(timestamps, sorted(timestamps))

    def test_refusal_is_logged_with_specific_reason_not_generic(self):
        tiny = Budget.new_single(rupees(10))
        self.storage.create_budget(tiny)
        guard = BudgetGuard(self.storage)
        run_session(
            goal="force_sku:KIT-001 buy it anyway", principal_id="dave", budget_id=tiny.budget_id,
            policy=self.policy, guard=guard, gateway=self.gateway, storage=self.storage, max_steps=1,
        )
        entries = self.storage.audit_trail(tiny.budget_id)
        self.assertEqual(len(entries), 1)
        self.assertEqual(entries[0].decision.value, "refuse")
        self.assertIn("exceeds remaining budget", entries[0].reason)

    def test_audit_log_reconstruction_matches_final_remaining_budget(self):
        result = run_session(
            goal="restock kitchen supplies", principal_id="alice", budget_id=self.budget.budget_id,
            policy=self.policy, guard=self.guard, gateway=self.gateway, storage=self.storage,
        )
        entries = self.storage.audit_trail(self.budget.budget_id)
        approvals = [e for e in entries if e.decision.value == "approve"]
        if approvals:
            last_known_remaining = approvals[-1].remaining_after
            self.assertEqual(last_known_remaining, result.remaining)


if __name__ == "__main__":
    unittest.main()
