import { Button } from "./ui/Button";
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

  return (
    <aside className="relative lg:sticky lg:top-24">
      <div className="rotate-1 rounded-[28px] bg-gradient-to-b from-blue-100 to-blue-200 p-[1px] shadow-[0_20px_50px_rgba(0,0,0,0.35)]">
        <div className="-rotate-1 rounded-[27px] bg-[#e8eef9] px-5 py-5 text-blue-950">
          <p className="text-[10px] font-semibold uppercase tracking-[0.28em] text-blue-700/70">Counter ticket</p>
          <h2 className="mt-1 font-display text-3xl text-blue-950">Your order</h2>
          <p className="mt-1 text-xs text-blue-800/70">Purse {fmtInrFromPaise(remainingPaise)} · after ticket {fmtInrFromPaise(Math.max(0, leftover))}</p>

          <ul className="mt-4 min-h-[8rem] space-y-2 border-y border-dashed border-blue-400/50 py-3">
            {basket.length === 0 && (
              <li className="text-sm text-blue-800/60">Empty. Chat or tap the shelf.</li>
            )}
            {basket.map((item) => (
              <li key={item.sku} className="flex items-start justify-between gap-2 text-sm">
                <span className="min-w-0 leading-snug">{item.name}</span>
                <button
                  type="button"
                  className="shrink-0 font-mono text-xs text-blue-700 underline"
                  onClick={() => onRemove(item.sku)}
                >
                  {item.price_label} ×
                </button>
              </li>
            ))}
          </ul>

          <div className="mt-3 flex justify-between text-sm font-semibold">
            <span>Now</span>
            <span className="font-mono">{fmtInrFromPaise(total)}</span>
          </div>
          <Button
            variant="primary"
            className="mt-4 w-full bg-blue-950 text-white hover:bg-blue-800"
            disabled={busy || basket.length === 0 || leftover < 0}
            onClick={onReview}
          >
            Review and pay
          </Button>
          <p className="mt-2 text-center text-[10px] text-blue-800/55">Not charged until you approve</p>
        </div>
      </div>
    </aside>
  );
}
