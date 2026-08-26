import { useEffect, useState, useCallback, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ScrollText, Wallet, Users2, RefreshCcw, ArrowLeft, CircleHelp, Receipt } from "lucide-react";
import { VaultHeader } from "../components/VaultHeader";
import { WalletCharts } from "../components/WalletCharts";
import { type MemberDraft } from "../components/WalletSetup";
import { AgentStream } from "../components/AgentStream";
import { ProductShelf } from "../components/ProductShelf";
import { OrderTicket } from "../components/OrderTicket";
import { AuditDrawer } from "../components/AuditDrawer";
import { BillReceipt } from "../components/BillReceipt";
import { BillsDrawer } from "../components/BillsDrawer";
import { Button } from "../components/ui/Button";
import { api } from "../lib/api";
import { listBills, saveBill, type SavedBill } from "../lib/bills";
import { useAgentSession } from "../hooks/useAgentSession";
import { BasketModal } from "../components/BasketModal";
import { ShopChat, type ChatMsg } from "../components/ShopChat";
import type { Budget, CatalogItem, AuditEntry } from "../lib/types";

type Mode = "single" | "pool";

const MODE_KEY = "bb_mode";
const BUDGET_KEY = "bb_budget_id";

function chatKey(budgetId: string) {
  return `bb_chat_${budgetId}`;
}
function basketKey(budgetId: string) {
  return `bb_basket_${budgetId}`;
}

