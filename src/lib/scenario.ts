import { rep, val, years } from "./data";
import { metric } from "./metrics";
import type { Dataset } from "./types";

// Driver-based annual model, calibrated on one reported full year.
// Every output is an ESTIMATE. Assumptions are listed in `assumptions()`.

export interface Inputs {
  brent: number; // USD/bbl
  discount: number; // USD/bbl
  fx: number; // INR per USD
  oilKbpd: number;
  gasMmscfd: number;
  gasPrice: number; // USD/mmbtu
  opexBoe: number; // USD/boe
  transportBoe: number; // USD/boe
  ddaBoe: number; // USD/boe
  windfallUsdBbl: number; // USD per bbl of crude
  royaltyRate: number; // share of crude + gas revenue
  cessRate: number; // share of crude revenue
  capex: number; // INR crore, development + exploration
  explWO: number; // INR crore
  impairment: number; // INR crore
  dividends: number; // INR crore
}

export interface Base {
  period: string;
  days: number;
  gasK: number; // implied mmbtu per mscf
  otherRev: number;
  otherIncome: number;
  fixedCosts: number; // employee + other expenses
  finance: number;
  effTax: number;
  cashTaxRate: number; // current tax / PBT
  debtRepay: number;
  interestPaid: number;
  inputs: Inputs; // reported values for the base year
}

export interface Outputs {
  mmboe: number;
  revOil: number;
  revGas: number;
  revenue: number;
  royalty: number;
  cess: number;
  windfall: number;
  opex: number;
  transport: number;
  fixedCosts: number;
  ebitdax: number;
  dda: number;
  explWO: number;
  impairment: number;
  finance: number;
  otherIncome: number;
  pbt: number;
  tax: number;
  pat: number;
  cfoPreWc: number;
  capex: number;
  fcf: number;
  fcfAfterDiv: number;
  netCashChange: number;
  netbackBoe: number;
}

export function buildBase(ds: Dataset, fyLabel?: string): Base {
  const fys = years(ds);
  const p = fyLabel ? fys.find((x) => x.p.label === fyLabel)?.i ?? fys[fys.length - 1].i : fys[fys.length - 1].i;
  const v = (k: Parameters<typeof val>[1]) => val(ds, k, p);
  const days = v("days");
  const fx = v("fx");
  const mmboe = v("mmboe");
  const usdPerBoe = (cr: number) => (cr * 1e7) / fx / (mmboe * 1e6);
  const oilBbl = v("oilKbpd") * days * 1000;
  const gasK = (v("revGas") * 1e7) / (v("gasMmscfd") * days * 1000 * v("gasPrice") * fx);
  return {
    period: ds.periods[p].label,
    days,
    gasK,
    otherRev: v("revOther"),
    otherIncome: v("otherIncome"),
    fixedCosts: v("employee") + v("otherExp"),
    finance: v("finance"),
    effTax: metric(ds, "effTaxRate", p).value ?? 0.25,
    cashTaxRate: v("currentTax") / v("pbt"),
    debtRepay: -v("debtRepay"),
    interestPaid: -v("interestPaid"),
    inputs: {
      brent: v("brent"),
      discount: v("discount"),
      fx,
      oilKbpd: v("oilKbpd"),
      gasMmscfd: v("gasMmscfd"),
      gasPrice: v("gasPrice"),
      opexBoe: usdPerBoe(v("opex")),
      transportBoe: usdPerBoe(v("transport")),
      ddaBoe: usdPerBoe(v("dda")),
      windfallUsdBbl: (v("windfall") * 1e7) / fx / oilBbl,
      royaltyRate: v("royalty") / (v("revOil") + v("revGas")),
      cessRate: v("cess") / v("revOil"),
      capex: -(v("capexDev") + v("capexExpl")),
      explWO: v("explWO"),
      impairment: v("impairment"),
      dividends: -v("dividends"),
    },
  };
}

