import { AnimatePresence, motion } from "framer-motion";
import { X, Stamp } from "lucide-react";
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
            className="fixed inset-0 z-[60] bg-blue-950/75 backdrop-blur-sm"
          />
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-6 pointer-events-none">
            <motion.div
              role="dialog"
              aria-label="Purchase bill"
              initial={{ opacity: 0, y: 24, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.98 }}
              transition={{ type: "spring", stiffness: 320, damping: 28 }}
              className="pointer-events-auto flex w-full max-w-md max-h-[min(92vh,880px)] flex-col"
            >
              <div
                className="h-3 shrink-0 w-full bg-[radial-gradient(circle_at_bottom,_transparent_6px,_#f0f7ff_7px)] bg-[length:14px_12px] bg-repeat-x"
                aria-hidden
              />
              <div className="relative flex min-h-0 flex-1 flex-col bg-[#f0f7ff] text-slate-800 shadow-[0_24px_60px_rgba(7,17,31,0.45)]">
                <button
                  type="button"
                  onClick={onClose}
                  className="absolute right-3 top-3 z-10 rounded-full p-1.5 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
                  aria-label="Close"
                >
                  <X size={16} />
                </button>

                <div className="shrink-0 px-6 pb-3 pt-5 text-center">
                  <p className="font-display text-2xl tracking-tight text-blue-950">Northwind Home</p>
                  <p className="mt-1 text-[11px] uppercase tracking-[0.2em] text-blue-500/80">Counter bill</p>
                  <p className="mt-2 font-mono text-[11px] text-slate-500">{bill.bill_id}</p>
                  <p className="text-[11px] text-slate-500">{fmtWhen(bill.created_at)}</p>
                  <div className="mt-4 border-t border-dashed border-blue-300/70" />
                </div>

                <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain px-6 py-1">
                  {bill.items.map((item) => (
                    <li key={item.sku} className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="min-w-0 flex-1 text-slate-700">{item.name}</span>
                      <span className="shrink-0 font-mono text-slate-900">{item.price_label}</span>
                    </li>
                  ))}
                </ul>

                <div className="shrink-0 border-t border-dashed border-blue-300/70 px-6 pb-6 pt-4">
                  <div className="flex items-end justify-between gap-3">
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-slate-500">Total paid</p>
                      <p className="font-display text-3xl text-blue-950">{bill.total_label}</p>
                      <p className="mt-1 text-xs text-slate-500">Purse left {bill.remaining_label}</p>
                    </div>
                    <motion.div
                      initial={{ rotate: -18, scale: 0.6, opacity: 0 }}
                      animate={{ rotate: -12, scale: 1, opacity: 1 }}
                      transition={{ delay: 0.15, type: "spring", stiffness: 260, damping: 16 }}
                      className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-full border-[3px] border-blue-500/70 text-blue-600"
                    >
                      <Stamp size={16} />
                      <span className="mt-0.5 text-[10px] font-bold tracking-wide">PAID</span>
                    </motion.div>
                  </div>

                  {bill.payment_ref && (
                    <p className="mt-3 truncate font-mono text-[10px] text-slate-400">Ref {bill.payment_ref}</p>
                  )}

                  <p className="mt-4 text-center font-display text-lg text-blue-800/80">
                    Thanks for shopping — see you next restock.
                  </p>
                </div>
              </div>
              <div
                className="h-3 shrink-0 w-full bg-[radial-gradient(circle_at_top,_transparent_6px,_#f0f7ff_7px)] bg-[length:14px_12px] bg-repeat-x"
                aria-hidden
              />
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  );
}
