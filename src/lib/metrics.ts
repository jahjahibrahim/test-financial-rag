import { ItemKey, prevIndex, rep, yoyIndex } from "./data";
import type { Dataset, Fig, Tag } from "./types";

// Derived metrics. Each returns a Fig carrying its formula and the cells it used,
// so any number on screen or in an agent answer can be traced to source.

type In = [string, Fig];

function derive(tag: Tag, unit: string, formula: string, inputs: In[], f: (...v: number[]) => number, note?: string): Fig {
  const vals = inputs.map(([, fig]) => fig.value);
  if (vals.some((v) => v === null)) return { value: null, tag, unit, formula, note: "Not available in the provided data" };
  const value = f(...(vals as number[]));
  return {
    value: Number.isFinite(value) ? value : null,
    tag,
    unit,
    formula,
    note,
    inputs: inputs.map(([name, fig]) => ({ name, value: fig.value as number, source: fig.source ?? fig.formula ?? "" })),
  };
}

const r = (ds: Dataset, k: ItemKey, p: number): In => [rep(ds, k, p).note ?? k, rep(ds, k, p)];
const crToUsdM = (cr: number, fx: number) => (cr * 1e7) / fx / 1e6;

// One-off items. Which items count as one-off is a judgment call the CFO confirms.
export type AdjKey = "impairment" | "explWO" | "windfall";
export const ADJ_LABELS: Record<AdjKey, string> = {
  impairment: "Impairment of oil and gas assets",
  explWO: "Exploration costs written off (dry wells)",
  windfall: "Special additional excise duty (windfall tax)",
};
export const DEFAULT_ADJ: AdjKey[] = ["impairment", "explWO"];

