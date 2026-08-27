import { Plus, Trash2 } from "lucide-react";
import type { Budget } from "../lib/types";
import type { MemberDraft } from "./WalletSetup";

interface Props {
  budget: Budget | null;
  mode: "single" | "pool";
  amount: number;
  members: MemberDraft[];
  consensusK: number;
  onAmount: (n: number) => void;
  onMembers: (m: MemberDraft[]) => void;
  onK: (n: number) => void;
  onApply: () => void;
}

export function VaultHeader({
  budget,
  mode,
  amount,
  members,
  consensusK,
  onAmount,
  onMembers,
  onK,
  onApply,
}: Props) {
  const fraction = budget && budget.total_limit > 0 ? budget.remaining / budget.total_limit : 1;
  const pooled = mode === "pool";

  return (
    <section className="nw-fade-up overflow-hidden rounded-2xl border border-nw-line/80 bg-nw-surface/90 shadow-[0_1px_2px_rgba(20,32,28,0.04)] backdrop-blur-sm">
      <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[1.15fr_0.95fr] lg:items-start">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-nw-muted">
            Available to spend
          </p>
          <p className="mt-1.5 font-display text-[2.35rem] leading-none tracking-tight text-nw-ink sm:text-[2.75rem]">
            {budget ? budget.remaining_label : "…"}
          </p>
          <p className="mt-2 text-[13px] text-nw-muted">
            {budget
              ? `${pooled ? "Shared" : "Personal"} wallet${
                  pooled && budget.consensus_k != null ? ` · ${budget.consensus_k} approvals needed` : ""
                }`
              : "Preparing wallet"}
          </p>

          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-nw-soft">
            <div
              className="h-full rounded-full bg-nw-brand transition-all duration-500"
              style={{ width: `${Math.max(4, Math.min(100, fraction * 100))}%` }}
            />
          </div>

          {!pooled && (
            <label className="mt-5 block text-[12px] font-medium text-nw-muted">
              Purse limit (₹)
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min={100}
                  step={100}
                  value={amount}
                  onChange={(e) => onAmount(Number(e.target.value) || 0)}
                  className="h-11 w-full max-w-[10.5rem] rounded-xl border border-nw-line bg-white px-3.5 text-[14px] font-semibold text-nw-ink outline-none transition focus:border-nw-brand focus:ring-2 focus:ring-nw-brand/20"
                />
                <button
                  type="button"
                  onClick={onApply}
                  className="h-11 rounded-xl bg-nw-brand px-5 text-[13px] font-semibold text-white transition hover:bg-nw-brandDark"
                >
                  Save wallet
                </button>
              </div>
            </label>
          )}

          {pooled && (
            <div className="mt-5 space-y-3">
              <label className="block text-[12px] font-medium text-nw-muted">
                Approvals required (k of {members.length})
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, members.length)}
                  value={consensusK}
                  onChange={(e) => onK(Number(e.target.value) || 1)}
                  className="mt-2 h-11 w-20 rounded-xl border border-nw-line bg-white px-3 text-[14px] font-semibold text-nw-ink outline-none focus:border-nw-brand focus:ring-2 focus:ring-nw-brand/20"
                />
              </label>
              <button
                type="button"
                onClick={onApply}
                className="h-11 rounded-xl bg-nw-brand px-5 text-[13px] font-semibold text-white transition hover:bg-nw-brandDark"
              >
                Save wallet
              </button>
            </div>
          )}
        </div>

        <div className="rounded-xl bg-[#0f3d38] p-5 text-[#e8f5f2] shadow-sm dark:bg-[#0a2e2a]">
          {pooled ? (
            <>
              <p className="font-display text-xl tracking-tight text-[#e8f5f2]">People & limits</p>
              <ul className="mt-3 space-y-2">
                {members.map((m, i) => (
                  <li key={i} className="flex flex-wrap items-center gap-2">
                    <input
                      aria-label="Name"
                      placeholder="Name"
                      value={m.name}
                      onChange={(e) => {
                        const next = [...members];
                        next[i] = { ...m, name: e.target.value };
                        onMembers(next);
                      }}
                      className="h-9 min-w-[6rem] flex-1 rounded-lg border border-nw-line bg-white px-2.5 text-[13px] text-nw-ink"
                    />
                    <input
                      aria-label="Limit"
                      type="number"
                      min={100}
                      value={m.limitRupees}
                      onChange={(e) => {
                        const next = [...members];
                        next[i] = { ...m, limitRupees: Number(e.target.value) || 0 };
                        onMembers(next);
                      }}
                      className="h-9 w-24 rounded-lg border border-nw-line bg-white px-2.5 text-[13px] font-semibold text-nw-ink"
                    />
                    <select
                      aria-label="Vote policy"
                      value={m.votePolicy}
                      onChange={(e) => {
                        const next = [...members];
                        next[i] = { ...m, votePolicy: e.target.value as MemberDraft["votePolicy"] };
                        onMembers(next);
                      }}
                      className="h-9 rounded-lg border border-nw-line bg-white px-2 text-[12px] text-nw-ink"
                    >
                      <option value="always">Auto-approve</option>
                      <option value="prompt">Must confirm</option>
                    </select>
                    {members.length > 2 && (
                      <button
                        type="button"
                        onClick={() => onMembers(members.filter((_, j) => j !== i))}
                        className="rounded-lg p-1.5 text-nw-warn hover:bg-red-50"
                        aria-label="Remove member"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() =>
                  onMembers([...members, { name: "", limitRupees: 1000, votePolicy: "prompt" }])
                }
                className="mt-3 flex items-center gap-1 text-[12px] font-semibold text-nw-brand hover:underline"
              >
                <Plus size={14} /> Add person
              </button>
            </>
          ) : (
            <>
              <p className="font-display text-[1.35rem] leading-snug tracking-tight text-[#e8f5f2] sm:text-xl">
                Shop within your purse
              </p>
              <p className="mt-2 text-[13px] leading-relaxed text-[#b7d4ce]">
                Browse the catalog or ask the assistant. Nothing leaves the wallet until you
                approve checkout.
              </p>
              <ol className="mt-4 space-y-2 text-[12.5px] text-[#d5ebe6]">
                {[
                  "Add items that fit your remaining limit",
                  "Review the cart, then place the order",
                  "Confirm once — one payment for the basket",
                ].map((t, i) => (
                  <li key={t} className="flex gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#14b8a6] text-[10px] font-bold text-[#0f3d38]">
                      {i + 1}
                    </span>
                    {t}
                  </li>
                ))}
              </ol>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
