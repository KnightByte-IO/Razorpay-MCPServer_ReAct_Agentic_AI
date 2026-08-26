import { Link } from "react-router-dom";

export function SimpleGuide({ compact = false, onClose }: { compact?: boolean; onClose?: () => void }) {
  return (
    <section id="howto" className={compact ? "rounded-2xl border border-blue-400/15 bg-vault-panel px-5 py-4" : ""}>
      {!compact && (
        <>
          <h2 className="font-display text-4xl md:text-5xl">In simple words</h2>
          <p className="mt-4 max-w-2xl text-lg leading-relaxed text-blue-200/70">
            BoundedBuy is like giving a shopping helper a purse with a fixed amount of money.
            You say what you need. The helper picks products that fit that amount. You check the list,
            take things out or add things, then say yes. After you say yes, the test payment is made
            for you, and you see a message that it is done.
          </p>
          <p className="mt-3 max-w-2xl text-base text-blue-300/70">
            The helper cannot spend more than what is left in the purse. If a payment fails, the money
            is put back. Nobody is using real money here — this is only a practice shop.
          </p>
        </>
      )}

      {compact && (
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-blue-50">How to use this (simple)</h2>
            <p className="mt-1 text-sm text-blue-300/70">
              Tell the helper what you need. It fills a basket that fits your money. You edit the list, then approve. Payment happens by itself and a message appears.
            </p>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="shrink-0 rounded-lg px-2 py-1 text-xs text-blue-300/70 hover:bg-blue-500/10 hover:text-blue-50"
            >
              Close
            </button>
          )}
        </div>
      )}

      <ol className={compact ? "mt-2 space-y-2 text-sm text-blue-200/80" : "mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-4"}>
        {[
          { n: "1", t: "Write what you need", d: "Example: “restock the kitchen for a week”. Send it in the chat. Then say “yes” or “all under my budget”." },
          { n: "2", t: "Check the ticket", d: "Items appear on the right. Remove with minus, or tap the shelf to add more." },
          { n: "3", t: "Say yes", d: "Press Review and pay, then Approve and pay. One checkout covers the whole list." },
          { n: "4", t: "See it is done", d: "In Razorpay use Netbanking → Success if the card Continue button does nothing. A blue message then says payment is done." },
        ].map((s) => (
          <li key={s.n} className={compact ? "flex gap-2" : ""}>
            {!compact && <div className="text-xs font-medium text-blue-400">Step {s.n}</div>}
            {compact && <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-500 text-[11px] font-semibold text-white">{s.n}</span>}
            <div>
              <h3 className={compact ? "font-medium text-blue-50" : "mt-2 text-lg font-semibold"}>{s.t}</h3>
              <p className={compact ? "text-blue-300/70" : "mt-2 text-sm text-blue-200/60"}>{s.d}</p>
            </div>
          </li>
        ))}
      </ol>

      {!compact && (
        <p className="mt-10 text-sm text-blue-300/70">
          Personal wallet = only you. Shared wallet = a family or team purse; some people may need to confirm.
          You can change the purse amount and the people on the wallet card at the top. Press Save wallet.
        </p>
      )}

      {!compact && (
        <Link
          to="/app"
          className="mt-8 inline-flex rounded-full bg-blue-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-400"
        >
          Try it now
        </Link>
      )}
    </section>
  );
}
