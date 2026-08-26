import { AnimatePresence, motion } from "framer-motion";
import { Receipt, X } from "lucide-react";
import type { SavedBill } from "../lib/bills";

interface Props {
  open: boolean;
  onClose: () => void;
  bills: SavedBill[];
  onOpenBill: (bill: SavedBill) => void;
}

function fmtWhen(ms: number) {
  return new Date(ms).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function BillsDrawer({ open, onClose, bills, onOpenBill }: Props) {
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm"
          />
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 300, damping: 32 }}
            className="fixed right-0 top-0 z-50 flex h-full w-full max-w-md flex-col border-l border-blue-400/20 bg-vault-panel"
          >
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <div>
                <h2 className="text-sm font-semibold text-white">Bills</h2>
                <p className="mt-0.5 text-xs text-blue-300/60">Saved receipts from this shop</p>
              </div>
              <button
                type="button"
                aria-label="Close bills"
                onClick={onClose}
                className="rounded-lg p-1.5 text-white/40 hover:bg-white/5 hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-5">
              {bills.length === 0 && (
                <div className="flex flex-col items-center py-14 text-center">
                  <Receipt className="mb-3 text-blue-400/40" size={28} />
                  <p className="text-sm text-white/40">No bills yet.</p>
                  <p className="mt-1 max-w-[220px] text-xs text-white/25">
                    After you approve and pay, a cute receipt lands here.
                  </p>
                </div>
              )}

              <ul className="space-y-3">
                {bills.map((bill, i) => (
                  <motion.li
                    key={bill.bill_id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.04 }}
                  >
                    <button
                      type="button"
                      onClick={() => onOpenBill(bill)}
                      className="w-full rounded-2xl border border-blue-400/15 bg-black/25 px-4 py-3 text-left transition hover:border-blue-400/35 hover:bg-blue-500/10"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-blue-50">
                            {bill.items.length} item{bill.items.length === 1 ? "" : "s"}
                          </p>
                          <p className="mt-0.5 truncate text-xs text-blue-300/55">
                            {bill.items
                              .slice(0, 2)
                              .map((x) => x.name)
                              .join(" · ")}
                            {bill.items.length > 2 ? "…" : ""}
                          </p>
                          <p className="mt-2 text-[11px] text-blue-400/50">{fmtWhen(bill.created_at)}</p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="font-mono text-sm text-blue-100">{bill.total_label}</p>
                          <span className="mt-1 inline-block rounded-full border border-blue-400/30 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-blue-300">
                            Paid
                          </span>
                        </div>
                      </div>
                    </button>
                  </motion.li>
                ))}
              </ul>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
