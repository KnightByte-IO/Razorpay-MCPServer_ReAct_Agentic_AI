import { useCallback, useState } from "react";
import { api } from "../lib/api";
import type { AttemptedStep, Budget, NeedsVote, ProposedActionShape } from "../lib/types";

export type StepPhase =
  | "thinking"
  | "proposed"
  | "awaiting-consensus"
  | "guard-checking"
  | "refused"
  | "gateway-checking"
  | "gateway-ok"
  | "gateway-failed";

export interface AgentStep {
  id: string;
  phase: StepPhase;
  thought?: string;
  action?: ProposedActionShape;
  needsVotes?: NeedsVote[];
  votes: Record<string, boolean>;
  guardReason?: string;
  gatewayNote?: string;
  policyUsed?: string;
  policyNote?: string | null;
}

let stepCounter = 0;
const newStepId = () => `step_${++stepCounter}`;

export function useAgentSession(
  budget: Budget | null,
  principalId: string,
  onBudgetChange: (b: Budget) => void,
  onAuditChange: () => void,
) {
  const [steps, setSteps] = useState<AgentStep[]>([]);
  const [busy, setBusy] = useState(false);
  const [finalMessage, setFinalMessage] = useState<string | null>(null);
  const [attempted, setAttempted] = useState<AttemptedStep[]>([]);

  const patch = (id: string, partial: Partial<AgentStep>) =>
    setSteps((prev) => prev.map((s) => (s.id === id ? { ...s, ...partial } : s)));

  const runProposal = useCallback(
    async (opts: { category?: string; forceSku?: string; goalText?: string }) => {
      if (!budget || busy) return;
      setBusy(true);
      setFinalMessage(null);
      const id = newStepId();
      setSteps((prev) => [...prev, { id, phase: "thinking", votes: {} }]);

      try {
        const proposal = await api.propose(budget.budget_id, { ...opts, attempted });

        if (proposal.done) {
          setSteps((prev) => prev.filter((s) => s.id !== id));
          setFinalMessage(proposal.message ?? "Session complete.");
          setBusy(false);
          return;
        }

        const needsVotes = proposal.needs_votes ?? [];
        patch(id, {
          phase: needsVotes.length > 0 ? "awaiting-consensus" : "guard-checking",
          thought: proposal.thought,
          action: proposal.action,
          needsVotes,
          policyUsed: proposal.policy_used,
          policyNote: proposal.policy_note,
        });

        if (needsVotes.length === 0) {
          await decideStep(id, proposal.action!, proposal.thought ?? "", {});
        } else {
          setBusy(false); // pause loop -- waiting on a human's votes via submitVotes()
        }
      } catch (err) {
        patch(id, { phase: "refused", guardReason: err instanceof Error ? err.message : "request failed" });
        setBusy(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [budget, attempted, busy],
  );

  const decideStep = useCallback(
    async (id: string, action: ProposedActionShape, thought: string, votes: Record<string, boolean>) => {
      if (!budget) return;
      setBusy(true);
      patch(id, { phase: "guard-checking", votes });

      try {
        const result = await api.decide({
          budget_id: budget.budget_id,
          principal_id: principalId,
          thought,
          tool_name: action.tool_name,
          args: action.args,
          cost: action.cost,
          votes,
        });

        const sku = String(action.args.sku ?? "");
        const name = String(action.args.name ?? sku);

        if (!result.approved) {
          patch(id, { phase: "refused", guardReason: result.reason });
          setAttempted((prev) => [...prev, { sku, name, cost: action.cost, approved: false, thought, reason: result.reason }]);
        } else {
          patch(id, { phase: "gateway-checking", guardReason: result.reason });
          await new Promise((r) => setTimeout(r, 350));
          patch(id, {
            phase: result.gateway_ok ? "gateway-ok" : "gateway-failed",
            gatewayNote: result.gateway_note ?? undefined,
          });
          setAttempted((prev) => [
            ...prev,
            { sku, name, cost: action.cost, approved: true, thought, reason: result.reason, gateway_ok: result.gateway_ok },
          ]);
        }

        const refreshed = await api.getBudget(budget.budget_id);
        if (refreshed) onBudgetChange(refreshed);
        onAuditChange();
      } catch (err) {
        patch(id, { phase: "refused", guardReason: err instanceof Error ? err.message : "request failed" });
      } finally {
        setBusy(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [budget, principalId],
  );

  const submitVotes = useCallback(
    (id: string, votes: Record<string, boolean>) => {
      const step = steps.find((s) => s.id === id);
      if (!step?.action) return;
      decideStep(id, step.action, step.thought ?? "", votes);
    },
    [steps, decideStep],
  );

  const reset = useCallback(() => {
    setSteps([]);
    setAttempted([]);
    setFinalMessage(null);
  }, []);

  return { steps, busy, finalMessage, runProposal, submitVotes, reset };
}
