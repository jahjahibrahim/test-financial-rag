"use client";
import { useMemo, useState } from "react";
import { fmt } from "@/lib/data";
import { scan } from "@/lib/insights";
import type { Dataset } from "@/lib/types";
import { runValidation, Status, summarize, TOLERANCE_CRORE } from "@/lib/validate";
import { Card, SeverityIcon, StatusPill } from "../ui";

export function Validation({ ds }: { ds: Dataset }) {
  const results = useMemo(() => runValidation(ds), [ds]);
  const findings = useMemo(() => scan(ds), [ds]);
  const s = summarize(results);
  const [filter, setFilter] = useState<Status | "ALL">(s.fail ? "FAIL" : "ALL");
  const [group, setGroup] = useState("All groups");
  const groups = ["All groups", ...new Set(results.map((r) => r.group))];
  const shown = results.filter((r) => (filter === "ALL" || r.status === filter) && (group === "All groups" || r.group === group));

  const byGroup = groups.slice(1).map((g) => {
    const rs = results.filter((r) => r.group === g);
    return { g, ...summarize(rs) };
  });

  return (
    <div className="space-y-4">
      <div className={`rounded-xl border p-4 ${s.fail ? "border-[var(--critical)]" : "border-line"} bg-surface`}>
        <div className="flex flex-wrap items-center gap-4">
          <div className="text-sm font-semibold">{s.fail ? `${s.fail} check(s) failed. Stop and review before using these numbers.` : "All applicable checks pass."}</div>
          <div className="flex gap-3 text-xs text-ink-2">
            <span><StatusPill status="PASS" /> {s.pass}</span>
            <span><StatusPill status="FAIL" /> {s.fail}</span>
            <span><StatusPill status="N/A" /> {s.na}</span>
          </div>
        </div>
        <p className="mt-2 text-xs text-muted">Rounding threshold: {TOLERANCE_CRORE} INR crore (operating rates 0.011; rebuilt crude revenue 1 INR crore). N/A means an input is not in the file, for example opening balances for the first quarter.</p>
      </div>

      {ds.flags.length > 0 && (
        <Card title="Flags raised while loading">
          <ul className="space-y-2">
            {ds.flags.map((f, i) => (
              <li key={i} className="flex gap-3 text-sm">
                <SeverityIcon severity={f.severity} />
                <span>
                  {f.message} {f.source && <span className="font-mono text-xs text-muted">{f.source}</span>}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card title="Checks by group" className="xl:col-span-1">
          <table className="w-full text-xs tabular">
            <thead className="text-left text-ink-2">
              <tr>
                <th className="py-1 font-medium">Group</th>
                <th className="text-right font-medium">Pass</th>
                <th className="text-right font-medium">Fail</th>
                <th className="text-right font-medium">N/A</th>
              </tr>
            </thead>
            <tbody>
              {byGroup.map((g) => (
                <tr key={g.g} className="border-t border-line">
                  <td className="py-1.5">{g.g}</td>
                  <td className="text-right">{g.pass}</td>
                  <td className={`text-right ${g.fail ? "font-semibold text-critical" : ""}`}>{g.fail}</td>
                  <td className="text-right text-muted">{g.na}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <Card title="Anomaly scan and data-quality notes" subtitle="Robust z-score on quarterly lines, one-off detection, constant-ratio patterns" className="xl:col-span-2">
          <ul className="max-h-80 space-y-2 overflow-y-auto pr-1">
            {findings.map((f, i) => (
              <li key={i} className="flex gap-3 border-b border-line pb-2 text-sm last:border-0">
                <SeverityIcon severity={f.severity} />
                <div>
                  <div className="font-medium">{f.title}</div>
                  <div className="text-xs text-ink-2">{f.detail}</div>
                  <div className="mt-0.5 font-mono text-[10px] text-muted">{f.sources.filter(Boolean).slice(0, 4).join(" · ")}</div>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card
        title="Check detail"
        right={
          <div className="flex flex-wrap gap-2">
            <select value={group} onChange={(e) => setGroup(e.target.value)} className="rounded-md border border-line bg-surface px-2 py-1 text-xs">
              {groups.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
            {(["ALL", "FAIL", "N/A", "PASS"] as const).map((f) => (
              <button key={f} onClick={() => setFilter(f)} className={`rounded-md border px-2 py-1 text-xs ${filter === f ? "border-accent text-accent" : "border-line text-ink-2"}`}>
                {f}
              </button>
            ))}
          </div>
        }
      >
        <div className="max-h-[480px] overflow-auto">
          <table className="w-full text-xs tabular">
            <thead className="sticky top-0 bg-surface text-left text-ink-2">
              <tr>
                <th className="py-1.5 font-medium">Status</th>
                <th className="font-medium">Period</th>
                <th className="font-medium">Check</th>
                <th className="text-right font-medium">Left</th>
                <th className="text-right font-medium">Right</th>
                <th className="text-right font-medium">Difference</th>
                <th className="pl-3 font-medium">Sources / note</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className="border-t border-line align-top">
                  <td className="py-1.5"><StatusPill status={r.status} /></td>
                  <td className="whitespace-nowrap pr-2">{r.period}</td>
                  <td className="pr-2">{r.name}</td>
                  <td className="text-right">{fmt(r.lhs, 2)}</td>
                  <td className="text-right">{fmt(r.rhs, 2)}</td>
                  <td className={`text-right ${r.status === "FAIL" ? "font-semibold text-critical" : "text-muted"}`}>{fmt(r.diff, 2)}</td>
                  <td className="pl-3 font-mono text-[10px] text-muted">{r.note ?? r.sources.slice(0, 3).join(" · ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {shown.length === 0 && <p className="py-6 text-center text-sm text-muted">No checks match this filter.</p>}
        </div>
      </Card>
    </div>
  );
}
