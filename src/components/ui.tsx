"use client";
import type { ReactNode } from "react";
import { fmt, pct } from "@/lib/data";
import type { Fig, Tag } from "@/lib/types";

export function Card({ title, subtitle, source, right, children, className = "" }: { title?: string; subtitle?: string; source?: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-line bg-surface p-4 ${className}`}>
      {(title || right) && (
        <header className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            {title && <h3 className="text-sm font-semibold text-ink">{title}</h3>}
            {subtitle && <p className="mt-0.5 text-xs text-ink-2">{subtitle}</p>}
          </div>
          {right}
        </header>
      )}
      {children}
      {source && <p className="mt-2 text-[11px] text-muted">Source: {source}</p>}
    </section>
  );
}

const TAG_STYLE: Record<Tag, string> = {
  REPORTED: "border-line text-ink-2",
  DERIVED: "border-[var(--s1)] text-[var(--s1)]",
  ADJUSTED: "border-[var(--s5)] text-[var(--s5)]",
  ESTIMATE: "border-[var(--s2)] text-[var(--s2)]",
};

export function TagBadge({ tag }: { tag: Tag }) {
  return <span className={`inline-block rounded border px-1 py-px font-mono text-[9px] leading-tight tracking-wide ${TAG_STYLE[tag]}`}>{tag}</span>;
}

export function formatFig(f: Fig, dp?: number) {
  if (f.value === null) return "n/a";
  if (f.unit === "%") return pct(f.value, dp ?? 1);
  if (f.unit === "x") return `${f.value.toFixed(dp ?? 2)}x`;
  if (f.unit.startsWith("USD/")) return fmt(f.value, dp ?? 2);
  return fmt(f.value, dp ?? 0);
}

/** A number that explains itself on hover: tag, source cell, formula, inputs. */
export function FigValue({ fig, dp, className = "" }: { fig: Fig; dp?: number; className?: string }) {
  return (
    <span className={`group relative inline-flex cursor-help items-baseline gap-1 tabular ${className}`} tabIndex={0}>
      <span className="underline decoration-dotted decoration-muted underline-offset-4">{formatFig(fig, dp)}</span>
      <span className="pointer-events-none invisible absolute left-0 top-full z-30 mt-1 w-80 max-w-[85vw] rounded-lg border border-line bg-surface p-3 text-left text-xs font-normal text-ink opacity-0 shadow-xl transition group-hover:visible group-hover:opacity-100 group-focus:visible group-focus:opacity-100">
        <span className="mb-1 flex items-center gap-2">
          <TagBadge tag={fig.tag} />
          <span className="text-muted">{fig.unit}</span>
        </span>
        {fig.source && <span className="block font-mono text-[11px]">{fig.source}</span>}
        {fig.formula && <span className="mt-1 block text-ink-2">{fig.formula}</span>}
        {fig.inputs && (
          <span className="mt-1 block space-y-0.5">
            {fig.inputs.map((i, k) => (
              <span key={k} className="flex justify-between gap-2 text-[11px]">
                <span className="truncate text-ink-2">{i.name}</span>
                <span className="shrink-0 font-mono">{fmt(i.value, Math.abs(i.value) < 10 ? 4 : 2)}</span>
              </span>
            ))}
          </span>
        )}
        {fig.note && fig.tag !== "REPORTED" && <span className="mt-1 block text-muted">{fig.note}</span>}
      </span>
    </span>
  );
}

export function Kpi({ label, fig, delta, deltaLabel, invert = false, sub }: { label: string; fig: Fig; delta?: Fig; deltaLabel?: string; invert?: boolean; sub?: ReactNode }) {
  const d = delta?.value;
  const good = d === null || d === undefined ? null : invert ? d < 0 : d > 0;
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-ink-2">{label}</span>
        <TagBadge tag={fig.tag} />
      </div>
      <div className="mt-2 text-2xl font-semibold text-ink">
        <FigValue fig={fig} />
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted">
        <span>{fig.unit}</span>
        {delta && d !== null && d !== undefined && (
          <span className={good ? "text-good" : "text-critical"}>
            {d > 0 ? "▲" : "▼"} <FigValue fig={delta} /> {deltaLabel}
          </span>
        )}
      </div>
      {sub && <div className="mt-2 text-xs text-ink-2">{sub}</div>}
    </div>
  );
}

export function Select({ value, onChange, options, label }: { value: string; onChange: (v: string) => void; options: string[]; label: string }) {
  return (
    <label className="flex items-center gap-2 text-xs text-ink-2">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)} className="rounded-md border border-line bg-surface px-2 py-1 text-xs text-ink">
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </label>
  );
}

export function StatusPill({ status }: { status: "PASS" | "FAIL" | "N/A" }) {
  const s = { PASS: "bg-[var(--good)] text-white", FAIL: "bg-[var(--critical)] text-white", "N/A": "bg-surface-2 text-ink-2" }[status];
  const icon = { PASS: "✓", FAIL: "✕", "N/A": "–" }[status];
  return <span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${s}`}>{icon} {status}</span>;
}

export function SeverityIcon({ severity }: { severity: "info" | "warning" | "critical" }) {
  const c = { info: "var(--s1)", warning: "var(--warning)", critical: "var(--critical)" }[severity];
  const label = { info: "Info", warning: "Warning", critical: "Critical" }[severity];
  return (
    <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold uppercase tracking-wide" style={{ color: c }}>
      <span aria-hidden>{severity === "info" ? "ⓘ" : "▲"}</span>
      {label}
    </span>
  );
}
