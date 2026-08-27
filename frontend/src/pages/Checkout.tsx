import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { motion } from "framer-motion";
import { CreditCard, Lock, ShieldHalf } from "lucide-react";
import { api } from "../lib/api";
import { Button } from "../components/ui/Button";
import { ThemeToggle } from "../components/ThemeToggle";
import type { PaymentIntent, PayConfirmResponse } from "../lib/types";

export function Checkout() {
  const { paymentId = "" } = useParams();
  const navigate = useNavigate();
  const [intent, setIntent] = useState<PaymentIntent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<PayConfirmResponse | null>(null);
  const [card, setCard] = useState("4111 1111 1111 1111");
  const [exp, setExp] = useState("12 / 28");
  const [cvc, setCvc] = useState("123");
  const [name, setName] = useState("Alexandra Chen");

  useEffect(() => {
    api.getPayment(paymentId).then(setIntent).catch((e) => setError(e.message));
  }, [paymentId]);

  const pay = async () => {
    const spend = sessionStorage.getItem(`bb_spend_${intent?.budget_id}`) ?? "";
    setBusy(true);
    setError(null);
    try {
      const result = await api.settlePayment({
        payment_id: paymentId,
        spend_token: spend,
        card_number: card,
        principal_id: "you",
      });
      if (result.status === "needs_checkout") {
        setError(result.detail);
        return;
      }
      setDone(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : "payment failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="theme-site">
      <header className="border-b border-nw-line bg-nw-surface/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-lg items-center justify-between px-6 py-4">
          <Link to="/" className="flex items-center gap-2 text-sm font-bold text-nw-ink">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-nw-brand text-white">
              <ShieldHalf size={16} />
            </span>
            BoundedBuy Pay
          </Link>
          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1 text-[11px] font-medium text-nw-muted">
              <Lock size={12} /> Test acquirer
            </span>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-lg px-6 py-10 pb-16">
        {error && !intent && <p className="font-medium text-nw-warn">{error}</p>}
        {intent && !done && (
          <>
            <p className="text-xs font-bold uppercase tracking-widest text-nw-brand">Complete purchase</p>
            <h1 className="mt-2 font-display text-4xl text-nw-ink">{intent.name}</h1>
            <p className="mt-1 tabular-nums text-2xl font-bold text-nw-brand">{intent.cost_label}</p>
            <p className="mt-2 text-sm text-nw-muted">SKU {intent.sku} · hold reserved against your wallet</p>

            <motion.div
              initial={{ y: 12, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              className="mt-8 rounded-3xl border border-nw-line bg-white p-6 shadow-sm"
            >
              <div className="flex items-center justify-between text-nw-muted">
                <CreditCard size={22} className="text-nw-brand" />
                <span className="text-[10px] font-bold uppercase tracking-widest">Razorpay test · PAN</span>
              </div>
              <input
                className="mt-8 w-full border-b border-nw-line bg-transparent tabular-nums text-xl tracking-[0.18em] text-nw-ink outline-none placeholder:text-nw-muted"
                value={card}
                onChange={(e) => setCard(e.target.value)}
                inputMode="numeric"
              />
              <div className="mt-6 grid grid-cols-2 gap-4 text-sm">
                <label className="font-medium text-nw-muted">
                  Exp
                  <input className="mt-1 w-full border-b border-nw-line bg-transparent tabular-nums text-nw-ink outline-none" value={exp} onChange={(e) => setExp(e.target.value)} />
                </label>
                <label className="font-medium text-nw-muted">
                  CVC
                  <input className="mt-1 w-full border-b border-nw-line bg-transparent tabular-nums text-nw-ink outline-none" value={cvc} onChange={(e) => setCvc(e.target.value)} />
                </label>
              </div>
              <label className="mt-4 block text-sm font-medium text-nw-muted">
                Name on card
                <input className="mt-1 w-full border-b border-nw-line bg-transparent text-nw-ink outline-none" value={name} onChange={(e) => setName(e.target.value)} />
              </label>
            </motion.div>

            <p className="mt-4 text-[11px] leading-relaxed text-nw-muted">
              {intent.razorpay
                ? "Pay with Razorpay Checkout in test mode. Success card: 4111 1111 1111 1111. Any future expiry and CVV. This is not live money."
                : "Offline simulator: 4111…1111 captures. 4000 0000 0000 0002 declines and the hold is put back. Add rzp_test_ keys to use real Razorpay Orders + Checkout."}
            </p>
            {error && <p className="mt-3 text-sm font-medium text-nw-warn">{error}</p>}
            <Button variant="primary" className="mt-6 w-full py-3" disabled={busy || intent.status !== "requires_payment"} onClick={pay}>
              {busy ? "Opening Razorpay…" : intent.razorpay ? `Pay ${intent.cost_label} with Razorpay` : `Pay ${intent.cost_label}`}
            </Button>
          </>
        )}

        {done && (
          <div className="mt-10 rounded-3xl border border-nw-line bg-white p-8 text-center shadow-sm">
            <p className={`text-sm font-bold uppercase tracking-widest ${done.ok ? "text-nw-ok" : "text-nw-warn"}`}>
              {done.status}
            </p>
            <h2 className="mt-3 font-display text-4xl text-nw-ink">{done.ok ? "Captured" : "Not charged"}</h2>
            <p className="mt-3 text-nw-muted">{done.detail}</p>
            <p className="mt-2 tabular-nums font-bold text-nw-brand">Wallet remaining {done.remaining_label}</p>
            <button
              type="button"
              className="mt-8 rounded-xl bg-nw-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-nw-brandDark"
              onClick={() => {
                const m = sessionStorage.getItem("bb_mode") || "single";
                if (done.ok) sessionStorage.setItem("bb_agent_continue", "1");
                navigate(`/app?mode=${m}`);
              }}
            >
              Back to shop
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
