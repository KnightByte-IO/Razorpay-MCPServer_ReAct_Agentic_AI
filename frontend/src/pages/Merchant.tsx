import { Link } from "react-router-dom";
import { ArrowRight, ShieldHalf } from "lucide-react";
import { ThemeToggle } from "../components/ThemeToggle";
import { MOCK_CATALOG } from "../lib/catalog";

export function Merchant() {
  const sample = MOCK_CATALOG.find((i) => i.sku === "KIT-007") ?? MOCK_CATALOG[0];
  const listing = {
    sku: sample.sku,
    name: sample.name,
    category: sample.category,
    price_label: sample.price_label,
    currency: "INR",
    merchant_id: sample.merchant_id ?? "merch_northwind",
    merchant_name: sample.merchant_name ?? "Northwind Home",
    complements: sample.complements ?? [],
    agent_blurb: sample.agent_blurb ?? sample.name,
  };

  return (
    <div className="theme-site">
      <header className="sticky top-0 z-20 border-b border-nw-line bg-nw-surface/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <Link to="/" className="flex items-center gap-2.5 text-sm font-bold text-nw-ink">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-nw-brand text-white">
              <ShieldHalf size={18} />
            </span>
            BoundedBuy
          </Link>
          <nav className="flex items-center gap-5 text-sm font-medium text-nw-muted">
            <Link to="/app" className="hover:text-nw-brand">Shop</Link>
            <Link to="/merchant" className="text-nw-brand">Merchant</Link>
            <ThemeToggle />
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-12 pb-20">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-nw-brand">Track 01 · Agentic commerce</p>
        <h1 className="mt-3 font-display text-4xl text-nw-ink md:text-6xl">Northwind Home</h1>
        <p className="mt-4 max-w-2xl text-lg text-nw-muted">
          This is the shop. A helper can buy from it the same way a person would: look at products,
          pick a list that fits the money, then pay with practice cards. No real money is charged.
        </p>

        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {[
            { k: "Clear product list", v: "Each item has a name, a price, and extras that often go with it." },
            { k: "Helpful extras", v: "After you pick something, the helper may add a matching item if it still fits the purse." },
            { k: "Safe spend", v: "The helper cannot go over the remaining money. History shows every yes and no." },
          ].map((row) => (
            <div key={row.k} className="rounded-2xl border border-nw-line bg-white p-5 shadow-sm">
              <h2 className="text-sm font-bold text-nw-ink">{row.k}</h2>
              <p className="mt-2 text-sm text-nw-muted">{row.v}</p>
            </div>
          ))}
        </div>

        <div className="mt-10 grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-nw-line bg-white p-6 shadow-sm">
            <h2 className="text-sm font-bold text-nw-ink">Listing an AI buyer actually reads</h2>
            <pre className="mt-4 overflow-x-auto rounded-xl bg-nw-bg p-4 text-xs leading-relaxed text-nw-ink">
              {JSON.stringify(listing, null, 2)}
            </pre>
          </div>
          <div className="rounded-2xl border border-nw-line bg-white p-6 shadow-sm">
            <h2 className="text-sm font-bold text-nw-ink">How to try it</h2>
            <ol className="mt-4 list-decimal space-y-3 pl-5 text-sm text-nw-muted">
              <li>Open the shop. Write what you need (for example, restock the kitchen).</li>
              <li>Fill the basket, check the list, then approve and pay.</li>
              <li>You should see that payment is done, and remaining money goes down.</li>
              <li>Open Orders / History to see a written record.</li>
              <li>This is a practice shop. No real bank account is used.</li>
            </ol>
            <Link
              to="/app"
              className="mt-6 inline-flex items-center gap-2 rounded-xl bg-nw-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-nw-brandDark"
            >
              Open as AI buyer <ArrowRight size={16} />
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
