"use client";
import { useMemo, useState } from "react";
import { revenueBridge } from "@/lib/bridge";
import { fmt, quarters, rep, years } from "@/lib/data";
import { metric, MetricKey } from "@/lib/metrics";
import type { Dataset } from "@/lib/types";
import { base, Chart, useTheme, waterfallOption } from "../Chart";
import { Card, FigValue, Select } from "../ui";

const NETBACK: [string, MetricKey][] = [
  ["Royalty", "royaltyPerBoe"],
  ["Cess", "cessPerBoe"],
  ["Windfall tax", "windfallPerBoe"],
  ["Production opex", "opexPerBoe"],
  ["Transport", "transportPerBoe"],
];

export function Economics({ ds }: { ds: Dataset }) {
  const t = useTheme();
  const fys = years(ds).map((x) => x.p.label);
  const all = ds.periods.map((p) => p.label);
  const [from, setFrom] = useState(fys.at(-2) ?? all[0]);
  const [to, setTo] = useState(fys.at(-1) ?? all.at(-1)!);
  const [nbPeriod, setNbPeriod] = useState(fys.at(-1) ?? all.at(-1)!);
  const qs = quarters(ds);
  const cats = qs.map((x) => x.p.label);

  const bridge = useMemo(() => {
    try {
      return revenueBridge(ds, from, to);
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  }, [ds, from, to]);

  const bridgeOpt = useMemo(() => {
    if (!t || typeof bridge === "string") return null;
    const steps = bridge.steps.filter((s) => Math.abs(s.value) >= 0.05);
    return waterfallOption(t, "INR crore", [`${bridge.from} revenue`, ...steps.map((s) => s.name), `${bridge.to} revenue`], [bridge.start, ...steps.map((s) => s.value), bridge.end], new Set([0, steps.length + 1]));
  }, [t, bridge]);

  const nbIdx = ds.periods.findIndex((p) => p.label === nbPeriod);
  const netbackOpt = useMemo(() => {
    if (!t) return null;
    const rev = metric(ds, "revenuePerBoe", nbIdx).value ?? 0;
    const costs = NETBACK.map(([n, k]) => [n, -(metric(ds, k, nbIdx).value ?? 0)] as const).filter(([, v]) => Math.abs(v) > 0.005);
    const nb = metric(ds, "fieldNetback", nbIdx).value ?? 0;
    return waterfallOption(t, "USD/boe", ["Revenue", ...costs.map(([n]) => n), "Field netback"], [rev, ...costs.map(([, v]) => v), nb], new Set([0, costs.length + 1]));
  }, [t, ds, nbIdx]);

  const govOpt = useMemo(() => {
    if (!t) return null;
    const b = base(t, "INR crore");
    const items = [["Royalty", "royalty"], ["Cess", "cess"], ["Windfall tax", "windfall"]] as const;
    return {
      ...b,
      xAxis: { ...(b.xAxis as object), data: cats },
      series: items.map(([name, k], i) => ({ name, type: "bar" as const, stack: "g", barMaxWidth: 40, data: qs.map((x) => rep(ds, k, x.i).value), itemStyle: { color: t.series[i], borderColor: t.surface, borderWidth: 1, borderRadius: i === items.length - 1 ? [4, 4, 0, 0] : 0 } })),
    };
  }, [t, ds]); // eslint-disable-line react-hooks/exhaustive-deps

  const unitOpt = useMemo(() => {
    if (!t) return null;
    const b = base(t, "USD/boe");
    const ks: [string, MetricKey][] = [["Production opex", "opexPerBoe"], ["DD&A", "ddaPerBoe"], ["G&A (proxy)", "gaPerBoe"], ["Transport", "transportPerBoe"]];
    return {
      ...b,
      tooltip: { ...(b.tooltip as object), axisPointer: { type: "line", lineStyle: { color: t.axis } } },
      xAxis: { ...(b.xAxis as object), data: cats },
      series: ks.map(([name, k], i) => ({ name, type: "line" as const, data: qs.map((x) => metric(ds, k, x.i).value), symbolSize: 8, lineStyle: { width: 2, color: t.series[i] }, itemStyle: { color: t.series[i], borderColor: t.surface, borderWidth: 2 } })),
    };
  }, [t, ds]); // eslint-disable-line react-hooks/exhaustive-deps

  const segOpt = useMemo(() => {
    if (!t) return null;
    const b = base(t, "INR crore");
    return {
      ...b,
      xAxis: { ...(b.xAxis as object), data: cats },
      series: [
        { name: "Crude oil", type: "bar" as const, barGap: "10%", barMaxWidth: 28, data: qs.map((x) => rep(ds, "segResOil", x.i).value), itemStyle: { color: t.series[0], borderRadius: [4, 4, 0, 0] } },
        { name: "Natural gas", type: "bar" as const, barMaxWidth: 28, data: qs.map((x) => rep(ds, "segResGas", x.i).value), itemStyle: { color: t.series[1], borderRadius: [4, 4, 0, 0] } },
      ],
    };
  }, [t, ds]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-4">
      <Card
        title="Revenue bridge: price, volume and FX"
        subtitle="INR crore. Crude and gas revenue rebuilt from operating data; FY bridges sum the four same-quarter bridges."
        right={
          <div className="flex flex-wrap gap-3">
            <Select label="From" value={from} onChange={setFrom} options={all} />
            <Select label="To" value={to} onChange={setTo} options={all} />
          </div>
        }
      >
        {typeof bridge === "string" ? (
          <p className="py-10 text-center text-sm text-muted">{bridge}</p>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <Chart option={bridgeOpt} height={320} ariaLabel="Waterfall chart of revenue change by price, volume and FX" />
            </div>
            <div className="text-xs">
              <table className="w-full tabular">
                <tbody>
                  <tr className="border-b border-line"><td className="py-1">{bridge.from} revenue</td><td className="text-right">{fmt(bridge.start, 1)}</td></tr>
                  {bridge.steps.map((s) => (
                    <tr key={s.name} className="border-b border-line" title={s.formula}>
                      <td className="py-1">{s.name}</td>
                      <td className={`text-right ${s.value < 0 ? "text-critical" : ""}`}>{s.value >= 0 ? "+" : ""}{fmt(s.value, 1)}</td>
                    </tr>
                  ))}
                  <tr className="font-semibold"><td className="py-1">{bridge.to} revenue</td><td className="text-right">{fmt(bridge.end, 1)}</td></tr>
                </tbody>
              </table>
              <ul className="mt-3 space-y-1 text-[11px] text-muted">
                {bridge.notes.map((n, i) => <li key={i}>{n}</li>)}
              </ul>
            </div>
          </div>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card title="Field netback per boe" subtitle={`USD/boe, ${nbPeriod}. Converted at period-average USD/INR.`} source="DERIVED: P&L lines / (million boe x USD/INR)" right={<Select label="Period" value={nbPeriod} onChange={setNbPeriod} options={all} />}>
          <Chart option={netbackOpt} height={300} ariaLabel="Waterfall from revenue per boe to field netback" />
          <p className="mt-2 text-xs text-ink-2">Field netback <FigValue fig={metric(ds, "fieldNetback", nbIdx)} /> USD/boe. Volumes are stated as net of royalty, yet royalty is also expensed: confirm the basis (see Validation).</p>
        </Card>
        <Card title="Government take by quarter" subtitle="INR crore" source="Profit and Loss rows 13-15">
          <Chart option={govOpt} height={300} ariaLabel="Stacked bar chart of royalty, cess and windfall tax" />
        </Card>
        <Card title="Unit costs per boe" subtitle="Quarterly, USD/boe" source="DERIVED from P&L and Operating Data">
          <Chart option={unitOpt} ariaLabel="Line chart of unit costs per boe" />
        </Card>
        <Card title="Segment results" subtitle="Quarterly, INR crore" source="Segment Results rows 10-11">
          <Chart option={segOpt} ariaLabel="Grouped bar chart of crude and gas segment results" />
        </Card>
      </div>
    </div>
  );
}