/** Defaults for a forward scenario: base-year drivers, no impairment, no windfall tax. */
export function scenarioDefaults(base: Base): Inputs {
  return { ...base.inputs, impairment: 0, windfallUsdBbl: 0 };
}

export function run(base: Base, i: Inputs): Outputs {
  const cr = (usd: number) => (usd * i.fx) / 1e7;
  const oilBbl = i.oilKbpd * base.days * 1000;
  const gasMmbtu = i.gasMmscfd * base.days * 1000 * base.gasK;
  const mmboe = ((i.oilKbpd + i.gasMmscfd / 6) * base.days) / 1000;
  const boe = mmboe * 1e6;
  const revOil = cr(oilBbl * (i.brent - i.discount));
  const revGas = cr(gasMmbtu * i.gasPrice);
  const revenue = revOil + revGas + base.otherRev;
  const royalty = i.royaltyRate * (revOil + revGas);
  const cess = i.cessRate * revOil;
  const windfall = cr(oilBbl * i.windfallUsdBbl);
  const opex = cr(boe * i.opexBoe);
  const transport = cr(boe * i.transportBoe);
  const ebitdax = revenue - royalty - cess - windfall - opex - transport - base.fixedCosts;
  const dda = cr(boe * i.ddaBoe);
  const pbt = ebitdax - i.explWO - dda - i.impairment - base.finance + base.otherIncome;
  const tax = Math.max(0, pbt) * base.effTax;
  const pat = pbt - tax;
  const cashTax = Math.max(0, pbt) * base.cashTaxRate;
  // Indirect-method proxy: operating profit before WC changes less cash tax.
  const cfoPreWc = ebitdax - cashTax;
  const fcf = cfoPreWc - i.capex;
  const fcfAfterDiv = fcf - i.dividends;
  const netCashChange = fcfAfterDiv + base.otherIncome - base.debtRepay - base.interestPaid;
  const netbackBoe = ((revOil + revGas - royalty - cess - windfall - opex - transport) * 1e7) / i.fx / boe;
  return { mmboe, revOil, revGas, revenue, royalty, cess, windfall, opex, transport, fixedCosts: base.fixedCosts, ebitdax, dda, explWO: i.explWO, impairment: i.impairment, finance: base.finance, otherIncome: base.otherIncome, pbt, tax, pat, cfoPreWc, capex: i.capex, fcf, fcfAfterDiv, netCashChange, netbackBoe };
}

/** Run the model on the base year's own drivers and compare with what was reported. */
export function calibration(ds: Dataset, base: Base) {
  const p = ds.periods.findIndex((x) => x.label === base.period);
  const o = run(base, base.inputs);
  const rows = [
    ["Revenue from operations", o.revenue, rep(ds, "revenue", p)],
    ["EBITDAX", o.ebitdax, metric(ds, "ebitdax", p)],
    ["Profit before tax", o.pbt, rep(ds, "pbt", p)],
    ["Profit for the period", o.pat, rep(ds, "pat", p)],
    ["Free cash flow (model ignores working capital)", o.fcf, metric(ds, "fcf", p)],
  ] as const;
  return rows.map(([name, model, actual]) => ({ name, model, actual: actual.value ?? NaN, diff: model - (actual.value ?? NaN), source: actual.source ?? actual.formula }));
}

export type Target = "fcf" | "fcfAfterDiv" | "pat" | "netCashChange";
export const TARGET_LABEL: Record<Target, string> = {
  pat: "Profit = 0",
  fcf: "Free cash flow = 0 (covers opex, tax and capex)",
  fcfAfterDiv: "FCF after dividends = 0",
  netCashChange: "Net change in cash = 0 (also covers debt repayment and interest)",
};

