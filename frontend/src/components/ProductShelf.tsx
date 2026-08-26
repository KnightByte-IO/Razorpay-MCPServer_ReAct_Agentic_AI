import { useState } from "react";
import { cn } from "../lib/utils";
import type { CatalogItem } from "../lib/types";
import { CATEGORIES } from "../lib/catalog";

interface Props {
  catalog: CatalogItem[];
  loading?: boolean;
  busy?: boolean;
  onPick: (item: CatalogItem) => void;
}

export function ProductShelf({ catalog, loading, busy, onPick }: Props) {
  const [cat, setCat] = useState<string>("kitchen");
  const rows = catalog.filter((i) => i.category === cat);

  return (
    <section className="rounded-[28px] border border-blue-400/15 bg-gradient-to-r from-blue-950/80 to-blue-900/20 p-4">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] uppercase tracking-[0.22em] text-blue-400/70">The shelf</p>
          <h2 className="text-lg font-semibold text-blue-50">Tap anything to drop it on your ticket</h2>
        </div>
        <div className="flex gap-1">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCat(c)}
              className={cn(
                "rounded-full px-3 py-1 text-xs capitalize",
                cat === c ? "bg-white text-blue-950" : "text-blue-300/70 hover:text-blue-50",
              )}
            >
              {c}
            </button>
          ))}
        </div>
      </div>
      <div className="flex gap-3 overflow-x-auto pb-2">
        {loading ? (
          <p className="px-2 py-8 text-sm text-blue-300/60">Loading the shelf…</p>
        ) : (
          rows.map((item) => (
            <button
              key={item.sku}
              type="button"
              disabled={busy}
              onClick={() => onPick(item)}
              className="w-44 shrink-0 rounded-2xl border border-blue-400/20 bg-blue-950/70 p-3 text-left hover:border-blue-300/50 hover:bg-blue-900/40 disabled:opacity-40"
            >
              <p className="line-clamp-2 min-h-[2.5rem] text-sm font-medium text-blue-50">{item.name}</p>
              <p className="mt-3 font-mono text-sm text-blue-200">{item.price_label}</p>
            </button>
          ))
        )}
      </div>
    </section>
  );
}
