import { useEffect, useState, useCallback, type ReactNode } from "react";
import { motion } from "framer-motion";
import { ScrollText, ShieldHalf, Wallet, Users2, RefreshCcw } from "lucide-react";
import { VaultHeader } from "./components/VaultHeader";
import { AgentStream } from "./components/AgentStream";
import { CatalogPanel } from "./components/CatalogPanel";
import { AuditDrawer } from "./components/AuditDrawer";
import { Button } from "./components/ui/Button";
import { Badge } from "./components/ui/Badge";
import { api, USE_MOCK } from "./lib/api";
import { useAgentSession } from "./hooks/useAgentSession";
import type { Budget, CatalogItem, AuditEntry } from "./lib/types";

type Mode = "single" | "pool";

export default function App() {
  const [mode, setMode] = useState<Mode>("pool");
  const [budget, setBudget] = useState<Budget | null>(null);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [auditOpen, setAuditOpen] = useState(false);
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [frozen, setFrozen] = useState(false);
  const [loading, setLoading] = useState(true);

  const refreshAudit = useCallback((budgetId: string) => {
    api.getAudit(budgetId).then(setAuditEntries);
  }, []);

  const bootstrap = useCallback(async (m: Mode) => {
    setLoading(true);
    const [cat, b] = await Promise.all([
      api.getCatalog(),
      m === "single"
        ? api.createSingleBudget("Alexandra Chen", 2000)
        : api.createPoolBudget(2, [
            { name: "Alice", limitRupees: 1200, votePolicy: "always" },
            { name: "Bob", limitRupees: 900, votePolicy: "prompt" },
            { name: "Charlie", limitRupees: 700, votePolicy: "prompt" },
          ]),
    ]);
    setCatalog(cat);
    setBudget(b);
    setAuditEntries([]);
    reset();
    setFrozen(false);
    setLoading(false);
  }, []);

  useEffect(() => {
    bootstrap(mode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const { steps, busy, finalMessage, runProposal, submitVotes, reset } = useAgentSession(
    budget,
    "you",
    (b) => setBudget(b),
    () => budget && refreshAudit(budget.budget_id),
  );

  return (
    <div className="min-h-screen bg-vault-bg">
      <div className="mx-auto max-w-[1400px] px-6 py-6">
        <TopBar
          mode={mode}
          onModeChange={setMode}
          onOpenAudit={() => setAuditOpen(true)}
          onResetSession={() => reset()}
        />

        <div className="mt-5">
          <VaultHeader budget={budget} frozen={frozen} onToggleFreeze={() => setFrozen((f) => !f)} />
        </div>

        <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2" style={{ minHeight: 560 }}>
          <AgentStream steps={steps} finalMessage={finalMessage} onSubmitVotes={submitVotes} />
          <CatalogPanel
            catalog={catalog}
            busy={busy || frozen || loading}
            onIntent={(opts) => runProposal(opts)}
          />
        </div>

        <p className="mt-6 text-center text-[11px] text-white/20">
          {USE_MOCK
            ? "Running in mock mode -- every rule above mirrors guard.py/storage.py, but no backend is connected. Set VITE_USE_MOCK=false to hit a live `boundedbuy serve`."
            : "Connected to a live boundedbuy serve backend."}
        </p>
      </div>

      {budget && <AuditDrawer open={auditOpen} onClose={() => setAuditOpen(false)} entries={auditEntries} />}
    </div>
  );
}

function TopBar({
  mode,
  onModeChange,
  onOpenAudit,
  onResetSession,
}: {
  mode: Mode;
  onModeChange: (m: Mode) => void;
  onOpenAudit: () => void;
  onResetSession: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <motion.div
          initial={{ rotate: -8, scale: 0.9 }}
          animate={{ rotate: 0, scale: 1 }}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-gradient-to-br from-sky-500/20 to-emerald-500/10 text-sky-300"
        >
          <ShieldHalf size={20} />
        </motion.div>
        <div>
          <h1 className="text-lg font-bold tracking-tight">BoundedBuy</h1>
          <p className="text-[11px] text-white/35">Agent Control Deck</p>
        </div>
        <Badge tone="neutral" className="ml-2">
          {USE_MOCK ? "mock engine" : "live backend"}
        </Badge>
      </div>

      <div className="flex items-center gap-2">
        <div className="flex items-center rounded-xl border border-white/10 bg-black/30 p-1">
          <ModeButton icon={<Wallet size={13} />} label="Single" active={mode === "single"} onClick={() => onModeChange("single")} />
          <ModeButton icon={<Users2 size={13} />} label="Pooled" active={mode === "pool"} onClick={() => onModeChange("pool")} />
        </div>
        <Button variant="ghost" icon={<RefreshCcw size={14} />} onClick={onResetSession}>
          Reset
        </Button>
        <Button variant="outline" icon={<ScrollText size={14} />} onClick={onOpenAudit}>
          Audit Trail
        </Button>
      </div>
    </div>
  );
}

function ModeButton({ icon, label, active, onClick }: { icon: ReactNode; label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
        active ? "bg-white text-black" : "text-white/50 hover:text-white"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}
