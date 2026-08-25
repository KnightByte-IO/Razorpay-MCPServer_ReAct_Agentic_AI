import { useEffect, useState, useCallback, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ScrollText, Wallet, Users2, RefreshCcw, ArrowLeft, CircleHelp } from "lucide-react";
import { VaultHeader } from "../components/VaultHeader";
import { WalletCharts } from "../components/WalletCharts";
import { WalletSetup, type MemberDraft } from "../components/WalletSetup";
import { AgentStream } from "../components/AgentStream";
import { CatalogPanel } from "../components/CatalogPanel";
import { AuditDrawer } from "../components/AuditDrawer";
import { Button } from "../components/ui/Button";
import { api } from "../lib/api";
import { useAgentSession } from "../hooks/useAgentSession";
import { fillBasket } from "../lib/fillBasket";
import { BasketModal } from "../components/BasketModal";
import { SimpleGuide } from "../components/SimpleGuide";
import type { Budget, CatalogItem, AuditEntry, AttemptedStep } from "../lib/types";

type Mode = "single" | "pool";

const MODE_KEY = "bb_mode";
const BUDGET_KEY = "bb_budget_id";

function initialMode(search: URLSearchParams): Mode {
  const q = search.get("mode");
  if (q === "single" || q === "pool") return q;
  const saved = sessionStorage.getItem(MODE_KEY);
  return saved === "pool" ? "pool" : "single";
}

