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
      <div className="border-b border-blue-400/15 px-5 py-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-blue-50">Shop</h2>
            <p className="mt-0.5 text-sm text-blue-300/60">
              Write what you need in ordinary words. The AI helper picks products from this shop. You can still add or remove before you pay.
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => onFillBasket(intent.trim() || `Restock ${activeCategory}`, activeCategory)}
            className="rounded-lg bg-blue-500 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-400 disabled:opacity-40"
          >
            Fill basket
          </button>
        </div>

        <div className="mt-4 flex items-center gap-2 rounded-xl border border-blue-400/20 bg-blue-950/50 px-3 py-2.5">
          <Search size={16} className="shrink-0 text-blue-400" />
          <input
            ref={inputRef}
            value={intent}
            onChange={(e) => setIntent(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submitIntent()}
            placeholder="e.g. 3 kitchen products and 2 electronics"
            className="flex-1 bg-transparent text-sm text-blue-50 placeholder:text-blue-400/40 focus:outline-none"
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
                activeCategory === c ? "bg-blue-500 text-white" : "text-blue-300/70 hover:text-blue-100",
              )}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-[240px] flex-1 overflow-y-auto px-5 py-4">
        {loading || catalog.length === 0 ? (
          <p className="py-12 text-center text-sm text-blue-300/60">Loading products…</p>
        ) : rows.length === 0 ? (
          <p className="py-12 text-center text-sm text-blue-300/60">No products in this category yet.</p>
        ) : (
          <ul className="divide-y divide-blue-500/15">
            {rows.map((item) => (
              <li key={item.sku}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onFillBasket(`Buy ${item.name}`, item.category, item.sku)}
                  className="flex w-full items-center justify-between gap-4 py-3.5 text-left hover:bg-blue-500/10 disabled:opacity-40"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-blue-50">{item.name}</p>
                    <p className="mt-0.5 text-xs capitalize text-blue-300/60">
                      {item.category}
                      {item.complements?.length ? " · often bought with a complement" : ""}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm tabular-nums text-blue-100">{item.price_label}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
