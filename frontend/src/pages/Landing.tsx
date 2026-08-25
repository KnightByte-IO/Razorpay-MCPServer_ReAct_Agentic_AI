import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { SimpleGuide } from "../components/SimpleGuide";
import {
  ArrowRight,
  ShieldHalf,
  Lock,
  GitBranch,
  ScrollText,
  Wallet,
  Sparkles,
  CreditCard,
} from "lucide-react";

export function Landing() {
  return (
    <div className="min-h-screen bg-vault-bg text-blue-50">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,rgba(37,99,235,0.28),transparent_55%)]" />
      <Nav />
      <Hero />
      <SimpleHow />
      <Logos />
      <Features />
      <How />
      <Cta />
      <Footer />
    </div>
  );
}

function Nav() {
  return (
    <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
      <Link to="/" className="flex items-center gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-500/20 text-blue-300 ring-1 ring-blue-400/40">
          <ShieldHalf size={18} />
        </span>
        <span className="text-sm font-semibold tracking-tight">BoundedBuy</span>
      </Link>
      <nav className="hidden items-center gap-8 text-sm text-blue-200/70 md:flex">
        <a href="#howto" className="hover:text-white">How to use</a>
        <a href="#product" className="hover:text-white">Product</a>
        <Link to="/merchant" className="hover:text-white">Merchant</Link>
      </nav>
      <Link
        to="/app"
        className="rounded-full bg-blue-500 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-400"
      >
        Open as AI buyer
      </Link>
    </header>
  );
}

function Hero() {
  return (
    <section className="relative mx-auto max-w-6xl px-6 pb-20 pt-10 md:pt-16">
      <motion.p
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-5 inline-flex items-center gap-2 rounded-full border border-blue-400/20 bg-blue-500/10 px-3 py-1 text-[11px] uppercase tracking-[0.18em] text-blue-200"
      >
        Track 01 · AI Growth &amp; Agentic Commerce
      </motion.p>
      <motion.h1
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.05 }}
        className="max-w-4xl font-display text-5xl font-normal leading-[1.05] tracking-tight md:text-7xl"
      >
        An AI shopping helper with a fixed purse.
        <span className="block text-blue-300/50">You say what you need. It cannot spend more than you allow.</span>
      </motion.h1>
      <p className="mt-6 max-w-xl text-lg leading-relaxed text-blue-200/70">
        You write a short description of what you want to buy. A helper fills a shopping list that
        fits your remaining money. You add or remove items, then approve. Payment is done for you,
        and you get a message when it is finished. This is practice money only — not a real bank charge.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link
          to="/app"
          className="inline-flex items-center gap-2 rounded-full bg-blue-500 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-400"
        >
          Launch as AI buyer <ArrowRight size={16} />
        </Link>
        <a href="#howto" className="inline-flex items-center gap-2 rounded-full border border-blue-400/25 px-5 py-3 text-sm text-blue-200 hover:text-blue-50">
          How to use
        </a>
      </div>
      <div className="mt-16 overflow-hidden rounded-3xl border border-blue-400/15 bg-gradient-to-b from-blue-500/15 to-transparent p-1">
        <div className="rounded-[22px] bg-blue-950/80 p-6 md:p-10">
          <div className="grid gap-4 md:grid-cols-3">
            {[
              { k: "You write", v: "What you need, in plain words" },
              { k: "Helper shops", v: "A list that fits your money" },
              { k: "You approve", v: "Then payment is done for you" },
            ].map((row) => (
              <div key={row.k} className="rounded-2xl border border-blue-400/15 bg-blue-500/5 p-5">
                <div className="text-xs uppercase tracking-widest text-blue-300">{row.k}</div>
                <div className="mt-2 text-lg font-medium">{row.v}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function SimpleHow() {
  return (
    <div className="mx-auto max-w-6xl px-6 pb-8">
      <SimpleGuide />
    </div>
  );
}

function Logos() {
  return (
    <p className="mx-auto max-w-6xl px-6 pb-16 text-center text-[11px] uppercase tracking-[0.22em] text-blue-400/40">
      You write · Helper shops · You check · Payment done
    </p>
  );
}

function Features() {
  const items = [
    { icon: Lock, title: "A fixed purse", body: "The helper cannot spend more than what is left. If payment fails, the money is put back." },
    { icon: GitBranch, title: "Your money or shared money", body: "Personal is only you. Shared is a family or team purse. You can ask more than one person to say yes." },
    { icon: ScrollText, title: "A written record", body: "Every yes, no, and payment is saved so you can see what happened later." },
    { icon: CreditCard, title: "You approve first", body: "Nothing is charged until you say yes on the basket. Then the test payment is done for you." },
    { icon: Wallet, title: "A clear price list", body: "The helper reads a product list with names and prices. It does not guess the price." },
    { icon: Sparkles, title: "Helpful extras", body: "If something fits, the helper may add a matching extra — still only if it fits the remaining money." },
    { icon: CreditCard, title: "Talk, then shop", body: "Write what you need in plain words, or tap a product. Both fill the same basket." },
  ];
  return (
    <section id="product" className="mx-auto max-w-6xl px-6 pb-24">
      <h2 className="font-display text-4xl md:text-5xl">What this is for</h2>
      <p className="mt-3 max-w-lg text-blue-200/60">A shop where a helper can buy for you — but only with the money you already set aside.</p>
      <div className="mt-10 grid gap-4 md:grid-cols-3">
        {items.map(({ icon: Icon, title, body }) => (
          <div key={title} className="rounded-2xl border border-blue-400/15 bg-blue-500/5 p-6">
            <Icon className="text-blue-300" size={20} />
            <h3 className="mt-4 text-base font-semibold">{title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-blue-200/60">{body}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function How() {
  const steps = [
    { n: "01", t: "The helper looks at the shop", d: "It uses a product list with real prices. It does not invent a price." },
    { n: "02", t: "It suggests a basket", d: "It picks items that match what you wrote and still fit the remaining money." },
    { n: "03", t: "A lock on the money", d: "The amount is set aside first. If this is a shared purse, the people you chose may need to agree." },
    { n: "04", t: "Pay or put back", d: "If the test payment works, the money is used. If it fails, the money is returned to the purse." },
  ];
  return (
    <section id="how" className="border-y border-blue-400/15 bg-blue-950/40 py-20">
      <div className="mx-auto max-w-6xl px-6">
        <h2 className="font-display text-4xl">What happens behind the button</h2>
        <div className="mt-10 grid gap-6 md:grid-cols-4">
          {steps.map((s) => (
            <div key={s.n}>
              <div className="font-mono text-xs text-blue-400">{s.n}</div>
              <h3 className="mt-2 text-lg font-semibold">{s.t}</h3>
              <p className="mt-2 text-sm text-blue-200/60">{s.d}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Cta() {
  return (
    <section id="bar" className="mx-auto max-w-6xl px-6 py-24 text-center">
      <h2 className="font-display text-4xl md:text-6xl">Ready to try</h2>
      <p className="mx-auto mt-4 max-w-lg text-blue-200/60">
        Open the wallet, write what you need, fill a basket, and approve. Open History any time to see
        a simple record of what was approved or refused. This is practice money only.
      </p>
      <Link
        to="/app"
        className="mt-8 inline-flex items-center gap-2 rounded-full bg-blue-500 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-400"
      >
        Enter BoundedBuy <ArrowRight size={16} />
      </Link>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-blue-400/15 px-6 py-8 text-center text-xs text-blue-400/40">
      BoundedBuy · Track 01 agentic commerce · Razorpay test-mode only · MIT
    </footer>
  );
}
