import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Brain, ShieldAlert, ShieldCheck, ShieldX, CircleDashed, Users, Sparkles } from "lucide-react";
import { Card, CardHeader } from "./ui/Card";
import { Badge } from "./ui/Badge";
import { Button } from "./ui/Button";
import { cn, humanizeGuardReason } from "../lib/utils";
import type { AgentStep } from "../hooks/useAgentSession";

interface Props {
  steps: AgentStep[];
  finalMessage: string | null;
  onSubmitVotes: (id: string, votes: Record<string, boolean>) => void;
}

export function AgentStream({ steps, finalMessage, onSubmitVotes }: Props) {
  return (
    <Card className="flex h-full flex-col overflow-hidden">
      <CardHeader
        title="Agent Reasoning Stream"
        subtitle="Thought → Action → Budget Guard interception → Gateway"
        right={
          <Badge tone="info">
            <Sparkles size={12} /> ReAct loop
          </Badge>
        }
      />
      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
        {steps.length === 0 && !finalMessage && (
          <div className="flex h-full flex-col items-center justify-center gap-3 py-16 text-center text-white/30">
            <Brain size={28} />
            <p className="max-w-xs text-sm">
              Idle. Give the agent an intent from the storefront panel to watch it reason, get intercepted, and settle.
            </p>
          </div>
        )}

        <AnimatePresence initial={false}>
          {steps.map((step) => (
            <StepCard key={step.id} step={step} onSubmitVotes={onSubmitVotes} />
          ))}
        </AnimatePresence>

        <AnimatePresence>
          {finalMessage && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="rounded-xl border border-sky-500/30 bg-sky-500/5 px-4 py-3 text-sm text-sky-200"
            >
              {finalMessage}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </Card>
  );
}

function StepCard({ step, onSubmitVotes }: { step: AgentStep; onSubmitVotes: Props["onSubmitVotes"] }) {
  const [localVotes, setLocalVotes] = useState<Record<string, boolean>>(step.votes ?? {});

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ duration: 0.25, ease: "easeOut" }}
      className="rounded-xl border border-vault-border bg-black/30 p-4"
    >
      {/* Thought */}
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/5 text-white/50">
          <Brain size={14} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium uppercase tracking-wider text-white/35">Thought</p>
          {step.phase === "thinking" ? (
            <ThinkingShimmer />
          ) : (
            <p className="mt-1 text-sm leading-relaxed text-white/85">{step.thought}</p>
          )}
          {step.policyUsed && step.thought && (
            <span className="mt-1 inline-block text-[10px] text-white/25">policy: {step.policyUsed}</span>
          )}
        </div>
      </div>

      {/* Action */}
      {step.action && (
        <div className="mt-3 flex items-center gap-3 pl-10">
          <div className="flex flex-1 items-center justify-between rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-white/35">Proposed Action</p>
              <p className="mt-0.5 font-mono text-sm text-white/80">
                create_order({String(step.action.args.sku)})
              </p>
            </div>
            <span className="font-mono text-sm font-semibold text-white">{step.action.cost_label}</span>
          </div>
        </div>
      )}

      {/* Interception visualizer */}
      {step.action && (
        <div className="mt-3 pl-10">
          <InterceptionVisualizer step={step} />
        </div>
      )}

      {/* Consensus voting UI */}
      {step.phase === "awaiting-consensus" && step.needsVotes && step.needsVotes.length > 0 && (
        <div className="mt-3 ml-10 rounded-lg border border-amber-500/25 bg-amber-500/[0.04] p-3">
          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-amber-300/80">
            <Users size={12} /> Human votes required
          </p>
          <div className="flex flex-wrap gap-2">
            {step.needsVotes.map((v) => {
              const current = localVotes[v.delegation_id];
              return (
                <div key={v.delegation_id} className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/30 px-2 py-1.5">
                  <span className="text-xs text-white/70">{v.name}</span>
                  <button
                    onClick={() => setLocalVotes((p) => ({ ...p, [v.delegation_id]: true }))}
                    className={cn("rounded-md px-1.5 py-0.5 text-xs", current === true ? "bg-emerald-500 text-black" : "bg-white/5 text-white/40 hover:text-emerald-300")}
                  >
                    ✓
                  </button>
                  <button
                    onClick={() => setLocalVotes((p) => ({ ...p, [v.delegation_id]: false }))}
                    className={cn("rounded-md px-1.5 py-0.5 text-xs", current === false ? "bg-red-500 text-black" : "bg-white/5 text-white/40 hover:text-red-300")}
                  >
                    ✕
                  </button>
                </div>
              );
            })}
          </div>
          <Button variant="primary" className="mt-3 w-full" onClick={() => onSubmitVotes(step.id, localVotes)}>
            Submit votes &amp; run Budget Guard
          </Button>
        </div>
      )}
    </motion.div>
  );
}

function InterceptionVisualizer({ step }: { step: AgentStep }) {
  const isChecking = step.phase === "guard-checking";
  const isRefused = step.phase === "refused";
  const isApproved = ["gateway-checking", "gateway-ok", "gateway-failed"].includes(step.phase);

  return (
    <div className="relative flex items-center gap-3 rounded-lg border border-dashed border-white/10 bg-gradient-to-r from-transparent via-white/[0.02] to-transparent px-3 py-3">
      <div
        className={cn(
          "flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 transition-colors duration-300",
          isChecking && "border-sky-400/60 text-sky-300 animate-pulse-ring",
          isRefused && "border-red-500/60 bg-red-500/10 text-red-300",
          isApproved && "border-emerald-500/60 bg-emerald-500/10 text-emerald-300",
          !isChecking && !isRefused && !isApproved && "border-white/15 text-white/25",
        )}
      >
        {isChecking && <CircleDashed size={16} className="animate-spin" />}
        {isRefused && <ShieldX size={16} />}
        {isApproved && <ShieldCheck size={16} />}
        {!isChecking && !isRefused && !isApproved && <ShieldAlert size={16} />}
      </div>

      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-medium uppercase tracking-wider text-white/35">
          Budget Guard <span className="text-white/20">-- non-LLM, atomic, cannot be argued with</span>
        </p>
        {isChecking && <p className="mt-0.5 text-sm text-sky-300">Intercepting -- checking cost against remaining, atomically...</p>}
        {isRefused && <p className="mt-0.5 text-sm text-red-300">{humanizeGuardReason(step.guardReason ?? "")}</p>}
        {isApproved && <p className="mt-0.5 text-sm text-emerald-300">{humanizeGuardReason(step.guardReason ?? "")}</p>}
      </div>

      {isRefused && <Badge tone="refuse">REFUSED</Badge>}
      {step.phase === "gateway-ok" && <Badge tone="approve">APPROVED</Badge>}
    </div>
  );
}

function ThinkingShimmer() {
  return (
    <div className="mt-1.5 space-y-1.5">
      <div className="h-3 w-4/5 animate-shimmer rounded bg-gradient-to-r from-white/5 via-white/15 to-white/5 bg-[length:200%_100%]" />
      <div className="h-3 w-3/5 animate-shimmer rounded bg-gradient-to-r from-white/5 via-white/15 to-white/5 bg-[length:200%_100%]" style={{ animationDelay: "0.15s" }} />
    </div>
  );
}
