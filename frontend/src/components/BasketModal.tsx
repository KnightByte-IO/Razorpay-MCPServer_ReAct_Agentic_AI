import { X, Plus, Minus } from "lucide-react";
import { Button } from "./ui/Button";
import { basketTotal } from "../lib/fillBasket";
import { fmtInrFromPaise } from "../lib/utils";
import type { CatalogItem, Delegator } from "../lib/types";

interface Props {
  open: boolean;
  purpose: string;
  basket: CatalogItem[];
  catalog: CatalogItem[];
  remainingPaise: number;
  busy: boolean;
  pool?: { consensusK: number; delegators: Delegator[] } | null;
  promptVotes: Record<string, boolean>;
  onPromptVote: (delegationId: string, approve: boolean) => void;
  onClose: () => void;
  onChange: (next: CatalogItem[]) => void;
  onApprove: () => void;
}

export function BasketModal({
  open, purpose, basket, catalog, remainingPaise, busy, pool, promptVotes, onPromptVote, onClose, onChange, onApprove,
}: Props) {
  if (!open) return null;

  const total = basketTotal(basket);
  const leftover = remainingPaise - total;
  const inBasket = new Set(basket.map((i) => i.sku));
  const addable = catalog.filter((i) => !inBasket.has(i.sku) && i.price <= leftover);
  const promptPeople = pool?.delegators.filter((d) => d.vote_policy === "prompt") ?? [];
  const alwaysCount = pool?.delegators.filter((d) => d.vote_policy === "always").length ?? 0;
  const promptYes = promptPeople.filter((d) => promptVotes[d.delegation_id]).length;
  const approvals = alwaysCount + promptYes;
  const needK = pool?.consensusK ?? 0;
  const poolReady = !pool || approvals >= needK;

  const remove = (sku: string) => onChange(basket.filter((i) => i.sku !== sku));
  const add = (item: CatalogItem) => onChange([...basket, item]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button type="button" className="absolute inset-0 bg-nw-ink/40 backdrop-blur-[2px]" onClick={onClose} aria-label="Close basket" />
      <div className="relative z-10 flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-nw-line bg-nw-surface shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-nw-line px-5 py-4">
          <div>
            <h2 className="font-display text-2xl text-nw-ink">Checkout</h2>
            <p className="mt-1 text-xs text-nw-muted">Purpose: {purpose}</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-nw-muted hover:bg-nw-bg hover:text-nw-ink">
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {basket.length === 0 ? (
            <p className="py-8 text-center text-sm text-nw-muted">Your cart is empty.</p>
          ) : (
            <ul className="divide-y divide-nw-line">
              {basket.map((item) => (
                <li key={item.sku} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-nw-ink">{item.name}</p>
                    <p className="text-xs capitalize text-nw-muted">{item.category}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-bold tabular-nums text-nw-ink">{item.price_label}</span>
                    <button type="button" disabled={busy} onClick={() => remove(item.sku)} className="rounded-lg p-1 text-nw-muted hover:bg-nw-bg">
                      <Minus size={14} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {addable.length > 0 && (
            <div className="mt-6">
              <p className="text-xs font-semibold text-nw-muted">Add more (under {fmtInrFromPaise(Math.max(0, leftover))})</p>
              <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto">
                {addable.slice(0, 12).map((item) => (
                  <li key={item.sku}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => add(item)}
                      className="flex w-full items-center justify-between rounded-xl px-2 py-1.5 text-left text-sm hover:bg-nw-bg"
                    >
                      <span className="truncate text-nw-ink">{item.name}</span>
                      <span className="ml-2 flex shrink-0 items-center gap-2 text-xs text-nw-muted">
                        {item.price_label}
                        <Plus size={12} />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="border-t border-nw-line px-5 py-4">
          <div className="mb-3 flex justify-between text-sm">
            <span className="text-nw-muted">Total</span>
            <span className="font-bold text-nw-ink">{fmtInrFromPaise(total)}</span>
          </div>
          {pool && promptPeople.length > 0 && (
            <div className="mb-4 rounded-xl border border-nw-line bg-nw-bg px-3 py-3">
              <p className="text-xs font-semibold text-nw-ink">
                Shared wallet — need {needK} approval{needK === 1 ? "" : "s"}
              </p>
              <ul className="mt-2 space-y-2">
                {promptPeople.map((d) => (
                  <li key={d.delegation_id} className="flex items-center justify-between gap-2 text-sm">
                    <span className="text-nw-muted">{d.name} must confirm</span>
                    <label className="flex items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={Boolean(promptVotes[d.delegation_id])}
                        disabled={busy}
                        onChange={(e) => onPromptVote(d.delegation_id, e.target.checked)}
                      />
                      Yes
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="mb-3 text-[11px] text-nw-muted">
            Prefer <strong className="text-nw-ink">Netbanking to Success</strong> in Razorpay test checkout.
          </p>
          <div className="flex gap-2">
            <Button variant="ghost" className="flex-1 rounded-xl text-nw-muted hover:bg-nw-bg" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              className="flex-1 rounded-xl bg-nw-brand font-semibold text-white hover:bg-nw-brandDark"
              disabled={busy || basket.length === 0 || leftover < 0 || !poolReady}
              onClick={onApprove}
            >
              {busy ? "Paying…" : "Pay now"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
