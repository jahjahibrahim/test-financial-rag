"use client";
import { useMemo, useState } from "react";
import { fmt } from "@/lib/data";
import { assumptions, breakeven, buildBase, calibration, Inputs, monteCarlo, Outputs, run, scenarioDefaults, Target, TARGET_LABEL, tornado } from "@/lib/scenario";
import type { Dataset } from "@/lib/types";
import { base as chartBase, Chart, useTheme } from "../Chart";
import { Card, TagBadge } from "../ui";

type SliderDef = { key: keyof Inputs; label: string; unit: string; min: (b: Inputs) => number; max: (b: Inputs) => number; step: number; dp: number };

const SLIDERS: SliderDef[] = [
  { key: "brent", label: "Brent", unit: "USD/bbl", min: () => 20, max: () => 130, step: 0.5, dp: 1 },
  { key: "discount", label: "Discount to Brent", unit: "USD/bbl", min: () => 0, max: () => 10, step: 0.1, dp: 1 },
  { key: "fx", label: "USD/INR", unit: "INR", min: () => 75, max: () => 100, step: 0.1, dp: 1 },
  { key: "oilKbpd", label: "Crude production", unit: "kbpd", min: (b) => b.oilKbpd * 0.6, max: (b) => b.oilKbpd * 1.4, step: 0.1, dp: 1 },
  { key: "gasMmscfd", label: "Gas production", unit: "mmscfd", min: (b) => b.gasMmscfd * 0.6, max: (b) => b.gasMmscfd * 1.4, step: 1, dp: 0 },
  { key: "gasPrice", label: "Gas price", unit: "USD/mmbtu", min: () => 3, max: () => 12, step: 0.05, dp: 2 },
  { key: "opexBoe", label: "Production opex", unit: "USD/boe", min: () => 4, max: () => 16, step: 0.1, dp: 2 },
  { key: "capex", label: "Capex (dev + exploration)", unit: "INR crore", min: (b) => b.capex * 0.4, max: (b) => b.capex * 1.6, step: 10, dp: 0 },
  { key: "windfallUsdBbl", label: "Windfall tax", unit: "USD/bbl", min: () => 0, max: () => 15, step: 0.25, dp: 2 },
  { key: "dividends", label: "Dividends", unit: "INR crore", min: () => 0, max: () => 3000, step: 50, dp: 0 },
];

const OUTPUTS: [keyof Outputs, string, string][] = [
  ["revenue", "Revenue", "INR crore"],
  ["ebitdax", "EBITDAX", "INR crore"],
  ["pat", "Profit", "INR crore"],
  ["fcf", "Free cash flow", "INR crore"],
  ["fcfAfterDiv", "FCF after dividends", "INR crore"],
  ["netbackBoe", "Field netback", "USD/boe"],
];

