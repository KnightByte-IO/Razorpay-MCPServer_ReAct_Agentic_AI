import { Link } from "react-router-dom";

export function SimpleGuide({ compact = false, onClose }: { compact?: boolean; onClose?: () => void }) {
  return (
    <section
      id="howto"
      className={
        compact
          ? "rounded-2xl border border-nw-line bg-white px-5 py-4 text-nw-ink shadow-lg"
          : "rounded-3xl border border-nw-line bg-white px-6 py-8 shadow-sm sm:px-10 sm:py-10"
      }
    >
      {!compact && (
        <>
          <h2 className="font-display text-4xl text-nw-ink md:text-5xl">In simple words</h2>
          <p className="mt-4 max-w-2xl text-lg leading-relaxed text-nw-muted">
            BoundedBuy is like giving a shopping helper a purse with a fixed amount of money.
            You say what you need. The helper picks products that fit. You check the list, then say yes.
            After you say yes, the test payment is made.
          </p>
          <p className="mt-3 max-w-2xl text-base text-nw-muted">
            The helper cannot spend more than what is left in the purse. Nobody is using real money
            here — this is only a practice shop.
          </p>
        </>
      )}

      {compact && (
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-nw-ink">How to shop</h2>
            <p className="mt-1 text-sm text-nw-muted">
              Search or browse, add to cart, or ask the assistant. Approve before pay.
            </p>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="shrink-0 rounded-lg px-2 py-1 text-xs font-medium text-nw-muted hover:bg-nw-bg"
            >
              Close
            </button>
          )}
        </div>
      )}

      <ol className={compact ? "mt-2 space-y-2 text-sm text-nw-muted" : "mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-4"}>
        {[
          { n: "1", t: "Find products", d: "Use search, categories, or the shopping assistant." },
          { n: "2", t: "Add to cart", d: "Tap add. Edit items in the cart on the right." },
          { n: "3", t: "Checkout", d: "Review, then pay once for the whole cart." },
          { n: "4", t: "Done", d: "Use Netbanking Success. Receipt opens in Bills." },
        ].map((s) => (
          <li key={s.n} className={compact ? "flex gap-2" : "rounded-2xl border border-nw-line bg-nw-bg/60 p-4"}>
            {compact ? (
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-nw-brand text-[11px] font-bold text-white">
                {s.n}
              </span>
            ) : (
              <div className="text-xs font-bold text-nw-brand">Step {s.n}</div>
            )}
            <div>
              <h3 className={compact ? "font-semibold text-nw-ink" : "mt-2 text-lg font-bold text-nw-ink"}>{s.t}</h3>
              <p className={compact ? "text-nw-muted" : "mt-2 text-sm text-nw-muted"}>{s.d}</p>
            </div>
          </li>
        ))}
      </ol>

      {!compact && (
        <p className="mt-10 text-sm text-nw-muted">
          Personal wallet = only you. Shared wallet = a family or team purse; some people may need to confirm.
          Change the purse amount on the wallet card, then press Save wallet.
        </p>
      )}

      {!compact && (
        <Link
          to="/app"
          className="mt-8 inline-flex rounded-xl bg-nw-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-nw-brandDark"
        >
          Try it now
        </Link>
      )}
    </section>
  );
}
