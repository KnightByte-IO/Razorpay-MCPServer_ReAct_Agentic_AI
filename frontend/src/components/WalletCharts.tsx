import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card } from "./ui/Card";
import { fmtInrFromPaise } from "../lib/utils";
import type { AuditEntry, Budget } from "../lib/types";

interface Props {
  budget: Budget | null;
  audit: AuditEntry[];
}

const TOOLTIP_STYLE = {
  background: "#0c1a2e",
  border: "1px solid rgba(147,197,253,0.25)",
  borderRadius: 12,
  fontSize: 12,
  color: "#dbeafe",
};

function formatRupee(value: unknown) {
  const n = typeof value === "number" ? value : Number(value ?? 0);
  return `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function rupees(paise: number) {
  return Math.round(paise) / 100;
}

function remainingSeries(budget: Budget, audit: AuditEntry[]) {
  const sorted = [...audit].sort((a, b) => a.timestamp - b.timestamp);
  let remaining = budget.total_limit;
  const points: { label: string; remaining: number }[] = [
    { label: "Start", remaining: rupees(remaining) },
  ];
  sorted.forEach((e, i) => {
    if (e.decision === "approve") remaining -= e.cost;
    points.push({
      label: `${i + 1}`,
      remaining: rupees(Math.max(0, remaining)),
    });
  });
  if (points.length === 1) {
    points.push({ label: "Now", remaining: rupees(budget.remaining) });
  }
  return points;
}

export function WalletCharts({ budget, audit }: Props) {
  if (!budget) {
    return (
      <div className="grid gap-4 md:grid-cols-3">
        {[0, 1, 2].map((k) => (
          <Card key={k} className="h-56 animate-pulse bg-white/[0.02]">
            <span className="sr-only">Loading chart</span>
          </Card>
        ))}
      </div>
    );
  }

  const spent = Math.max(0, budget.total_limit - budget.remaining);
  const pie =
    spent > 0
      ? [
          { name: "Available", value: rupees(budget.remaining) },
          { name: "Used", value: rupees(spent) },
        ]
      : [{ name: "Available", value: Math.max(rupees(budget.remaining), 0.01) }];
  const pieColors = spent > 0 ? ["#93c5fd", "#1e3a8a"] : ["#60a5fa"];

  const people = (budget.delegators ?? []).map((d) => ({
    name: d.name,
    used: rupees(d.sub_spent),
    left: rupees(d.headroom),
  }));

  const approved = audit.filter((e) => e.decision === "approve");
  const refused = audit.filter((e) => e.decision === "refuse");
  const decisions = [
    { name: "Approved", amount: rupees(approved.reduce((s, e) => s + e.cost, 0)) },
    { name: "Declined", amount: rupees(refused.reduce((s, e) => s + e.cost, 0)) },
  ];

  const series = remainingSeries(budget, audit);

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="px-5 py-4">
        <p className="text-sm font-medium text-blue-50">Budget mix</p>
        <p className="mt-0.5 text-xs text-blue-300/60">Used versus still available</p>
        <div className="mt-2 h-44">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={pie} dataKey="value" innerRadius={52} outerRadius={72} stroke="none" paddingAngle={2}>
                {pie.map((_, i) => (
                  <Cell key={pie[i].name} fill={pieColors[i]} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={TOOLTIP_STYLE}
                formatter={(value) => [formatRupee(value), ""]}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="flex justify-center gap-5 text-xs text-blue-200/70">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-blue-300" /> Available {budget.remaining_label}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-blue-900" /> Used {fmtInrFromPaise(spent)}
          </span>
        </div>
      </Card>

      <Card className="px-5 py-4">
        <p className="text-sm font-medium text-blue-50">{people.length ? "Limits by person" : "Decisions"}</p>
        <p className="mt-0.5 text-xs text-blue-300/60">
          {people.length ? "Spent and remaining on each sub-limit" : "Approved vs declined amounts"}
        </p>
        <div className="mt-2 h-52">
          <ResponsiveContainer width="100%" height="100%">
            {people.length ? (
              <BarChart data={people} layout="vertical" margin={{ left: 8, right: 8, top: 8, bottom: 0 }}>
                <CartesianGrid stroke="rgba(96,165,250,0.12)" horizontal={false} />
                <XAxis type="number" tick={{ fill: "#93c5fd", fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" width={64} tick={{ fill: "#bfdbfe", fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="used" stackId="a" fill="#1d4ed8" radius={[0, 0, 0, 0]} name="Used" />
                <Bar dataKey="left" stackId="a" fill="#93c5fd" radius={[0, 4, 4, 0]} name="Left" />
              </BarChart>
            ) : (
              <BarChart data={decisions} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
                <CartesianGrid stroke="rgba(96,165,250,0.12)" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: "#bfdbfe", fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: "#93c5fd", fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="amount" fill="#3b82f6" radius={[6, 6, 0, 0]} name="₹" />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      </Card>

      <Card className="px-5 py-4">
        <p className="text-sm font-medium text-blue-50">Remaining over time</p>
        <p className="mt-0.5 text-xs text-blue-300/60">After each decision on this wallet</p>
        <div className="mt-2 h-52">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={series} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
              <defs>
                <linearGradient id="remainFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#60a5fa" stopOpacity={0.4} />
                  <stop offset="100%" stopColor="#60a5fa" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="rgba(96,165,250,0.12)" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: "#93c5fd", fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: "#93c5fd", fontSize: 11 }} axisLine={false} tickLine={false} width={44} />
              <Tooltip
                contentStyle={TOOLTIP_STYLE}
                formatter={(value) => [formatRupee(value), "Remaining"]}
              />
              <Area type="monotone" dataKey="remaining" stroke="#93c5fd" fill="url(#remainFill)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </Card>
    </div>
  );
}
