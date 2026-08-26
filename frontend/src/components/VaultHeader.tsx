import { Plus, Trash2 } from "lucide-react";
import type { Budget } from "../lib/types";
import type { MemberDraft } from "./WalletSetup";
import { Button } from "./ui/Button";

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
    <section className="rounded-2xl border border-blue-400/15 bg-vault-panel px-6 py-5">
      <div className="grid gap-8 lg:grid-cols-2 lg:items-start">
        <div>
          <p className="text-xs font-medium text-blue-300/70">Available to spend</p>
          <p className="mt-1 text-3xl font-semibold tracking-tight text-blue-50">
            {budget ? budget.remaining_label : "Loading…"}
          </p>
          <p className="mt-1 text-sm text-blue-200/60">
            {budget
              ? `${pooled ? "Shared" : "Personal"} wallet${pooled && budget.consensus_k != null ? ` · ${budget.consensus_k} approvals required` : ""}`
              : "Preparing this wallet"}
          </p>
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-blue-950">
            <div
              className="h-full rounded-full bg-blue-400"
              style={{ width: `${Math.max(4, Math.min(100, fraction * 100))}%` }}
            />
          </div>

          {!pooled && (
            <label className="mt-5 block text-xs text-blue-300/70">
              Purse limit (₹)
              <input
                type="number"
                min={100}
                step={100}
                value={amount}
                onChange={(e) => onAmount(Number(e.target.value) || 0)}
                className="mt-1 w-full max-w-xs rounded-lg border border-blue-400/30 bg-blue-950/70 px-3 py-2 text-sm text-blue-50"
              />
            </label>
          )}
          {pooled && (
            <label className="mt-5 block text-xs text-blue-300/70">
              Approvals required (k of {members.length})
              <input
                type="number"
                min={1}
                max={Math.max(1, members.length)}
                value={consensusK}
                onChange={(e) => onK(Number(e.target.value) || 1)}
                className="mt-1 w-24 rounded-lg border border-blue-400/30 bg-blue-950/70 px-3 py-2 text-sm text-blue-50"
              />
            </label>
          )}
          <p className="mt-2 text-[11px] text-blue-400/50">Change the numbers, then save. That starts a fresh purse.</p>
          <div className="mt-3">
            <Button variant="primary" onClick={onApply}>
              Save wallet
            </Button>
          </div>
        </div>

        {pooled ? (
          <div>
            <p className="text-xs font-medium text-blue-300/70">People and their limits (₹)</p>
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
                    className="w-32 rounded-lg border border-blue-400/30 bg-blue-950/70 px-2 py-1.5 text-sm text-blue-50 placeholder:text-blue-400/45"
                  />
                  <input
                    aria-label={`Limit for ${m.name || "person"}`}
                    placeholder="Limit"
                    type="number"
                    min={50}
                    step={50}
                    value={m.limitRupees || ""}
                    onChange={(e) => {
                      const next = [...members];
                      next[i] = { ...m, limitRupees: Number(e.target.value) || 0 };
                      onMembers(next);
                    }}
                    className="w-24 rounded-lg border border-blue-400/30 bg-blue-950/70 px-2 py-1.5 text-sm text-blue-50 placeholder:text-blue-400/45"
                  />
                  <select
                    aria-label={`Vote for ${m.name}`}
                    value={m.votePolicy}
                    onChange={(e) => {
                      const next = [...members];
                      next[i] = { ...m, votePolicy: e.target.value as MemberDraft["votePolicy"] };
                      onMembers(next);
                    }}
                    className="rounded-lg border border-blue-400/30 bg-blue-950/70 px-2 py-1.5 text-xs text-blue-50"
                  >
                    <option value="always">Auto-approve</option>
                    <option value="prompt">Must confirm</option>
                  </select>
                  <button
                    type="button"
                    className="text-blue-400 hover:text-blue-100"
                    onClick={() => onMembers(members.filter((_, j) => j !== i))}
                    disabled={members.length <= 1}
                    aria-label="Remove person"
                  >
                    <Trash2 size={14} />
                  </button>
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="mt-3 inline-flex items-center gap-1 text-xs text-blue-300 hover:text-blue-50"
              onClick={() =>
                onMembers([
                  ...members,
                  { name: "", limitRupees: 500, votePolicy: "prompt" },
                ])
              }
            >
              <Plus size={14} /> Add person
            </button>
            <p className="mt-2 text-[11px] text-blue-400/50">
              Shared total is the sum of these limits (₹
              {members.reduce((s, m) => s + m.limitRupees, 0).toLocaleString("en-IN")}).
            </p>
          </div>
        ) : (
          <div className="text-sm text-blue-300/70">
            You are the only person on this personal wallet. Edit the purse limit on the left, then Save wallet.
          </div>
        )}
      </div>
    </section>
  );
}
