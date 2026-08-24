import { motion } from "framer-motion";

interface Props {
  fraction: number; // 0..1 remaining
  size?: number;
  strokeWidth?: number;
  label: string;
  sublabel: string;
  danger?: boolean;
}

export function ProgressRing({ fraction, size = 148, strokeWidth = 10, label, sublabel, danger }: Props) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(1, fraction));
  const color = danger ? "#f87171" : clamped < 0.2 ? "#fbbf24" : "#60a5fa";

  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} stroke="rgba(255,255,255,0.08)" strokeWidth={strokeWidth} fill="none" />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={color}
          strokeWidth={strokeWidth}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: circumference * (1 - clamped) }}
          transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
          style={{ filter: `drop-shadow(0 0 6px ${color}80)` }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-mono text-lg font-bold tabular-nums text-white">{label}</span>
        <span className="mt-0.5 text-[10px] uppercase tracking-wider text-white/40">{sublabel}</span>
      </div>
    </div>
  );
}
