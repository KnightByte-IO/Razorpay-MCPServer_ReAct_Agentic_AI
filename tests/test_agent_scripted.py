import unittest

from boundedbuy.agent import run_session
from boundedbuy.guard import BudgetGuard
from boundedbuy.llm.scripted import ScriptedPolicy
from boundedbuy.mcp.fake import FakeRazorpayMCP
from boundedbuy.models import Budget, Delegation, VotePolicy, rupees
from boundedbuy.storage import Storage


class FullLoopTests(unittest.TestCase):
    """End-to-end tests through the real ReAct loop (agent.py), not just
    the guard in isolation -- proves the wiring between policy, guard,
    gateway, and audit log is correct, not only each piece alone."""

    def setUp(self):
        self.storage = Storage(":memory:")
        self.gateway = FakeRazorpayMCP()
        self.policy = ScriptedPolicy()

    def tearDown(self):
        self.storage.close()

    def test_happy_path_spends_within_budget_and_stops(self):
        budget = Budget.new_single(rupees(1000))
        self.storage.create_budget(budget)
        guard = BudgetGuard(self.storage)
        result = run_session(
            goal="restock kitchen supplies", principal_id="alice", budget_id=budget.budget_id,
            policy=self.policy, guard=guard, gateway=self.gateway, storage=self.storage,
        )
        self.assertGreaterEqual(result.remaining, 0)
        final = self.storage.get_budget(budget.budget_id)
        self.assertEqual(final.remaining, result.remaining)
        self.assertLessEqual(rupees(1000) - result.remaining, rupees(1000))

    def test_forced_over_limit_action_is_refused_and_loop_terminates_cleanly(self):
        budget = Budget.new_single(rupees(50))
        self.storage.create_budget(budget)
        guard = BudgetGuard(self.storage)
        result = run_session(
            goal="force_sku:KIT-001 an expensive item", principal_id="dave", budget_id=budget.budget_id,
            policy=self.policy, guard=guard, gateway=self.gateway, storage=self.storage, max_steps=3,
        )
        self.assertEqual(result.remaining, rupees(50))  # untouched -- refusal never decremented it
        refused_steps = [s for s in result.history if s.observation and not s.observation.approved_by_guard]
        self.assertTrue(len(refused_steps) >= 1)

    def test_gateway_failure_is_distinguished_from_guard_refusal(self):
        budget = Budget.new_single(rupees(5000))
        self.storage.create_budget(budget)
        guard = BudgetGuard(self.storage)
        always_fail_gateway = FakeRazorpayMCP(random_failure_rate=1.0)
        result = run_session(
            goal="restock kitchen supplies", principal_id="alice", budget_id=budget.budget_id,
            policy=self.policy, guard=guard, gateway=always_fail_gateway, storage=self.storage,
            max_steps=2,
        )
        approved_but_failed = [
            s for s in result.history
            if s.observation and s.observation.approved_by_guard and s.observation.gateway_ok is False
        ]
        self.assertTrue(len(approved_but_failed) >= 1)
        final = self.storage.get_budget(budget.budget_id)
        self.assertEqual(final.remaining, rupees(5000))

    def test_pooled_session_spends_from_the_pool(self):
        pool = Budget.new_pool(consensus_k=1)
        self.storage.create_budget(pool)
        self.storage.add_delegation(Delegation.new(pool.budget_id, "bob", rupees(1500), VotePolicy.ALWAYS))
        guard = BudgetGuard(self.storage)
        result = run_session(
            goal="office stationery restock", principal_id="bob", budget_id=pool.budget_id,
            policy=self.policy, guard=guard, gateway=self.gateway, storage=self.storage,
        )
        final = self.storage.get_budget(pool.budget_id)
        self.assertEqual(final.remaining, result.remaining)
        self.assertLess(final.remaining, rupees(1500))  # something was actually bought

    def test_max_steps_is_a_well_defined_stop_not_a_crash(self):
        budget = Budget.new_single(rupees(100000))
        self.storage.create_budget(budget)
        guard = BudgetGuard(self.storage)
        result = run_session(
            goal="office stationery restock", principal_id="alice", budget_id=budget.budget_id,
            policy=ScriptedPolicy(max_items=100), guard=guard, gateway=self.gateway,
            storage=self.storage, max_steps=2,
        )
        self.assertEqual(result.steps, 2)

    def test_after_an_approved_item_the_policy_proposes_a_complement_upsell(self):
        from boundedbuy.llm.base import AgentState, HistoryStep, Observation, Action
        from boundedbuy.catalog import BY_SKU

        towels = BY_SKU["KIT-007"]
        state = AgentState(
            goal="restock kitchen supplies",
            principal_id="alice",
            budget_id="bud_x",
            remaining=rupees(2000) - towels.price,
            history=[
                HistoryStep(
                    thought="buy towels",
                    action=Action("create_order", {"sku": towels.sku, "name": towels.name}, towels.price, "t"),
                    observation=Observation(approved_by_guard=True, guard_reason="ok", gateway_ok=True),
                )
            ],
        )
        out = ScriptedPolicy().decide(state)
        self.assertIsInstance(out, Action)
        self.assertEqual(out.args["sku"], "KIT-002")
        self.assertIn("upsell", out.thought)


if __name__ == "__main__":
    unittest.main()
