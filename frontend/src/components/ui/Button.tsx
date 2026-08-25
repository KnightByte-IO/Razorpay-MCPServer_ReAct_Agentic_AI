import type { ButtonHTMLAttributes, ReactNode } from "react";
import { motion } from "framer-motion";
import { cn } from "../../lib/utils";

type Variant = "primary" | "danger" | "ghost" | "outline" | "success";

// Every filled variant gets a subtle top-edge inner highlight
// (shadow-inner-highlight) so it reads as a lit physical key, not a flat
// rectangle -- the Render/Vercel "industrial switch" look the brief asks
// for on the freeze button applies here to every solid button.
const VARIANT_STYLES: Record<Variant, string> = {
  primary:
    "bg-blue-500 text-white hover:bg-blue-400",
  danger:
    "border border-blue-800 bg-blue-950/60 text-blue-200 hover:bg-blue-900/50",
  success:
    "border border-blue-400/40 bg-blue-500/15 text-blue-100 hover:bg-blue-500/25",
  ghost: "bg-transparent text-blue-300 hover:bg-blue-500/10 hover:text-blue-50 border border-transparent",
  outline: "bg-transparent text-blue-100 border border-blue-400/25 hover:border-blue-300/50 hover:bg-blue-500/10",
};

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  icon?: ReactNode;
}

export function Button({ variant = "outline", icon, children, className, disabled, ...props }: Props) {
  return (
    <motion.button
      whileTap={{ scale: disabled ? 1 : 0.97 }}
      whileHover={{ scale: disabled ? 1 : 1.015 }}
      transition={{ duration: 0.12 }}
      disabled={disabled}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold",
        "transition-[colors,box-shadow] duration-150 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none",
        VARIANT_STYLES[variant],
        className,
      )}
      {...(props as any)}
    >
      {icon}
      {children}
    </motion.button>
  );
}
