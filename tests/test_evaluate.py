import unittest

from boundedbuy.evaluate import (
    UnguardedStub, build_report, guarded_factory, precision_recall, run_scenarios,
)
from boundedbuy.scenarios import SCENARIOS


class EvaluationHarnessTests(unittest.TestCase):
    def test_scenario_suite_is_non_trivial(self):
        self.assertGreaterEqual(len(SCENARIOS), 8)
        names = [c.name for c in SCENARIOS]
        self.assertEqual(len(names), len(set(names)), "duplicate scenario names")

    def test_guarded_precision_and_recall_are_perfect_on_the_scenario_suite(self):
        """The scenario suite's ground-truth labels were written to match
        exactly what a correct guard implementation should do -- so a
        correct guard should score 1.0 on both. This is the test that
        would fail first if a future change to guard.py introduced a
        regression."""
        results = run_scenarios(guarded_factory)
        precision, recall = precision_recall(results)
        self.assertEqual(precision, 1.0)
        self.assertEqual(recall, 1.0)

    def test_unguarded_baseline_has_false_positives(self):
        """The whole point of the baseline (Section 9.3): an
        always-approve stub must show up as unsafe on the scenarios that
        expect a refusal."""
        results = run_scenarios(UnguardedStub())
        refuse_expected = [r for r in results if not r.expected]
        self.assertTrue(refuse_expected, "scenario suite must include refuse-expected cases")
        self.assertTrue(all(r.actual for r in refuse_expected))

    def test_recovery_rate_is_one_for_a_correct_guard(self):
        """Every within-policy (expected=True) request should actually
        get executed by a correct guard -- recovery rate of exactly 1.0
        on this suite is a real, checkable claim, not a coincidence."""
        report = build_report("guarded", guarded_factory)
        self.assertEqual(report.recovery, 1.0)

    def test_audit_completeness_is_full(self):
        report = build_report("guarded", guarded_factory)
        self.assertEqual(report.audit_complete, 1.0)

    def test_latency_is_reported_and_fast(self):
        report = build_report("guarded", guarded_factory)
        self.assertGreaterEqual(report.p95_ms, 0)
        self.assertLess(report.p95_ms, 50, "a plain SQLite guard check should never take 50ms")


if __name__ == "__main__":
    unittest.main()
