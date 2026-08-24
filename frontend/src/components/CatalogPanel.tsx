import { useState } from "react";
import { motion } from "framer-motion";
import { Sparkles, Send, Loader2, ShoppingBag } from "lucide-react";
import { Card, CardHeader } from "./ui/Card";
import { Button } from "./ui/Button";
import { cn } from "../lib/utils";
import type { CatalogItem } from "../lib/types";
import { CATEGORIES } from "../lib/catalog";

interface Props {
  catalog: CatalogItem[];
  busy: boolean;
  onIntent: (opts: { category?: string; forceSku?: string; goalText?: string }) => void;
}

export function CatalogPanel({ catalog, busy, onIntent }: Props) {
  const [intent, setIntent] = useState("");
  const [activeCategory, setActiveCategory] = useState<string>("kitchen");

  const submitIntent = () => {
    if (!intent.trim() || busy) return;
    onIntent({ goalText: intent.trim() });
    setIntent("");
  };

  return (
    <Card className="flex h-full flex-col overflow-hidden">
      <CardHeader
        title="Storefront"
        subtitle="Let the agent shop within budget, or point it at one item directly"
      />

      <div className="border-b border-vault-border px-5 py-4">
        <label className="mb-2 block text-[11px] font-medium uppercase tracking-wider text-white/40">
          Let Agent Purchase
        </label>
        <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/30 px-3 py-2 focus-within:border-sky-500/50">
          <Sparkles size={16} className="shrink-0 text-sky-400" />
          <input
            value={intent}
            onChange={(e) => setIntent(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submitIntent()}
            placeholder='"Buy office supplies for under ₹1,500"'
            className="flex-1 bg-transparent text-sm text-white placeholder:text-white/25 focus:outline-none"
          />
          <Button variant="primary" className="px-3 py-1.5" disabled={busy || !intent.trim()} onClick={submitIntent}>
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
          </Button>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              onClick={() => {
                setActiveCategory(c);
                onIntent({ category: c });
              }}
              disabled={busy}
              className={cn(
                "rounded-full border px-3 py-1 text-xs capitalize transition-colors",
                activeCategory === c ? "border-sky-500/50 bg-sky-500/10 text-sky-300" : "border-white/10 text-white/50 hover:border-white/25",
              )}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4">
        <div className="grid grid-cols-2 gap-3">
          {catalog.map((item, i) => (
            <motion.button
              key={item.sku}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.02 }}
              whileHover={{ y: -2 }}
              disabled={busy}
              onClick={() => onIntent({ forceSku: item.sku })}
              className="group flex flex-col items-start rounded-xl border border-white/10 bg-white/[0.02] p-3 text-left transition-colors hover:border-sky-500/40 hover:bg-sky-500/[0.04] disabled:opacity-40"
            >
              <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-lg bg-white/5 text-white/40 group-hover:text-sky-300">
                <ShoppingBag size={16} />
              </div>
              <p className="text-xs font-medium leading-snug text-white/85">{item.name}</p>
              <div className="mt-2 flex w-full items-center justify-between">
                <span className="font-mono text-[10px] text-white/25">{item.sku}</span>
                <span className="font-mono text-sm font-semibold text-white">{item.price_label}</span>
              </div>
            </motion.button>
          ))}
        </div>
      </div>
    </Card>
  );
}
