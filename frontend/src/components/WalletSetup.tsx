import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "./ui/Button";
import type { VotePolicy } from "../lib/types";

export type MemberDraft = { name: string; limitRupees: number; votePolicy: VotePolicy };

interface Props {
  mode: "single" | "pool";
  amount: number;
  members: MemberDraft[];
  consensusK: number;
  onAmount: (n: number) => void;
  onMembers: (m: MemberDraft[]) => void;
  onK: (n: number) => void;
  onApply: () => void;
}

export function WalletSetup({ mode, amount, members, consensusK, onAmount, onMembers, onK, onApply }: Props) {
  const [open, setOpen] = useState(false);

  return (
    <div className="rounded-2xl border border-blue-400/15 bg-vault-panel px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-blue-50">Wallet settings</p>
          <p className="text-xs text-blue-300/60">
            {mode === "single"
              ? `Personal limit ₹${amount.toLocaleString("en-IN")}`
              : `${members.length} people · k = ${consensusK} · ₹${members.reduce((s, m) => s + m.limitRupees, 0).toLocaleString("en-IN")} pooled`}
          </p>
        </div>
        <button type="button" className="text-sm text-blue-300 hover:text-blue-50" onClick={() => setOpen((v) => !v)}>
          {open ? "Hide" : "Change limit and people"}
        </button>
      </div>

      {open && (
        <div className="mt-4 space-y-4 border-t border-blue-400/15 pt-4">
          {mode === "single" ? (
            <label className="block text-xs text-blue-300/70">
              Available to spend (₹)
              <input
                type="number"
                min={100}
                step={100}
                value={amount}
                onChange={(e) => onAmount(Number(e.target.value) || 0)}
                className="mt-1 w-full rounded-lg border border-blue-400/20 bg-blue-950/50 px-3 py-2 text-sm text-blue-50"
              />
            </label>
          ) : (
            <>
              <label className="block text-xs text-blue-300/70">
                Approvals required (k of n)
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, members.length)}
                  value={consensusK}
                  onChange={(e) => onK(Number(e.target.value) || 1)}
                  className="mt-1 w-32 rounded-lg border border-blue-400/20 bg-blue-950/50 px-3 py-2 text-sm text-blue-50"
                />
              </label>
              <div className="space-y-2">
                {members.map((m, i) => (
                  <div key={i} className="flex flex-wrap items-center gap-2">
                    <input
                      value={m.name}
                      onChange={(e) => {
                        const next = [...members];
                        next[i] = { ...m, name: e.target.value };
                        onMembers(next);
                      }}
                      className="w-32 rounded-lg border border-blue-400/20 bg-blue-950/50 px-2 py-1.5 text-sm text-blue-50"
                    />
                    <input
                      type="number"
                      min={50}
                      value={m.limitRupees}
                      onChange={(e) => {
                        const next = [...members];
                        next[i] = { ...m, limitRupees: Number(e.target.value) || 0 };
                        onMembers(next);
                      }}
                      className="w-28 rounded-lg border border-blue-400/20 bg-blue-950/50 px-2 py-1.5 text-sm text-blue-50"
                    />
                    <select
                      value={m.votePolicy}
                      onChange={(e) => {
                        const next = [...members];
                        next[i] = { ...m, votePolicy: e.target.value as VotePolicy };
                        onMembers(next);
                      }}
                      className="rounded-lg border border-blue-400/20 bg-blue-950/50 px-2 py-1.5 text-xs text-blue-50"
                    >
                      <option value="always">Auto-approve</option>
                      <option value="prompt">Must confirm</option>
                    </select>
                    <button
                      type="button"
                      className="text-blue-400 hover:text-blue-100"
                      onClick={() => onMembers(members.filter((_, j) => j !== i))}
                      disabled={members.length <= 1}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  className="inline-flex items-center gap-1 text-xs text-blue-300 hover:text-blue-50"
                  onClick={() => onMembers([...members, { name: `Person ${members.length + 1}`, limitRupees: 500, votePolicy: "prompt" }])}
                >
                  <Plus size={14} /> Add person
                </button>
              </div>
            </>
          )}
          <Button variant="primary" onClick={onApply}>
            Apply new wallet
          </Button>
        </div>
      )}
    </div>
  );
}
