import type { Budget, CatalogItem, DecideRequest, DecideResponse, ProposeResponse, AuditEntry, AttemptedStep, PaymentIntent, PayConfirmResponse } from "./types";
import { MOCK_CATALOG } from "./catalog";
import * as mock from "./mockEngine";
import { openRazorpayCheckout } from "./razorpayCheckout";

/**
 * Single switch between the two modes:
 *  - live (default): every call hits `boundedbuy serve` through /api
 *  - mock: client-side mockEngine (VITE_USE_MOCK=true) — no Razorpay
 *
 * Live Razorpay test-mode needs .env keys on the Python server.
 */
export const USE_MOCK = (import.meta.env.VITE_USE_MOCK ?? "false") === "true";

// Simulated latency so the "agent is thinking" animation in AgentStream
// has something real to show even against the instant mock engine.
const THINK_DELAY_MS = 900;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function jsonFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const body = await res.json();
  if (!res.ok) throw new ApiError(body?.error ?? `HTTP ${res.status}`, res.status);
  return body as T;
}

function persistBudgetSecrets(b: Budget) {
  if (b.spend_token) sessionStorage.setItem(`bb_spend_${b.budget_id}`, b.spend_token);
  const votes: Record<string, string> = {};
  for (const d of b.delegators ?? []) {
    if (d.vote_token) votes[d.delegation_id] = d.vote_token;
  }
  if (Object.keys(votes).length) {
    sessionStorage.setItem(`bb_votes_${b.budget_id}`, JSON.stringify(votes));
  }
}

