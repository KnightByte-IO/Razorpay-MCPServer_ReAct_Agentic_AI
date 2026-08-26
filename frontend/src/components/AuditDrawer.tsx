import { AnimatePresence, motion } from "framer-motion";
import { X, CheckCircle2, XCircle, MessageSquare, ShoppingBag, Lock, CreditCard, Info } from "lucide-react";
import { Badge } from "./ui/Badge";
import { fmtTime, humanizeGuardReason } from "../lib/utils";
import type { AuditEntry } from "../lib/types";

interface Props {
  open: boolean;
  onClose: () => void;
  entries: AuditEntry[];
}

type AuditTone = "approve" | "refuse" | "pending" | "info";

const ICON_RING: Record<AuditTone, string> = {
  approve: "border-emerald-400 bg-emerald-500/20 text-emerald-200",
  refuse: "border-rose-400 bg-rose-500/20 text-rose-200",
  pending: "border-amber-400 bg-amber-500/20 text-amber-100",
  info: "border-sky-400/70 bg-sky-500/15 text-sky-200",
};

const CARD: Record<AuditTone, string> = {
  approve: "border-emerald-400/25 bg-emerald-950/30",
  refuse: "border-rose-400/30 bg-rose-950/35",
  pending: "border-amber-400/25 bg-amber-950/25",
  info: "border-sky-400/20 bg-sky-950/25",
};

const AMOUNT: Record<AuditTone, string> = {
  approve: "text-emerald-100",
  refuse: "text-rose-100",
  pending: "text-amber-100",
  info: "text-sky-100",
};

function classify(entry: AuditEntry): {
  label: string;
  tone: AuditTone;
  Icon: typeof CheckCircle2;
} {
  const action = (entry.action || "").toLowerCase();
  if (entry.decision === "refuse") {
    return { label: "Refused", tone: "refuse", Icon: XCircle };
  }
  if (action === "shop_chat") return { label: "Chat", tone: "info", Icon: MessageSquare };
  if (action === "fill_basket") return { label: "Fill", tone: "info", Icon: ShoppingBag };
  if (action === "shelf_add") return { label: "Shelf", tone: "info", Icon: ShoppingBag };
  if (action === "shelf_remove") return { label: "Removed", tone: "info", Icon: Info };
  if (action === "hold" || /awaiting checkout/i.test(entry.reason)) {
    return { label: "Hold", tone: "pending", Icon: Lock };
  }
  if (action === "checkout_open") return { label: "Checkout", tone: "pending", Icon: CreditCard };
  if (action === "checkout" || /captured|paid/i.test(entry.reason)) {
    return { label: "Paid", tone: "approve", Icon: CheckCircle2 };
  }
  return { label: "Approved", tone: "approve", Icon: CheckCircle2 };
}

export function AuditDrawer({ open, onClose, entries }: Props) {
  const newestFirst = [...entries].reverse();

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
            className="fixed right-0 top-0 z-50 h-full w-full max-w-md border-l border-blue-400/20 bg-vault-panel"
          >
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <div>
                <h2 className="text-sm font-semibold text-white">Purchase history</h2>
                <p className="mt-0.5 text-xs text-blue-300/60">
                  <span className="text-rose-300">Refused</span>
                  {" · "}
                  <span className="text-amber-300">Hold</span>
                  {" · "}
                  <span className="text-emerald-300">Paid</span>
                  {" · "}
                  <span className="text-sky-300">Chat</span>
                </p>
              </div>
              <button type="button" aria-label="Close history" onClick={onClose} className="rounded-lg p-1.5 text-white/40 hover:bg-white/5 hover:text-white">
                <X size={16} />
              </button>
            </div>

            <div className="h-[calc(100%-69px)] overflow-y-auto px-5 py-5">
              {newestFirst.length === 0 && (
                <p className="py-10 text-center text-sm text-white/30">No activity yet for this wallet.</p>
              )}

              <div className="relative">
                {newestFirst.length > 0 && (
                  <div className="absolute bottom-2 left-[15px] top-2 w-px bg-gradient-to-b from-rose-400/40 via-amber-400/30 to-emerald-400/20" />
                )}
                <div className="space-y-4">
                  {newestFirst.map((e, i) => {
                    const { label, tone, Icon } = classify(e);
                    return (
                      <motion.div
                        key={`${e.timestamp}-${e.action ?? ""}-${i}`}
                        initial={{ opacity: 0, x: 12 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: i * 0.03 }}
                        className="relative flex gap-3 pl-0"
                      >
                        <div
                          className={
                            "relative z-10 mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 " +
                            ICON_RING[tone]
                          }
                        >
                          <Icon size={14} />
                        </div>

                        <div className={"min-w-0 flex-1 rounded-xl border p-3 " + CARD[tone]}>
                          <div className="flex items-center justify-between gap-2">
                            <Badge tone={tone}>{label}</Badge>
                            <span className="font-mono text-[11px] text-white/30">{fmtTime(e.timestamp)}</span>
                          </div>
                          {e.cost > 0 && (
                            <p className={"mt-2 text-sm font-semibold " + AMOUNT[tone]}>{e.cost_label}</p>
                          )}
                          <p className="mt-1 text-xs leading-relaxed text-white/55">{humanizeGuardReason(e.reason)}</p>
                          {e.remaining_label && (
                            <p className="mt-1 text-[11px] text-white/35">Purse after: {e.remaining_label}</p>
                          )}
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              </div>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
