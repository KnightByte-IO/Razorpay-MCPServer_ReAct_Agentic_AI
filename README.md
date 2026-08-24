# BoundedBuy

**An AI purchasing agent that can hold real spending authority — but only ever within a limit that was explicitly and auditably granted to it, whether by one person or several acting jointly.**

BoundedBuy is a small, fully working prototype of *bounded, delegated agentic commerce*: an autonomous agent reasons about what to buy, but a non-LLM **Budget Guard** gates every money-moving action before it reaches a payment gateway, and every decision — approved or refused — is written to an append-only **audit trail** sufficient to reconstruct exactly what happened and why, without re-running the agent.

The design mirrors two mechanisms already emerging in production UPI payment infrastructure: consent-based, pre-authorized spending limits, and delegated/shared authorization across multiple parties (a household or team pooling a budget with a k-of-n approval rule).

```
$ boundedbuy demo
BoundedBuy demo -- single-party session
==============================================================================
Budget bud_1772ba30a6cd4953: ₹2,000.00 authorized to 'alice'

  step 1
    thought:     ₹2,000.00 remaining; Kitchen towel pack (6) (₹199.00) fits -- propose it.
    action:      create_order({'sku': 'KIT-007', 'name': 'Kitchen towel pack (6)'}) cost=₹199.00
    guard:       APPROVED -- within limit
    gateway:     ok -- order order_34ed1c... captured as pay_395b0d...
  ...
  step 6
    thought:     ₹1,825.00 remaining; Whiteboard (2x3 ft) (₹1,299.00) fits -- propose it.
    action:      create_order({'sku': 'STA-005', 'name': 'Whiteboard (2x3 ft)'}) cost=₹1,299.00
    guard:       REFUSED -- consensus reached, but no single delegator has sufficient headroom
```

Full transcripts of all three demo sessions (single-party, pooled/delegated, and an adversarial forced-refusal) are in [`docs/sample_output.txt`](docs/sample_output.txt).

## Why this exists

Most "AI shopping agent" demos have no answer to the question that actually matters: *what stops it from spending more than it should?* Prompting an LLM to "stay within budget" is not an enforcement mechanism — it's a suggestion the model can hallucinate its way past. BoundedBuy's answer is architectural, not promptual: the budget invariant is enforced by an atomic SQL update the LLM never touches, in a component the LLM cannot call, talk to, or reason its way around.

Six design goals drive every decision in this codebase:

