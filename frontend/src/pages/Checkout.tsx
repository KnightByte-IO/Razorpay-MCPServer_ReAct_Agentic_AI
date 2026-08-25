import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { motion } from "framer-motion";
import { CreditCard, Lock, ShieldHalf } from "lucide-react";
import { api } from "../lib/api";
import { Button } from "../components/ui/Button";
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
    <div className="min-h-screen bg-vault-bg text-blue-50">
      <header className="mx-auto flex max-w-lg items-center justify-between px-6 py-5">
        <Link to="/" className="flex items-center gap-2 text-sm font-semibold">
          <ShieldHalf className="text-blue-300" size={18} /> BoundedBuy Pay
        </Link>
        <span className="flex items-center gap-1 text-[11px] text-white/40">
          <Lock size={12} /> Test acquirer
        </span>
      </header>

      <main className="mx-auto max-w-lg px-6 pb-16">
        {error && !intent && <p className="text-blue-300">{error}</p>}
        {intent && !done && (
          <>
            <p className="text-xs uppercase tracking-widest text-white/35">Complete purchase</p>
            <h1 className="mt-2 font-display text-4xl">{intent.name}</h1>
            <p className="mt-1 font-mono text-2xl text-blue-300">{intent.cost_label}</p>
            <p className="mt-2 text-sm text-white/40">SKU {intent.sku} · hold already reserved against your vault</p>

            <motion.div
              initial={{ y: 12, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              className="mt-8 rounded-3xl border border-blue-400/20 bg-gradient-to-br from-blue-900 to-blue-950 p-6"
            >
              <div className="flex items-center justify-between text-white/60">
                <CreditCard size={22} />
                        <span className="text-[10px] uppercase tracking-widest">Razorpay test-mode · PAN</span>
              </div>
              <input
                className="mt-8 w-full bg-transparent font-mono text-xl tracking-[0.18em] outline-none placeholder:text-white/20"
                value={card}
                onChange={(e) => setCard(e.target.value)}
                inputMode="numeric"
              />
              <div className="mt-6 grid grid-cols-2 gap-4 text-sm">
                <label className="text-white/40">
                  Exp
                  <input className="mt-1 w-full bg-transparent font-mono text-white outline-none" value={exp} onChange={(e) => setExp(e.target.value)} />
                </label>
                <label className="text-white/40">
                  CVC
                  <input className="mt-1 w-full bg-transparent font-mono text-white outline-none" value={cvc} onChange={(e) => setCvc(e.target.value)} />
                </label>
              </div>
              <label className="mt-4 block text-sm text-white/40">
                Name on card
                <input className="mt-1 w-full bg-transparent text-white outline-none" value={name} onChange={(e) => setName(e.target.value)} />
              </label>
            </motion.div>

            <p className="mt-4 text-[11px] leading-relaxed text-white/35">
              {intent.razorpay
                ? "Pay with Razorpay Checkout in test mode. Success card: 4111 1111 1111 1111. Any future expiry and CVV. This is not live money."
                : "Offline simulator: 4111…1111 captures. 4000 0000 0000 0002 declines and the hold is put back. Add rzp_test_ keys to use real Razorpay Orders + Checkout."}
            </p>
            {error && <p className="mt-3 text-sm text-blue-300">{error}</p>}
            <Button variant="primary" className="mt-6 w-full py-3" disabled={busy || intent.status !== "requires_payment"} onClick={pay}>
              {busy ? "Opening Razorpay…" : intent.razorpay ? `Pay ${intent.cost_label} with Razorpay` : `Pay ${intent.cost_label}`}
            </Button>
          </>
        )}

        {done && (
          <div className="mt-10 rounded-3xl border border-blue-400/20 bg-blue-500/5 p-8 text-center">
            <p className={`text-sm uppercase tracking-widest ${done.ok ? "text-blue-300" : "text-blue-400"}`}>
              {done.status}
            </p>
            <h2 className="mt-3 font-display text-4xl">{done.ok ? "Captured" : "Not charged"}</h2>
            <p className="mt-3 text-white/50">{done.detail}</p>
            <p className="mt-2 font-mono text-blue-300">Vault remaining {done.remaining_label}</p>
            <button
              type="button"
              className="mt-8 rounded-full bg-blue-500 px-5 py-2.5 text-sm font-semibold text-white"
              onClick={() => {
                const m = sessionStorage.getItem("bb_mode") || "single";
                if (done.ok) sessionStorage.setItem("bb_agent_continue", "1");
                navigate(`/app?mode=${m}`);
              }}
            >
              Back to vault
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
