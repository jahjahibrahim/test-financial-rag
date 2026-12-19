"use client";
import { useMemo, useState } from "react";
import { prevIndex, quarters, rep, years } from "@/lib/data";
import { ADJ_LABELS, AdjKey, growth, metric } from "@/lib/metrics";
import { useStore } from "@/lib/store";
import type { Dataset } from "@/lib/types";
import { base, Chart, useTheme } from "../Chart";
import { Card, FigValue, Kpi, Select, TagBadge } from "../ui";

export function Overview({ ds }: { ds: Dataset }) {
  const t = useTheme();
  const { adj, toggleAdj } = useStore();
  const periodOptions = ds.periods.map((p) => p.label).reverse();
  const [sel, setSel] = useState(years(ds).at(-1)!.p.label);
  const p = ds.periods.findIndex((x) => x.label === sel);
  const prior = prevIndex(ds, p);
  const cmpLabel = prior >= 0 ? `vs ${ds.periods[prior].label}` : "";
  const g = (cur: ReturnType<typeof rep>, pr: ReturnType<typeof rep> | null) => (pr ? growth(cur, pr) : undefined);

  const qs = quarters(ds);
  const cats = qs.map((x) => x.p.label);

  const revenueOpt = useMemo(() => {
    if (!t) return null;
    const b = base(t, "INR crore");
    const s = [
      ["Crude oil", "revOil"],
      ["Natural gas", "revGas"],
      ["Other operating", "revOther"],
    ] as const;
    return {
      ...b,
      xAxis: { ...(b.xAxis as object), data: cats },
      series: s.map(([name, k], i) => ({
        name,
        type: "bar" as const,
        stack: "rev",
        barMaxWidth: 40,
        data: qs.map((x) => rep(ds, k, x.i).value),
        itemStyle: { color: t.series[i], borderColor: t.surface, borderWidth: 1, borderRadius: i === s.length - 1 ? [4, 4, 0, 0] : 0 },
      })),
    };
  }, [t, ds]); // eslint-disable-line react-hooks/exhaustive-deps

  const marginOpt = useMemo(() => {
    if (!t) return null;
    const b = base(t, "%");
    const line = (name: string, data: (number | null)[], c: string) => ({ name, type: "line" as const, data, symbolSize: 8, lineStyle: { width: 2, color: c }, itemStyle: { color: c, borderColor: t.surface, borderWidth: 2 } });
    return {
      ...b,
      tooltip: { ...(b.tooltip as object), axisPointer: { type: "line", lineStyle: { color: t.axis } }, valueFormatter: (v: unknown) => `${(v as number).toFixed(1)}%` },
      xAxis: { ...(b.xAxis as object), data: cats },
      yAxis: { ...(b.yAxis as object), min: 0, axisLabel: { color: t.muted, fontSize: 11, formatter: "{value}%" } },
      series: [
        line("EBITDAX margin", qs.map((x) => (metric(ds, "ebitdaxMargin", x.i).value ?? 0) * 100), t.series[0]),
        line("Net profit margin", qs.map((x) => (metric(ds, "patMargin", x.i).value ?? 0) * 100), t.series[1]),
      ],
    };
  }, [t, ds]); // eslint-disable-line react-hooks/exhaustive-deps

  const patOpt = useMemo(() => {
    if (!t) return null;
    const b = base(t, "INR crore");
    return {
      ...b,
      xAxis: { ...(b.xAxis as object), data: cats },
      series: [
        { name: "Reported profit", type: "bar" as const, barGap: "10%", barMaxWidth: 28, data: qs.map((x) => rep(ds, "pat", x.i).value), itemStyle: { color: t.series[0], borderRadius: [4, 4, 0, 0] } },
        { name: "Adjusted profit", type: "bar" as const, barMaxWidth: 28, data: qs.map((x) => metric(ds, "adjustedPat", x.i, adj).value), itemStyle: { color: t.series[4], borderRadius: [4, 4, 0, 0] } },
      ],
    };
  }, [t, ds, adj]); // eslint-disable-line react-hooks/exhaustive-deps

  const priceOpt = useMemo(() => {
    if (!t) return null;
    const b = base(t, "USD/bbl");
    const line = (name: string, k: "brent" | "realisedOil", c: string) => ({ name, type: "line" as const, data: qs.map((x) => rep(ds, k, x.i).value), symbolSize: 8, lineStyle: { width: 2, color: c }, itemStyle: { color: c, borderColor: t.surface, borderWidth: 2 } });
    return {
      ...b,
      tooltip: { ...(b.tooltip as object), axisPointer: { type: "line", lineStyle: { color: t.axis } } },
      xAxis: { ...(b.xAxis as object), data: cats },
      yAxis: { ...(b.yAxis as object), scale: true },
      series: [line("Brent", "brent", t.series[0]), line("Realised crude", "realisedOil", t.series[1])],
    };
  }, [t, ds]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Select label="Period" value={sel} onChange={setSel} options={periodOptions} />
        <p className="text-xs text-muted">Hover any number for its source cell, formula and inputs.</p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Revenue from operations" fig={rep(ds, "revenue", p)} delta={g(rep(ds, "revenue", p), prior >= 0 ? rep(ds, "revenue", prior) : null)} deltaLabel={cmpLabel} />
        <Kpi label="EBITDAX" fig={metric(ds, "ebitdax", p)} delta={prior >= 0 ? growth(metric(ds, "ebitdax", p), metric(ds, "ebitdax", prior)) : undefined} deltaLabel={cmpLabel} sub={<>Margin <FigValue fig={metric(ds, "ebitdaxMargin", p)} /></>} />
        <Kpi label="Profit for the period" fig={rep(ds, "pat", p)} delta={g(rep(ds, "pat", p), prior >= 0 ? rep(ds, "pat", prior) : null)} deltaLabel={cmpLabel} sub={<>Adjusted <FigValue fig={metric(ds, "adjustedPat", p, adj)} /> <TagBadge tag="ADJUSTED" /></>} />
        <Kpi label="Free cash flow" fig={metric(ds, "fcf", p)} delta={prior >= 0 ? growth(metric(ds, "fcf", p), metric(ds, "fcf", prior)) : undefined} deltaLabel={cmpLabel} sub={<>After dividends <FigValue fig={metric(ds, "fcfAfterDiv", p)} /></>} />
        <Kpi label="Net debt (negative = net cash)" fig={metric(ds, "netDebt", p)} invert sub={<>Net debt / LTM EBITDAX <FigValue fig={metric(ds, "netDebtToEbitdax", p)} /></>} />
        <Kpi label="Field netback" fig={metric(ds, "fieldNetback", p)} delta={prior >= 0 ? growth(metric(ds, "fieldNetback", p), metric(ds, "fieldNetback", prior)) : undefined} deltaLabel={cmpLabel} />
        <Kpi label="Production" fig={rep(ds, "kboepd", p)} delta={g(rep(ds, "kboepd", p), prior >= 0 ? rep(ds, "kboepd", prior) : null)} deltaLabel={cmpLabel} sub={<>Oil <FigValue fig={rep(ds, "oilKbpd", p)} dp={1} /> kbpd · Gas <FigValue fig={rep(ds, "gasMmscfd", p)} dp={0} /> mmscfd</>} />
        <Kpi label="Government take % of revenue" fig={metric(ds, "govTakePct", p)} invert delta={prior >= 0 ? growth(metric(ds, "govTakePct", p), metric(ds, "govTakePct", prior)) : undefined} deltaLabel={cmpLabel} />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card title="Revenue by product" subtitle="Quarterly, INR crore" source="Profit and Loss rows 7-9" >
          <Chart option={revenueOpt} ariaLabel="Stacked bar chart of quarterly revenue by product" />
        </Card>
        <Card title="Margins" subtitle="Quarterly, % of revenue from operations" source="DERIVED from Profit and Loss">
          <Chart option={marginOpt} ariaLabel="Line chart of EBITDAX and net profit margins" />
        </Card>
        <Card
          title="Reported vs adjusted profit"
          subtitle="Quarterly, INR crore. Choose which items to treat as one-off."
          source="Profit and Loss rows 15, 20, 22, 29; tax effect at period effective rate (assumption)"
          right={
            <div className="flex flex-wrap gap-3">
              {(Object.keys(ADJ_LABELS) as AdjKey[]).map((k) => (
                <label key={k} className="flex items-center gap-1 text-xs text-ink-2">
                  <input type="checkbox" checked={adj.includes(k)} onChange={() => toggleAdj(k)} />
                  {ADJ_LABELS[k].split(" (")[0]}
                </label>
              ))}
            </div>
          }
        >
          <Chart option={patOpt} ariaLabel="Grouped bar chart of reported and adjusted profit" />
        </Card>
        <Card title="Brent vs realised crude price" subtitle="Quarterly average, USD/bbl" source="Operating Data rows 7-8">
          <Chart option={priceOpt} ariaLabel="Line chart of Brent and realised crude price" />
        </Card>
      </div>
    </div>
  );
}
