import type { ReactNode } from "react";
import { cn } from "../../lib/utils";

export function Card({
  title,
  subtitle,
  children,
  className,
  action,
}: {
  title?: string;
  subtitle?: string;
  children: ReactNode;
  className?: string;
  action?: ReactNode;
}) {
  return (
    <div className={cn("relative rounded-2xl border border-nw-line bg-white shadow-sm", className)}>
      {(title || action) && (
        <div className="flex items-start justify-between gap-3 border-b border-nw-line px-5 py-4">
          <div>
            {title && <h2 className="text-sm font-bold tracking-wide text-nw-ink">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-nw-muted">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </div>
  );
}
