import { motion } from "framer-motion";
import { useId } from "react";

interface Props {
  fraction: number; // 0..1 remaining
  size?: number;
  strokeWidth?: number;
  label: string;
  sublabel: string;
  danger?: boolean;
}

/** The budget vault's centerpiece: a dual-glow radial meter -- a dim
 * background track (the total limit) plus a bright gradient stroke (what's
 * still spendable), with a small pulsing dot riding the tip of the arc so
 * the ring reads as a live instrument, not a static chart. */
export function ProgressRing({ fraction, size = 148, strokeWidth = 10, label, sublabel, danger }: Props) {
  const gradId = useId();
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(1, fraction));
  const warn = clamped < 0.2;
  const tone = danger ? "danger" : warn ? "warn" : "ok";

  const colors = {
    ok: { from: "#38bdf8", to: "#22d3ee", solid: "#38bdf8" },
    warn: { from: "#f59e0b", to: "#fbbf24", solid: "#f59e0b" },
    danger: { from: "#f87171", to: "#ef4444", solid: "#ef4444" },
  }[tone];

  // Tip of the arc, in the same -90deg-rotated coordinate space as the SVG.
  const angle = -90 + clamped * 360;
  const rad = (angle * Math.PI) / 180;
  const tipX = size / 2 + radius * Math.cos(rad);
  const tipY = size / 2 + radius * Math.sin(rad);

  return (
    <div className="relative" style={{ width: size, height: size }}>
      <div
        className="pointer-events-none absolute inset-0 rounded-full blur-2xl opacity-40"
        style={{ background: `radial-gradient(circle, ${colors.solid}55 0%, transparent 70%)` }}
      />
      <svg width={size} height={size} className="-rotate-90">
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={colors.from} />
            <stop offset="100%" stopColor={colors.to} />
          </linearGradient>
        </defs>
        {/* background track */}
        <circle cx={size / 2} cy={size / 2} r={radius} stroke="rgba(255,255,255,0.07)" strokeWidth={strokeWidth} fill="none" />
        {/* faint guide dashes for instrument texture */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="rgba(255,255,255,0.05)"
          strokeWidth={strokeWidth + 6}
          strokeDasharray="1 11"
          fill="none"
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={`url(#${gradId})`}
          strokeWidth={strokeWidth}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: circumference * (1 - clamped) }}
          transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
          style={{ filter: `drop-shadow(0 0 8px ${colors.solid}b0)` }}
        />
      </svg>

      {clamped > 0.01 && (
        <motion.div
          className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{ left: tipX, top: tipY, background: colors.solid, boxShadow: `0 0 12px 3px ${colors.solid}` }}
          initial={{ scale: 0 }}
          animate={{ scale: [1, 1.25, 1] }}
          transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
        />
      )}

      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="glow-num text-lg font-bold" style={{ color: warn || danger ? colors.solid : "#fff" }}>
          {label}
        </span>
        <span className="mt-0.5 text-[10px] uppercase tracking-wider text-white/40">{sublabel}</span>
      </div>
    </div>
  );
}
