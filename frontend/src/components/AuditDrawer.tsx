import { AnimatePresence, motion } from "framer-motion";
import { X, CheckCircle2, XCircle } from "lucide-react";
import { Badge } from "./ui/Badge";
import { fmtTime, humanizeGuardReason } from "../lib/utils";
import type { AuditEntry } from "../lib/types";

interface Props {
  open: boolean;
  onClose: () => void;
  entries: AuditEntry[];
}

export function AuditDrawer({ open, onClose, entries }: Props) {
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
                <p className="mt-0.5 text-xs text-blue-300/60">Decisions for this wallet</p>
              </div>
              <button type="button" aria-label="Close history" onClick={onClose} className="rounded-lg p-1.5 text-white/40 hover:bg-white/5 hover:text-white">
                <X size={16} />
              </button>
            </div>

            <div className="h-[calc(100%-69px)] overflow-y-auto px-5 py-5">
              {entries.length === 0 && (
                <p className="py-10 text-center text-sm text-white/30">No decisions logged yet for this budget.</p>
              )}

              <div className="relative">
                {entries.length > 0 && (
                  <div className="absolute bottom-2 left-[15px] top-2 w-px bg-gradient-to-b from-blue-400/50 via-blue-500/20 to-transparent" />
                )}
                <div className="space-y-4">
                  {entries.map((e, i) => {
                    const approved = e.decision === "approve";
                    return (
                      <motion.div
                        key={`${e.timestamp}-${i}`}
                        initial={{ opacity: 0, x: 12 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: i * 0.03 }}
                        className="relative flex gap-3 pl-0"
                      >
                        <div
                          className={
                            "relative z-10 mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 " +
                            (approved
                              ? "border-blue-400 bg-blue-500/20 text-blue-100"
                              : "border-blue-900 bg-blue-950 text-blue-400")
                          }
                        >
                          {approved ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                        </div>

                        <div className="min-w-0 flex-1 rounded-xl border border-vault-border bg-black/30 p-3">
                          <div className="flex items-center justify-between gap-2">
                            <Badge tone={approved ? "approve" : "refuse"}>{approved ? "APPROVED" : "REFUSED"}</Badge>
                            <span className="font-mono text-[11px] text-white/30">{fmtTime(e.timestamp)}</span>
                          </div>
                          <p className="mt-2 text-sm font-semibold text-white">{e.cost_label}</p>
                          <p className="mt-1 text-xs leading-relaxed text-white/50">{humanizeGuardReason(e.reason)}</p>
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