export const METRICS = {
  ebitdax: {
    label: "EBITDAX",
    unit: "INR crore",
    fn: (ds: Dataset, p: number) =>
      derive("DERIVED", "INR crore", "PBT + finance costs - other income + DD&A + impairment + exploration written off", [r(ds, "pbt", p), r(ds, "finance", p), r(ds, "otherIncome", p), r(ds, "dda", p), r(ds, "impairment", p), r(ds, "explWO", p)], (a, b, c, d, e, f) => a + b - c + d + e + f, "Adds back exploration write-offs and impairment. Windfall tax is NOT added back."),
  },
  ebitda: {
    label: "EBITDA",
    unit: "INR crore",
    fn: (ds: Dataset, p: number) =>
      derive("DERIVED", "INR crore", "PBT + finance costs - other income + DD&A + impairment", [r(ds, "pbt", p), r(ds, "finance", p), r(ds, "otherIncome", p), r(ds, "dda", p), r(ds, "impairment", p)], (a, b, c, d, e) => a + b - c + d + e, "Exploration write-offs stay in as an operating cost."),
  },
  ebitdaxMargin: {
    label: "EBITDAX margin",
    unit: "%",
    fn: (ds: Dataset, p: number) => derive("DERIVED", "%", "EBITDAX / revenue from operations", [["EBITDAX", METRICS.ebitdax.fn(ds, p)], r(ds, "revenue", p)], (a, b) => a / b),
  },
  patMargin: {
    label: "Net profit margin",
    unit: "%",
    fn: (ds: Dataset, p: number) => derive("DERIVED", "%", "Profit for the period / revenue from operations", [r(ds, "pat", p), r(ds, "revenue", p)], (a, b) => a / b),
  },
  effTaxRate: {
    label: "Effective tax rate",
    unit: "%",
    fn: (ds: Dataset, p: number) => derive("DERIVED", "%", "Total tax expense / PBT", [r(ds, "tax", p), r(ds, "pbt", p)], (a, b) => a / b),
  },
  govTake: {
    label: "Government take (royalty + cess + windfall)",
    unit: "INR crore",
    fn: (ds: Dataset, p: number) => derive("DERIVED", "INR crore", "Royalty + cess + windfall tax", [r(ds, "royalty", p), r(ds, "cess", p), r(ds, "windfall", p)], (a, b, c) => a + b + c),
  },
  govTakePct: {
    label: "Government take % of revenue",
    unit: "%",
    fn: (ds: Dataset, p: number) => derive("DERIVED", "%", "(Royalty + cess + windfall) / revenue from operations", [r(ds, "royalty", p), r(ds, "cess", p), r(ds, "windfall", p), r(ds, "revenue", p)], (a, b, c, d) => (a + b + c) / d),
  },
  royaltyRate: {
    label: "Implied royalty rate",
    unit: "%",
    fn: (ds: Dataset, p: number) => derive("DERIVED", "%", "Royalty / (crude + gas revenue)", [r(ds, "royalty", p), r(ds, "revOil", p), r(ds, "revGas", p)], (a, b, c) => a / (b + c)),
  },
  cessRate: {
    label: "Implied cess rate on crude",
    unit: "%",
    fn: (ds: Dataset, p: number) => derive("DERIVED", "%", "Cess / crude revenue", [r(ds, "cess", p), r(ds, "revOil", p)], (a, b) => a / b),
  },
  fcf: {
    label: "Free cash flow",
    unit: "INR crore",
    fn: (ds: Dataset, p: number) => derive("DERIVED", "INR crore", "Net cash from operating activities + capex (development + exploration, reported as negatives)", [r(ds, "cfo", p), r(ds, "capexDev", p), r(ds, "capexExpl", p)], (a, b, c) => a + b + c, "Before interest income received, debt service and dividends. No lease or decommissioning cash lines are reported."),
  },
  fcfAfterDiv: {
    label: "Free cash flow after dividends",
    unit: "INR crore",
    fn: (ds: Dataset, p: number) => derive("DERIVED", "INR crore", "FCF + dividends paid (negative)", [["Free cash flow", METRICS.fcf.fn(ds, p)], r(ds, "dividends", p)], (a, b) => a + b),
  },
  cashConversion: {
    label: "Cash conversion (CFO / EBITDAX)",
    unit: "%",
    fn: (ds: Dataset, p: number) => derive("DERIVED", "%", "Net cash from operating activities / EBITDAX", [r(ds, "cfo", p), ["EBITDAX", METRICS.ebitdax.fn(ds, p)]], (a, b) => a / b),
  },
  netDebt: {
    label: "Net debt",
    unit: "INR crore",
    fn: (ds: Dataset, p: number) => derive("DERIVED", "INR crore", "Long-term borrowings - cash and cash equivalents", [r(ds, "ltDebt", p), r(ds, "cash", p)], (a, b) => a - b, "No current maturities, leases or other debt lines are reported. Negative = net cash."),
  },
  netDebtToEbitdax: {
    label: "Net debt / EBITDAX (LTM)",
    unit: "x",
    fn: (ds: Dataset, p: number) => {
      const ltm = ltmEbitdax(ds, p);
      return derive("DERIVED", "x", "Net debt / last-twelve-months EBITDAX", [["Net debt", METRICS.netDebt.fn(ds, p)], ["LTM EBITDAX", ltm]], (a, b) => a / b);
    },
  },
  gearing: {
    label: "Debt / equity",
    unit: "x",
    fn: (ds: Dataset, p: number) => derive("DERIVED", "x", "Long-term borrowings / total equity", [r(ds, "ltDebt", p), r(ds, "equity", p)], (a, b) => a / b),
  },
  currentRatio: {
    label: "Current ratio",
    unit: "x",
    fn: (ds: Dataset, p: number) => derive("DERIVED", "x", "Total current assets / total current liabilities", [r(ds, "totalCA", p), r(ds, "totalCL", p)], (a, b) => a / b),
  },
  dso: {
    label: "Receivable days (DSO)",
    unit: "days",
    fn: (ds: Dataset, p: number) => derive("DERIVED", "days", "Closing trade receivables / revenue from operations x days in period", [r(ds, "receivables", p), r(ds, "revenue", p), r(ds, "days", p)], (a, b, c) => (a / b) * c, "Uses closing balance, not average."),
  },
  dpo: {
    label: "Payable days (on cash opex)",
    unit: "days",
    fn: (ds: Dataset, p: number) => derive("DERIVED", "days", "Closing trade payables / (production opex + transport + other expenses) x days", [r(ds, "payables", p), r(ds, "opex", p), r(ds, "transport", p), r(ds, "otherExp", p), r(ds, "days", p)], (a, b, c, d, e) => (a / (b + c + d)) * e, "Cost base is an assumption: payables are not split by supplier type."),
  },
  roace: {
    label: "ROACE",
    unit: "%",
    fn: (ds: Dataset, p: number) => {
      const prior = prevIndex(ds, p);
      const ce = (i: number): Fig => derive("DERIVED", "INR crore", "Total equity + long-term borrowings - cash", [r(ds, "equity", i), r(ds, "ltDebt", i), r(ds, "cash", i)], (a, b, c) => a + b - c);
      const ebitAfterTax = derive("DERIVED", "INR crore", "(PBT + finance costs) x (1 - effective tax rate)", [r(ds, "pbt", p), r(ds, "finance", p), ["Effective tax rate", METRICS.effTaxRate.fn(ds, p)]], (a, b, t) => (a + b) * (1 - t));
      if (prior < 0) return { value: null, tag: "DERIVED", unit: "%", formula: "EBIT x (1 - t) / average capital employed", note: "Opening capital employed not in the provided data" } as Fig;
      const annualise = ds.periods[p].kind === "Q" ? 4 : 1;
      return derive("DERIVED", "%", `EBIT x (1 - t)${annualise > 1 ? " x 4 (annualised)" : ""} / average capital employed (opening, closing)`, [["EBIT after tax", ebitAfterTax], ["Opening capital employed", ce(prior)], ["Closing capital employed", ce(p)]], (a, b, c) => (a * annualise) / ((b + c) / 2));
    },
  },
  // Unit economics, USD per boe. Production is stated as net of royalty on the Cover.
  revenuePerBoe: {
    label: "Revenue per boe",
    unit: "USD/boe",
    fn: (ds: Dataset, p: number) => perBoe(ds, p, "(Crude + gas revenue) in USD / million boe", [r(ds, "revOil", p), r(ds, "revGas", p)]),
  },
  royaltyPerBoe: { label: "Royalty per boe", unit: "USD/boe", fn: (ds: Dataset, p: number) => perBoe(ds, p, "Royalty in USD / million boe", [r(ds, "royalty", p)]) },
  cessPerBoe: { label: "Cess per boe", unit: "USD/boe", fn: (ds: Dataset, p: number) => perBoe(ds, p, "Cess in USD / million boe", [r(ds, "cess", p)]) },
  windfallPerBoe: { label: "Windfall tax per boe", unit: "USD/boe", fn: (ds: Dataset, p: number) => perBoe(ds, p, "Windfall tax in USD / million boe", [r(ds, "windfall", p)]) },
  opexPerBoe: { label: "Production opex per boe", unit: "USD/boe", fn: (ds: Dataset, p: number) => perBoe(ds, p, "Production and operating expenses in USD / million boe", [r(ds, "opex", p)]) },
  transportPerBoe: { label: "Transport per boe", unit: "USD/boe", fn: (ds: Dataset, p: number) => perBoe(ds, p, "Transportation in USD / million boe", [r(ds, "transport", p)]) },
  gaPerBoe: { label: "G&A per boe", unit: "USD/boe", fn: (ds: Dataset, p: number) => perBoe(ds, p, "(Employee benefits + other expenses) in USD / million boe", [r(ds, "employee", p), r(ds, "otherExp", p)], "G&A proxy: employee benefits plus other expenses; the statements do not split G&A.") },
  ddaPerBoe: { label: "DD&A per boe", unit: "USD/boe", fn: (ds: Dataset, p: number) => perBoe(ds, p, "DD&A in USD / million boe", [r(ds, "dda", p)]) },
  fieldNetback: {
    label: "Field netback per boe",
    unit: "USD/boe",
    fn: (ds: Dataset, p: number) => {
      const parts = ["revenuePerBoe", "royaltyPerBoe", "cessPerBoe", "windfallPerBoe", "opexPerBoe", "transportPerBoe"] as const;
      const figs = parts.map((k) => [METRICS[k].label, METRICS[k].fn(ds, p)] as In);
      return derive("DERIVED", "USD/boe", "Revenue - royalty - cess - windfall - production opex - transport, all per boe", figs, (a, b, c, d, e, f) => a - b - c - d - e - f);
    },
  },
  adjustedPbt: {
    label: "Adjusted PBT",
    unit: "INR crore",
    fn: (ds: Dataset, p: number, adj: AdjKey[] = DEFAULT_ADJ) =>
      derive("ADJUSTED", "INR crore", `Reported PBT + ${adj.map((a) => ADJ_LABELS[a]).join(" + ")}`, [r(ds, "pbt", p), ...adj.map((a) => r(ds, a, p))], (base, ...xs) => base + xs.reduce((s, x) => s + x, 0)),
  },
  adjustedPat: {
    label: "Adjusted profit",
    unit: "INR crore",
    fn: (ds: Dataset, p: number, adj: AdjKey[] = DEFAULT_ADJ) =>
      derive(
        "ADJUSTED",
        "INR crore",
        `Reported profit + (${adj.map((a) => ADJ_LABELS[a]).join(" + ")}) x (1 - effective tax rate)`,
        [r(ds, "pat", p), ["Effective tax rate", METRICS.effTaxRate.fn(ds, p)], ...adj.map((a) => r(ds, a, p))],
        (base, t, ...xs) => base + xs.reduce((s, x) => s + x, 0) * (1 - t),
        "Tax effect assumes each item is deductible at the period's effective rate. The statements do not disclose the actual tax effect.",
      ),
  },
} as const;