export function ScenarioLab({ ds }: { ds: Dataset }) {
  const t = useTheme();
  const b = useMemo(() => buildBase(ds), [ds]);
  const defaults = useMemo(() => scenarioDefaults(b), [b]);
  const [inp, setInp] = useState<Inputs>(defaults);
  const [target, setTarget] = useState<keyof Outputs>("fcf");
  const [mc, setMc] = useState({ brentVol: 0.25, fxVol: 0.03, prodVol: 0.03 });

  const presets: [string, Partial<Inputs>][] = [
    [`${b.period} drivers`, {}],
    ["Brent 50", { brent: 50 }],
    ["Brent 85", { brent: 85 }],
    ["Windfall tax back (USD 4/bbl)", { windfallUsdBbl: 4 }],
    ["Rupee 95", { fx: 95 }],
    ["Capex -20%", { capex: defaults.capex * 0.8 }],
  ];

  const out = useMemo(() => run(b, inp), [b, inp]);
  const ref = useMemo(() => run(b, defaults), [b, defaults]);
  const be = useMemo(() => (Object.keys(TARGET_LABEL) as Target[]).map((k) => [TARGET_LABEL[k], breakeven(b, inp, k)] as const), [b, inp]);
  const torn = useMemo(() => tornado(b, inp, target), [b, inp, target]);
  const sim = useMemo(() => monteCarlo(b, inp, target, { n: 5000, seed: 42, ...mc }), [b, inp, target, mc]);
  const calib = useMemo(() => calibration(ds, b), [ds, b]);
  const outLabel = OUTPUTS.find((o) => o[0] === target)!;

  const tornOpt = useMemo(() => {
    if (!t) return null;
    const cb = chartBase(t, outLabel[2]);
    return {
      ...cb,
      grid: { left: 8, right: 24, top: 36, bottom: 8, containLabel: true },
      xAxis: { type: "value" as const, splitLine: { lineStyle: { color: t.grid } }, axisLabel: { color: t.muted, fontSize: 11, formatter: (v: number) => v.toLocaleString("en-IN") } },
      yAxis: { type: "category" as const, data: torn.map((d) => d.label), axisLine: { lineStyle: { color: t.axis } }, axisTick: { show: false }, axisLabel: { color: t.ink2, fontSize: 11 } },
      series: [
        { name: "Driver -10%", type: "bar" as const, stack: "t", barMaxWidth: 18, data: torn.map((d) => d.low), itemStyle: { color: t.series[0], borderRadius: 4 } },
        { name: "Driver +10%", type: "bar" as const, stack: "t", barMaxWidth: 18, data: torn.map((d) => d.high), itemStyle: { color: t.series[1], borderRadius: 4 } },
      ],
    };
  }, [t, torn, outLabel]);

  const mcOpt = useMemo(() => {
    if (!t) return null;
    const cb = chartBase(t, "simulations");
    const unit = outLabel[2];
    return {
      ...cb,
      tooltip: { ...(cb.tooltip as object), formatter: (ps: unknown) => { const x = (ps as { dataIndex: number }[])[0]; const h = sim.hist[x.dataIndex]; return `~${fmt(h.x, 0)} ${unit}<br/>${h.count} of 5,000 runs`; } },
      xAxis: { ...(cb.xAxis as object), data: sim.hist.map((h) => fmt(h.x, 0)), axisLabel: { color: t.muted, fontSize: 10, interval: 7 } },
      yAxis: { ...(cb.yAxis as object), name: "runs" },
      series: [
        {
          type: "bar" as const,
          barCategoryGap: "8%",
          data: sim.hist.map((h) => ({ value: h.count, itemStyle: { color: h.x < 0 ? t.down : t.up, borderRadius: [3, 3, 0, 0] } })),
          markLine: {
            silent: true,
            symbol: "none",
            lineStyle: { color: t.ink2, type: "dashed" as const },
            label: { color: t.ink2, fontSize: 10, formatter: "{b}" },
            data: (["p10", "p50", "p90"] as const).map((k) => ({ name: k.toUpperCase(), xAxis: sim.hist.reduce((best, h, i) => (Math.abs(h.x - sim[k]) < Math.abs(sim.hist[best].x - sim[k]) ? i : best), 0) })),
          },
        },
      ],
    };
  }, [t, sim, outLabel]);

  const set = (k: keyof Inputs, v: number) => setInp((s) => ({ ...s, [k]: v }));

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[var(--s2)] bg-surface p-3 text-xs text-ink-2">
        <span className="mr-2"><TagBadge tag="ESTIMATE" /></span>
        PROJECTION. Every number on this tab is an estimate from a driver model calibrated on {b.period}. It is not a forecast and must not be presented as reported.
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card title="Drivers" subtitle="Move a slider; everything on this tab recalculates." className="xl:row-span-2">
          <div className="mb-3 flex flex-wrap gap-1.5">
            {presets.map(([n, o]) => (
              <button key={n} onClick={() => setInp({ ...defaults, ...o })} className="rounded-full border border-line px-2.5 py-1 text-[11px] text-ink-2 hover:border-accent hover:text-accent">
                {n}
              </button>
            ))}
          </div>
          <div className="space-y-3">
            {SLIDERS.map((s) => {
              const changed = Math.abs(inp[s.key] - defaults[s.key]) > s.step / 2;
              return (
                <div key={s.key}>
                  <div className="flex items-baseline justify-between text-xs">
                    <label htmlFor={s.key} className="text-ink-2">{s.label}</label>
                    <span className={`tabular ${changed ? "font-semibold text-accent" : "text-ink"}`}>
                      {fmt(inp[s.key], s.dp)} <span className="text-muted">{s.unit}</span>
                    </span>
                  </div>
                  <input id={s.key} type="range" min={s.min(defaults)} max={s.max(defaults)} step={s.step} value={inp[s.key]} onChange={(e) => set(s.key, parseFloat(e.target.value))} />
                  <div className="flex justify-between text-[10px] text-muted"><span>{fmt(s.min(defaults), s.dp)}</span><span>{b.period}: {fmt(defaults[s.key], s.dp)}</span><span>{fmt(s.max(defaults), s.dp)}</span></div>
                </div>
              );
            })}
          </div>
        </Card>

        <div className="grid grid-cols-2 gap-3 xl:col-span-2 xl:grid-cols-3">
          {OUTPUTS.map(([k, label, unit]) => {
            const d = out[k] - ref[k];
            return (
              <button key={k} onClick={() => setTarget(k)} className={`rounded-xl border bg-surface p-3 text-left ${target === k ? "border-accent" : "border-line"}`}>
                <div className="flex items-center justify-between text-xs text-ink-2">{label}<TagBadge tag="ESTIMATE" /></div>
                <div className="mt-1 text-xl font-semibold tabular">{fmt(out[k], unit === "USD/boe" ? 2 : 0)}</div>
                <div className="text-[11px] text-muted">
                  {unit} · <span className={d > 0.5 ? "text-good" : d < -0.5 ? "text-critical" : ""}>{d >= 0 ? "+" : ""}{fmt(d, unit === "USD/boe" ? 2 : 0)}</span> vs {b.period} drivers
                </div>
              </button>
            );
          })}
        </div>

        <Card title="Breakeven Brent" subtitle="USD/bbl at which each measure reaches zero, other drivers as set" className="xl:col-span-2">
          <table className="w-full text-sm tabular">
            <tbody>
              {be.map(([label, v]) => (
                <tr key={label} className="border-b border-line last:border-0">
                  <td className="py-1.5 text-ink-2">{label}</td>
                  <td className="text-right font-semibold">{v === null ? "above 300" : fmt(v, 2)}</td>
                  <td className="w-40 pl-3">
                    <div className="h-1.5 rounded bg-surface-2">
                      <div className="h-1.5 rounded" style={{ width: `${Math.min(100, ((v ?? 130) / 130) * 100)}%`, background: (v ?? 999) > inp.brent ? "var(--critical)" : "var(--accent)" }} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[11px] text-muted">Bar turns red when the breakeven is above the Brent price currently set ({fmt(inp.brent, 1)}).</p>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card title={`Sensitivity: ${outLabel[1]}`} subtitle={`Change in ${outLabel[1]} (${outLabel[2]}) when each driver moves 10% from its current setting. Click an output tile to switch.`}>
          <Chart option={tornOpt} height={300} ariaLabel="Tornado chart of driver sensitivities" />
        </Card>
        <Card
          title={`Monte Carlo: ${outLabel[1]}`}
          subtitle={`5,000 runs, seeded. P10 ${fmt(sim.p10, 0)} · P50 ${fmt(sim.p50, 0)} · P90 ${fmt(sim.p90, 0)} ${outLabel[2]} · P(below zero) ${(sim.probNegative * 100).toFixed(1)}%`}
        >
          <Chart option={mcOpt} height={240} ariaLabel="Histogram of simulated outcomes" />
          <div className="mt-2 grid grid-cols-3 gap-3">
            {([["brentVol", "Brent volatility", 0.6], ["fxVol", "FX volatility", 0.15], ["prodVol", "Production volatility", 0.2]] as const).map(([k, l, max]) => (
              <div key={k}>
                <div className="flex justify-between text-[11px] text-ink-2"><span>{l}</span><span className="tabular">{(mc[k] * 100).toFixed(0)}%</span></div>
                <input type="range" min={0} max={max} step={0.01} value={mc[k]} onChange={(e) => setMc((s) => ({ ...s, [k]: parseFloat(e.target.value) }))} />
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card title="Calibration" subtitle={`Model run on ${b.period} drivers vs reported ${b.period}. Differences come from annual averages and working capital.`}>
          <table className="w-full text-xs tabular">
            <thead className="text-left text-ink-2"><tr><th className="py-1 font-medium">Line</th><th className="text-right font-medium">Model</th><th className="text-right font-medium">Reported</th><th className="text-right font-medium">Difference</th></tr></thead>
            <tbody>
              {calib.map((c) => (
                <tr key={c.name} className="border-t border-line" title={c.source}>
                  <td className="py-1.5">{c.name}</td>
                  <td className="text-right">{fmt(c.model, 1)}</td>
                  <td className="text-right">{fmt(c.actual, 1)}</td>
                  <td className="text-right text-muted">{fmt(c.diff, 1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card title="Assumptions">
          <ul className="list-disc space-y-1 pl-4 text-xs text-ink-2">
            {assumptions(b).map((a) => <li key={a}>{a}</li>)}
            <li>Forward scenario defaults: no impairment and no windfall tax (both were in {b.period} or earlier as one-offs).</li>
          </ul>
        </Card>
      </div>
    </div>
  );
}
