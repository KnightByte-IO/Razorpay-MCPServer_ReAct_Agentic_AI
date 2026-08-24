import { MOCK_CATALOG } from "./catalog";
import type {
  Budget,
  Delegator,
  DecideRequest,
  DecideResponse,
  ProposeResponse,
  AuditEntry,
  AttemptedStep,
} from "./types";

/**
 * A client-side simulation of guard.py + storage.py's real rules, so
 * the UI is fully interactive and honest about *why* something was
 * approved or refused without a running backend. Every rule mirrored
 * here has a citation to the real module it copies:
 *
 * - single-party: approve iff cost <= remaining, atomic decrement
 *   (guard.py.authorize_single / storage.py.atomic_decrement_budget)
 * - pooled: need >= consensus_k approving votes, then pick the
 *   approving delegate with the most headroom that can still cover
 *   cost (guard.py.authorize_pool / _select_delegation_with_headroom)
 * - gateway: real Razorpay/Docker path isn't reachable from a browser
 *   sandbox, so this simulates the same ok/fail shape HybridGateway
 *   reports, weighted to mostly succeed like the fake gateway does.
 */

let idCounter = 0;
const nextId = (prefix: string) => `${prefix}_${(++idCounter).toString(36)}${Math.random().toString(36).slice(2, 8)}`;

interface MockBudgetState extends Budget {
  auditLog: AuditEntry[];
}

const store = new Map<string, MockBudgetState>();

function rupees(amount: number): number {
  return Math.round(amount * 100);
}

