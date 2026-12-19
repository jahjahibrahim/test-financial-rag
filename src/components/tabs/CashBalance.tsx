"use client";
import { useMemo, useState } from "react";
import { ItemKey, quarters, rep, val, years } from "@/lib/data";
import { metric } from "@/lib/metrics";
import type { Dataset } from "@/lib/types";
import { base, Chart, useTheme, waterfallOption } from "../Chart";
import { Card, Select } from "../ui";

const CASH_STEPS: [string, ItemKey][] = [
  ["Operating cash flow", "cfo"],
  ["Development capex", "capexDev"],
  ["Exploration capex", "capexExpl"],
  ["Interest & other income", "oiReceived"],
  ["Debt repayment", "debtRepay"],
  ["Interest paid", "interestPaid"],
  ["Dividends", "dividends"],
];

export function CashBalance({ ds }: { ds: Dataset }) {
  const t = useTheme();
  const all = ds.periods.map((p) => p.label);
  const [sel, setSel] = useState(years(ds).at(-1)!.p.label);
  const p = ds.periods.findIndex((x) => x.label === sel);
  const qs = quarters(ds);
  const cats = qs.map((x) => x.p.label);

  const cashOpt = useMemo(() => {
    if (!t) return null;
    const steps = CASH_STEPS.filter(([, k]) => Math.abs(val(ds, k, p)) > 0.005);
    return waterfallOption(t, "INR crore", ["Opening cash", ...steps.map(([n]) => n), "Closing cash"], [val(ds, "openCash", p), ...steps.map(([, k]) => val(ds, k, p)), val(ds, "closeCash", p)], new Set([0, steps.length + 1]));
  }, [t, ds, p]);

  const fcfOpt = useMemo(() => {
    if (!t) return null;
    const b = base(t, "INR crore");
    return {
      ...b,
      xAxis: { ...(b.xAxis as object), data: cats },
      series: [
        { name: "Free cash flow", type: "bar" as const, barGap: "10%", barMaxWidth: 28, data: qs.map((x) => metric(ds, "fcf", x.i).value), itemStyle: { color: t.series[0], borderRadius: [4, 4, 0, 0] } },
        { name: "FCF after dividends", type: "bar" as const, barMaxWidth: 28, data: qs.map((x) => metric(ds, "fcfAfterDiv", x.i).value), itemStyle: { color: t.series[1], borderRadius: [4, 4, 0, 0] } },
      ],
    };
  }, [t, ds]); // eslint-disable-line react-hooks/exhaustive-deps

  const debtOpt = useMemo(() => {
    if (!t) return null;
    const b = base(t, "INR crore");
    const line = (name: string, data: (number | null)[], c: string) => ({ name, type: "line" as const, data, symbolSize: 8, lineStyle: { width: 2, color: c }, itemStyle: { color: c, borderColor: t.surface, borderWidth: 2 } });
    return {
      ...b,
      tooltip: { ...(b.tooltip as object), axisPointer: { type: "line", lineStyle: { color: t.axis } } },
      xAxis: { ...(b.xAxis as object), data: cats },
      series: [
        line("Long-term borrowings", qs.map((x) => rep(ds, "ltDebt", x.i).value), t.series[0]),
        line("Cash", qs.map((x) => rep(ds, "cash", x.i).value), t.series[2]),
        { ...line("Net debt", qs.map((x) => metric(ds, "netDebt", x.i).value), t.series[1]), markLine: { silent: true, symbol: "none", data: [{ yAxis: 0 }], lineStyle: { color: t.axis, type: "solid" }, label: { show: false } } },
      ],
    };
  }, [t, ds]); // eslint-disable-line react-hooks/exhaustive-deps

  const wcOpt = useMemo(() => {
    if (!t) return null;
    const b = base(t, "days");
    const line = (name: string, data: (number | null)[], c: string) => ({ name, type: "line" as const, data, symbolSize: 8, lineStyle: { width: 2, color: c }, itemStyle: { color: c, borderColor: t.surface, borderWidth: 2 } });
    return {
      ...b,
      tooltip: { ...(b.tooltip as object), axisPointer: { type: "line", lineStyle: { color: t.axis } } },
      xAxis: { ...(b.xAxis as object), data: cats },
      series: [line("Receivable days", qs.map((x) => metric(ds, "dso", x.i).value), t.series[0]), line("Payable days (cash opex basis)", qs.map((x) => metric(ds, "dpo", x.i).value), t.series[1])],
    };
  }, [t, ds]); // eslint-disable-line react-hooks/exhaustive-deps

  const sankeyOpt = useMemo(() => {
    if (!t) return null;
    const v = (k: ItemKey) => Math.max(0, val(ds, k, p));
    const costs: [string, number][] = [
      ["Royalty", v("royalty")],
      ["Cess", v("cess")],
      ["Windfall tax", v("windfall")],
      ["Production opex", v("opex")],
      ["Transport", v("transport")],
      ["Employee costs", v("employee")],
      ["Other expenses", v("otherExp")],
      ["Exploration written off", v("explWO")],
      ["DD&A", v("dda")],
      ["Impairment", v("impairment")],
      ["Finance costs", v("finance")],
      ["Tax", v("tax")],
      ["Profit", v("pat")],
    ].filter(([, x]) => (x as number) > 0) as [string, number][];
    const src: [string, number][] = [["Crude oil", v("revOil")], ["Natural gas", v("revGas")], ["Other operating", v("revOther")], ["Other income", v("otherIncome")]];
    const color = (n: string) => (n === "Profit" ? t.series[2] : src.some(([s]) => s === n) ? t.series[0] : n === "Total income" ? t.total : t.series[1]);
    return {
      backgroundColor: "transparent",
      tooltip: { trigger: "item", backgroundColor: t.surface, borderColor: t.axis, textStyle: { color: t.ink, fontSize: 12 }, valueFormatter: (x: unknown) => `${(x as number).toLocaleString("en-IN", { maximumFractionDigits: 2 })} INR crore` },
      series: [
        {
          type: "sankey" as const,
          left: 8,
          right: 140,
          top: 8,
          bottom: 8,
          nodeGap: 6,
          nodeWidth: 10,
          draggable: false,
          label: { color: t.ink2, fontSize: 11 },
          lineStyle: { color: "gradient", opacity: 0.35, curveness: 0.5 },
          data: [...src.map(([n]) => ({ name: n })), { name: "Total income" }, ...costs.map(([n]) => ({ name: n }))].map((d) => ({ ...d, itemStyle: { color: color(d.name), borderWidth: 0 } })),
          links: [...src.map(([n, x]) => ({ source: n, target: "Total income", value: x })), ...costs.map(([n, x]) => ({ source: "Total income", target: n, value: x }))],
        },
      ],
    };
  }, [t, ds, p]);

  return (
    <div className="space-y-4">
      <Select label="Period" value={sel} onChange={setSel} options={all} />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card title="Cash walk" subtitle={`INR crore, ${sel}`} source="Cash Flow rows 21-32">
          <Chart option={cashOpt} height={320} ariaLabel="Waterfall from opening to closing cash" />
        </Card>
        <Card title="Where the money went" subtitle={`Income to costs and profit, INR crore, ${sel}`} source="Profit and Loss">
          <Chart option={sankeyOpt} height={320} ariaLabel="Sankey diagram of income flowing to costs and profit" />
        </Card>
        <Card title="Free cash flow" subtitle="Quarterly, INR crore. FCF = operating cash flow - development and exploration capex." source="DERIVED from Cash Flow rows 21-23, 28">
          <Chart option={fcfOpt} ariaLabel="Bar chart of quarterly free cash flow" />
        </Card>
        <Card title="Debt, cash and net debt" subtitle="Quarter-end, INR crore. Net debt = long-term borrowings - cash." source="Balance Sheet rows 14, 22">
          <Chart option={debtOpt} ariaLabel="Line chart of debt, cash and net debt" />
        </Card>
        <Card title="Working capital days" subtitle="Closing balances. Payables are measured against cash opex (assumption)." source="DERIVED from Balance Sheet and P&L" className="xl:col-span-2">
          <Chart option={wcOpt} height={240} ariaLabel="Line chart of receivable and payable days" />
        </Card>
      </div>
    </div>
  );
}
