import type { ReactNode } from "react";
import { cn } from "../../lib/utils";

type Tone = "approve" | "refuse" | "pending" | "neutral" | "info";

const TONE_STYLES: Record<Tone, string> = {
  approve: "bg-emerald-500/10 text-emerald-300 border-emerald-500/30 shadow-glow-green",
  refuse: "bg-red-500/10 text-red-300 border-red-500/30 shadow-glow-red",
  pending: "bg-amber-500/10 text-amber-300 border-amber-500/30",
  neutral: "bg-white/5 text-white/60 border-white/10",
  info: "bg-sky-500/10 text-sky-300 border-sky-500/30",
};

export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium tracking-wide",
        TONE_STYLES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