export function Vault() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [mode, setMode] = useState<Mode>(() => initialMode(searchParams));
  const [budget, setBudget] = useState<Budget | null>(null);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [auditOpen, setAuditOpen] = useState(false);
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [frozen, setFrozen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [amount, setAmount] = useState(5000);
  const [consensusK, setConsensusK] = useState(2);
  const [members, setMembers] = useState<MemberDraft[]>([
    { name: "Alice", limitRupees: 2000, votePolicy: "always" },
    { name: "Bob", limitRupees: 1500, votePolicy: "prompt" },
    { name: "Charlie", limitRupees: 1500, votePolicy: "prompt" },
  ]);
  const [toast, setToast] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [basketOpen, setBasketOpen] = useState(false);
  const [purpose, setPurpose] = useState("");
  const [basket, setBasket] = useState<CatalogItem[]>([]);
  const [paying, setPaying] = useState(false);

  const refreshAudit = useCallback((budgetId: string) => {
    api.getAudit(budgetId).then(setAuditEntries);
  }, []);

  const persist = (m: Mode, budgetId: string) => {
    sessionStorage.setItem(MODE_KEY, m);
    sessionStorage.setItem(BUDGET_KEY, budgetId);
    setSearchParams({ mode: m }, { replace: true });
  };

  const bootstrap = useCallback(async (m: Mode, recreate: boolean) => {
    setLoading(true);
    const savedId = sessionStorage.getItem(BUDGET_KEY);
    const savedMode = sessionStorage.getItem(MODE_KEY);

    if (!recreate && savedId && savedMode === m) {
      const [cat, existing] = await Promise.all([api.getCatalog(), api.getBudget(savedId)]);
      const matches = existing && ((m === "single" && existing.owner_type === "buyer") || (m === "pool" && existing.owner_type === "pool"));
      if (matches && existing) {
        setCatalog(cat);
        setBudget(existing);
        persist(m, existing.budget_id);
        setLoading(false);
        return;
      }
    }

    const [cat, b] = await Promise.all([
      api.getCatalog(),
      m === "single"
        ? api.createSingleBudget("You", Math.max(100, amount))
        : api.createPoolBudget(
            Math.min(Math.max(1, consensusK), members.length || 1),
            members.filter((p) => p.name.trim() && p.limitRupees > 0),
          ),
    ]);
    setCatalog(cat);
    setBudget(b);
    if (b.spend_token) sessionStorage.setItem(`bb_spend_${b.budget_id}`, b.spend_token);
    persist(m, b.budget_id);
    setAuditEntries([]);
    reset();
    setFrozen(false);
    setLoading(false);
  }, [amount, consensusK, members]);

  useEffect(() => {
    bootstrap(mode, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const { steps, busy, finalMessage, runProposal, submitVotes, reset } = useAgentSession(
    budget,
    "you",
    (b) => setBudget((prev) => {
      if (!prev) return b;
      return {
        ...b,
        spend_token: prev.spend_token,
        delegators: b.delegators?.map((d) => ({
          ...d,
          vote_token: prev.delegators?.find((x) => x.delegation_id === d.delegation_id)?.vote_token,
        })),
      };
    }),
    () => budget && refreshAudit(budget.budget_id),
    (paymentId, budgetId) => {
      if (budget?.spend_token) sessionStorage.setItem(`bb_spend_${budgetId}`, budget.spend_token);
    },
  );

  const changeMode = (m: Mode) => {
    sessionStorage.removeItem(BUDGET_KEY);
    sessionStorage.setItem(MODE_KEY, m);
    setSearchParams({ mode: m }, { replace: true });
    setMode(m);
  };

  const openBasket = (goal: string, category: string, seedSku?: string) => {
    if (!budget) return;
    setPurpose(goal);
    setBasket(fillBasket(catalog, budget.remaining, goal, category, seedSku));
    setBasketOpen(true);
  };

  const approveAndPay = async () => {
    if (!budget || basket.length === 0) return;
    setPaying(true);
    const attempted: AttemptedStep[] = [];
    let paid = 0;
    let live = budget;
    try {
      for (const item of basket) {
        const proposal = await api.propose(live.budget_id, {
          forceSku: item.sku,
          attempted,
          spendToken: live.spend_token,
        });
        if (proposal.done || !proposal.proposal_id || !proposal.action) continue;

        const votePayload: Record<string, { approve: boolean; token: string }> = {};
        for (const v of proposal.needs_votes ?? []) {
          const token = live.delegators?.find((d) => d.delegation_id === v.delegation_id)?.vote_token ?? "";
          votePayload[v.delegation_id] = { approve: true, token };
        }

        const decision = await api.decide({
          budget_id: live.budget_id,
          spend_token: live.spend_token,
          proposal_id: proposal.proposal_id,
          principal_id: "you",
          votes: votePayload,
        });

        attempted.push({
          sku: item.sku,
          name: item.name,
          cost: item.price,
          approved: decision.approved,
        });

        if (!decision.approved || !decision.payment_id) continue;

        const spend = sessionStorage.getItem(`bb_spend_${live.budget_id}`) ?? live.spend_token ?? "";
        const captured = await api.settlePayment({
          payment_id: decision.payment_id,
          spend_token: spend,
          principal_id: "you",
          card_number: "4111111111111111",
        });
        if (captured.ok) paid += 1;
        live = {
          ...live,
          remaining: captured.remaining,
          remaining_label: captured.remaining_label,
        };
      }

      const refreshed = await api.getBudget(budget.budget_id);
      if (refreshed) {
        setBudget((prev) => ({
          ...refreshed,
          spend_token: prev?.spend_token,
          delegators: refreshed.delegators?.map((d) => ({
            ...d,
            vote_token: prev?.delegators?.find((x) => x.delegation_id === d.delegation_id)?.vote_token,
          })),
        }));
      }
      refreshAudit(budget.budget_id);
      setBasketOpen(false);
      setToast(paid > 0 ? `Payment done — ${paid} item${paid === 1 ? "" : "s"} captured.` : "Nothing was charged.");
      window.setTimeout(() => setToast(null), 5000);
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Payment failed");
      window.setTimeout(() => setToast(null), 5000);
    } finally {
      setPaying(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-vault-bg">
      <div className="sticky top-0 z-20 border-b border-blue-400/15 bg-vault-bg/90 px-4 py-3 backdrop-blur-xl md:px-6">
        <div className="mx-auto max-w-[1600px]">
          <TopBar
            mode={mode}
            frozen={frozen}
            onToggleFreeze={() => setFrozen((f) => !f)}
            onModeChange={changeMode}
            onOpenAudit={() => setAuditOpen(true)}
            onResetSession={() => reset()}
          />
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-4 px-4 py-4 md:px-6">
        <VaultHeader budget={budget} />
        <WalletSetup
          mode={mode}
          amount={amount}
          members={members}
          consensusK={consensusK}
          onAmount={setAmount}
          onMembers={setMembers}
          onK={setConsensusK}
          onApply={() => bootstrap(mode, true)}
        />
        <WalletCharts budget={budget} audit={auditEntries} />

        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
          <div className="min-h-[480px]">
            <CatalogPanel
              catalog={catalog}
              busy={busy || frozen || loading || paying}
              loading={loading}
              onFillBasket={openBasket}
            />
          </div>
          <div className="min-h-[400px]">
            <AgentStream
              steps={steps}
              finalMessage={finalMessage}
              onSubmitVotes={submitVotes}
              onCheckout={(paymentId) => {
                if (budget?.budget_id) persist(mode, budget.budget_id);
                navigate(`/pay/${paymentId}`);
              }}
            />
          </div>
        </div>

        <p className="pb-3 text-center text-xs text-blue-400/40">
          Test cards: Razorpay 4111…1111 pays · 4000…0002 declines (offline)
        </p>
      </div>

      {budget && <AuditDrawer open={auditOpen} onClose={() => setAuditOpen(false)} entries={auditEntries} />}

      <BasketModal
        open={basketOpen}
        purpose={purpose}
        basket={basket}
        catalog={catalog}
        remainingPaise={budget?.remaining ?? 0}
        busy={paying}
        onClose={() => !paying && setBasketOpen(false)}
        onChange={setBasket}
        onApprove={approveAndPay}
      />

      {toast && (
        <div className="fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 rounded-full bg-blue-500 px-5 py-3 text-sm font-medium text-white shadow-lg">
          {toast}
        </div>
      )}

      <div className="fixed bottom-6 right-6 z-[55] flex flex-col items-end gap-3">
        {helpOpen && (
          <div className="max-h-[70vh] w-[min(100vw-2rem,22rem)] overflow-y-auto shadow-xl">
            <SimpleGuide compact onClose={() => setHelpOpen(false)} />
          </div>
        )}
        <button
          type="button"
          onClick={() => setHelpOpen((open) => !open)}
          className="flex items-center gap-2 rounded-full bg-blue-500 px-4 py-3 text-sm font-semibold text-white shadow-lg hover:bg-blue-400"
        >
          <CircleHelp size={18} />
          {helpOpen ? "Hide how to use" : "How to use"}
        </button>
      </div>
    </div>
  );
}

function TopBar({
  mode,
  frozen,
  onToggleFreeze,
  onModeChange,
  onOpenAudit,
  onResetSession,
}: {
  mode: Mode;
  frozen: boolean;
  onToggleFreeze: () => void;
  onModeChange: (m: Mode) => void;
  onOpenAudit: () => void;
  onResetSession: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <Link to="/" className="text-blue-300/70 hover:text-blue-50" title="Home">
          <ArrowLeft size={16} />
        </Link>
        <Link to="/merchant" className="text-xs text-blue-300/70 hover:text-blue-50">
          Merchant
        </Link>
        <div>
          <h1 className="text-[15px] font-semibold tracking-tight text-blue-50">BoundedBuy</h1>
          <p className="text-xs text-blue-300/60">AI buyer · merchant storefront</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-blue-400/20 p-0.5">
          <ModeButton icon={<Wallet size={13} />} label="Personal" active={mode === "single"} onClick={() => onModeChange("single")} />
          <ModeButton icon={<Users2 size={13} />} label="Shared" active={mode === "pool"} onClick={() => onModeChange("pool")} />
        </div>
        <Button variant="ghost" icon={<RefreshCcw size={14} />} onClick={onResetSession}>
          Reset
        </Button>
        <Button variant="outline" icon={<ScrollText size={14} />} onClick={onOpenAudit}>
          History
        </Button>
        <Button variant={frozen ? "success" : "outline"} onClick={onToggleFreeze}>
          {frozen ? "Resume" : "Pause"}
        </Button>
      </div>
    </div>
  );
}

function ModeButton({ icon, label, active, onClick }: { icon: ReactNode; label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
        active ? "bg-blue-500 text-white" : "text-blue-300/70 hover:text-blue-100"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}
