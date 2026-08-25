import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function fmtTime(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function fmtInrFromPaise(paise: number): string {
  return `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** guard.py's one reason string that embeds raw paise ("exceeds
 * remaining budget: cost 189900 > remaining 180100") is exactly right
 * for an audit log grep, but reads as a bug next to every other ₹
 * label on this page -- reformat just those two numbers in place,
 * leaving every other reason string (ratios, risk scores, plain text)
 * untouched. See guard.py's authorize_single/authorize_pool for the
 * full set of reason formats this is deliberately narrow against. */
export function humanizeGuardReason(reason: string): string {
  return reason.replace(/cost (\d+) > remaining (\d+)/, (_m, cost, remaining) => `cost ${fmtInrFromPaise(Number(cost))} > remaining ${fmtInrFromPaise(Number(remaining))}`);
}
