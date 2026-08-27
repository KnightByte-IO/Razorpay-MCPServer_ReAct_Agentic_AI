import { AnimatePresence, motion } from "framer-motion";
import { BadgeCheck, Receipt, X } from "lucide-react";
import type { SavedBill } from "../lib/bills";

interface Props {
  bill: SavedBill | null;
  open: boolean;
  onClose: () => void;
}

function fmtWhen(ms: number) {
  return new Date(ms).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function BillReceipt({ bill, open, onClose }: Props) {
  return (
    <AnimatePresence>
      {open && bill && (
        <>
          <motion.button
            type="button"
            aria-label="Close bill"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-sm"
          />
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-6 pointer-events-none">
            <motion.div
              role="dialog"
              aria-label="Purchase bill"
              initial={{ opacity: 0, y: 24, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.98 }}
              transition={{ type: "spring", stiffness: 320, damping: 28 }}
              className="pointer-events-auto flex w-full max-w-md max-h-[min(92vh,880px)] flex-col overflow-hidden rounded-2xl border border-nw-line bg-nw-surface shadow-[0_24px_60px_rgba(7,16,24,0.35)]"
            >
              <div className="flex items-start justify-between gap-3 border-b border-white/10 bg-[#0f3d38] px-5 py-4 text-[#e8f5f2]">
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-[#9fddd4]">
                    <Receipt size={18} />
                  </span>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#9fddd4]">
                      Payment receipt
                    </p>
                    <p className="mt-0.5 font-display text-[1.35rem] leading-tight tracking-tight">
                      Northwind Home
                    </p>
                    <p className="mt-1 tabular-nums text-[10px] text-[#e8f5f2]/55">{bill.bill_id}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="shrink-0 rounded-lg p-1.5 text-[#e8f5f2]/70 transition hover:bg-white/10 hover:text-white"
                  aria-label="Close"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="flex items-center justify-between border-b border-nw-line px-5 py-2.5 text-[11px]">
                <span className="text-nw-muted">{fmtWhen(bill.created_at)}</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-nw-soft px-2.5 py-0.5 font-semibold text-nw-ok">
                  <BadgeCheck size={12} />
                  Paid
                </span>
              </div>

              <ul className="min-h-0 flex-1 space-y-0 overflow-y-auto overscroll-contain divide-y divide-nw-line px-5 py-1">
                {bill.items.map((item) => (
                  <li key={item.sku} className="flex items-baseline justify-between gap-3 py-3 text-sm">
                    <span className="min-w-0 flex-1 font-medium text-nw-ink">{item.name}</span>
                    <span className="shrink-0 font-semibold tabular-nums text-nw-ink">{item.price_label}</span>
                  </li>
                ))}
              </ul>

              <div className="shrink-0 border-t border-nw-line bg-nw-bg/50 px-5 py-4">
                <div className="flex items-end justify-between gap-4">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-nw-muted">
                      Total paid
                    </p>
                    <p className="mt-0.5 text-3xl font-bold tabular-nums text-nw-brand">{bill.total_label}</p>
                    <p className="mt-1 text-xs text-nw-muted">
                      Wallet left{" "}
                      <span className="font-semibold text-nw-ok">{bill.remaining_label}</span>
                    </p>
                  </div>
                  <motion.div
                    initial={{ rotate: -8, scale: 0.7, opacity: 0 }}
                    animate={{ rotate: 0, scale: 1, opacity: 1 }}
                    transition={{ delay: 0.12, type: "spring", stiffness: 260, damping: 18 }}
                    className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border-2 border-nw-brand/30 bg-nw-soft text-nw-brand"
                  >
                    <BadgeCheck size={20} strokeWidth={2.5} />
                  </motion.div>
                </div>

                {bill.payment_ref && (
                  <p className="mt-3 truncate rounded-lg border border-nw-line bg-nw-surface px-2.5 py-1.5 tabular-nums text-[10px] text-nw-muted">
                    Ref {bill.payment_ref}
                  </p>
                )}

                <p className="mt-4 text-center text-[13px] font-medium text-nw-muted">
                  Thanks for shopping — see you next restock.
                </p>
              </div>
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  );
}
