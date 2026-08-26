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
      <button type="button" className="absolute inset-0 bg-blue-950/80" onClick={onClose} aria-label="Close basket" />
      <div className="relative z-10 flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-blue-400/20 bg-vault-panel shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-blue-400/15 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-blue-50">Basket under your budget</h2>
            <p className="mt-1 text-xs text-blue-300/70">Purpose: {purpose}</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-blue-300 hover:text-blue-50">
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {basket.length === 0 ? (
            <p className="py-8 text-center text-sm text-blue-300/60">Nothing fits yet. Add an item below that is under the leftover amount.</p>
          ) : (
            <ul className="divide-y divide-blue-500/15">
              {basket.map((item) => (
                <li key={item.sku} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm text-blue-50">{item.name}</p>
                    <p className="text-xs capitalize text-blue-300/60">{item.category}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm tabular-nums text-blue-100">{item.price_label}</span>
                    <button type="button" disabled={busy} onClick={() => remove(item.sku)} className="rounded-md p-1 text-blue-300 hover:bg-blue-500/15 hover:text-blue-50">
                      <Minus size={14} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {addable.length > 0 && (
            <div className="mt-6">
              <p className="text-xs font-medium text-blue-300/80">Add more (still under leftover {fmtInrFromPaise(Math.max(0, leftover))})</p>
              <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto">
                {addable.slice(0, 12).map((item) => (
                  <li key={item.sku}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => add(item)}
                      className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-sm hover:bg-blue-500/10"
                    >
                      <span className="truncate text-blue-100">{item.name}</span>
                      <span className="ml-2 flex shrink-0 items-center gap-2 text-xs text-blue-300">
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

        <div className="border-t border-blue-400/15 px-5 py-4">
          <div className="mb-3 flex justify-between text-sm">
            <span className="text-blue-300/70">Basket total</span>
            <span className="font-medium text-blue-50">{fmtInrFromPaise(total)}</span>
          </div>
          <div className="mb-4 flex justify-between text-xs text-blue-300/60">
            <span>Still available after this</span>
            <span>{fmtInrFromPaise(Math.max(0, leftover))}</span>
          </div>
          {pool && promptPeople.length > 0 && (
            <div className="mb-4 rounded-xl border border-blue-400/20 bg-blue-950/40 px-3 py-3">
              <p className="text-xs font-medium text-blue-100">
                Shared purse — need {needK} approval{needK === 1 ? "" : "s"} ({alwaysCount} auto, {promptYes} confirmed)
              </p>
              <ul className="mt-2 space-y-2">
                {promptPeople.map((d) => (
                  <li key={d.delegation_id} className="flex items-center justify-between gap-2 text-sm">
                    <span className="text-blue-200">{d.name} must confirm</span>
                    <label className="flex items-center gap-2 text-xs text-blue-100">
                      <input
                        type="checkbox"
                        checked={Boolean(promptVotes[d.delegation_id])}
                        disabled={busy}
                        onChange={(e) => onPromptVote(d.delegation_id, e.target.checked)}
                      />
                      {d.name} says yes
                    </label>
                  </li>
                ))}
              </ul>
              {!poolReady && (
                <p className="mt-2 text-[11px] text-amber-300/80">Tick the people marked Must confirm, then pay.</p>
              )}
            </div>
          )}
          <p className="mb-3 text-[11px] leading-relaxed text-amber-200/80">
            In Razorpay, skip Cards if Continue stays stuck. Open <strong>Netbanking</strong>, pick any
            bank, then <strong>Success</strong>. Turn Brave Shields off on localhost or the card form never
            advances.
          </p>
          <div className="flex gap-2">
            <Button variant="ghost" className="flex-1" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" className="flex-1" disabled={busy || basket.length === 0 || leftover < 0 || !poolReady} onClick={onApprove}>
              {busy ? "Paying…" : "Approve and pay"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