| Goal | What it means | Where it's enforced |
|---|---|---|
| **Works end to end** | A request flows from intent to a real transaction (or a well-formed refusal) with no manual step | [`agent.py`](src/boundedbuy/agent.py) |
| **Bounded & explainable** | No action ever costs more than what remains; every decision has a stated reason | [`guard.py`](src/boundedbuy/guard.py) |
| **Auditable** | Every decision is appended to an immutable log sufficient to reconstruct *why*, after the fact | [`storage.py`](src/boundedbuy/storage.py)`.audit_trail()` |
| **Delegation-capable** | Spending authority can be pooled from several principals with a configurable consensus threshold | [`guard.py`](src/boundedbuy/guard.py)`.authorize_pool()` |
| **Graceful failure** | Ambiguity, errors, and malformed input degrade to a safe refusal, never a crash or a silent wrong action | throughout — see [Testing](#testing) |
| **Honestly measured** | Every behavioral claim is backed by a number the evaluation harness actually computed | [`evaluate.py`](src/boundedbuy/evaluate.py) |

## Architecture

<img src="docs/images/architecture.png" width="720" alt="System architecture diagram">

A buyer (and, optionally, one or more delegators) states an intent to the **Agent Core**, a ReAct-style reasoning loop (Thought → Action → Observation). Every proposed Action is intercepted by the **Budget & Delegation Engine** *before* it can reach a payment gateway — approval or refusal, the outcome is written to the **Audit & Explainability Log**. Only approved actions are forwarded to a **Payment Gateway**, of which this repo ships two interchangeable implementations:

- [`mcp/fake.py`](src/boundedbuy/mcp/fake.py) — a deterministic, in-memory simulator. Zero configuration, zero network calls. This is what `demo` and `evaluate` use, and the only gateway the test suite touches.
- [`mcp/razorpay_mcp.py`](src/boundedbuy/mcp/razorpay_mcp.py) — a real client against [Razorpay's official MCP server](https://github.com/razorpay/razorpay-mcp-server), using the standard `mcp` Python SDK. Requires a test-mode token (see [`.env.example`](.env.example)).

The agent's reasoning is likewise pluggable:

- [`llm/scripted.py`](src/boundedbuy/llm/scripted.py) — a deterministic greedy planner. Not a canned script: it reads remaining budget and already-attempted items from live state and proposes the next affordable catalog item, same as a real ReAct Thought would. Zero dependencies, fully offline.
- [`llm/anthropic_client.py`](src/boundedbuy/llm/anthropic_client.py) — a real tool-calling policy against the Claude Messages API (implemented with the standard library's `urllib`, no SDK dependency required). Requires `ANTHROPIC_API_KEY`.

Swapping either is a one-line change in [`cli.py`](src/boundedbuy/cli.py) — `agent.py` and `guard.py` never know or care which concrete implementation they're holding.

<details>
<summary>Request lifecycle, delegated authorization model, and the agent loop (3 more diagrams)</summary>

<img src="docs/images/sequence.png" width="640" alt="Request lifecycle sequence diagram"><br>
<img src="docs/images/delegation.png" width="640" alt="Delegated multi-party authorization diagram"><br>
<img src="docs/images/react_loop.png" width="560" alt="ReAct agent loop with Budget Guard interception">

</details>

## The core invariant

Every design decision here serves one non-negotiable property: **the remaining budget can never go negative, under any code path, including concurrent requests.** It's enforced as a single conditional SQL update, not a read-then-check-then-write in application code:

```python
# storage.py
def atomic_decrement_budget(self, budget_id: str, cost: Money) -> bool:
    cur = self.conn.execute(
        "UPDATE budgets SET remaining = remaining - ? "
        "WHERE budget_id = ? AND remaining >= ?",
        (cost, budget_id, cost),
    )
    self.conn.commit()
    return cur.rowcount == 1
```

`tests/test_storage_atomicity.py` proves this holds under real concurrency, not just sequential test cases: 40 threads simultaneously try to claim a chunk of budget that only 10 can fit, and the test asserts that *exactly* 10 succeed and the remainder is never negative. The pooled case gets the same treatment with a two-table atomic debit (`try_pooled_debit`), wrapped in a `BEGIN IMMEDIATE` transaction so a pool's total and a specific delegator's sub-limit always move together or not at all.

Money is represented as **integer paise** everywhere in this codebase, never as a float — the standard, boring, correct way to avoid an entire class of rounding bugs in financial code.

## Delegated, multi-party authorization

A budget can be a single party's or a shared pool with a configurable **k-of-n consensus threshold**: `k=1` lets any one delegator authorize on the pool's behalf (low-friction), `k=n` requires unanimous approval. A proposing delegator's own sub-limit is tracked independently of the pool total, so one generous delegator's headroom can never be silently spent by another's request — see `tests/test_consensus.py::test_delegate_cannot_spend_past_their_own_sub_limit` for the scenario that specifically proves this.

```python
# guard.py — the k-of-n consensus check
approvals = sum(1 for d in delegations if d.vote_policy == VotePolicy.ALWAYS)
if approvals < budget.consensus_k:
    return GuardDecision(approved=False, reason=f"only {approvals}/{budget.consensus_k} required approvals")
```

## Quickstart

No third-party dependencies are required for the core system — `guard.py`, `storage.py`, `agent.py`, `evaluate.py`, the fake gateway, the scripted policy, and the entire test suite run on Python 3.10+ standard library alone.

```bash
git clone <this-repo> && cd boundedbuy
pip install -e .            # editable install, zero extra dependencies

boundedbuy demo              # single-party + pooled + adversarial sessions, end to end
boundedbuy evaluate           # precision/recall/recovery-rate report, guarded vs. unguarded
boundedbuy audit <budget_id>  # reconstruct a session's audit trail from the log alone

python -m unittest discover -s tests -v   # 63 tests, all offline, no network required
```

To run against the real Claude API and/or the real Razorpay MCP server instead of the offline fakes:

```bash
cp .env.example .env        # fill in ANTHROPIC_API_KEY and/or RAZORPAY_MCP_TOKEN (test mode only)
pip install -e ".[llm,mcp]"
```

then construct `ClaudePolicy()` / `RazorpayMCPClient()` in place of `ScriptedPolicy()` / `FakeRazorpayMCP()` — see [`cli.py`](src/boundedbuy/cli.py) for exactly where.

## Evaluation

`boundedbuy evaluate` runs a 10-case synthetic scenario suite (happy-path and adversarial: an exact-limit boundary, sequential purchases that exhaust a limit, a pooled consensus that isn't met, a delegator exceeding their own sub-limit despite pool headroom, and the optional risk-threshold path) against two configurations, and reports the same metric set the design writeup for this project specifies:

```
=== guarded ===
  precision            1.000
  recall               1.000
  recovery rate        1.000
  decision latency     p50=0.039ms  p95=0.080ms
  audit completeness   1.000
  confusion            TP=6 FP=0 FN=0 TN=6

=== unguarded (baseline) ===
  precision            0.500
  recall               1.000
  recovery rate        1.000
  confusion            TP=6 FP=6 FN=0 TN=0
```

The `unguarded` row is a stub that approves everything with no check at all — the Section-9.3-style baseline that turns "the Budget Guard makes this safer" from an assumption into a measured number: on this suite, removing it flips precision from 1.0 to 0.5, because every refuse-expected scenario gets approved anyway. Full per-scenario output: [`docs/sample_output.txt`](docs/sample_output.txt).

## Project layout

```
src/boundedbuy/
  models.py       Budget, Delegation, Transaction, AuditEntry dataclasses
  storage.py      SQLite persistence; the atomic budget-invariant enforcement point
  guard.py        BudgetGuard: single-party and k-of-n pooled authorization
  catalog.py      A small fixed product catalog used by the demo/scripted policy
  agent.py        The ReAct loop: Thought -> Action -> Guard -> Gateway -> Audit -> Observation
  scenarios.py    The synthetic evaluation scenario suite, with ground-truth labels
  evaluate.py     Precision/recall/recovery-rate/latency/audit-completeness harness
  cli.py          `boundedbuy demo|evaluate|audit|init`
  mcp/            PaymentGateway: fake.py (offline) and razorpay_mcp.py (real, MCP SDK)
  llm/            Policy: scripted.py (offline) and anthropic_client.py (real, Messages API)
tests/            63 tests, unittest, zero third-party dependencies, fully offline
docs/             Architecture diagrams and a full sample run transcript
```

## Testing

```bash
python -m unittest discover -s tests -v
```

63 tests across 7 files, covering: guard boundary conditions (including the exact cost-equals-remaining case), pooled consensus and per-delegate sub-limits, real multi-threaded races against the atomic decrement (proving the invariant holds under concurrency, not just in sequence), full end-to-end loop behavior including a simulated gateway failure distinguished from a guard refusal, audit-trail completeness and chronological ordering, the evaluation harness, and the JSON API backend (`webapp.py`) -- routing, validation, the human-vote consensus flow, and the real-Claude/real-Razorpay fallback behavior, run against a real HTTP server on a throwaway port and database.

## Non-goals

No real money moves anywhere in this repository — every payment flow targets test-mode credentials only. This is a prototype of the *authorization and audit architecture*, not a production financial system: no key rotation, no formal threat model, no production web front end. See the accompanying design report for the full reasoning behind these scope boundaries.

## License

MIT — see [`LICENSE`](LICENSE).
