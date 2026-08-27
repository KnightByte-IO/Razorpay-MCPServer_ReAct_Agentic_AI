import type { ButtonHTMLAttributes, ReactNode } from "react";
import { motion } from "framer-motion";
import { cn } from "../../lib/utils";

type Variant = "primary" | "danger" | "ghost" | "outline" | "success";

const VARIANT_STYLES: Record<Variant, string> = {
  primary: "bg-nw-brand text-white hover:bg-nw-brandDark",
  danger: "border border-nw-warn/40 bg-orange-50 text-nw-warn hover:bg-orange-100",
  success: "border border-nw-ok/30 bg-nw-soft text-nw-ok hover:brightness-95",
  ghost: "bg-transparent text-nw-muted hover:bg-nw-bg hover:text-nw-ink border border-transparent",
  outline: "bg-white text-nw-ink border border-nw-line hover:border-nw-brand hover:bg-nw-soft/50",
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