function loadChat(budgetId: string): ChatMsg[] {
  try {
    const raw = localStorage.getItem(chatKey(budgetId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ChatMsg[];
    return Array.isArray(parsed) ? parsed.filter((m) => m?.role && m?.text).slice(-80) : [];
  } catch {
    return [];
  }
}

function loadBasket(budgetId: string): CatalogItem[] {
  try {
    const raw = localStorage.getItem(basketKey(budgetId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CatalogItem[];
    return Array.isArray(parsed) ? parsed.filter((i) => i?.sku && typeof i.price === "number") : [];
  } catch {
    return [];
  }
}

function clearShopMemory(budgetId: string) {
  localStorage.removeItem(chatKey(budgetId));
  localStorage.removeItem(basketKey(budgetId));
}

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
  const [promptVotes, setPromptVotes] = useState<Record<string, boolean>>({});
  const [chat, setChat] = useState<ChatMsg[]>([]);
  const [chatBusy, setChatBusy] = useState(false);
  const [deskOpen, setDeskOpen] = useState(false);
  const [billsOpen, setBillsOpen] = useState(false);
  const [bills, setBills] = useState<SavedBill[]>(() => listBills());
  const [activeBill, setActiveBill] = useState<SavedBill | null>(null);
  const [receiptOpen, setReceiptOpen] = useState(false);

  const refreshAudit = useCallback((budgetId: string) => {
    api.getAudit(budgetId).then(setAuditEntries);
  }, []);

  const syncFormFromBudget = (b: Budget) => {
    if (b.owner_type === "pool" && b.delegators?.length) {
      setMembers(
        b.delegators.map((d) => ({
          name: d.name,
          limitRupees: Math.round(d.sub_limit / 100),
          votePolicy: d.vote_policy,
        })),
      );
      if (b.consensus_k) setConsensusK(b.consensus_k);
    }
    if (b.owner_type === "buyer") {
      setAmount(Math.round(b.total_limit / 100));
    }
  };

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
      const token = existing?.spend_token || sessionStorage.getItem(`bb_spend_${savedId}`) || "";
      const matches = existing && ((m === "single" && existing.owner_type === "buyer") || (m === "pool" && existing.owner_type === "pool"));
      if (matches && existing && token) {
        setCatalog(cat);
        setBudget({ ...existing, spend_token: token });
        syncFormFromBudget(existing);
        sessionStorage.setItem(`bb_spend_${existing.budget_id}`, token);
        persist(m, existing.budget_id);
        setChat(loadChat(existing.budget_id));
        setBasket(loadBasket(existing.budget_id));
        refreshAudit(existing.budget_id);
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
    syncFormFromBudget(b);
    if (b.spend_token) sessionStorage.setItem(`bb_spend_${b.budget_id}`, b.spend_token);
    persist(m, b.budget_id);
    setAuditEntries([]);
    setChat([]);
    setBasket([]);
    clearShopMemory(b.budget_id);
    reset();
    setFrozen(false);
    setLoading(false);
  }, [amount, consensusK, members, refreshAudit]);

  useEffect(() => {
    bootstrap(mode, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  useEffect(() => {
    if (!budget?.budget_id) return;
    try {
      localStorage.setItem(chatKey(budget.budget_id), JSON.stringify(chat.slice(-80)));
      localStorage.setItem(basketKey(budget.budget_id), JSON.stringify(basket));
    } catch {
      /* quota / private mode */
    }
  }, [budget?.budget_id, chat, basket]);

  const { steps, finalMessage, submitVotes, reset } = useAgentSession(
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

  const addFromShelf = (item: CatalogItem) => {
    if (!budget) return;
    const used = basket.reduce((s, i) => s + i.price, 0);
    if (basket.some((i) => i.sku === item.sku)) {
      setToast("Already on the ticket");
      window.setTimeout(() => setToast(null), 2500);
      return;
    }
    if (item.price > budget.remaining - used) {
      setToast("That does not fit the purse left");
      window.setTimeout(() => setToast(null), 3000);
      return;
    }
    setBasket((prev) => [...prev, item]);
    setChat((prev) => [...prev, { role: "assistant", text: `On the ticket: ${item.name}.` }]);
    const spend = sessionStorage.getItem(`bb_spend_${budget.budget_id}`) || budget.spend_token || "";
    void api
      .noteAudit({
        budget_id: budget.budget_id,
        spend_token: spend,
        action: "shelf_add",
        reason: `Added from shelf: ${item.name}`,
        cost: item.price,
      })
      .then(() => refreshAudit(budget.budget_id))
      .catch(() => undefined);
  };

  const removeFromTicket = (sku: string) => {
    const item = basket.find((i) => i.sku === sku);
    setBasket((prev) => prev.filter((i) => i.sku !== sku));
    if (!budget || !item) return;
    const spend = sessionStorage.getItem(`bb_spend_${budget.budget_id}`) || budget.spend_token || "";
    void api
      .noteAudit({
        budget_id: budget.budget_id,
        spend_token: spend,
        action: "shelf_remove",
        reason: `Removed from ticket: ${item.name}`,
        cost: item.price,
      })
      .then(() => refreshAudit(budget.budget_id))
      .catch(() => undefined);
  };

  const sendChat = async (text: string) => {
    if (!budget) return;
    const next: ChatMsg[] = [...chat, { role: "user", text }];
    setChat(next);
    setChatBusy(true);
    try {
      const spend = sessionStorage.getItem(`bb_spend_${budget.budget_id}`) || budget.spend_token || "";
      const res = await api.shopChat({
        budget_id: budget.budget_id,
        spend_token: spend,
        messages: next,
        current_skus: basket.map((i) => i.sku),
      });
      setChat([...next, { role: "assistant", text: res.reply }]);
      if (res.items.length) setBasket(res.items);
      if (res.place_order && res.items.length) {
        setPurpose(text);
        setPromptVotes({});
        setBasketOpen(true);
      }
      // Client-side note so History always gets Chat even if an old
      // serve process answered /api/chat without writing audit.
      const already = (await api.getAudit(budget.budget_id)).some(
        (e) => e.action === "shop_chat" && e.reason.includes(text.slice(0, 40)),
      );
      if (!already) {
        await api.noteAudit({
          budget_id: budget.budget_id,
          spend_token: spend,
          action: "shop_chat",
          reason: `Chat: "${text.slice(0, 100)}" → ${res.items.length} item(s)`,
          cost: res.items.reduce((s, i) => s + i.price, 0),
        }).catch(() => undefined);
      }
      refreshAudit(budget.budget_id);
    } catch (e) {
      setChat([...next, { role: "assistant", text: e instanceof Error ? e.message : "I could not reply." }]);
    } finally {
      setChatBusy(false);
    }
  };

  const approveAndPay = async () => {
    if (!budget || basket.length === 0) return;
    setPaying(true);
    const spendKey = () =>
      sessionStorage.getItem(`bb_spend_${budget.budget_id}`) || budget.spend_token || "";
    try {
      const token = spendKey();
      if (!token) {
        throw new Error("Wallet key missing. Press Reset, then try again.");
      }
      const votePayload: Record<string, { approve: boolean; token: string }> = {};
      for (const d of budget.delegators ?? []) {
        if (d.vote_policy !== "prompt") continue;
        const tok = d.vote_token ?? "";
        if (promptVotes[d.delegation_id] && !tok) {
          throw new Error("Confirm keys missing. Press Save wallet, then try again.");
        }
        votePayload[d.delegation_id] = {
          approve: Boolean(promptVotes[d.delegation_id]),
          token: tok,
        };
      }
      const captured = await api.settleBasket({
        budget_id: budget.budget_id,
        spend_token: token,
        principal_id: "you",
        skus: basket.map((i) => i.sku),
        votes: votePayload,
        card_number: "4111111111111111",
      });
      const n = captured.payment_ids?.length ?? (captured.ok ? basket.length : 0);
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
      if (captured.ok) {
        const bill = saveBill({
          budget_id: budget.budget_id,
          items: basket,
          remaining_label: captured.remaining_label,
          payment_ref: captured.platform_ref || captured.checkout_id,
          mode,
        });
        setBills(listBills());
        setActiveBill(bill);
        setReceiptOpen(true);
        setBasket([]);
      }
      setToast(
        captured.ok
          ? `One payment for ${n} item${n === 1 ? "" : "s"}. ${captured.remaining_label} left.`
          : captured.detail || "Nothing was charged.",
      );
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
            onOpenAudit={() => {
              if (budget) refreshAudit(budget.budget_id);
              setAuditOpen(true);
            }}
            onOpenBills={() => {
              setBills(listBills());
              setBillsOpen(true);
            }}
            onResetSession={() => {
              if (budget?.budget_id) clearShopMemory(budget.budget_id);
              reset();
              setBasket([]);
              setChat([]);
              bootstrap(mode, true);
            }}
          />
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col gap-4 px-4 py-4 md:px-6">
        <VaultHeader
          budget={budget}
          mode={mode}
          amount={amount}
          members={members}
          consensusK={consensusK}
          onAmount={setAmount}
          onMembers={setMembers}
          onK={setConsensusK}
          onApply={() => {
            if (budget?.budget_id) clearShopMemory(budget.budget_id);
            setBasket([]);
            setChat([]);
            bootstrap(mode, true);
          }}
        />

        <div className="grid flex-1 gap-5 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start">
          <ShopChat
            messages={chat}
            busy={chatBusy}
            disabled={frozen || loading || paying}
            onSend={sendChat}
          />
          <OrderTicket
            remainingPaise={budget?.remaining ?? 0}
            basket={basket}
            busy={paying}
            onRemove={removeFromTicket}
            onReview={() => {
              setPurpose(chat.filter((m) => m.role === "user").at(-1)?.text || "Counter order");
              setPromptVotes({});
              setBasketOpen(true);
            }}
          />
        </div>

        <ProductShelf
          catalog={catalog}
          loading={loading}
          busy={frozen || paying || chatBusy}
          onPick={addFromShelf}
        />

        <button
          type="button"
          onClick={() => setDeskOpen((v) => !v)}
          className="self-start text-xs text-blue-400/60 hover:text-blue-200"
        >
          {deskOpen ? "Hide wallet tools" : "Wallet, charts, and payment log"}
        </button>
        {deskOpen && (
          <div className="space-y-4 pb-6">
            <WalletCharts budget={budget} audit={auditEntries} />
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
        )}

        <p className="pb-3 text-center text-xs text-blue-400/40">
          Test pay: Mastercard 5267 3181 8797 5449 · any future date · any CVV
        </p>
      </div>

      {budget && <AuditDrawer open={auditOpen} onClose={() => setAuditOpen(false)} entries={auditEntries} />}

      <BillsDrawer
        open={billsOpen}
        bills={bills}
        onClose={() => setBillsOpen(false)}
        onOpenBill={(bill) => {
          setActiveBill(bill);
          setBillsOpen(false);
          setReceiptOpen(true);
        }}
      />

      <BillReceipt
        bill={activeBill}
        open={receiptOpen}
        onClose={() => setReceiptOpen(false)}
      />

      <BasketModal
        open={basketOpen}
        purpose={purpose}
        basket={basket}
        catalog={catalog}
        remainingPaise={budget?.remaining ?? 0}
        busy={paying}
        pool={
          budget?.owner_type === "pool"
            ? { consensusK: budget.consensus_k ?? 1, delegators: budget.delegators ?? [] }
            : null
        }
        promptVotes={promptVotes}
        onPromptVote={(id, approve) => setPromptVotes((prev) => ({ ...prev, [id]: approve }))}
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
  onOpenBills,
  onResetSession,
}: {
  mode: Mode;
  frozen: boolean;
  onToggleFreeze: () => void;
  onModeChange: (m: Mode) => void;
  onOpenAudit: () => void;
  onOpenBills: () => void;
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
        <Button variant="outline" icon={<Receipt size={14} />} onClick={onOpenBills}>
          Bills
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
