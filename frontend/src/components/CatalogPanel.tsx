import { useEffect, useRef, useState } from "react";
import { Search, Send, Loader2 } from "lucide-react";
import { Card } from "./ui/Card";
import { Button } from "./ui/Button";
import { cn } from "../lib/utils";
import type { CatalogItem } from "../lib/types";
import { CATEGORIES } from "../lib/catalog";

interface Props {
  catalog: CatalogItem[];
  busy: boolean;
  loading?: boolean;
  onFillBasket: (purpose: string, category: string, seedSku?: string) => void;
}

export function CatalogPanel({ catalog, busy, loading, onFillBasket }: Props) {
  const [intent, setIntent] = useState("");
  const [activeCategory, setActiveCategory] = useState<string>("kitchen");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const submitIntent = () => {
    if (!intent.trim() || busy) return;
    onFillBasket(intent.trim(), activeCategory);
    setIntent("");
  };

  const visible = catalog.filter((i) => i.category === activeCategory);
  const rows = visible.length > 0 ? visible : catalog;

  return (
    <Card className="flex h-full min-h-[480px] flex-col overflow-hidden">
      <div className="border-b border-nw-line px-5 py-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-nw-ink">Shop</h2>
            <p className="mt-0.5 text-sm text-nw-muted">
              Write what you need in ordinary words. The AI helper picks products from this shop. You can still add or remove before you pay.
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => onFillBasket(intent.trim() || `Restock ${activeCategory}`, activeCategory)}
            className="rounded-lg bg-nw-brand px-3 py-1.5 text-sm font-medium text-white hover:bg-nw-brandDark disabled:opacity-40"
          >
            Fill basket
          </button>
        </div>

        <div className="mt-4 flex items-center gap-2 rounded-xl border border-nw-line bg-nw-bg px-3 py-2.5">
          <Search size={16} className="shrink-0 text-nw-brand" />
          <input
            ref={inputRef}
            value={intent}
            onChange={(e) => setIntent(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submitIntent()}
            placeholder="e.g. 3 kitchen products and 2 electronics"
            className="flex-1 bg-transparent text-sm text-nw-ink placeholder:text-nw-muted focus:outline-none"
          />
          <Button variant="primary" className="h-8 px-3 py-1 text-xs" disabled={busy || !intent.trim()} onClick={submitIntent}>
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
          </Button>
        </div>

        <div className="mt-3 flex gap-1">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setActiveCategory(c)}
              className={cn(
                "rounded-full px-3 py-1 text-xs capitalize",
                activeCategory === c ? "bg-nw-brand text-white" : "text-nw-muted hover:text-nw-ink",
              )}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-[240px] flex-1 overflow-y-auto px-5 py-4">
        {loading || catalog.length === 0 ? (
          <p className="py-12 text-center text-sm text-nw-muted">Loading products…</p>
        ) : rows.length === 0 ? (
          <p className="py-12 text-center text-sm text-nw-muted">No products in this category yet.</p>
        ) : (
          <ul className="divide-y divide-blue-500/15">
            {rows.map((item) => (
              <li key={item.sku}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onFillBasket(`Buy ${item.name}`, item.category, item.sku)}
                  className="flex w-full items-center justify-between gap-4 py-3.5 text-left hover:bg-nw-soft disabled:opacity-40"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-nw-ink">{item.name}</p>
                    <p className="mt-0.5 text-xs capitalize text-nw-muted">
                      {item.category}
                      {item.complements?.length ? " · often bought with a complement" : ""}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm tabular-nums text-nw-ink">{item.price_label}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
