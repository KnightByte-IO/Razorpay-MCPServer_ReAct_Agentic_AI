import { MOCK_CATALOG } from "./catalog";
import type {
  Budget,
  CatalogItem,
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
  expiresAt?: number;
}

const store = new Map<string, MockBudgetState>();
const proposals = new Map<string, { budgetId: string; sku: string; name: string; thought: string; cost: number; consumed: boolean }>();
const payments = new Map<string, {
  payment_id: string; budgetId: string; sku: string; name: string; cost: number;
  status: string; spend_token: string; payerId?: string; checkout_id?: string;
}>();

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
    spend_token: nextId("spk"),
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
      vote_token: nextId("vtk"),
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
    spend_token: nextId("spk"),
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

export function noteAudit(body: {
  budget_id: string;
  spend_token: string;
  action: string;
  reason: string;
  cost?: number;
}): void {
  const budget = store.get(body.budget_id);
  if (!budget) return;
  if (body.spend_token && budget.spend_token && body.spend_token !== budget.spend_token) return;
  const cost = body.cost ?? 0;
  budget.auditLog.unshift({
    decision: "approve",
    action: body.action,
    cost,
    cost_label: fmtInr(cost),
    reason: body.reason,
    timestamp: Date.now() / 1000,
    remaining_after: budget.remaining,
    remaining_label: fmtInr(budget.remaining),
  });
}

/** Same greedy planner ScriptedPolicy.decide() runs server-side: pick
 * the cheapest not-yet-attempted item in-category that still fits
 * `remaining`, or a specific SKU when goalText looks like a plain
 * item/category request. Free text is matched loosely against catalog
 * names/categories -- good enough to feel like reasoning without
 * actually calling an LLM. */
