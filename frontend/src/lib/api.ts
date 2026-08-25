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
      return mock.createSingleBudget(principal, amountRupees);
    }
    return jsonFetch<Budget>("/api/budget/single", {
      method: "POST",
      body: JSON.stringify({ principal, amount: amountRupees }),
    });
  },

  async createPoolBudget(
    consensusK: number,
    delegators: { name: string; limitRupees: number; votePolicy: "always" | "prompt" }[],
  ): Promise<Budget> {
    if (USE_MOCK) {
      await wait(400);
      return mock.createPoolBudget(consensusK, delegators);
    }
    return jsonFetch<Budget>("/api/budget/pool", {
      method: "POST",
      body: JSON.stringify({
        consensus_k: consensusK,
        delegators: delegators.map((d) => ({ name: d.name, limit: d.limitRupees, vote_policy: d.votePolicy })),
      }),
    });
  },

  async getBudget(budgetId: string): Promise<Budget | null> {
    if (USE_MOCK) {
      await wait(150);
      return mock.getBudget(budgetId);
    }
    try {
      return await jsonFetch<Budget>(`/api/budget/${budgetId}`);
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
};
