import type Anthropic from "@anthropic-ai/sdk";
import { revenueBridge } from "../bridge";
import { evaluate } from "../calc";
import { periodIndex } from "../data";
import { scan } from "../insights";
import { ADJ_LABELS, AdjKey, metric, MetricKey, METRICS, oneOffs } from "../metrics";
import { assumptions, breakeven, buildBase, calibration, Inputs, monteCarlo, run, scenarioDefaults, Target, TARGET_LABEL, tornado } from "../scenario";
import type { Dataset } from "../types";
import { runValidation, summarize, TOLERANCE_CRORE } from "../validate";

// Every number the agent reports must come out of one of these tools (spec rule 2).

export const TOOLS: Anthropic.Beta.BetaTool[] = [
  {
    name: "get_inventory",
    description: "List the uploaded file: sheets, units, periods, cover notes, line-item labels per sheet, and any flags raised while loading (including text that looks like instructions). Call this first in a conversation.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "get_line_items",
    description: "Return reported values with their exact cell references. `query` is a case-insensitive substring or regex matched against line-item labels.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Label substring or regex, e.g. 'royalty' or '^profit before tax'" },
        sheet: { type: "string", description: "Optional sheet name filter, e.g. 'Profit and Loss'" },
        periods: { type: "array", items: { type: "string" }, description: "Optional period labels, e.g. ['Q4 FY26','FY26']. Omit for all." },
      },
      required: ["query"],
    },
  },
  {
    name: "run_validation",
    description: `Run the Step 3 tie-out checks (balance sheet balances, P&L to cash flow, cash to balance sheet, retained earnings roll-forward, segments to consolidated, subtotals, working-capital movements, FY = sum of quarters, operating data consistency). Rounding threshold ${TOLERANCE_CRORE} INR crore.`,
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "compute_metrics",
    description: `Compute derived metrics with formula, inputs and cell references. Available: ${Object.entries(METRICS).map(([k, m]) => `${k} (${m.label}, ${m.unit})`).join("; ")}. For adjustedPbt/adjustedPat pass adjustments from: ${Object.keys(ADJ_LABELS).join(", ")}.`,
    input_schema: {
      type: "object",
      properties: {
        metrics: { type: "array", items: { type: "string" } },
        periods: { type: "array", items: { type: "string" } },
        adjustments: { type: "array", items: { type: "string", enum: Object.keys(ADJ_LABELS) } },
      },
      required: ["metrics", "periods"],
    },
  },
  {
    name: "revenue_bridge",
    description: "Price-volume-FX revenue bridge between two periods of the same kind (quarter vs quarter, or FY vs FY). Returns each effect in INR crore, the method and the sources.",
    input_schema: {
      type: "object",
      properties: { from: { type: "string" }, to: { type: "string" } },
      required: ["from", "to"],
    },
  },
  {
    name: "scan_anomalies",
    description: "Statistical scan of quarterly line items (robust z-score), one-off item detection, constant-ratio patterns and data-quality observations. Also lists one-off items by quarter.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "run_scenario",
    description: "Driver-based annual projection calibrated on a reported FY. All outputs are ESTIMATES. Override any driver: brent, discount, fx, oilKbpd, gasMmscfd, gasPrice, opexBoe, transportBoe, ddaBoe, windfallUsdBbl, royaltyRate, cessRate, capex, explWO, impairment, dividends. Returns outputs, calibration against the base year, breakeven Brent prices, a +/-10% sensitivity table and optionally a Monte Carlo range.",
    input_schema: {
      type: "object",
      properties: {
        base_period: { type: "string", description: "Reported FY to calibrate on. Defaults to the latest FY." },
        overrides: { type: "object", description: "Driver overrides, e.g. {\"brent\": 55, \"fx\": 90}", additionalProperties: { type: "number" } },
        monte_carlo: {
          type: "object",
          properties: { brent_vol: { type: "number" }, fx_vol: { type: "number" }, prod_vol: { type: "number" }, n: { type: "number" } },
        },
      },
    },
  },
  {
    name: "calculate",
    description: "Evaluate an arithmetic expression in code. Use for ANY arithmetic not covered by another tool (growth rates, sums, differences, ratios, conversions). Variables are either a cell reference ('Profit and Loss!K29'), resolved from the file, or a number returned by an earlier tool call (give its origin in `from`). Supports + - * / ^ ( ) and sum, avg, min, max, abs, round.",
    input_schema: {
      type: "object",
      properties: {
        expression: { type: "string", description: "e.g. (pat_fy26 - pat_fy25) / abs(pat_fy25)" },
        variables: {
          type: "object",
          description: "Map of variable name to {cell} or {value, from}",
          additionalProperties: {
            type: "object",
            properties: { cell: { type: "string" }, value: { type: "number" }, from: { type: "string" } },
          },
        },
      },
      required: ["expression", "variables"],
    },
  },
  {
    name: "make_chart",
    description: "Render a chart in the chat from numbers already returned by tools. Every chart needs a title, unit and source. Use 'waterfall' for bridges (first and last categories are totals). One unit per chart: never mix two scales.",
    input_schema: {
      type: "object",
      properties: {
        type: { type: "string", enum: ["bar", "line", "stacked_bar", "waterfall"] },
        title: { type: "string" },
        unit: { type: "string" },
        source: { type: "string" },
        categories: { type: "array", items: { type: "string" } },
        series: {
          type: "array",
          items: { type: "object", properties: { name: { type: "string" }, data: { type: "array", items: { type: "number" } } }, required: ["name", "data"] },
        },
      },
      required: ["type", "title", "unit", "source", "categories", "series"],
    },
  },
];

