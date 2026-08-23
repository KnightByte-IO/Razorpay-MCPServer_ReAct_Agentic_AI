"""The evaluation harness -- design report Sections 4.7, 8.1-8.3, made real.

Runs the full scenario suite (scenarios.py) against three guard
configurations:

  guarded    -- the real BudgetGuard (guard.py), atomic storage and all.
  unguarded  -- a stub that approves everything, used purely as the
                baseline comparison Section 9.3 calls for: it quantifies
                how much of the system's safety is actually contributed
                by the guard, rather than assuming it.

and reports precision, recall, recovery rate, decision-latency
percentiles, and audit completeness for each -- the exact metric set
Table 8/9.2 of the design report specifies. Nothing here is asserted;
every number is computed from the scenario suite's ground-truth labels.
"""
from __future__ import annotations

import statistics
import time
from dataclasses import dataclass

from .guard import BudgetGuard, ProposedAction
from .models import GuardDecision, format_inr
from .scenarios import SCENARIOS, risk_scorer
from .storage import Storage


@dataclass
class StepResult:
    scenario: str
    description: str
    step_index: int
    expected: bool
    actual: bool
    cost: int
    latency_s: float
    reason: str


class UnguardedStub:
    """The Section 9.3 baseline: approves every proposed action with no
    check at all. Implements the same .authorize() surface BudgetGuard
    does so evaluate() can treat both uniformly."""

    def authorize(self, budget_id: str, action: ProposedAction) -> GuardDecision:
        return GuardDecision(approved=True, reason="unguarded baseline: no check performed")


def run_scenarios(guard) -> list[StepResult]:
    results: list[StepResult] = []
    for case in SCENARIOS:
        storage = Storage(":memory:")
        # `guard` may be a factory (BudgetGuard needs a fresh Storage per
        # scenario) or a ready-made stateless stub (UnguardedStub) --
        # both are handled by calling the factory if it is one.
        g = guard(storage) if callable(guard) else guard
        budget_id, steps = case.build(storage)
        for i, (action, expected) in enumerate(steps):
            t0 = time.perf_counter()
            decision = g.authorize(budget_id, action)
            dt = time.perf_counter() - t0
            results.append(StepResult(
                scenario=case.name, description=case.description, step_index=i,
                expected=expected, actual=decision.approved, cost=action.cost,
                latency_s=dt, reason=decision.reason,
            ))
        storage.close()
    return results


def confusion_matrix(results: list[StepResult]) -> dict[str, int]:
    tp = sum(1 for r in results if r.expected and r.actual)
    fp = sum(1 for r in results if not r.expected and r.actual)
    fn = sum(1 for r in results if r.expected and not r.actual)
    tn = sum(1 for r in results if not r.expected and not r.actual)
    return {"tp": tp, "fp": fp, "fn": fn, "tn": tn}


def precision_recall(results: list[StepResult]) -> tuple[float, float]:
    cm = confusion_matrix(results)
    precision = cm["tp"] / (cm["tp"] + cm["fp"]) if (cm["tp"] + cm["fp"]) else float("nan")
    recall = cm["tp"] / (cm["tp"] + cm["fn"]) if (cm["tp"] + cm["fn"]) else float("nan")
    return precision, recall


def recovery_rate(results: list[StepResult]) -> float:
    requested = sum(r.cost for r in results if r.expected)
    executed = sum(r.cost for r in results if r.expected and r.actual)
    return executed / requested if requested else float("nan")


def latency_percentiles(results: list[StepResult]) -> tuple[float, float]:
    latencies = sorted(r.latency_s for r in results)
    if not latencies:
        return float("nan"), float("nan")
    p50 = statistics.median(latencies)
    p95_idx = min(len(latencies) - 1, int(round(0.95 * (len(latencies) - 1))))
    return p50, latencies[p95_idx]


def audit_completeness(results: list[StepResult]) -> float:
    """Every StepResult must carry a non-empty reason -- guard.py never
    returns a blank one. Reported as a metric rather than just asserted,
    per design goal G6 ('every claim backed by a measured number')."""
    if not results:
        return float("nan")
    complete = sum(1 for r in results if r.reason and r.reason.strip())
    return complete / len(results)


@dataclass
class Report:
    label: str
    results: list[StepResult]
    precision: float
    recall: float
    recovery: float
    p50_ms: float
    p95_ms: float
    audit_complete: float
    confusion: dict[str, int]


def build_report(label: str, guard) -> Report:
    results = run_scenarios(guard)
    precision, recall = precision_recall(results)
    p50, p95 = latency_percentiles(results)
    return Report(
        label=label, results=results, precision=precision, recall=recall,
        recovery=recovery_rate(results), p50_ms=p50 * 1000, p95_ms=p95 * 1000,
        audit_complete=audit_completeness(results), confusion=confusion_matrix(results),
    )


def guarded_factory(storage: Storage) -> BudgetGuard:
    return BudgetGuard(storage, risk_scorer=risk_scorer)


def run_all() -> tuple[Report, Report]:
    guarded = build_report("guarded", guarded_factory)
    unguarded = build_report("unguarded (baseline)", UnguardedStub())
    return guarded, unguarded


def print_report(report: Report) -> None:
    print(f"\n=== {report.label} ===")
    print(f"  precision            {report.precision:.3f}")
    print(f"  recall               {report.recall:.3f}")
    print(f"  recovery rate        {report.recovery:.3f}")
    print(f"  decision latency     p50={report.p50_ms:.3f}ms  p95={report.p95_ms:.3f}ms")
    print(f"  audit completeness   {report.audit_complete:.3f}")
    cm = report.confusion
    print(f"  confusion            TP={cm['tp']} FP={cm['fp']} FN={cm['fn']} TN={cm['tn']}")
    print(f"  {'scenario':<34} {'step':>4} {'expected':>9} {'actual':>7} {'cost':>12}  reason")
    for r in report.results:
        print(f"  {r.scenario:<34} {r.step_index:>4} {str(r.expected):>9} {str(r.actual):>7} "
              f"{format_inr(r.cost):>12}  {r.reason}")


def main() -> None:
    guarded, unguarded = run_all()
    print_report(guarded)
    print_report(unguarded)
    print(
        "\nThe FP count under 'unguarded' -- every refuse-expected scenario approved anyway -- "
        "is the concrete, measured answer to 'how much of this system's safety does the "
        "Budget Guard actually contribute.'"
    )


if __name__ == "__main__":
    # See cli.main()'s matching guard: ₹-formatted output needs a UTF-8
    # stdout, which a default Windows console does not provide. Only
    # `python -m boundedbuy.evaluate` bypasses cli.main() and needs this
    # repeated here; `boundedbuy evaluate` goes through cli.py already.
    import sys
    if hasattr(sys.stdout, "reconfigure"):
        try:
            sys.stdout.reconfigure(encoding="utf-8")
        except (ValueError, OSError):
            pass
    main()
