import type { ReactNode } from "react";
import { cn } from "../../lib/utils";

type Tone = "approve" | "refuse" | "pending" | "neutral" | "info";

const TONE_STYLES: Record<Tone, string> = {
  approve: "bg-nw-soft text-nw-ok border-nw-ok/30",
  refuse: "bg-nw-warn/10 text-nw-warn border-nw-warn/30",
  pending: "bg-nw-hold/10 text-nw-hold border-nw-hold/40",
  neutral: "bg-nw-bg text-nw-muted border-nw-line",
  info: "bg-nw-soft/80 text-nw-brand border-nw-brand/25",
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
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold tracking-wide",
        TONE_STYLES[tone],
        pulse && "animate-pulse-dot",
        className,
      )}
    >
      {children}
    </span>
  );
}

const DOT_TONE: Record<Tone, string> = {
  approve: "bg-nw-ok",
  refuse: "bg-nw-warn",
  pending: "bg-nw-hold",
  neutral: "bg-nw-brand",
  info: "bg-nw-brand",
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
