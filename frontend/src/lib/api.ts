import type { Budget, CatalogItem, DecideRequest, DecideResponse, ProposeResponse, AuditEntry, AttemptedStep } from "./types";
import { MOCK_CATALOG } from "./catalog";
import * as mock from "./mockEngine";

/**
 * Single switch between the two modes:
 *  - mock (default): everything runs client-side via mockEngine.ts,
 *    same rules guard.py/storage.py enforce, so the whole app works
 *    with zero backend running -- good for design review / demos.
 *  - live: every call below hits the real `boundedbuy serve` JSON API
 *    1:1 (see src/boundedbuy/webapp.py) through vite.config.ts's /api
 *    proxy in dev, or same-origin in a production build served from
 *    webapp.py's static root.
 *
 * Flip with `VITE_USE_MOCK=false npm run dev`, or just edit the
 * fallback below once you're wiring this up permanently.
 */
export const USE_MOCK = (import.meta.env.VITE_USE_MOCK ?? "true") !== "false";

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
    opts: { category?: string; forceSku?: string; goalText?: string; attempted: AttemptedStep[] },
  ): Promise<ProposeResponse> {
    if (USE_MOCK) {
      await wait(THINK_DELAY_MS);
      return mock.propose(budgetId, opts);
    }
    return jsonFetch<ProposeResponse>("/api/propose", {
      method: "POST",
      body: JSON.stringify({
        budget_id: budgetId,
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
};
