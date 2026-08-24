import { motion, AnimatePresence } from "framer-motion";
import { ShieldCheck, Power, Users, Wallet } from "lucide-react";
import { ProgressRing } from "./ui/ProgressRing";
import { Badge } from "./ui/Badge";
import { Button } from "./ui/Button";
import type { Budget } from "../lib/types";
import { cn } from "../lib/utils";

interface Props {
  budget: Budget | null;
  frozen: boolean;
  onToggleFreeze: () => void;
}

export function VaultHeader({ budget, frozen, onToggleFreeze }: Props) {
  const fraction = budget && budget.total_limit > 0 ? budget.remaining / budget.total_limit : 1;

  return (
    <header className="relative overflow-hidden rounded-2xl border border-vault-border bg-gradient-to-br from-vault-panel via-vault-panel to-black/40 p-6">
      <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-sky-500/10 blur-3xl" />
      <div className="pointer-events-none absolute -left-16 bottom-0 h-48 w-48 rounded-full bg-emerald-500/5 blur-3xl" />

      <div className="relative flex flex-wrap items-center justify-between gap-6">
        <div className="flex items-center gap-5">
          <ProgressRing
            fraction={fraction}
            label={budget ? budget.remaining_label.replace("₹", "") : "--"}
            sublabel="remaining"
            danger={fraction < 0.1}
          />
          <div>
            <div className="flex items-center gap-2 text-white/40">
              <ShieldCheck size={14} />
              <span className="text-[11px] font-medium uppercase tracking-[0.14em]">Budget Vault</span>
            </div>
            <h1 className="mt-1 font-mono text-2xl font-bold tabular-nums">
              {budget ? budget.remaining_label : "₹0.00"}
              <span className="ml-2 text-sm font-normal text-white/30">
                / {budget ? budget.total_limit_label : "₹0.00"}
              </span>
            </h1>
            <div className="mt-2 flex items-center gap-2">
              <Badge tone="info">
                <Wallet size={12} /> {budget?.owner_type === "pool" ? "Pooled" : "Single-party"}
              </Badge>
              {budget?.owner_type === "pool" && (
                <Badge tone="neutral">
                  <Users size={12} /> k = {budget.consensus_k}
                </Badge>
              )}
              <span className="font-mono text-[11px] text-white/25">{budget?.budget_id ?? "no budget loaded"}</span>
            </div>
          </div>
        </div>

        {budget?.owner_type === "pool" && budget.delegators && (
          <ConsensusTracker delegators={budget.delegators} consensusK={budget.consensus_k ?? 1} />
        )}

        <div className="flex flex-col items-end gap-2">
          <Button
            variant={frozen ? "success" : "danger"}
            icon={<Power size={16} />}
            onClick={onToggleFreeze}
            className="min-w-[190px]"
          >
            {frozen ? "Resume agent spending" : "Freeze agent spending"}
          </Button>
          <AnimatePresence>
            {frozen && (
              <motion.p
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="text-[11px] text-amber-300/80"
              >
                All new proposals blocked at the client -- server-side guard still enforces independently.
              </motion.p>
            )}
          </AnimatePresence>
        </div>
      </div>
    </header>
  );
}

function ConsensusTracker({ delegators, consensusK }: { delegators: Budget["delegators"]; consensusK: number }) {
  if (!delegators) return null;
  const approved = delegators.filter((d) => d.vote_policy === "always").length;
  return (
    <div className="rounded-xl border border-vault-border bg-black/20 px-4 py-3">
      <div className="mb-2 flex items-center justify-between text-[11px] uppercase tracking-wider text-white/40">
        <span>Consensus</span>
        <span className="font-mono text-white/60">
          {approved}/{consensusK} standing
        </span>
      </div>
      <div className="flex items-center gap-3">
        {delegators.map((d) => (
          <div key={d.delegation_id} className="flex flex-col items-center gap-1">
            <div
              className={cn(
                "flex h-9 w-9 items-center justify-center rounded-full border text-xs font-bold",
                d.vote_policy === "always"
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                  : "border-amber-500/40 bg-amber-500/10 text-amber-300",
              )}
              title={`${d.name} -- headroom ${d.headroom_label}`}
            >
              {d.vote_policy === "always" ? "✓" : "…"}
            </div>
            <span className="max-w-[64px] truncate text-[10px] text-white/50">{d.name}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