function hydrateBudget(b: Budget): Budget {
  const spend = b.spend_token || sessionStorage.getItem(`bb_spend_${b.budget_id}`) || undefined;
  let votes: Record<string, string> = {};
  try {
    votes = JSON.parse(sessionStorage.getItem(`bb_votes_${b.budget_id}`) || "{}") as Record<string, string>;
  } catch {
    votes = {};
  }
  return {
    ...b,
    spend_token: spend,
    delegators: b.delegators?.map((d) => ({
      ...d,
      vote_token: d.vote_token || votes[d.delegation_id],
    })),
  };
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export const api = {
  async getCatalog(): Promise<CatalogItem[]> {
    if (USE_MOCK) {
      await wait(250);
      return MOCK_CATALOG;
    }
    return jsonFetch<CatalogItem[]>("/api/catalog");
  },

  async createSingleBudget(principal: string, amountRupees: number): Promise<Budget> {
    if (USE_MOCK) {
      await wait(400);
      const b = mock.createSingleBudget(principal, amountRupees);
      persistBudgetSecrets(b);
      return b;
    }
    const b = await jsonFetch<Budget>("/api/budget/single", {
      method: "POST",
      body: JSON.stringify({ principal, amount: amountRupees }),
    });
    persistBudgetSecrets(b);
    return b;
  },

  async createPoolBudget(
    consensusK: number,
    delegators: { name: string; limitRupees: number; votePolicy: "always" | "prompt" }[],
  ): Promise<Budget> {
    if (USE_MOCK) {
      await wait(400);
      const b = mock.createPoolBudget(consensusK, delegators);
      persistBudgetSecrets(b);
      return b;
    }
    const b = await jsonFetch<Budget>("/api/budget/pool", {
      method: "POST",
      body: JSON.stringify({
        consensus_k: consensusK,
        delegators: delegators.map((d) => ({ name: d.name, limit: d.limitRupees, vote_policy: d.votePolicy })),
      }),
    });
    persistBudgetSecrets(b);
    return b;
  },

  async getBudget(budgetId: string): Promise<Budget | null> {
    if (USE_MOCK) {
      await wait(150);
      const b = mock.getBudget(budgetId);
      return b ? hydrateBudget(b) : null;
    }
    try {
      const body = await jsonFetch<Budget>(`/api/budget/${budgetId}`);
      return hydrateBudget(body);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }
  },

  async getAudit(budgetId: string): Promise<AuditEntry[]> {
    if (USE_MOCK) {
      await wait(150);
      return mock.getAudit(budgetId);
    }
    return jsonFetch<AuditEntry[]>(`/api/audit/${budgetId}`);
  },

  async noteAudit(body: {
    budget_id: string;
    spend_token: string;
    action: string;
    reason: string;
    cost?: number;
    principal_id?: string;
  }): Promise<{ ok: boolean }> {
    if (USE_MOCK) {
      mock.noteAudit(body);
      return { ok: true };
    }
    return jsonFetch("/api/audit/note", { method: "POST", body: JSON.stringify(body) });
  },

  async fillBasketPlan(body: {
    budget_id: string;
    spend_token: string;
    goal: string;
    category?: string;
    seed_sku?: string;
  }): Promise<{ planner: string; thought: string; items: CatalogItem[] }> {
    if (USE_MOCK) {
      const { fillBasket } = await import("./fillBasket");
      const budget = mock.getBudget(body.budget_id);
      const items = fillBasket(
        MOCK_CATALOG,
        budget?.remaining ?? 0,
        body.goal,
        body.category,
        body.seed_sku,
      );
      return { planner: "scripted", thought: "Offline helper filled the basket from your words.", items };
    }
    return jsonFetch("/api/basket", { method: "POST", body: JSON.stringify(body) });
  },

  async shopChat(body: {
    budget_id: string;
    spend_token: string;
    messages: { role: "user" | "assistant"; text: string }[];
    current_skus: string[];
  }): Promise<{ planner: string; reply: string; place_order: boolean; items: CatalogItem[] }> {
    if (USE_MOCK) {
      const last = [...body.messages].reverse().find((m) => m.role === "user")?.text ?? "";
      const { scriptedShopTurn } = await import("./fillBasket");
      const budget = mock.getBudget(body.budget_id);
      const turn = scriptedShopTurn(
        MOCK_CATALOG,
        budget?.remaining ?? 0,
        last,
        body.current_skus,
        body.messages,
      );
      mock.noteAudit({
        budget_id: body.budget_id,
        spend_token: body.spend_token,
        action: "shop_chat",
        reason: `Chat (scripted): "${last.slice(0, 100)}" → ${turn.items.length} item(s)`,
        cost: turn.items.reduce((s, i) => s + i.price, 0),
      });
      return {
        planner: "scripted",
        reply: turn.reply,
        place_order: turn.placeOrder,
        items: turn.items,
      };
    }
    return jsonFetch("/api/chat", { method: "POST", body: JSON.stringify(body) });
  },

  async propose(
    budgetId: string,
    opts: { category?: string; forceSku?: string; goalText?: string; attempted: AttemptedStep[]; spendToken?: string },
  ): Promise<ProposeResponse> {
    if (USE_MOCK) {
      await wait(THINK_DELAY_MS);
      return mock.propose(budgetId, opts);
    }
    return jsonFetch<ProposeResponse>("/api/propose", {
      method: "POST",
      body: JSON.stringify({
        budget_id: budgetId,
        spend_token: opts.spendToken,
        category: opts.category,
        force_sku: opts.forceSku,
        goal_text: opts.goalText,
        attempted: opts.attempted,
      }),
    });
  },

  async decide(req: DecideRequest): Promise<DecideResponse> {
    if (USE_MOCK) {
      await wait(700);
      return mock.decide(req);
    }
    return jsonFetch<DecideResponse>("/api/decide", { method: "POST", body: JSON.stringify(req) });
  },

  async getPayment(paymentId: string): Promise<PaymentIntent> {
    if (USE_MOCK) {
      await wait(200);
      return mock.getPayment(paymentId);
    }
    return jsonFetch<PaymentIntent>(`/api/pay/${paymentId}`);
  },

  async confirmPay(body: {
    payment_id: string;
    spend_token: string;
    card_number?: string;
    principal_id: string;
    razorpay_payment_id?: string;
    razorpay_order_id?: string;
    razorpay_signature?: string;
  }): Promise<PayConfirmResponse> {
    if (USE_MOCK) {
      await wait(900);
      return mock.confirmPay({
        payment_id: body.payment_id,
        spend_token: body.spend_token,
        card_number: body.card_number ?? "4111111111111111",
        principal_id: body.principal_id,
      });
    }
    return jsonFetch<PayConfirmResponse>("/api/pay/confirm", { method: "POST", body: JSON.stringify(body) });
  },

  async cancelPay(body: { payment_id: string; spend_token: string; principal_id: string }): Promise<PayConfirmResponse> {
    if (USE_MOCK) {
      return mock.confirmPay({
        payment_id: body.payment_id,
        spend_token: body.spend_token,
        card_number: "4000000000000002",
        principal_id: body.principal_id,
      });
    }
    return jsonFetch<PayConfirmResponse>("/api/pay/cancel", { method: "POST", body: JSON.stringify(body) });
  },

  async settlePayment(body: {
    payment_id: string;
    spend_token: string;
    principal_id: string;
    card_number?: string;
  }): Promise<PayConfirmResponse> {
    let result = await api.confirmPay(body);
    if (result.status === "needs_checkout" && result.checkout) {
      try {
        const rzp = await openRazorpayCheckout(result.checkout);
        result = await api.confirmPay({
          payment_id: body.payment_id,
          spend_token: body.spend_token,
          principal_id: body.principal_id,
          razorpay_payment_id: rzp.razorpay_payment_id,
          razorpay_order_id: rzp.razorpay_order_id,
          razorpay_signature: rzp.razorpay_signature,
        });
      } catch (err) {
        await api.cancelPay({
          payment_id: body.payment_id,
          spend_token: body.spend_token,
          principal_id: body.principal_id,
        }).catch(() => undefined);
        throw err;
      }
    }
    return result;
  },

  async payBasket(body: {
    budget_id: string;
    spend_token: string;
    principal_id: string;
    skus: string[];
    votes?: Record<string, { approve: boolean; token: string }>;
    card_number?: string;
  }): Promise<PayConfirmResponse> {
    if (USE_MOCK) {
      await wait(700);
      return mock.payBasket(body);
    }
    return jsonFetch<PayConfirmResponse>("/api/basket/pay", { method: "POST", body: JSON.stringify(body) });
  },

  async confirmBasket(body: {
    checkout_id: string;
    spend_token: string;
    principal_id: string;
    razorpay_payment_id?: string;
    razorpay_order_id?: string;
    razorpay_signature?: string;
    card_number?: string;
  }): Promise<PayConfirmResponse> {
    if (USE_MOCK) {
      await wait(400);
      return mock.confirmBasket(body);
    }
    return jsonFetch<PayConfirmResponse>("/api/basket/confirm", { method: "POST", body: JSON.stringify(body) });
  },

  async cancelBasket(body: { checkout_id: string; spend_token: string; principal_id: string }): Promise<PayConfirmResponse> {
    if (USE_MOCK) {
      return mock.cancelBasket(body);
    }
    return jsonFetch<PayConfirmResponse>("/api/basket/cancel", { method: "POST", body: JSON.stringify(body) });
  },

  async settleBasket(body: {
    budget_id: string;
    spend_token: string;
    principal_id: string;
    skus: string[];
    votes?: Record<string, { approve: boolean; token: string }>;
    card_number?: string;
  }): Promise<PayConfirmResponse> {
    let result = await api.payBasket(body);
    if (result.status === "needs_checkout" && result.checkout && result.checkout_id) {
      const checkoutId = result.checkout_id;
      try {
        const rzp = await openRazorpayCheckout(result.checkout);
        result = await api.confirmBasket({
          checkout_id: checkoutId,
          spend_token: body.spend_token,
          principal_id: body.principal_id,
          razorpay_payment_id: rzp.razorpay_payment_id,
          razorpay_order_id: rzp.razorpay_order_id,
          razorpay_signature: rzp.razorpay_signature,
        });
      } catch (err) {
        await api.cancelBasket({
          checkout_id: checkoutId,
          spend_token: body.spend_token,
          principal_id: body.principal_id,
        }).catch(() => undefined);
        throw err;
      }
    }
    return result;
  },
};