/** Brent price at which the target output is zero, by bisection. */
export function breakeven(base: Base, i: Inputs, target: Target): number | null {
  const f = (b: number) => run(base, { ...i, brent: b })[target];
  let lo = Math.max(0, i.discount);
  let hi = 300;
  if (f(lo) > 0) return lo;
  if (f(hi) < 0) return null;
  for (let k = 0; k < 60; k++) {
    const mid = (lo + hi) / 2;
    if (f(mid) > 0) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}

export const DRIVERS: { key: keyof Inputs; label: string; unit: string }[] = [
  { key: "brent", label: "Brent", unit: "USD/bbl" },
  { key: "fx", label: "USD/INR", unit: "INR" },
  { key: "oilKbpd", label: "Crude production", unit: "kbpd" },
  { key: "gasMmscfd", label: "Gas production", unit: "mmscfd" },
  { key: "gasPrice", label: "Gas price", unit: "USD/mmbtu" },
  { key: "opexBoe", label: "Opex per boe", unit: "USD/boe" },
  { key: "capex", label: "Capex", unit: "INR crore" },
  { key: "discount", label: "Discount to Brent", unit: "USD/bbl" },
];

/** Change in an output when each driver moves by +/- pctMove. */
export function tornado(base: Base, i: Inputs, out: keyof Outputs, pctMove = 0.1) {
  const ref = run(base, i)[out];
  return DRIVERS.map((d) => {
    const low = run(base, { ...i, [d.key]: i[d.key] * (1 - pctMove) })[out] - ref;
    const high = run(base, { ...i, [d.key]: i[d.key] * (1 + pctMove) })[out] - ref;
    return { ...d, low, high, span: Math.abs(high - low) };
  }).sort((a, b) => a.span - b.span);
}

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface McParams {
  n: number;
  brentVol: number; // lognormal sigma for the year average
  fxVol: number;
  prodVol: number;
  seed: number;
}

/** Monte Carlo on Brent, FX and production. Seeded, so results are reproducible. */
export function monteCarlo(base: Base, i: Inputs, out: keyof Outputs, mc: McParams) {
  const rnd = mulberry32(mc.seed);
  const normal = () => {
    const u = Math.max(rnd(), 1e-12);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd());
  };
  const vals: number[] = [];
  for (let k = 0; k < mc.n; k++) {
    const brent = i.brent * Math.exp(mc.brentVol * normal() - (mc.brentVol * mc.brentVol) / 2);
    const fx = i.fx * (1 + mc.fxVol * normal());
    const prod = 1 + mc.prodVol * normal();
    vals.push(run(base, { ...i, brent, fx, oilKbpd: i.oilKbpd * prod, gasMmscfd: i.gasMmscfd * prod })[out]);
  }
  vals.sort((a, b) => a - b);
  const q = (x: number) => vals[Math.min(vals.length - 1, Math.floor(x * vals.length))];
  const lo = vals[0];
  const hi = vals[vals.length - 1];
  const bins = 40;
  const w = (hi - lo) / bins || 1;
  const hist = Array.from({ length: bins }, (_, b) => ({ x: lo + (b + 0.5) * w, count: 0 }));
  for (const v of vals) hist[Math.min(bins - 1, Math.floor((v - lo) / w))].count++;
  return {
    p10: q(0.1),
    p50: q(0.5),
    p90: q(0.9),
    mean: vals.reduce((s, x) => s + x, 0) / vals.length,
    probNegative: vals.filter((v) => v < 0).length / vals.length,
    hist,
  };
}

export function assumptions(base: Base): string[] {
  return [
    `Calibrated on ${base.period} reported figures; all outputs are ESTIMATES for a 365-day year.`,
    `Royalty and cess are held at their ${base.period} implied rates (share of revenue).`,
    `Gas revenue uses the implied ${base.gasK.toFixed(4)} mmbtu per mscf from ${base.period}.`,
    `Employee and other expenses (INR ${base.fixedCosts.toFixed(0)} crore), finance costs and other income are held flat.`,
    `Tax at the ${base.period} effective rate (${(base.effTax * 100).toFixed(1)}%); cash tax at the current-tax share of PBT (${(base.cashTaxRate * 100).toFixed(1)}%). No tax credit on losses.`,
    "Operating cash flow ignores working-capital movements.",
    "Debt repayment and interest paid held at base-year amounts. No hedging (none disclosed).",
  ];
}