export type MetricKey = keyof typeof METRICS;

function perBoe(ds: Dataset, p: number, formula: string, items: In[], note?: string): Fig {
  return derive("DERIVED", "USD/boe", formula + " (converted at period-average USD/INR)", [...items, r(ds, "fx", p), r(ds, "mmboe", p)], (...v) => {
    const mmboe = v.pop()!;
    const fx = v.pop()!;
    const cr = v.reduce((s, x) => s + x, 0);
    return crToUsdM(cr, fx) / mmboe;
  }, note);
}

function ltmEbitdax(ds: Dataset, p: number): Fig {
  const period = ds.periods[p];
  if (period.kind === "FY") return METRICS.ebitdax.fn(ds, p);
  const qs: number[] = [p];
  let cur = p;
  while (qs.length < 4) {
    cur = prevIndex(ds, cur);
    if (cur < 0) return { value: null, tag: "DERIVED", unit: "INR crore", formula: "Sum of last four quarters' EBITDAX", note: "Fewer than four quarters available" };
    qs.push(cur);
  }
  const figs = qs.map((q) => [`EBITDAX ${ds.periods[q].label}`, METRICS.ebitdax.fn(ds, q)] as In);
  return derive("DERIVED", "INR crore", "Sum of last four quarters' EBITDAX", figs, (...v) => v.reduce((s, x) => s + x, 0));
}

