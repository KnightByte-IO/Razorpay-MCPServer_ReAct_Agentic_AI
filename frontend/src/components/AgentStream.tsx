import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Brain,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
  CircleDashed,
  ChevronDown,
  ArrowRight,
} from "lucide-react";
import { Card } from "./ui/Card";
import { Badge } from "./ui/Badge";
import { Button } from "./ui/Button";
import { cn, humanizeGuardReason } from "../lib/utils";
import type { AgentStep } from "../hooks/useAgentSession";

interface Props {
  steps: AgentStep[];
  finalMessage: string | null;
  onSubmitVotes: (id: string, votes: Record<string, boolean>) => void;
  onCheckout?: (paymentId: string) => void;
}

// The default deterministic path (agent.py's ScriptedPolicy) vs. the real
// model webapp.py hands free-text goals to (llm/gemini_client.py's
// DEFAULT_MODEL) -- shown in the terminal status bar so "which brain is
// driving this step" is never a mystery.
function assistantLabel(steps: AgentStep[]): string {
  const last = [...steps].reverse().find((s) => s.policyUsed);
  if (last?.policyUsed === "gemini") return "Gemini";
  if (last?.policyUsed === "scripted_fallback") return "Assistant";
  return "Assistant";
}

export function AgentStream({ steps, finalMessage, onSubmitVotes, onCheckout }: Props) {
  const live = steps.some((s) => !["refused", "gateway-ok", "gateway-failed"].includes(s.phase));

  return (
    <Card className="flex h-full min-h-[360px] flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-4">
        <div>
          <h2 className="text-base font-semibold text-blue-50">Activity</h2>
          <p className="mt-0.5 text-sm text-blue-500">
            {live ? "Working on a purchase" : `${assistantLabel(steps)} is waiting`}
          </p>
        </div>
        <span className="text-xs text-blue-500">{steps.length} {steps.length === 1 ? "step" : "steps"}</span>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto px-5 py-5">
        {steps.length === 0 && !finalMessage && (
          <div className="flex h-full flex-col justify-center py-8 text-sm leading-relaxed text-blue-500">
            <p className="font-medium text-blue-300">Nothing in progress</p>
            <p className="mt-2 max-w-sm">
              Use the purpose box. The agent fills a basket; you add or remove, then Approve and pay.
            </p>
          </div>
        )}

        <AnimatePresence initial={false}>
          {steps.map((step, i) => (
            <StepCard key={step.id} step={step} index={i} onSubmitVotes={onSubmitVotes} onCheckout={onCheckout} />
          ))}
        </AnimatePresence>

        <AnimatePresence>
          {finalMessage && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-blue-200"
            >
              {finalMessage}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </Card>
  );
}

function StepCard({ step, index, onSubmitVotes, onCheckout }: { step: AgentStep; index: number; onSubmitVotes: Props["onSubmitVotes"]; onCheckout?: (paymentId: string) => void }) {
  const [localVotes, setLocalVotes] = useState<Record<string, boolean>>(step.votes ?? {});
  const [collapsed, setCollapsed] = useState(false);
  const settled = step.phase === "refused" || step.phase === "gateway-ok" || step.phase === "gateway-failed";

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ duration: 0.25, ease: "easeOut" }}
      className={cn(
        "gradient-border overflow-hidden rounded-xl bg-black/20",
      )}
    >
      <button
        onClick={() => setCollapsed((c) => !c)}
        className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-white/[0.02]"
      >
        <div className="flex items-center gap-2 text-xs text-blue-500">
          <span>Step {index + 1}</span>
          {settled && <PhaseBadge phase={step.phase} />}
        </div>
        <ChevronDown size={14} className={cn("text-white/30 transition-transform", collapsed && "-rotate-90")} />
      </button>

      <motion.div
        initial={false}
        animate={{ height: collapsed ? 0 : "auto", opacity: collapsed ? 0 : 1 }}
        transition={{ duration: 0.2 }}
        className="overflow-hidden"
      >
        <div className="px-4 pb-4">
          {/* Thought */}
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/5 text-sky-300/70">
              <Brain size={14} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-blue-500">Considering</p>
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
                  <p className="text-xs font-medium text-blue-500">Proposed purchase</p>
                  <p className="mt-0.5 text-sm text-blue-100">
                    {String(step.action.args.name ?? step.action.args.sku)}
                  </p>
                </div>
                <span className="text-sm tabular-nums text-blue-200">{step.action.cost_label}</span>
              </div>
            </div>
          )}

          {/* Interception visualizer */}
          {step.action && (
            <div className="mt-3 pl-10">
              <InterceptionVisualizer step={step} onCheckout={onCheckout} />
            </div>
          )}

          {/* Consensus voting UI */}
          {step.phase === "awaiting-consensus" && step.needsVotes && step.needsVotes.length > 0 && (
            <div className="mt-3 ml-10 rounded-lg border border-white/10 bg-white/[0.03] p-3">
              <p className="mb-2 text-xs font-medium text-sky-200/90">Needs approval</p>
              <div className="flex flex-wrap gap-2">
                {step.needsVotes.map((v) => {
                  const current = localVotes[v.delegation_id];
                  return (
                    <div key={v.delegation_id} className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/30 px-2 py-1.5">
                      <span className="text-xs text-white/70">{v.name}</span>
                      <button
                        onClick={() => setLocalVotes((p) => ({ ...p, [v.delegation_id]: true }))}
                        className={cn(
                          "rounded-md px-1.5 py-0.5 text-xs transition-colors",
                          current === true ? "bg-blue-500 text-white" : "bg-blue-950 text-blue-400 hover:text-blue-100",
                        )}
                      >
                        ✓
                      </button>
                      <button
                        onClick={() => setLocalVotes((p) => ({ ...p, [v.delegation_id]: false }))}
                        className={cn(
                          "rounded-md px-1.5 py-0.5 text-xs transition-colors",
                          current === false ? "bg-blue-800 text-blue-200" : "bg-white/5 text-white/40 hover:text-blue-200",
                        )}
                      >
                        ✕
                      </button>
                    </div>
                  );
                })}
              </div>
              <Button variant="primary" className="mt-3 w-full" onClick={() => onSubmitVotes(step.id, localVotes)}>
                Submit approvals
              </Button>
            </div>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}

function PhaseBadge({ phase }: { phase: AgentStep["phase"] }) {
  if (phase === "refused") return <Badge tone="refuse">Declined</Badge>;
  if (phase === "gateway-ok") return <Badge tone="approve">Paid</Badge>;
  if (phase === "gateway-failed") return <Badge tone="pending">Payment failed</Badge>;
  return null;
}

/** The non-negotiable checkpoint the whole brief centers on: a visual
 * "gate" between the agent's proposed Action and the payment Gateway.
 * `ATOMIC SQL CHECK` names the real mechanism (storage.py's atomic
 * decrement, see guard.py) rather than a vague "checking..." spinner --
 * this is the one part of the loop that is deliberately *not* an LLM. */
function InterceptionVisualizer({ step, onCheckout }: { step: AgentStep; onCheckout?: (paymentId: string) => void }) {
  const isChecking = step.phase === "guard-checking";
  const isRefused = step.phase === "refused";
  const isApproved = ["gateway-checking", "gateway-ok", "gateway-failed"].includes(step.phase);

  return (
    <div className="space-y-2">
      <div className="relative flex items-center gap-3 overflow-hidden rounded-lg border border-dashed border-white/10 bg-gradient-to-r from-transparent via-white/[0.02] to-transparent px-3 py-3">
        {isChecking && (
          <motion.div
            className="pointer-events-none absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-sky-400/15 to-transparent"
            animate={{ x: ["-100%", "300%"] }}
            transition={{ duration: 1.4, repeat: Infinity, ease: "linear" }}
          />
        )}
        <div
          className={cn(
            "relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 transition-colors duration-300",
            isChecking && "border-sky-400/60 text-sky-300 animate-pulse-ring",
            isRefused && "border-blue-800 bg-blue-950 text-blue-300",
            isApproved && "border-blue-400/60 bg-blue-500/15 text-blue-200",
            !isChecking && !isRefused && !isApproved && "border-blue-500/20 text-blue-500/40",
          )}
        >
          {isChecking && <CircleDashed size={16} className="animate-spin" />}
          {isRefused && <ShieldX size={16} />}
          {isApproved && <ShieldCheck size={16} />}
          {!isChecking && !isRefused && !isApproved && <ShieldAlert size={16} />}
        </div>

        <div className="relative min-w-0 flex-1">
          <p className="text-xs font-medium text-blue-500">Budget check</p>
          {isChecking && <p className="mt-0.5 text-sm text-blue-300">Confirming this fits the remaining balance…</p>}
          {isRefused && <p className="mt-0.5 text-sm text-blue-300">{humanizeGuardReason(step.guardReason ?? "")}</p>}
          {isApproved && <p className="mt-0.5 text-sm text-blue-200">{humanizeGuardReason(step.guardReason ?? "")}</p>}
        </div>

        {isRefused && <Badge tone="refuse">Declined</Badge>}
        {step.phase === "gateway-ok" && <Badge tone="approve">Approved</Badge>}
      </div>

      {/* The gate's own verdict badge -- appears the instant the guard
          clears, ahead of (and independent from) the payment gateway
          step below it, making the ordering agent.py enforces visible. */}
      <AnimatePresence>
        {isApproved && (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            className="ml-1 flex flex-wrap items-center gap-2 text-xs"
          >
            <span className="inline-flex items-center gap-1.5 rounded-md border border-blue-400/30 bg-blue-500/15 px-2 py-1 text-blue-200">
              <ShieldCheck size={11} /> Within budget
            </span>
            <ArrowRight size={12} className="text-white/20" />
            <GatewayNote step={step} onCheckout={onCheckout} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function GatewayNote({ step, onCheckout }: { step: AgentStep; onCheckout?: (paymentId: string) => void }) {
  if (step.paymentId && onCheckout) {
    return (
      <button
        type="button"
        onClick={() => onCheckout(step.paymentId!)}
        className="inline-flex items-center gap-1.5 rounded-md bg-blue-500 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-400"
      >
        Pay this hold
      </button>
    );
  }
  if (step.phase === "gateway-checking") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-blue-400/20 bg-blue-500/10 px-2 py-1 text-blue-200">
        <CircleDashed size={11} className="animate-spin" /> Hold placed — pay when ready
      </span>
    );
  }
  if (step.phase === "gateway-ok") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-1 text-sky-300">
        <ShieldCheck size={11} /> Ready for payment
      </span>
    );
  }
  if (step.phase === "gateway-failed") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-amber-300">
        <ShieldAlert size={11} /> Payment failed — {step.gatewayNote ?? "try again"}
      </span>
    );
  }
  return null;
}

function ThinkingShimmer() {
  return (
    <div className="mt-1.5 space-y-1.5">
      <div className="h-3 w-4/5 animate-shimmer rounded bg-gradient-to-r from-white/5 via-sky-400/15 to-white/5 bg-[length:200%_100%]" />
      <div
        className="h-3 w-3/5 animate-shimmer rounded bg-gradient-to-r from-white/5 via-sky-400/15 to-white/5 bg-[length:200%_100%]"
        style={{ animationDelay: "0.15s" }}
      />
    </div>
  );
}
