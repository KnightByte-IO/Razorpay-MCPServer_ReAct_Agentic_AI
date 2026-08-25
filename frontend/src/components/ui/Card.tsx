import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "../../lib/utils";

export function Card({
  className,
  children,
  ...props
}: HTMLAttributes<HTMLDivElement> & { children?: ReactNode }) {
  return (
    <div
      className={cn(
        "relative rounded-2xl border border-blue-400/15 bg-vault-panel",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({ title, subtitle, right }: { title: ReactNode; subtitle?: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-vault-border px-5 py-4">
      <div>
        <h2 className="text-sm font-semibold tracking-wide text-blue-50">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-blue-300/50">{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}
