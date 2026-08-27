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
            className="fixed inset-0 z-40 bg-nw-ink/40 backdrop-blur-sm"
          />
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 300, damping: 32 }}
            className="fixed right-0 top-0 z-50 flex h-full w-full max-w-md flex-col border-l border-nw-line bg-nw-surface shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-nw-line px-5 py-4">
              <div>
                <h2 className="text-sm font-bold text-nw-ink">Bills</h2>
                <p className="mt-0.5 text-xs text-nw-muted">Saved receipts from this shop</p>
              </div>
              <button
                type="button"
                aria-label="Close bills"
                onClick={onClose}
                className="rounded-lg p-1.5 text-nw-muted hover:bg-nw-bg hover:text-nw-ink"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-5">
              {bills.length === 0 && (
                <div className="flex flex-col items-center py-14 text-center">
                  <Receipt className="mb-3 text-nw-brand" size={28} />
                  <p className="text-sm font-medium text-nw-ink">No bills yet.</p>
                  <p className="mt-1 max-w-[220px] text-xs text-nw-muted">
                    After you approve and pay, a receipt lands here.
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
                      className="w-full rounded-2xl border border-nw-line bg-nw-bg/60 px-4 py-3 text-left transition hover:border-nw-brand hover:bg-nw-soft/50"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-nw-ink">
                            {bill.items.length} item{bill.items.length === 1 ? "" : "s"}
                          </p>
                          <p className="mt-0.5 truncate text-xs text-nw-muted">
                            {bill.items
                              .slice(0, 2)
                              .map((x) => x.name)
                              .join(" · ")}
                            {bill.items.length > 2 ? "..." : ""}
                          </p>
                          <p className="mt-2 text-[11px] text-nw-muted">{fmtWhen(bill.created_at)}</p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="tabular-nums text-sm font-bold text-nw-ink">{bill.total_label}</p>
                          <span className="mt-1 inline-block rounded-full border border-nw-ok/40 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-nw-ok">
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
