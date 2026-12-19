import { quarters, rep } from "./data";
import { metric } from "./metrics";
import type { Dataset } from "./types";

// Statistical anomaly scan over quarterly line items, plus data-quality observations.
// Outliers: robust z-score (median / MAD) above the threshold. Items that are zero in
// most quarters and non-zero in a few are reported as one-off candidates instead.

export interface Finding {
  kind: "outlier" | "one-off" | "pattern" | "data-quality";
  severity: "info" | "warning" | "critical";
  title: string;
  detail: string;
  sources: string[];
}

const ROBUST_Z = 3.5;

function median(xs: number[]) {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function scan(ds: Dataset): Finding[] {
  const out: Finding[] = [];
  const qs = quarters(ds);

  for (const sheet of Object.values(ds.sheets)) {
    if (/operat/i.test(sheet.name)) continue;
    for (const item of sheet.items) {
      const series = qs.map(({ p, i }) => ({ label: p.label, v: item.values[i], cell: item.cells[i] })).filter((x) => x.v !== null) as { label: string; v: number; cell: string }[];
      if (series.length < 6) continue;
      const nonZero = series.filter((x) => Math.abs(x.v) > 1e-9);
      if (nonZero.length > 0 && nonZero.length <= series.length / 2) {
        out.push({
          kind: "one-off",
          severity: "warning",
          title: `${item.label}: appears in ${nonZero.length} of ${series.length} quarters`,
          detail: nonZero.map((x) => `${x.label}: ${x.v.toLocaleString("en-IN")}`).join("; ") + `. Candidate for reported vs adjusted presentation.`,
          sources: nonZero.map((x) => `${sheet.name}!${x.cell}`),
        });
        continue;
      }
      const vals = series.map((x) => x.v);
      const med = median(vals);
      const mad = median(vals.map((v) => Math.abs(v - med)));
      if (mad < 1e-9) continue;
      for (const x of series) {
        const z = (0.6745 * (x.v - med)) / mad;
        if (Math.abs(z) >= ROBUST_Z && Math.abs(x.v - med) > 50) {
          out.push({
            kind: "outlier",
            severity: Math.abs(z) > 10 ? "critical" : "warning",
            title: `${item.label}, ${x.label}: ${x.v.toLocaleString("en-IN")} vs median ${med.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`,
            detail: `Robust z-score ${z.toFixed(1)} (threshold ${ROBUST_Z}). The data does not show the cause.`,
            sources: [`${sheet.name}!${x.cell}`],
          });
        }
      }
    }
  }

  // Ratios that never move are worth confirming: they may be model inputs, not actuals.
  const flat = (name: string, values: (number | null)[], dp: number, sources: string[]) => {
    const v = values.filter((x): x is number => x !== null).map((x) => x.toFixed(dp));
    if (v.length >= 6 && new Set(v).size === 1)
      out.push({ kind: "pattern", severity: "info", title: `${name} is identical in every quarter (${v[0]})`, detail: "Constant unit rates usually indicate a budget or allocation key rather than measured actuals. Confirm with the operations team before using as a trend.", sources });
  };
  flat("Production opex (USD/boe)", qs.map(({ i }) => rep(ds, "opexBoe", i).value), 2, qs.map(({ i }) => rep(ds, "opexBoe", i).source ?? ""));
  flat("DD&A (USD/boe)", qs.map(({ i }) => rep(ds, "ddaBoe", i).value), 2, qs.map(({ i }) => rep(ds, "ddaBoe", i).source ?? ""));
  flat("Effective tax rate", qs.map(({ i }) => metric(ds, "effTaxRate", i).value), 3, ["Total tax expense / PBT"]);
  flat("Implied cess rate on crude", qs.map(({ i }) => metric(ds, "cessRate", i).value), 3, ["Cess / crude revenue"]);
  flat("Receivable days (closing)", qs.map(({ i }) => metric(ds, "dso", i).value), 0, ["Trade receivables / revenue x days"]);

  // Cover says production is net of royalty, but royalty is also expensed.
  if (ds.notes.some((n) => /net of royalty/i.test(n)) && (rep(ds, "royalty", 0).value ?? 0) > 0)
    out.push({
      kind: "data-quality",
      severity: "warning",
      title: "Production is stated as net of royalty, but royalty is also charged in the P&L",
      detail: "If volumes are already net of royalty, a royalty expense on the same revenue may double count. Per-boe metrics here use the volumes as reported. Confirm the basis with the CFO.",
      sources: ["Cover notes", rep(ds, "royalty", 0).source ?? ""],
    });

  // The same line (PBT, impairment) appears on several statements; report it once.
  const seen = new Set<string>();
  const unique = out.filter((f) => !seen.has(f.title) && seen.add(f.title));
  const order = { critical: 0, warning: 1, info: 2 };
  return unique.sort((a, b) => order[a.severity] - order[b.severity]);
}
