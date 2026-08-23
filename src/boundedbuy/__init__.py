"""BoundedBuy — a delegated, bounded-spend agentic-commerce agent.

The one sentence version: an AI purchasing agent that can hold real
spending authority, but only ever within a limit that was explicitly and
auditably granted to it, whether by one person or several acting jointly.

Package layout
--------------
models.py     Plain dataclasses for the four core entities (Budget,
              Delegation, Transaction, AuditEntry).
storage.py    SQLite-backed persistence with atomic, race-free budget
              and delegation updates -- the enforcement point for the
              B_t >= 0 invariant that everything else in this package
              relies on.
guard.py      The BudgetGuard: single-party and pooled (k-of-n consensus)
              spend authorization, built directly on storage.py's atomic
              primitives.
catalog.py    A small fixed product catalog used by the demo and the
              scripted policy.
mcp/          Payment-gateway abstraction: a real Razorpay MCP client and
              a deterministic in-memory fake used for offline demo/tests.
llm/          Agent policy abstraction: a real Claude tool-calling policy
              and a deterministic scripted policy used for offline
              demo/tests.
agent.py      The ReAct loop that ties a policy, the guard, a gateway and
              the audit log together into one purchase session.
scenarios.py  A synthetic evaluation scenario suite (happy-path and
              adversarial) with ground-truth approve/refuse labels.
evaluate.py   The evaluation harness: precision/recall, recovery rate,
              decision latency, audit completeness, and a guarded-vs-
              unguarded baseline comparison.
cli.py        A dependency-free command-line interface tying all of the
              above together (`boundedbuy demo|evaluate|audit|init`).

Everything above the `llm/` and `mcp/` real-client modules has zero
third-party dependencies and is fully covered by the test suite in
tests/, using the scripted policy and the fake gateway.
"""

__version__ = "0.1.0"
