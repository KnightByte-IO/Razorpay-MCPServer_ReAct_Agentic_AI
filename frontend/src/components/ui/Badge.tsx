import type { ReactNode } from "react";
import { cn } from "../../lib/utils";

type Tone = "approve" | "refuse" | "pending" | "neutral" | "info";

const TONE_STYLES: Record<Tone, string> = {
  approve: "bg-emerald-500/15 text-emerald-200 border-emerald-400/40",
  refuse: "bg-rose-500/15 text-rose-200 border-rose-400/40",
  pending: "bg-amber-500/15 text-amber-200 border-amber-400/40",
  neutral: "bg-blue-500/10 text-blue-300 border-blue-400/20",
  info: "bg-sky-500/15 text-sky-200 border-sky-400/35",
};

export function Badge({
  tone = "neutral",
  children,
  className,
  pulse = false,
}: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
  pulse?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium tracking-wide backdrop-blur-sm",
        TONE_STYLES[tone],
        pulse && "animate-pulse-dot",
        className,
      )}
    >
      {children}
    </span>
  );
}

/** A small filled status light -- used on consensus avatar rings and the
 * terminal status bar's "● LIVE" indicator. Solid dot + a soft glow ring
 * behind it; `pulse` adds the expanding-ring animation for "still
 * waiting on this" states. */
const DOT_TONE: Record<Tone, string> = {
  approve: "bg-emerald-400",
  refuse: "bg-rose-400",
  pending: "bg-amber-300",
  neutral: "bg-blue-500/40",
  info: "bg-sky-300",
};

export function StatusDot({ tone = "neutral", pulse = false, className }: { tone?: Tone; pulse?: boolean; className?: string }) {
  return (
    <span className={cn("relative inline-flex h-2 w-2 rounded-full", DOT_TONE[tone], className)}>
      {pulse && (
        <span
          className={cn(
            "absolute inset-0 rounded-full",
            tone === "pending" ? "animate-pulse-ring-amber" : "animate-pulse-ring",
          )}
        />
      )}
    </span>
  );
}