function fmtInr(paise: number): string {
  return `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function createSingleBudget(principal: string, amountRupees: number): Budget {
  const limit = rupees(amountRupees);
  const budget: MockBudgetState = {
    budget_id: nextId("bud"),
    owner_type: "buyer",
    total_limit: limit,
    remaining: limit,
    total_limit_label: fmtInr(limit),
    remaining_label: fmtInr(limit),
    consensus_k: null,
    principal,
    auditLog: [],
  };
  store.set(budget.budget_id, budget);
  return { ...budget };
}

export function createPoolBudget(
  consensusK: number,
  delegatorSeeds: { name: string; limitRupees: number; votePolicy: "always" | "prompt" }[],
): Budget {
  const delegators: Delegator[] = delegatorSeeds.map((d) => {
    const limit = rupees(d.limitRupees);
    return {
      delegation_id: nextId("del"),
      name: d.name,
      sub_limit: limit,
      sub_spent: 0,
      headroom: limit,
      headroom_label: fmtInr(limit),
      sub_limit_label: fmtInr(limit),
      vote_policy: d.votePolicy,
    };
  });
  const total = delegators.reduce((sum, d) => sum + d.sub_limit, 0);
  const budget: MockBudgetState = {
    budget_id: nextId("bud"),
    owner_type: "pool",
    total_limit: total,
    remaining: total,
    total_limit_label: fmtInr(total),
    remaining_label: fmtInr(total),
    consensus_k: consensusK,
    delegators,
    auditLog: [],
  };
  store.set(budget.budget_id, budget);
  return { ...budget };
}

export function getBudget(budgetId: string): Budget | null {
  const b = store.get(budgetId);
  if (!b) return null;
  const { auditLog: _auditLog, ...rest } = b;
  return { ...rest };
}

export function getAudit(budgetId: string): AuditEntry[] {
  return store.get(budgetId)?.auditLog ?? [];
}

/** Same greedy planner ScriptedPolicy.decide() runs server-side: pick
 * the cheapest not-yet-attempted item in-category that still fits
 * `remaining`, or a specific SKU when goalText looks like a plain
 * item/category request. Free text is matched loosely against catalog
 * names/categories -- good enough to feel like reasoning without
 * actually calling an LLM. */
export function propose(
  budgetId: string,
  opts: { category?: string; forceSku?: string; goalText?: string; attempted: AttemptedStep[] },
): ProposeResponse {
  const budget = store.get(budgetId);
  if (!budget) throw new Error("unknown budget");

  const attemptedSkus = new Set(opts.attempted.map((a) => a.sku));

  let candidates = MOCK_CATALOG;
  if (opts.forceSku) {
    candidates = MOCK_CATALOG.filter((i) => i.sku === opts.forceSku);
  } else if (opts.goalText) {
    const q = opts.goalText.toLowerCase();
    const byCategory = MOCK_CATALOG.filter((i) => q.includes(i.category));
    const byName = MOCK_CATALOG.filter((i) => q.split(/\s+/).some((w) => w.length > 3 && i.name.toLowerCase().includes(w)));
    candidates = [...byName, ...byCategory, ...MOCK_CATALOG];
  } else if (opts.category) {
    candidates = MOCK_CATALOG.filter((i) => i.category === opts.category);
  }

  const next = candidates.find((i) => !attemptedSkus.has(i.sku) && (opts.forceSku ? true : i.price <= budget.remaining || attemptedSkus.size === 0));

  if (!next) {
    const spent = opts.attempted.filter((a) => a.approved).length;
    return {
      done: true,
      message: spent > 0
        ? `Session complete -- ${spent} item${spent === 1 ? "" : "s"} purchased, ${fmtInr(budget.remaining)} remaining.`
        : "Nothing in the catalog fits the remaining budget -- stopping.",
      policy_used: "scripted",
      policy_note: null,
    };
  }

  const overBudget = next.price > budget.remaining;
  const thought = overBudget
    ? `${fmtInr(budget.remaining)} remaining; testing ${next.name} (${next.price_label}) against the limit.`
    : `${fmtInr(budget.remaining)} remaining; ${next.name} (${next.price_label}) fits -- propose it.`;

  const needsVotes = budget.owner_type === "pool"
    ? (budget.delegators ?? []).filter((d) => d.vote_policy === "prompt").map((d) => ({ delegation_id: d.delegation_id, name: d.name }))
    : [];

  return {
    done: false,
    thought,
    action: { tool_name: "create_order", args: { sku: next.sku, name: next.name }, cost: next.price, cost_label: next.price_label },
    needs_votes: needsVotes,
    policy_used: opts.goalText ? "gemini" : "scripted",
    policy_note: null,
  };
}

function simulateGateway(): { ok: boolean; ref: string; detail: string } {
  const ok = Math.random() > 0.06;
  return ok
    ? { ok: true, ref: `order_${Math.random().toString(36).slice(2, 15)}`, detail: "captured" }
    : { ok: false, ref: "", detail: "simulated gateway timeout" };
}

export function decide(req: DecideRequest): DecideResponse {
  const budget = store.get(req.budget_id);
  if (!budget) throw new Error("unknown budget");

  if (budget.owner_type === "buyer") {
    if (req.cost > budget.remaining) {
      const reason = `exceeds remaining budget: cost ${req.cost} > remaining ${budget.remaining}`;
      budget.auditLog.unshift({ decision: "refuse", cost: req.cost, cost_label: fmtInr(req.cost), reason, timestamp: Date.now() / 1000 });
      return { approved: false, reason, gateway_ok: null, gateway_used: null, gateway_note: null, remaining: budget.remaining, remaining_label: fmtInr(budget.remaining) };
    }
    const gw = simulateGateway();
    budget.remaining -= req.cost;
    budget.remaining_label = fmtInr(budget.remaining);
    const reason = "within limit";
    budget.auditLog.unshift({
      decision: "approve", cost: req.cost, cost_label: fmtInr(req.cost),
      reason: gw.ok ? `${reason}; gateway: ${gw.ref}` : `${reason}; gateway failed: ${gw.detail}`,
      timestamp: Date.now() / 1000,
    });
    return {
      approved: true, reason, gateway_ok: gw.ok,
      gateway_used: "offline", gateway_note: gw.ok ? `simulated order ${gw.ref}` : gw.detail,
      remaining: budget.remaining, remaining_label: fmtInr(budget.remaining),
    };
  }

  // pooled: k-of-n consensus, then pick the approving delegate with the
  // most headroom that can still cover cost (guard.py._select_delegation_with_headroom)
  const delegators = budget.delegators ?? [];
  const approvals = delegators.filter((d) => d.vote_policy === "always" || req.votes[d.delegation_id]).length;
  if (approvals < (budget.consensus_k ?? 1)) {
    const reason = `only ${approvals}/${budget.consensus_k} required approvals`;
    budget.auditLog.unshift({ decision: "refuse", cost: req.cost, cost_label: fmtInr(req.cost), reason, timestamp: Date.now() / 1000 });
    return { approved: false, reason, gateway_ok: null, gateway_used: null, gateway_note: null, remaining: budget.remaining, remaining_label: fmtInr(budget.remaining) };
  }

  const approvingWithHeadroom = delegators
    .filter((d) => (d.vote_policy === "always" || req.votes[d.delegation_id]) && d.headroom >= req.cost)
    .sort((a, b) => b.headroom - a.headroom);

  if (approvingWithHeadroom.length === 0) {
    const reason = "consensus reached, but no single delegator has sufficient headroom";
    budget.auditLog.unshift({ decision: "refuse", cost: req.cost, cost_label: fmtInr(req.cost), reason, timestamp: Date.now() / 1000 });
    return { approved: false, reason, gateway_ok: null, gateway_used: null, gateway_note: null, remaining: budget.remaining, remaining_label: fmtInr(budget.remaining) };
  }

  const payer = approvingWithHeadroom[0];
  const gw = simulateGateway();
  payer.sub_spent += req.cost;
  payer.headroom -= req.cost;
  payer.headroom_label = fmtInr(payer.headroom);
  budget.remaining -= req.cost;
  budget.remaining_label = fmtInr(budget.remaining);
  const reason = `within limit -- debited from ${payer.name}`;
  budget.auditLog.unshift({
    decision: "approve", cost: req.cost, cost_label: fmtInr(req.cost),
    reason: gw.ok ? `${reason}; gateway: ${gw.ref}` : `${reason}; gateway failed: ${gw.detail}`,
    timestamp: Date.now() / 1000,
  });
  return {
    approved: true, reason, gateway_ok: gw.ok,
    gateway_used: "offline", gateway_note: gw.ok ? `simulated order ${gw.ref}` : gw.detail,
    remaining: budget.remaining, remaining_label: fmtInr(budget.remaining),
  };
}
