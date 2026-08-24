import type { ButtonHTMLAttributes, ReactNode } from "react";
import { motion } from "framer-motion";
import { cn } from "../../lib/utils";

type Variant = "primary" | "danger" | "ghost" | "outline" | "success";

const VARIANT_STYLES: Record<Variant, string> = {
  primary: "bg-white text-black hover:bg-white/90 shadow-glow",
  danger: "bg-red-500/90 text-white hover:bg-red-500 shadow-glow-red",
  success: "bg-emerald-500/90 text-black hover:bg-emerald-500 shadow-glow-green",
  ghost: "bg-transparent text-white/70 hover:bg-white/5 hover:text-white border border-transparent",
  outline: "bg-transparent text-white border border-white/15 hover:border-white/30 hover:bg-white/5",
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
        "transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40",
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