export function metric(ds: Dataset, key: MetricKey, p: number, adj?: AdjKey[]): Fig {
  const m = METRICS[key];
  return (m.fn as (ds: Dataset, p: number, adj?: AdjKey[]) => Fig)(ds, p, adj);
}

export function growth(cur: Fig, prior: Fig): Fig {
  return derive("DERIVED", "%", "(Current - prior) / |prior|", [["Current", cur], ["Prior", prior]], (a, b) => (a - b) / Math.abs(b));
}

export function yoy(ds: Dataset, key: MetricKey | ItemKey, p: number): Fig {
  const q = yoyIndex(ds, p);
  const get = (i: number) => (key in METRICS ? metric(ds, key as MetricKey, i) : rep(ds, key as ItemKey, i));
  if (q < 0) return { value: null, tag: "DERIVED", unit: "%", note: "Prior-year period not in the provided data" };
  return growth(get(p), get(q));
}

/** One-off items found in the statements, with the period each appears in. */
export function oneOffs(ds: Dataset) {
  const out: { item: string; period: string; value: number; source: string }[] = [];
  (["impairment", "explWO", "windfall"] as AdjKey[]).forEach((k) =>
    ds.periods.forEach((per, p) => {
      if (per.kind !== "Q") return;
      const f = rep(ds, k, p);
      if (f.value) out.push({ item: ADJ_LABELS[k], period: per.label, value: f.value, source: f.source! });
    }),
  );
  return out;
}
