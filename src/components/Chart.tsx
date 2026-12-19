"use client";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import type { EChartsOption } from "echarts";

const ReactECharts = dynamic(() => import("echarts-for-react"), { ssr: false, loading: () => <div className="h-full animate-pulse rounded bg-surface-2" /> });

export interface Theme {
  ink: string;
  ink2: string;
  muted: string;
  grid: string;
  axis: string;
  surface: string;
  series: string[];
  up: string;
  down: string;
  total: string;
}

const read = (): Theme => {
  const cs = getComputedStyle(document.documentElement);
  const v = (n: string) => cs.getPropertyValue(n).trim();
  return {
    ink: v("--ink"),
    ink2: v("--ink-2"),
    muted: v("--muted"),
    grid: v("--grid"),
    axis: v("--axis"),
    surface: v("--surface"),
    series: [v("--s1"), v("--s2"), v("--s3"), v("--s4"), v("--s5")],
    up: v("--up"),
    down: v("--down"),
    total: v("--total"),
  };
};

/** Reads the CSS tokens and re-reads them when the OS or app theme changes. */
export function useTheme(): Theme | null {
  const [t, setT] = useState<Theme | null>(null);
  useEffect(() => {
    const update = () => setT(read());
    update();
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", update);
    const mo = new MutationObserver(update);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => {
      mq.removeEventListener("change", update);
      mo.disconnect();
    };
  }, []);
  return t;
}

/** Shared axis/tooltip chrome so every chart reads as one system. */
export function base(t: Theme, unit: string): EChartsOption {
  return {
    backgroundColor: "transparent",
    textStyle: { color: t.ink2, fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif" },
    grid: { left: 8, right: 16, top: 36, bottom: 8, containLabel: true },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow", shadowStyle: { color: t.grid, opacity: 0.4 } },
      backgroundColor: t.surface,
      borderColor: t.axis,
      textStyle: { color: t.ink, fontSize: 12 },
      valueFormatter: (v) => (typeof v === "number" ? `${v.toLocaleString("en-IN", { maximumFractionDigits: 2 })} ${unit}` : String(v)),
    },
    legend: { top: 0, left: 0, icon: "roundRect", itemWidth: 10, itemHeight: 10, textStyle: { color: t.ink2, fontSize: 12 } },
    xAxis: { type: "category", axisLine: { lineStyle: { color: t.axis } }, axisTick: { show: false }, axisLabel: { color: t.muted, fontSize: 11 } },
    yAxis: {
      type: "value",
      name: unit,
      nameTextStyle: { color: t.muted, fontSize: 11, align: "left" },
      splitLine: { lineStyle: { color: t.grid } },
      axisLabel: { color: t.muted, fontSize: 11, formatter: (v: number) => v.toLocaleString("en-IN") },
    },
  };
}

// Options are built as plain objects across the app; ECharts validates them at runtime.
export function Chart({ option, height = 280, ariaLabel }: { option: object | null; height?: number; ariaLabel: string }) {
  if (!option) return <div style={{ height }} />;
  return (
    <div role="img" aria-label={ariaLabel} style={{ height }}>
      <ReactECharts option={option} notMerge style={{ height: "100%", width: "100%" }} opts={{ renderer: "svg" }} />
    </div>
  );
}

/** Waterfall built from stacked bars: invisible base + visible delta. */
export function waterfallOption(t: Theme, unit: string, categories: string[], values: number[], totals: Set<number>): EChartsOption {
  const baseData: number[] = [];
  const up: (number | string)[] = [];
  const down: (number | string)[] = [];
  const tot: (number | string)[] = [];
  let run = 0;
  values.forEach((v, i) => {
    if (totals.has(i)) {
      baseData.push(0);
      tot.push(v);
      up.push("-");
      down.push("-");
      run = v;
    } else {
      const next = run + v;
      baseData.push(Math.min(run, next));
      up.push(v >= 0 ? v : "-");
      down.push(v < 0 ? -v : "-");
      tot.push("-");
      run = next;
    }
  });
  const b = base(t, unit);
  return {
    ...b,
    legend: { ...(b.legend as object), data: ["Increase", "Decrease", "Total"] },
    tooltip: {
      ...(b.tooltip as object),
      formatter: (ps: unknown) => {
        const arr = ps as { dataIndex: number }[];
        const i = arr[0].dataIndex;
        const v = values[i];
        return `<b>${categories[i]}</b><br/>${totals.has(i) ? "" : v >= 0 ? "+" : ""}${v.toLocaleString("en-IN", { maximumFractionDigits: 2 })} ${unit}`;
      },
    },
    xAxis: { ...(b.xAxis as object), data: categories, axisLabel: { color: t.muted, fontSize: 11, interval: 0, rotate: categories.length > 6 ? 30 : 0 } },
    series: [
      { type: "bar", stack: "w", data: baseData, itemStyle: { color: "transparent" }, emphasis: { disabled: true }, tooltip: { show: false } },
      { name: "Increase", type: "bar", stack: "w", data: up, itemStyle: { color: t.up, borderRadius: [4, 4, 0, 0] }, barMaxWidth: 36 },
      { name: "Decrease", type: "bar", stack: "w", data: down, itemStyle: { color: t.down, borderRadius: [4, 4, 0, 0] }, barMaxWidth: 36 },
      { name: "Total", type: "bar", stack: "w", data: tot, itemStyle: { color: t.total, borderRadius: [4, 4, 0, 0] }, barMaxWidth: 36 },
    ],
  };
}
