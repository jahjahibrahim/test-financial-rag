import { periodIndex, quartersOf, rep, val } from "./data";
import type { Dataset } from "./types";

// Price-volume-FX bridge for revenue (spec section 5).
// Revenue = volume x USD price x USD/INR x k, where k is the implied conversion
// factor (1 for crude in bbl; mmbtu per mscf for gas). Effects are computed in this
// order: volume at old price/FX, price at new volume/old FX, FX at new volume/price.
// The k term captures anything the operating data does not explain.
// For a FY bridge, quarterly bridges are summed so day-weighted averages do not distort it.

export interface BridgeStep {
  name: string;
  value: number;
  formula: string;
}

export interface Bridge {
  from: string;
  to: string;
  unit: "INR crore";
  start: number;
  end: number;
  steps: BridgeStep[];
  sources: string[];
  notes: string[];
}

type Leg = { rev: number; vol: number; price: number; fx: number };

function legs(ds: Dataset, p: number) {
  const days = val(ds, "days", p);
  const fx = val(ds, "fx", p);
  const oil: Leg = { rev: val(ds, "revOil", p), vol: val(ds, "oilKbpd", p) * days * 1000, price: val(ds, "realisedOil", p), fx };
  const gas: Leg = { rev: val(ds, "revGas", p), vol: val(ds, "gasMmscfd", p) * days * 1000, price: val(ds, "gasPrice", p), fx };
  return { oil, gas, other: val(ds, "revOther", p) };
}

function legEffects(a: Leg, b: Leg) {
  const crore = (x: number) => x / 1e7;
  const ka = a.rev / crore(a.vol * a.price * a.fx);
  const kb = b.rev / crore(b.vol * b.price * b.fx);
  const volume = crore((b.vol - a.vol) * a.price * a.fx) * ka;
  const price = crore(b.vol * (b.price - a.price) * a.fx) * ka;
  const fx = crore(b.vol * b.price * (b.fx - a.fx)) * ka;
  const other = b.rev - a.rev - volume - price - fx; // = change in k
  return { volume, price, fx, other, ka, kb };
}

function pairs(ds: Dataset, from: number, to: number): [number, number][] {
  const a = ds.periods[from];
  const b = ds.periods[to];
  if (a.kind === "FY" && b.kind === "FY") {
    const qa = quartersOf(ds, a.fy);
    const qb = quartersOf(ds, b.fy);
    if (qa.length === 4 && qb.length === 4) return qa.map((q, i) => [q, qb[i]]);
  }
  return [[from, to]];
}

export function revenueBridge(ds: Dataset, fromLabel: string, toLabel: string): Bridge {
  const from = periodIndex(ds, fromLabel);
  const to = periodIndex(ds, toLabel);
  if (from < 0 || to < 0) throw new Error(`Period not found. Available: ${ds.periods.map((p) => p.label).join(", ")}`);
  if (ds.periods[from].kind !== ds.periods[to].kind) throw new Error("Compare a quarter with a quarter, or a full year with a full year.");

  const acc = { oilVol: 0, oilPrice: 0, gasVol: 0, gasPrice: 0, fx: 0, other: 0, otherRev: 0 };
  const notes: string[] = [];
  for (const [a, b] of pairs(ds, from, to)) {
    const A = legs(ds, a);
    const B = legs(ds, b);
    const o = legEffects(A.oil, B.oil);
    const g = legEffects(A.gas, B.gas);
    acc.oilVol += o.volume;
    acc.oilPrice += o.price;
    acc.gasVol += g.volume;
    acc.gasPrice += g.price;
    acc.fx += o.fx + g.fx;
    acc.other += o.other + g.other;
    acc.otherRev += B.other - A.other;
    if (Math.abs(g.ka - 1) > 0.001 && notes.length === 0)
      notes.push(`Gas revenue implies ${g.ka.toFixed(4)} mmbtu per mscf (derived from revenue / (volume x price x FX)); no heat-content factor is stated in the data.`);
  }
  if (pairs(ds, from, to).length > 1) notes.push("Full-year bridge is the sum of four quarter-on-quarter (same quarter, prior year) bridges.");
  notes.push("Order of effects: volume (at prior price and FX), then price (at current volume, prior FX), then FX (at current volume and price). A different order gives different splits with the same total.");

  const start = val(ds, "revenue", from);
  const end = val(ds, "revenue", to);
  const steps: BridgeStep[] = [
    { name: "Crude volume", value: acc.oilVol, formula: "(V1 - V0) x P0 x FX0" },
    { name: "Crude price", value: acc.oilPrice, formula: "V1 x (P1 - P0) x FX0" },
    { name: "Gas volume", value: acc.gasVol, formula: "(V1 - V0) x P0 x FX0 x k0" },
    { name: "Gas price", value: acc.gasPrice, formula: "V1 x (P1 - P0) x FX0 x k0" },
    { name: "FX (USD/INR)", value: acc.fx, formula: "V1 x P1 x (FX1 - FX0), crude + gas" },
    { name: "Other operating revenue", value: acc.otherRev, formula: "Other revenue (current - prior)" },
    { name: "Unexplained / rounding", value: acc.other, formula: "Residual: change in implied conversion factor k and rounding of averages" },
  ];
  const keys = ["revenue", "revOil", "revGas", "revOther", "oilKbpd", "gasMmscfd", "realisedOil", "gasPrice", "fx", "days"] as const;
  const sources = keys.flatMap((k) => [rep(ds, k, from).source, rep(ds, k, to).source]).filter((s): s is string => !!s);
  return { from: ds.periods[from].label, to: ds.periods[to].label, unit: "INR crore", start, end, steps, sources, notes };
}
