# BoundedBuy

**Track 01 — AI Growth & Agentic Commerce.** A merchant on **Razorpay test-mode** that an **AI buyer can transact with end to end**: agent-readable catalog, conversational checkout, attach-sell, bounded holds, audit trail, and one payment failure that restores remaining instead of leaking spend.

**An AI purchasing agent that can hold real spending authority — but only ever within a limit that was explicitly and auditably granted to it, whether by one person or several acting jointly.**

BoundedBuy is a small, fully working prototype of *bounded, delegated agentic commerce*: an autonomous agent reasons about what to buy, but a non-LLM **Budget Guard** gates every money-moving action before it reaches a payment gateway, and every decision — approved or refused — is written to an append-only **audit trail** sufficient to reconstruct exactly what happened and why, without re-running the agent.

The design mirrors two mechanisms already emerging in production UPI payment infrastructure: consent-based, pre-authorized spending limits, and delegated/shared authorization across multiple parties (a household or team pooling a budget with a k-of-n approval rule).

## Track 01 alignment

| Problem statement | Where it shows up |
|---|---|
| Merchant transactable by an AI buyer E2E | `/merchant` + `/api/catalog` + vault chat/ticket + `/api/basket/pay` |
| Razorpay test-mode APIs | REST `POST /v1/orders`, Checkout.js, HMAC verify, `GET /v1/payments/:id`. Keys: `RAZORPAY_KEY_ID` / `SECRET` (`rzp_test_…`). |
| Agent-readable catalog | SKU, INR paise, `merchant_id`, `complements`, `agent_blurb` |
| Conversational in-app checkout | Shop chat → counter ticket → one Checkout for the **basket total** |
| Upsell / cross-sell | Scripted (and mock) planner prefers complements after a hit |
| Every money action explainable, bounded, gated | [`guard.py`](src/boundedbuy/guard.py) + History drawer |
| Audit trail | `GET /api/audit/:id` / `boundedbuy audit` |
| One failure handled gracefully | Test PAN `4000…0002` declines and **releases the hold** |

Frontend surfaces: `/` (pitch), `/merchant` (seller), `/app` (AI buyer), `/pay/:id` (checkout).

## In simple words (for anyone)

Think of BoundedBuy as a **shopping helper with a purse**. You put a fixed amount in the purse. You write what you need in ordinary language. The helper fills a shopping list that fits the remaining money. You add or remove items, then say yes. After you say yes, a **practice payment** is made and you get a message that it is done.

- The helper **cannot spend more** than what is left.
- If payment fails, the money is **put back**.
- **Personal** = only you. **Shared** = a family or team purse.
- This is **not real money**. It is a demo shop.

**How to use the website**

1. Open `/app` (or `/` then **Open as AI buyer**).
2. Set the purse on the **top wallet card** → **Save wallet**. Shared: edit each person’s limit and k.
3. Talk in **Talk. I’ll fetch.** (e.g. “kitchen items” then “yes” / “all under my budget”), or tap the shelf.
4. Check the **counter ticket** → **Review and pay** → **Approve and pay**.
5. With `rzp_test_` keys, **one** Razorpay Checkout opens for the **full basket**. Card that works on this account: Mastercard `5267 3181 8797 5449` (any future date / CVV / OTP). Visa `4111…` is often declined.
6. Remaining drops. Open **History**. Failed or dismissed Checkout **releases all holds**.

**Live demo script (about 2 minutes):** [`docs/DEMO.md`](docs/DEMO.md).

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

- [`mcp/fake.py`](src/boundedbuy/mcp/fake.py) — offline simulator for tests and `demo`.
- [`mcp/razorpay_rest.py`](src/boundedbuy/mcp/razorpay_rest.py) — Razorpay **test-mode REST**: `POST /v1/orders`, Checkout.js, signature verify, `GET /v1/payments/:id`. Requires `rzp_test_` keys in `.env`.
- [`mcp/razorpay_mcp.py`](src/boundedbuy/mcp/razorpay_mcp.py) — optional MCP client if you prefer Razorpay’s MCP server.

The agent's reasoning is likewise pluggable:

- [`llm/scripted.py`](src/boundedbuy/llm/scripted.py) — a deterministic greedy planner. Not a canned script: it reads remaining budget and already-attempted items from live state and proposes the next affordable catalog item, same as a real ReAct Thought would. Zero dependencies, fully offline.
- [`llm/gemini_client.py`](src/boundedbuy/llm/gemini_client.py) — a real tool-calling policy against the Gemini API (implemented with the standard library's `urllib`, no SDK dependency required). Requires `GEMINI_API_KEY` ([aistudio.google.com/apikey](https://aistudio.google.com/apikey)) — Flash-tier models have a genuinely free tier, no billing setup required.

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

To run against Gemini and/or **Razorpay test-mode REST**:

```bash
cp .env.example .env        # GEMINI_API_KEY and/or RAZORPAY_KEY_ID + RAZORPAY_KEY_SECRET (rzp_test_)
boundedbuy serve            # API on :8000 — HybridGateway uses REST when keys are set
boundedbuy demo --real-gateway
```

Frontend: `cd frontend && npm run dev` (proxies `/api` to :8000). `VITE_USE_MOCK=true` stays fully offline.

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
  mcp/            PaymentGateway: fake.py, razorpay_rest.py (test-mode REST), razorpay_mcp.py
  llm/            Policy: scripted.py (offline) and gemini_client.py (real, generateContent API)
tests/            63 tests, unittest, zero third-party dependencies, fully offline
docs/             Architecture diagrams and a full sample run transcript
frontend/         React + Vite dashboard against the JSON API -- see frontend/README.md
```

## Testing

```bash
python -m unittest discover -s tests -v
```

63 tests across 7 files, covering: guard boundary conditions (including the exact cost-equals-remaining case), pooled consensus and per-delegate sub-limits, real multi-threaded races against the atomic decrement (proving the invariant holds under concurrency, not just in sequence), full end-to-end loop behavior including a simulated gateway failure distinguished from a guard refusal, audit-trail completeness and chronological ordering, the evaluation harness, and the JSON API backend (`webapp.py`) -- routing, validation, the human-vote consensus flow, and the real-Gemini/real-Razorpay fallback behavior, run against a real HTTP server on a throwaway port and database.

## Non-goals

No real money moves anywhere in this repository — every payment flow targets test-mode credentials only. This is a prototype of the *authorization and audit architecture*, not a production financial system: no key rotation, no formal threat model. [`frontend/`](frontend/) is a real dashboard against the JSON API (see below) but has not gone through a security or accessibility review — treat it as a demo UI, not a hardened one. See the accompanying design report for the full reasoning behind these scope boundaries.

## License

MIT — see [`LICENSE`](LICENSE).
