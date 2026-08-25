import { Link } from "react-router-dom";
import { ArrowRight, ShieldHalf } from "lucide-react";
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
    <div className="min-h-screen bg-vault-bg text-blue-50">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Link to="/" className="flex items-center gap-2 text-sm font-semibold">
          <ShieldHalf className="text-blue-300" size={18} /> BoundedBuy
        </Link>
        <nav className="flex gap-4 text-sm text-blue-300/70">
          <Link to="/app" className="hover:text-blue-50">AI buyer</Link>
          <Link to="/merchant" className="text-blue-50">Merchant</Link>
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-6 pb-20">
        <p className="text-xs uppercase tracking-[0.18em] text-blue-300/60">Track 01 · Agentic commerce</p>
        <h1 className="mt-3 font-display text-4xl md:text-6xl">Northwind Home</h1>
        <p className="mt-4 max-w-2xl text-lg text-blue-200/70">
          This is the shop. A helper can buy from it the same way a person would: look at products,
          pick a list that fits the money, then pay with practice cards. No real money is charged.
        </p>

        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {[
            { k: "Clear product list", v: "Each item has a name, a price, and extras that often go with it." },
            { k: "Helpful extras", v: "After you pick something, the helper may add a matching item if it still fits the purse." },
            { k: "Safe spend", v: "The helper cannot go over the remaining money. History shows every yes and no." },
          ].map((row) => (
            <div key={row.k} className="rounded-2xl border border-blue-400/15 bg-blue-500/5 p-5">
              <h2 className="text-sm font-semibold">{row.k}</h2>
              <p className="mt-2 text-sm text-blue-300/60">{row.v}</p>
            </div>
          ))}
        </div>

        <div className="mt-10 grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-blue-400/15 bg-vault-panel p-6">
            <h2 className="text-sm font-semibold">Listing an AI buyer actually reads</h2>
            <pre className="mt-4 overflow-x-auto text-xs leading-relaxed text-blue-200">
              {JSON.stringify(listing, null, 2)}
            </pre>
          </div>
          <div className="rounded-2xl border border-blue-400/15 bg-vault-panel p-6">
            <h2 className="text-sm font-semibold">How to try it (simple)</h2>
            <ol className="mt-4 list-decimal space-y-3 pl-5 text-sm text-blue-200/70">
              <li>Open the buyer page. Write what you need (for example, restock the kitchen).</li>
              <li>Press Fill basket, check the list, then Approve and pay.</li>
              <li>You should see a message that payment is done, and remaining money goes down.</li>
              <li>Open History to see a written record of what happened.</li>
              <li>This is a practice shop. No real bank account is used.</li>
            </ol>
            <Link
              to="/app"
              className="mt-6 inline-flex items-center gap-2 rounded-full bg-blue-500 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-400"
            >
              Transact as an AI buyer <ArrowRight size={16} />
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