export function propose(
  budgetId: string,
  opts: { category?: string; forceSku?: string; goalText?: string; attempted: AttemptedStep[]; spendToken?: string },
): ProposeResponse {
  const budget = store.get(budgetId);
  if (!budget) throw new Error("unknown budget");
  if (opts.spendToken && budget.spend_token && opts.spendToken !== budget.spend_token) {
    throw new Error("invalid spend_token");
  }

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

  const lastApproved = [...opts.attempted].reverse().find((a) => a.approved);
  if (lastApproved && !opts.forceSku) {
    const src = MOCK_CATALOG.find((i) => i.sku === lastApproved.sku);
    const preferred = (src?.complements ?? [])
      .map((sku) => MOCK_CATALOG.find((i) => i.sku === sku))
      .filter((i): i is CatalogItem => !!i && !attemptedSkus.has(i.sku));
    if (preferred.length) {
      candidates = [...preferred, ...candidates];
    }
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

  const proposalId = nextId("prp");
  proposals.set(proposalId, {
    budgetId,
    sku: next.sku,
    name: next.name,
    thought,
    cost: next.price,
    consumed: false,
  });

  return {
    done: false,
    proposal_id: proposalId,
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
  if (req.spend_token && budget.spend_token && req.spend_token !== budget.spend_token) {
    throw new Error("invalid spend_token");
  }
  const pending = proposals.get(req.proposal_id);
  if (!pending || pending.consumed || pending.budgetId !== req.budget_id) {
    throw new Error("unknown or already-consumed proposal_id");
  }
  pending.consumed = true;
  const cost = pending.cost;
  const catalogItem = MOCK_CATALOG.find((i) => i.sku === pending.sku);
  if (catalogItem && catalogItem.price !== cost) {
    throw new Error("catalog price mismatch");
  }
  if (cost <= 0) {
    const reason = "cost must be a positive amount";
    budget.auditLog.unshift({ decision: "refuse", cost, cost_label: fmtInr(cost), reason, timestamp: Date.now() / 1000 });
    return { approved: false, reason, gateway_ok: null, gateway_used: null, gateway_note: null, remaining: budget.remaining, remaining_label: fmtInr(budget.remaining) };
  }

  const voteApproved = (d: Delegator) => {
    if (d.vote_policy === "always") return true;
    const raw = req.votes[d.delegation_id];
    if (typeof raw === "object" && raw && "approve" in raw) {
      return Boolean(raw.approve) && raw.token === d.vote_token;
    }
    return false;
  };

  if (budget.owner_type === "buyer") {
    if (cost > budget.remaining) {
      const reason = `exceeds remaining budget: cost ${cost} > remaining ${budget.remaining}`;
      budget.auditLog.unshift({ decision: "refuse", cost, cost_label: fmtInr(cost), reason, timestamp: Date.now() / 1000 });
      return { approved: false, reason, gateway_ok: null, gateway_used: null, gateway_note: null, remaining: budget.remaining, remaining_label: fmtInr(budget.remaining) };
    }
    budget.remaining -= cost;
    budget.remaining_label = fmtInr(budget.remaining);
    const pid = nextId("pay");
    payments.set(pid, {
      payment_id: pid, budgetId: budget.budget_id, sku: pending.sku, name: pending.name, cost,
      status: "requires_payment", spend_token: budget.spend_token ?? "",
    });
    budget.auditLog.unshift({
      decision: "approve", cost, cost_label: fmtInr(cost),
      reason: "within limit; awaiting checkout",
      timestamp: Date.now() / 1000,
    });
    return {
      approved: true, reason: "within limit", gateway_ok: null,
      gateway_used: null, gateway_note: "Pay at checkout to capture the hold.",
      remaining: budget.remaining, remaining_label: fmtInr(budget.remaining),
      payment_id: pid, payment_required: true,
      item: { sku: pending.sku, name: pending.name, cost, cost_label: fmtInr(cost) },
    };
  }

  const delegators = budget.delegators ?? [];
  const approving = delegators.filter(voteApproved);
  if (approving.length < (budget.consensus_k ?? 1)) {
    const reason = `only ${approving.length}/${budget.consensus_k} required approvals`;
    budget.auditLog.unshift({ decision: "refuse", cost, cost_label: fmtInr(cost), reason, timestamp: Date.now() / 1000 });
    return { approved: false, reason, gateway_ok: null, gateway_used: null, gateway_note: null, remaining: budget.remaining, remaining_label: fmtInr(budget.remaining) };
  }

  const approvingWithHeadroom = approving
    .filter((d) => d.headroom >= cost)
    .sort((a, b) => b.headroom - a.headroom);

  if (approvingWithHeadroom.length === 0) {
    const reason = "consensus reached, but no single delegator has sufficient headroom";
    budget.auditLog.unshift({ decision: "refuse", cost, cost_label: fmtInr(cost), reason, timestamp: Date.now() / 1000 });
    return { approved: false, reason, gateway_ok: null, gateway_used: null, gateway_note: null, remaining: budget.remaining, remaining_label: fmtInr(budget.remaining) };
  }

  const payer = approvingWithHeadroom[0];
  payer.sub_spent += cost;
  payer.headroom -= cost;
  payer.headroom_label = fmtInr(payer.headroom);
  budget.remaining -= cost;
  budget.remaining_label = fmtInr(budget.remaining);
  const pid = nextId("pay");
  payments.set(pid, {
    payment_id: pid, budgetId: budget.budget_id, sku: pending.sku, name: pending.name, cost,
    status: "requires_payment", spend_token: budget.spend_token ?? "", payerId: payer.delegation_id,
  });
  const reason = `consensus reached; funded by ${payer.name}`;
  budget.auditLog.unshift({
    decision: "approve", cost, cost_label: fmtInr(cost),
    reason: `${reason}; awaiting checkout`,
    timestamp: Date.now() / 1000,
  });
  return {
    approved: true, reason, gateway_ok: null,
    gateway_used: null, gateway_note: "Pay at checkout to capture the hold.",
    remaining: budget.remaining, remaining_label: fmtInr(budget.remaining),
    payment_id: pid, payment_required: true,
    item: { sku: pending.sku, name: pending.name, cost, cost_label: fmtInr(cost) },
  };
}

export function getPayment(paymentId: string) {
  const p = payments.get(paymentId);
  if (!p) throw new Error("unknown payment");
  return {
    payment_id: p.payment_id,
    status: p.status,
    sku: p.sku,
    name: p.name,
    cost: p.cost,
    cost_label: fmtInr(p.cost),
    budget_id: p.budgetId,
  };
}

export function confirmPay(body: {
  payment_id: string;
  spend_token: string;
  card_number: string;
  principal_id: string;
}) {
  const p = payments.get(body.payment_id);
  if (!p) throw new Error("unknown payment");
  if (p.status !== "requires_payment") throw new Error(`payment already ${p.status}`);
  if (body.spend_token && p.spend_token && body.spend_token !== p.spend_token) throw new Error("invalid spend_token");
  const budget = store.get(p.budgetId);
  if (!budget) throw new Error("unknown budget");
  const digits = body.card_number.replace(/\D/g, "");
  const decline = digits.startsWith("4000000000000002");
  if (decline) {
    budget.remaining += p.cost;
    budget.remaining_label = fmtInr(budget.remaining);
    if (p.payerId && budget.delegators) {
      const d = budget.delegators.find((x) => x.delegation_id === p.payerId);
      if (d) {
        d.sub_spent -= p.cost;
        d.headroom += p.cost;
        d.headroom_label = fmtInr(d.headroom);
      }
    }
    p.status = "declined";
    budget.auditLog.unshift({
      decision: "refuse", cost: p.cost, cost_label: fmtInr(p.cost),
      reason: "pseudo-acquirer declined card; authorization released",
      timestamp: Date.now() / 1000,
    });
    return {
      payment_id: p.payment_id, ok: false, status: "declined",
      detail: "Card declined (test PAN 4000…0002).",
      remaining: budget.remaining, remaining_label: budget.remaining_label,
    };
  }
  p.status = "captured";
  budget.auditLog.unshift({
    decision: "approve", cost: p.cost, cost_label: fmtInr(p.cost),
    reason: "pseudo-acquirer captured",
    timestamp: Date.now() / 1000,
  });
  return {
    payment_id: p.payment_id, ok: true, status: "captured",
    detail: "test authorization captured",
    remaining: budget.remaining, remaining_label: budget.remaining_label,
    platform_ref: `pay_${Math.random().toString(36).slice(2, 10)}`,
  };
}

function releaseHeld(p: { payment_id: string; budgetId: string; cost: number; payerId?: string; status: string }, reason: string) {
  const budget = store.get(p.budgetId);
  if (!budget || p.status !== "requires_payment") return;
  budget.remaining += p.cost;
  budget.remaining_label = fmtInr(budget.remaining);
  if (p.payerId && budget.delegators) {
    const d = budget.delegators.find((x) => x.delegation_id === p.payerId);
    if (d) {
      d.sub_spent -= p.cost;
      d.headroom += p.cost;
      d.headroom_label = fmtInr(d.headroom);
    }
  }
  p.status = "cancelled";
  budget.auditLog.unshift({
    decision: "refuse", cost: p.cost, cost_label: fmtInr(p.cost),
    reason, timestamp: Date.now() / 1000,
  });
}

export function payBasket(body: {
  budget_id: string;
  spend_token: string;
  principal_id: string;
  skus: string[];
  votes?: Record<string, { approve: boolean; token: string }>;
  card_number?: string;
}) {
  const budget = store.get(body.budget_id);
  if (!budget) throw new Error("unknown budget");
  if (body.spend_token && budget.spend_token && body.spend_token !== budget.spend_token) {
    throw new Error("invalid spend_token");
  }
  const held: string[] = [];
  for (const sku of body.skus) {
    const item = MOCK_CATALOG.find((i) => i.sku === sku);
    if (!item) continue;
    const fakeReq: DecideRequest = {
      budget_id: body.budget_id,
      spend_token: body.spend_token,
      proposal_id: "",
      principal_id: body.principal_id,
      votes: body.votes ?? {},
    };
    const proposalId = nextId("prp");
    proposals.set(proposalId, {
      budgetId: body.budget_id,
      sku: item.sku,
      name: item.name,
      thought: "basket",
      cost: item.price,
      consumed: false,
    });
    fakeReq.proposal_id = proposalId;
    const decision = decide(fakeReq);
    if (decision.payment_id) held.push(decision.payment_id);
  }
  if (held.length === 0) throw new Error("No items could be held under this wallet.");
  const checkoutId = nextId("chk");
  for (const pid of held) {
    const p = payments.get(pid);
    if (p) p.checkout_id = checkoutId;
  }
  const digits = (body.card_number ?? "").replace(/\D/g, "");
  if (digits.startsWith("4000000000000002")) {
    for (const pid of held) {
      const p = payments.get(pid);
      if (p) releaseHeld(p, "pseudo-acquirer declined basket; authorizations released");
    }
    return {
      payment_id: held[0],
      ok: false,
      status: "declined",
      detail: "Card declined (test PAN 4000…0002).",
      checkout_id: checkoutId,
      payment_ids: held,
      remaining: budget.remaining,
      remaining_label: budget.remaining_label,
    };
  }
  for (const pid of held) {
    const p = payments.get(pid);
    if (!p || p.status !== "requires_payment") continue;
    p.status = "captured";
    budget.auditLog.unshift({
      decision: "approve", cost: p.cost, cost_label: fmtInr(p.cost),
      reason: "offline basket captured",
      timestamp: Date.now() / 1000,
    });
  }
  return {
    payment_id: held[0],
    ok: true,
    status: "captured",
    detail: "test authorization captured",
    checkout_id: checkoutId,
    payment_ids: held,
    remaining: budget.remaining,
    remaining_label: budget.remaining_label,
    platform_ref: `pay_${Math.random().toString(36).slice(2, 10)}`,
    gateway_used: "offline" as const,
  };
}

export function confirmBasket(body: { checkout_id: string; spend_token: string; principal_id: string }) {
  const group = [...payments.values()].filter((p) => p.checkout_id === body.checkout_id);
  if (group.length === 0) throw new Error("unknown checkout");
  if (body.spend_token && group[0].spend_token && body.spend_token !== group[0].spend_token) {
    throw new Error("invalid spend_token");
  }
  const budget = store.get(group[0].budgetId);
  if (!budget) throw new Error("unknown budget");
  const already = group.every((p) => p.status === "captured");
  return {
    payment_id: group[0].payment_id,
    ok: already,
    status: already ? "captured" : group[0].status,
    detail: already ? "already captured" : "checkout incomplete",
    checkout_id: body.checkout_id,
    payment_ids: group.map((p) => p.payment_id),
    remaining: budget.remaining,
    remaining_label: budget.remaining_label,
  };
}

export function cancelBasket(body: { checkout_id: string; spend_token: string; principal_id: string }) {
  const group = [...payments.values()].filter((p) => p.checkout_id === body.checkout_id);
  if (group.length === 0) throw new Error("unknown checkout");
  if (body.spend_token && group[0].spend_token && body.spend_token !== group[0].spend_token) {
    throw new Error("invalid spend_token");
  }
  for (const p of group) {
    if (p.status === "requires_payment") {
      releaseHeld(p, "Basket checkout dismissed; authorizations released");
    }
  }
  const budget = store.get(group[0].budgetId)!;
  return {
    payment_id: group[0].payment_id,
    ok: false,
    status: "cancelled",
    detail: "Checkout closed; all holds released.",
    checkout_id: body.checkout_id,
    payment_ids: group.map((p) => p.payment_id),
    remaining: budget.remaining,
    remaining_label: budget.remaining_label,
  };
}
