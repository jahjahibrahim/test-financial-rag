"use client";
import { useState } from "react";
import { fmt } from "@/lib/data";
import type { Dataset } from "@/lib/types";
import { Card } from "../ui";

export function DataView({ ds }: { ds: Dataset }) {
  const names = Object.keys(ds.sheets);
  const [sheet, setSheet] = useState(names[0]);
  const s = ds.sheets[sheet];
  return (
    <div className="space-y-4">
      <Card title="Cover notes" subtitle={ds.fileName}>
        <ul className="space-y-0.5 text-xs text-ink-2">
          {ds.notes.map((n, i) => <li key={i}>{n}</li>)}
        </ul>
      </Card>
      <Card
        title={s.title}
        subtitle={`${s.units} · REPORTED values with cell references`}
        right={
          <div className="flex flex-wrap gap-1">
            {names.map((n) => (
              <button key={n} onClick={() => setSheet(n)} className={`rounded-md border px-2 py-1 text-xs ${n === sheet ? "border-accent text-accent" : "border-line text-ink-2"}`}>
                {n}
              </button>
            ))}
          </div>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-xs tabular">
            <thead className="text-ink-2">
              <tr>
                <th className="py-1.5 pr-2 text-left font-medium">Row</th>
                <th className="pr-4 text-left font-medium">Particulars</th>
                {ds.periods.map((p) => (
                  <th key={p.label} className={`px-2 text-right font-medium ${p.kind === "FY" ? "bg-surface-2" : ""}`}>{p.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {s.items.map((it) => (
                <tr key={it.row} className={`border-t border-line ${/^total|^profit|^net cash|^revenue from/i.test(it.label) ? "font-semibold" : ""}`}>
                  <td className="py-1 pr-2 font-mono text-[10px] text-muted">{it.row}</td>
                  <td className="whitespace-nowrap pr-4">{it.label}</td>
                  {it.values.map((v, k) => (
                    <td key={k} title={`${sheet}!${it.cells[k]}`} className={`px-2 text-right ${ds.periods[k].kind === "FY" ? "bg-surface-2" : ""} ${v !== null && v < 0 ? "text-critical" : ""}`}>
                      {fmt(v, 2)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
