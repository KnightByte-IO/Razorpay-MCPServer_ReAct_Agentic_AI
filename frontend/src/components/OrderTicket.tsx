import { ShoppingBag, ShieldCheck, X, Package } from "lucide-react";
import { fmtInrFromPaise } from "../lib/utils";
import { basketTotal } from "../lib/fillBasket";
import type { CatalogItem } from "../lib/types";

interface Props {
  remainingPaise: number;
  basket: CatalogItem[];
  onRemove: (sku: string) => void;
  onReview: () => void;
  busy?: boolean;
}

export function OrderTicket({ remainingPaise, basket, onRemove, onReview, busy }: Props) {
  const total = basketTotal(basket);
  const leftover = remainingPaise - total;
  const over = leftover < 0;
  const empty = basket.length === 0;

  return (
    <aside className="nw-fade-up lg:sticky lg:top-[5.5rem]">
      <div className="overflow-hidden rounded-2xl border border-nw-line/80 bg-nw-surface/95 shadow-[0_1px_2px_rgba(20,32,28,0.04)] backdrop-blur-sm">
        <div className="flex items-center gap-2.5 border-b border-nw-line/80 px-4 py-3.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-nw-soft text-nw-brand">
            <ShoppingBag size={16} />
          </span>
          <h2 className="text-[15px] font-semibold text-nw-ink">Cart · {basket.length}</h2>
        </div>

        <div className="border-b border-nw-line/80 bg-nw-bg/50 px-4 py-2.5 text-[12px]">
          <span className="text-nw-muted">Wallet left </span>
          <span className="font-bold text-nw-ok">{fmtInrFromPaise(remainingPaise)}</span>
        </div>

        {empty ? (
          <div className="px-4 py-11 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-nw-soft text-nw-brand">
              <ShoppingBag size={20} />
            </div>
            <p className="text-[14px] font-semibold text-nw-ink">Cart is empty</p>
            <p className="mt-1 text-[12px] text-nw-muted">Pick items from the catalog</p>
          </div>
        ) : (
          <ul className="max-h-[280px] divide-y divide-nw-line/60 overflow-y-auto">
            {basket.map((item) => (
              <li key={item.sku} className="flex gap-3 px-4 py-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-nw-soft text-nw-brand">
                  <Package size={18} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-[12px] font-semibold leading-snug text-nw-ink">
                    {item.name}
                  </p>
                  <p className="mt-0.5 text-[13px] font-bold text-nw-ink">{item.price_label}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onRemove(item.sku)}
                  disabled={busy}
                  className="shrink-0 self-start rounded-lg p-1 text-nw-muted hover:bg-red-50 hover:text-nw-warn disabled:opacity-40"
                  aria-label={`Remove ${item.name}`}
                >
                  <X size={15} />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="space-y-2.5 border-t border-nw-line/80 px-4 py-4">
          <div className="flex justify-between text-[13px]">
            <span className="text-nw-muted">Subtotal</span>
            <span className="font-semibold text-nw-ink">{fmtInrFromPaise(total)}</span>
          </div>
          <div className="flex justify-between border-t border-dashed border-nw-line pt-2.5 text-[15px]">
            <span className="font-semibold text-nw-ink">Total</span>
            <span className="font-bold text-nw-ink">{fmtInrFromPaise(total)}</span>
          </div>
          {over && (
            <p className="text-[11px] font-semibold text-nw-warn">
              Over wallet — remove items or raise the limit
            </p>
          )}
          <p className="flex items-center gap-1.5 text-[11px] text-nw-muted">
            <ShieldCheck size={12} className="text-nw-ok" />
            Charged only after you approve
          </p>
          <button
            type="button"
            disabled={empty || over || busy}
            onClick={onReview}
            className={
              empty || over || busy
                ? "w-full cursor-not-allowed rounded-xl bg-nw-line py-3 text-[13px] font-semibold text-nw-muted"
                : "w-full rounded-xl bg-nw-brand py-3 text-[13px] font-semibold text-white transition hover:bg-nw-brandDark"
            }
          >
            Checkout
          </button>
        </div>
      </div>
    </aside>
  );
}
