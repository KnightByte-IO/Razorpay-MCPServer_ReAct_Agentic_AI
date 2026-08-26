import { fmtInrFromPaise } from "./utils";
import type { CatalogItem } from "./types";

const STORAGE_KEY = "bb_bills";

export type BillLine = {
  sku: string;
  name: string;
  price: number;
  price_label: string;
};

export type SavedBill = {
  bill_id: string;
  budget_id: string;
  created_at: number;
  items: BillLine[];
  total: number;
  total_label: string;
  remaining_label: string;
  payment_ref?: string;
  mode: "single" | "pool";
};

function readAll(): SavedBill[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedBill[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAll(bills: SavedBill[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(bills.slice(0, 80)));
}

export function listBills(budgetId?: string): SavedBill[] {
  const all = readAll();
  const filtered = budgetId ? all.filter((b) => b.budget_id === budgetId) : all;
  return [...filtered].sort((a, b) => b.created_at - a.created_at);
}

export function saveBill(input: {
  budget_id: string;
  items: CatalogItem[];
  remaining_label: string;
  payment_ref?: string;
  mode: "single" | "pool";
}): SavedBill {
  const total = input.items.reduce((s, i) => s + i.price, 0);
  const bill: SavedBill = {
    bill_id: `bill_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    budget_id: input.budget_id,
    created_at: Date.now(),
    items: input.items.map((i) => ({
      sku: i.sku,
      name: i.name,
      price: i.price,
      price_label: i.price_label,
    })),
    total,
    total_label: fmtInrFromPaise(total),
    remaining_label: input.remaining_label,
    payment_ref: input.payment_ref,
    mode: input.mode,
  };
  const next = [bill, ...readAll().filter((b) => b.bill_id !== bill.bill_id)];
  writeAll(next);
  return bill;
}
