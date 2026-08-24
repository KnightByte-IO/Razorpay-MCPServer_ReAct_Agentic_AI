import { AnimatePresence, motion } from "framer-motion";
import { X, ScrollText, CheckCircle2, XCircle } from "lucide-react";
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
            className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm"
          />
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 300, damping: 32 }}
            className="fixed right-0 top-0 z-50 h-full w-full max-w-md border-l border-vault-border bg-vault-panel/95 backdrop-blur-2xl"
          >
            <div className="flex items-center justify-between border-b border-vault-border px-5 py-4">
              <div className="flex items-center gap-2">
                <ScrollText size={16} className="text-white/50" />
                <h2 className="text-sm font-semibold">Immutable Audit Trail</h2>
              </div>
              <button onClick={onClose} className="rounded-lg p-1.5 text-white/40 hover:bg-white/5 hover:text-white">
                <X size={16} />
              </button>
            </div>

            <div className="h-[calc(100%-61px)] space-y-3 overflow-y-auto px-5 py-4">
              {entries.length === 0 && (
                <p className="py-10 text-center text-sm text-white/30">No decisions logged yet for this budget.</p>
              )}
              {entries.map((e, i) => (
                <motion.div
                  key={`${e.timestamp}-${i}`}
                  initial={{ opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.03 }}
                  className="rounded-xl border border-vault-border bg-black/30 p-3"
                >
                  <div className="flex items-center justify-between">
                    <Badge tone={e.decision === "approve" ? "approve" : "refuse"}>
                      {e.decision === "approve" ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                      {e.decision === "approve" ? "APPROVED" : "REFUSED"}
                    </Badge>
                    <span className="font-mono text-[11px] text-white/30">{fmtTime(e.timestamp)}</span>
                  </div>
                  <p className="mt-2 font-mono text-sm font-semibold text-white/90">{e.cost_label}</p>
                  <p className="mt-1 text-xs leading-relaxed text-white/50">{humanizeGuardReason(e.reason)}</p>
                </motion.div>
              ))}
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