function resolveCell(ds: Dataset, ref: string): { value: number; label: string; period: string } {
  const m = ref.match(/^(.+)!([A-Z]+\d+)$/);
  if (!m) throw new Error(`Bad cell reference "${ref}". Use 'Sheet name!C7'.`);
  const sheet = ds.sheets[m[1].replace(/^'|'$/g, "")];
  if (!sheet) throw new Error(`Sheet "${m[1]}" not found`);
  for (const item of sheet.items) {
    const k = item.cells.indexOf(m[2]);
    if (k >= 0) {
      const v = item.values[k];
      if (v === null) throw new Error(`${ref} is empty`);
      return { value: v, label: item.label, period: ds.periods[k].label };
    }
  }
  throw new Error(`${ref} is not a numeric line-item cell`);
}

const pickPeriods = (ds: Dataset, periods?: string[]) => {
  if (!periods?.length) return ds.periods.map((_, i) => i);
  const idx = periods.map((p) => periodIndex(ds, p));
  const bad = periods.filter((_, k) => idx[k] < 0);
  if (bad.length) throw new Error(`Unknown period(s): ${bad.join(", ")}. Available: ${ds.periods.map((p) => p.label).join(", ")}`);
  return idx;
};

type Json = Record<string, unknown>;

export function executeTool(ds: Dataset, name: string, input: Json): unknown {
  switch (name) {
    case "get_inventory":
      return {
        file: ds.fileName,
        company: ds.company,
        periods: ds.periods,
        notes: ds.notes,
        flags: ds.flags,
        sheets: Object.values(ds.sheets).map((s) => ({ name: s.name, title: s.title, units: s.units, line_items: s.items.map((i) => `${i.label} (row ${i.row})`) })),
      };

    case "get_line_items": {
      const q = String(input.query ?? "");
      let re: RegExp;
      try {
        re = new RegExp(q, "i");
      } catch {
        re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      }
      const idx = pickPeriods(ds, input.periods as string[] | undefined);
      const rows = Object.values(ds.sheets)
        .filter((s) => !input.sheet || s.name.toLowerCase().includes(String(input.sheet).toLowerCase()))
        .flatMap((s) =>
          s.items
            .filter((i) => re.test(i.label))
            .map((i) => ({ sheet: s.name, units: s.units, label: i.label, values: Object.fromEntries(idx.map((k) => [ds.periods[k].label, { value: i.values[k], cell: `${s.name}!${i.cells[k]}`, tag: "REPORTED" }])) })),
        );
      if (!rows.length) return { result: "Not available in the provided data", query: q };
      return rows;
    }

    case "run_validation": {
      const res = runValidation(ds);
      const byGroup: Record<string, { pass: number; fail: number; na: number }> = {};
      for (const r of res) {
        const g = (byGroup[r.group] ??= { pass: 0, fail: 0, na: 0 });
        if (r.status === "PASS") g.pass++;
        else if (r.status === "FAIL") g.fail++;
        else g.na++;
      }
      return {
        threshold: `${TOLERANCE_CRORE} INR crore (operating rates 0.011)`,
        totals: summarize(res),
        by_group: byGroup,
        failures: res.filter((r) => r.status === "FAIL"),
        not_applicable: res.filter((r) => r.status === "N/A").map((r) => ({ check: r.name, period: r.period, reason: r.note })),
      };
    }

    case "compute_metrics": {
      const keys = (input.metrics as string[]) ?? [];
      const bad = keys.filter((k) => !(k in METRICS));
      if (bad.length) throw new Error(`Unknown metric(s): ${bad.join(", ")}`);
      const idx = pickPeriods(ds, input.periods as string[]);
      const adj = input.adjustments as AdjKey[] | undefined;
      return keys.map((k) => ({
        metric: k,
        label: METRICS[k as MetricKey].label,
        values: Object.fromEntries(idx.map((p) => [ds.periods[p].label, metric(ds, k as MetricKey, p, adj)])),
      }));
    }

    case "revenue_bridge":
      return revenueBridge(ds, String(input.from), String(input.to));

    case "scan_anomalies":
      return { findings: scan(ds), one_off_items: oneOffs(ds) };

    case "run_scenario": {
      const base = buildBase(ds, input.base_period as string | undefined);
      const overrides = (input.overrides ?? {}) as Partial<Inputs>;
      const unknown = Object.keys(overrides).filter((k) => !(k in base.inputs));
      if (unknown.length) throw new Error(`Unknown driver(s): ${unknown.join(", ")}`);
      const inputs = { ...scenarioDefaults(base), ...overrides };
      const mcIn = input.monte_carlo as Json | undefined;
      return {
        tag: "ESTIMATE",
        unit: "INR crore unless stated",
        base_period: base.period,
        inputs,
        outputs: run(base, inputs),
        breakeven_brent_usd_bbl: Object.fromEntries((Object.keys(TARGET_LABEL) as Target[]).map((t) => [TARGET_LABEL[t], breakeven(base, inputs, t)])),
        sensitivity_fcf_plus_minus_10pct: tornado(base, inputs, "fcf").reverse(),
        monte_carlo_fcf: mcIn
          ? monteCarlo(base, inputs, "fcf", { n: Math.min(Number(mcIn.n ?? 5000), 20000), brentVol: Number(mcIn.brent_vol ?? 0.25), fxVol: Number(mcIn.fx_vol ?? 0.03), prodVol: Number(mcIn.prod_vol ?? 0.03), seed: 42 })
          : undefined,
        calibration_vs_reported: calibration(ds, base),
        assumptions: assumptions(base),
      };
    }

    case "calculate": {
      const vars: Record<string, number> = {};
      const trace: Json[] = [];
      for (const [k, spec] of Object.entries((input.variables ?? {}) as Record<string, Json>)) {
        if (typeof spec?.cell === "string") {
          const c = resolveCell(ds, spec.cell);
          vars[k] = c.value;
          trace.push({ name: k, value: c.value, source: spec.cell, label: `${c.label}, ${c.period}` });
        } else if (typeof spec?.value === "number") {
          vars[k] = spec.value;
          trace.push({ name: k, value: spec.value, source: spec.from ?? "stated by agent (no source)" });
        } else throw new Error(`Variable "${k}" needs a cell or a value`);
      }
      const result = evaluate(String(input.expression), vars);
      return { expression: input.expression, result, tag: "DERIVED", inputs: trace };
    }

    case "make_chart":
      return { rendered: true };

    default:
      throw new Error(`Unknown tool ${name}`);
  }
}
