import { Users } from "lucide-react";
import type { Budget } from "../lib/types";

interface Props {
  budget: Budget | null;
}

export function VaultHeader({ budget }: Props) {
  const fraction = budget && budget.total_limit > 0 ? budget.remaining / budget.total_limit : 1;
  const pooled = budget?.owner_type === "pool";

  return (
    <section className="rounded-2xl border border-blue-400/15 bg-vault-panel px-6 py-5">
      <div className="grid gap-8 lg:grid-cols-2 lg:items-center">
        <div>
          <p className="text-xs font-medium text-blue-300/70">Available to spend</p>
          <p className="mt-1 text-3xl font-semibold tracking-tight text-blue-50">
            {budget ? budget.remaining_label : "Loading…"}
          </p>
          <p className="mt-1 text-sm text-blue-200/60">
            {budget
              ? `Limit ${budget.total_limit_label}${pooled ? " · Shared wallet" : " · Personal wallet"}${pooled ? ` · ${budget.consensus_k} approvals required` : ""}`
              : "Preparing this wallet"}
          </p>
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-blue-950">
            <div
              className="h-full rounded-full bg-blue-400"
              style={{ width: `${Math.max(4, Math.min(100, fraction * 100))}%` }}
            />
          </div>
        </div>

        {pooled && budget.delegators ? (
          <div>
            <p className="text-xs font-medium text-blue-300/70">People on this wallet</p>
            <ul className="mt-3 space-y-2">
              {budget.delegators.map((d) => (
                <li key={d.delegation_id} className="flex items-center justify-between gap-3 text-sm">
                  <span className="flex items-center gap-2 text-blue-100">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-500/20 text-[11px] font-medium text-blue-200">
                      {d.name.slice(0, 1)}
                    </span>
                    {d.name}
                  </span>
                  <span className="text-xs text-blue-300/60">
                    {d.vote_policy === "always" ? "Auto-approve" : "Must confirm"} · {d.headroom_label}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="text-sm text-blue-300/70">
            <Users size={16} className="mb-2 text-blue-500" />
            {budget
              ? "You are the only person who can authorize purchases on this wallet."
              : "People on this wallet will appear here."}
          </div>
        )}
      </div>
    </section>
  );
}
