import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ThemeToggle } from "../components/ThemeToggle";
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
    <div className="theme-site">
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
    <header className="sticky top-0 z-20 border-b border-nw-line bg-nw-surface/90 backdrop-blur-xl">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
        <Link to="/" className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-nw-brand text-white">
            <ShieldHalf size={18} />
          </span>
          <span className="text-sm font-bold tracking-tight text-nw-ink">BoundedBuy</span>
        </Link>
        <nav className="hidden items-center gap-8 text-sm font-medium text-nw-muted md:flex">
          <a href="#howto" className="hover:text-nw-brand">How to use</a>
          <a href="#product" className="hover:text-nw-brand">Product</a>
          <Link to="/merchant" className="hover:text-nw-brand">Merchant</Link>
        </nav>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link
            to="/app"
            className="rounded-xl bg-nw-brand px-4 py-2 text-sm font-semibold text-white hover:bg-nw-brandDark"
          >
            Open shop
          </Link>
        </div>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section className="relative mx-auto max-w-6xl px-6 pb-20 pt-12 md:pt-20">
      <motion.p
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-5 inline-flex items-center gap-2 rounded-full border border-nw-brand/25 bg-nw-soft px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-nw-brand"
      >
        Track 01 · Agentic commerce
      </motion.p>
      <motion.h1
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.05 }}
        className="max-w-4xl font-display text-5xl leading-[1.05] tracking-tight text-nw-ink md:text-7xl"
      >
        An AI shopping helper with a fixed purse.
        <span className="mt-2 block text-nw-muted">You say what you need. It cannot spend more than you allow.</span>
      </motion.h1>
      <p className="mt-6 max-w-xl text-lg leading-relaxed text-nw-muted">
        Talk to the helper or browse the shelf. Approve once — Razorpay test Checkout charges the
        whole basket. Practice money only.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link
          to="/app"
          className="inline-flex items-center gap-2 rounded-xl bg-nw-ink px-5 py-3 text-sm font-semibold text-white hover:bg-nw-brand"
        >
          Launch shop <ArrowRight size={16} />
        </Link>
        <a
          href="#howto"
          className="inline-flex items-center gap-2 rounded-xl border border-nw-line bg-white px-5 py-3 text-sm font-semibold text-nw-ink hover:border-nw-brand"
        >
          How to use
        </a>
      </div>
      <div className="mt-16 overflow-hidden rounded-3xl border border-nw-line bg-white p-1 shadow-sm">
        <div className="rounded-[22px] bg-gradient-to-br from-nw-soft to-white p-6 md:p-10">
          <div className="grid gap-4 md:grid-cols-3">
            {[
              { k: "You write", v: "What you need, in plain words" },
              { k: "Helper shops", v: "A list that fits your money" },
              { k: "You approve", v: "Then payment is done for you" },
            ].map((row) => (
              <div key={row.k} className="rounded-2xl border border-nw-line bg-white p-5">
                <div className="text-xs font-bold uppercase tracking-widest text-nw-brand">{row.k}</div>
                <div className="mt-2 text-lg font-semibold text-nw-ink">{row.v}</div>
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
    <p className="mx-auto max-w-6xl px-6 pb-16 text-center text-[11px] font-semibold uppercase tracking-[0.22em] text-nw-muted">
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
  ];
  return (
    <section id="product" className="mx-auto max-w-6xl px-6 pb-24">
      <h2 className="font-display text-4xl text-nw-ink md:text-5xl">What this is for</h2>
      <p className="mt-3 max-w-lg text-nw-muted">
        A shop where a helper can buy for you — but only with the money you already set aside.
      </p>
      <div className="mt-10 grid gap-4 md:grid-cols-3">
        {items.map(({ icon: Icon, title, body }) => (
          <div key={title} className="rounded-2xl border border-nw-line bg-white p-6 shadow-sm">
            <Icon className="text-nw-brand" size={22} />
            <h3 className="mt-4 text-base font-bold text-nw-ink">{title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-nw-muted">{body}</p>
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
    <section id="how" className="border-y border-nw-line bg-white py-20">
      <div className="mx-auto max-w-6xl px-6">
        <h2 className="font-display text-4xl text-nw-ink">What happens behind the button</h2>
        <div className="mt-10 grid gap-6 md:grid-cols-4">
          {steps.map((s) => (
            <div key={s.n}>
              <div className="tabular-nums text-xs font-bold text-nw-brand">{s.n}</div>
              <h3 className="mt-2 text-lg font-bold text-nw-ink">{s.t}</h3>
              <p className="mt-2 text-sm text-nw-muted">{s.d}</p>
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
      <h2 className="font-display text-4xl text-nw-ink md:text-6xl">Ready to try</h2>
      <p className="mx-auto mt-4 max-w-lg text-nw-muted">
        Open the wallet, write what you need, fill a basket, and approve. Practice money only.
      </p>
      <Link
        to="/app"
        className="mt-8 inline-flex items-center gap-2 rounded-xl bg-nw-brand px-6 py-3 text-sm font-semibold text-white hover:bg-nw-brandDark"
      >
        Enter BoundedBuy <ArrowRight size={16} />
      </Link>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-nw-line bg-white px-6 py-8 text-center text-xs font-medium text-nw-muted">
      BoundedBuy · Track 01 agentic commerce · Razorpay test-mode only · MIT
    </footer>
  );
}
