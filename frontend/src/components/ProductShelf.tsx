import { useMemo, useState, type ReactNode } from "react";
import { Check, Star, CookingPot, NotebookPen, Cpu, Package } from "lucide-react";
import type { CatalogItem } from "../lib/types";

type Props = {
  catalog: CatalogItem[];
  loading?: boolean;
  busy?: boolean;
  onPick: (item: CatalogItem) => void;
  search: string;
  onSearch?: (q: string) => void;
};

const CATEGORIES = ["All", "Kitchen", "Stationery", "Electronics"] as const;

const TILE: Record<string, { tile: "green" | "slate"; icon: ReactNode }> = {
  kitchen: { tile: "green", icon: <CookingPot size={36} strokeWidth={1.5} /> },
  stationery: { tile: "green", icon: <NotebookPen size={36} strokeWidth={1.5} /> },
  electronics: { tile: "slate", icon: <Cpu size={36} strokeWidth={1.5} /> },
};

function normCat(c: string) {
  return c.trim().toLowerCase();
}

export function ProductShelf({ catalog, loading, busy, onPick, search }: Props) {
  const [cat, setCat] = useState<(typeof CATEGORIES)[number]>("All");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter((i) => {
      if (cat !== "All" && normCat(i.category) !== cat.toLowerCase()) return false;
      if (!q) return true;
      return (
        i.name.toLowerCase().includes(q) ||
        i.sku.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q)
      );
    });
  }, [catalog, cat, search]);

  return (
    <section className="nw-fade-up rounded-xl border border-nw-line/80 bg-nw-surface p-4 shadow-sm sm:p-5">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-nw-muted">Catalog</p>
          <h2 className="mt-0.5 text-xl font-semibold text-nw-ink">Choose what you need</h2>
        </div>
        <span className="text-[12px] font-medium text-nw-muted">
          {loading ? "Loading…" : `${filtered.length} items`}
        </span>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {CATEGORIES.map((c) => {
          const on = cat === c;
          return (
            <button
              key={c}
              type="button"
              onClick={() => setCat(c)}
              className={`rounded-lg px-3 py-1.5 text-[13px] font-medium transition ${
                on
                  ? "bg-nw-brand text-white"
                  : "border border-nw-line bg-nw-surface text-nw-muted hover:border-nw-brand hover:text-nw-ink"
              }`}
            >
              {c}
            </button>
          );
        })}
      </div>

      {loading ? (
        <p className="py-16 text-center text-[14px] text-nw-muted">Loading the shelf…</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {filtered.map((item, idx) => {
            const tile = TILE[normCat(item.category)] ?? {
              tile: "slate" as const,
              icon: <Package size={36} strokeWidth={1.5} />,
            };
            const rating = (3.6 + (item.price % 140) / 100).toFixed(1);
            const tileBg = tile.tile === "green" ? "bg-nw-tile-green" : "bg-nw-tile-slate";
            const iconColor = tile.tile === "green" ? "text-nw-brand" : "text-nw-accent";

            return (
              <article
                key={item.sku}
                className="group flex flex-col overflow-hidden rounded-xl border border-nw-line/80 bg-nw-surface transition hover:border-nw-brand/30 hover:shadow-md"
                style={{ animationDelay: `${Math.min(idx, 12) * 30}ms` }}
              >
                <div className={`relative flex h-[128px] items-center justify-center sm:h-[140px] ${tileBg}`}>
                  <div
                    className={`flex h-14 w-14 items-center justify-center rounded-xl border border-nw-line/60 bg-nw-surface shadow-sm ${iconColor}`}
                  >
                    {tile.icon}
                  </div>
                  <span className="absolute left-2.5 top-2.5 rounded-md border border-nw-line/80 bg-nw-surface/90 px-2 py-0.5 text-[10px] font-medium capitalize text-nw-muted">
                    {item.category}
                  </span>
                </div>

                <div className="flex flex-1 flex-col gap-1.5 p-3.5">
                  <h3 className="line-clamp-2 min-h-[2.5rem] text-[13px] font-semibold leading-snug text-nw-ink">
                    {item.name}
                  </h3>

                  <div className="flex items-center gap-1.5 text-[11px] text-nw-muted">
                    <Star size={11} className="text-nw-brand" fill="currentColor" />
                    <span className="font-semibold text-nw-ink">{rating}</span>
                    <span>· fits wallet</span>
                  </div>

                  <p className="mt-0.5 text-[16px] font-bold tracking-tight text-nw-ink">
                    {item.price_label}
                  </p>

                  <p className="flex items-center gap-1 text-[11px] font-medium text-nw-ok">
                    <Check size={12} /> Ready to add
                  </p>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onPick(item)}
                    className="mt-auto w-full rounded-lg bg-nw-brand py-2.5 text-[12px] font-semibold text-white transition hover:bg-nw-brandDark disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Add to cart
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {!loading && filtered.length === 0 && (
        <div className="rounded-lg bg-nw-bg py-14 text-center">
          <p className="text-[15px] font-semibold text-nw-ink">No matches</p>
          <p className="mt-1 text-[13px] text-nw-muted">Try another category or search</p>
        </div>
      )}
    </section>
  );
}
