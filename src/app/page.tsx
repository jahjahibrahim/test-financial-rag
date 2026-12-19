"use client";
import { useEffect, useRef, useState } from "react";
import { downloadAuditWorkbook } from "@/lib/export";
import { parseWorkbook } from "@/lib/parser";
import { useStore } from "@/lib/store";
import { runValidation, summarize } from "@/lib/validate";
import { Analyst } from "@/components/tabs/Analyst";
import { CashBalance } from "@/components/tabs/CashBalance";
import { DataView } from "@/components/tabs/DataView";
import { Economics } from "@/components/tabs/Economics";
import { Overview } from "@/components/tabs/Overview";
import { ScenarioLab } from "@/components/tabs/ScenarioLab";
import { Validation } from "@/components/tabs/Validation";

const SAMPLE = "/sample/ABC_Oil_and_Gas_Financial_Statements_FY25_FY26.xlsx";

const TABS = [
  ["overview", "Overview"],
  ["validation", "Validation"],
  ["economics", "Revenue & unit economics"],
  ["cash", "Cash & balance sheet"],
  ["scenario", "Scenario lab"],
  ["analyst", "AI analyst"],
  ["data", "Source data"],
] as const;
type TabId = (typeof TABS)[number][0];

function ThemeToggle() {
  const [theme, setTheme] = useState<"system" | "light" | "dark">("system");
  useEffect(() => {
    try {
      const saved = localStorage.getItem("theme") as typeof theme | null;
      if (saved) setTheme(saved);
    } catch {}
  }, []);
  useEffect(() => {
    const el = document.documentElement;
    if (theme === "system") el.removeAttribute("data-theme");
    else el.setAttribute("data-theme", theme);
    try {
      localStorage.setItem("theme", theme);
    } catch {}
  }, [theme]);
  return (
    <select aria-label="Theme" value={theme} onChange={(e) => setTheme(e.target.value as typeof theme)} className="rounded-md border border-line bg-surface px-2 py-1.5 text-xs">
      <option value="system">System theme</option>
      <option value="light">Light</option>
      <option value="dark">Dark</option>
    </select>
  );
}

export default function Home() {
  const { ds, setDs } = useStore();
  const [tab, setTab] = useState<TabId>("overview");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function load(buf: ArrayBuffer, name: string) {
    setError(null);
    try {
      const parsed = parseWorkbook(buf, name);
      setDs(parsed);
      // Spec step 3: if anything fails, open on the validation tab.
      setTab(summarize(runValidation(parsed)).fail > 0 || parsed.flags.some((f) => f.severity === "critical") ? "validation" : "overview");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function loadSample() {
    setLoading(true);
    try {
      const res = await fetch(SAMPLE);
      await load(await res.arrayBuffer(), SAMPLE.split("/").pop()!);
    } finally {
      setLoading(false);
    }
  }

  const checks = ds ? summarize(runValidation(ds)) : null;

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-line bg-page/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <h1 className="text-base font-semibold">Oil &amp; Gas CFO Analyst</h1>
            <p className="truncate text-xs text-ink-2">{ds ? `${ds.company} · ${ds.fileName}` : "Upload quarterly financial statements to begin"}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {checks && (
              <button onClick={() => setTab("validation")} className={`rounded-md border px-2 py-1.5 text-xs ${checks.fail ? "border-[var(--critical)] text-critical" : "border-line text-good"}`}>
                {checks.fail ? `✕ ${checks.fail} checks failed` : `✓ ${checks.pass} checks pass`}
              </button>
            )}
            <input ref={fileRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) await load(await f.arrayBuffer(), f.name); e.target.value = ""; }} />
            <button onClick={() => fileRef.current?.click()} className="rounded-md border border-line bg-surface px-3 py-1.5 text-xs">Upload .xlsx</button>
            {ds && <button onClick={() => downloadAuditWorkbook(ds)} className="rounded-md border border-line bg-surface px-3 py-1.5 text-xs">Export audit workbook</button>}
            <ThemeToggle />
          </div>
        </div>
        {ds && (
          <nav className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4">
            {TABS.map(([id, label]) => (
              <button key={id} onClick={() => setTab(id)} className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm ${tab === id ? "border-accent font-medium text-ink" : "border-transparent text-ink-2 hover:text-ink"}`}>
                {label}
              </button>
            ))}
          </nav>
        )}
      </header>

      <main className="mx-auto max-w-7xl px-4 py-5">
        {error && <div className="mb-4 rounded-lg border border-[var(--critical)] bg-surface p-3 text-sm text-critical">{error}</div>}
        {!ds ? (
          <div className="mx-auto mt-16 max-w-xl text-center">
            <h2 className="text-2xl font-semibold">Financial statement analysis for the CFO</h2>
            <p className="mt-3 text-sm text-ink-2">
              Upload a workbook with Operating Data, Profit and Loss, Balance Sheet, Cash Flow and Segment sheets (header row starting with &quot;Particulars&quot;, periods like &quot;Q1 FY25&quot; and &quot;FY25&quot;). The file is parsed in your browser and validated before anything else.
            </p>
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={async (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) await load(await f.arrayBuffer(), f.name); }}
              onClick={() => fileRef.current?.click()}
              className="mt-6 cursor-pointer rounded-xl border-2 border-dashed border-line bg-surface p-10 text-sm text-ink-2 hover:border-accent"
            >
              Drop an .xlsx file here, or click to choose
            </div>
            <button onClick={loadSample} disabled={loading} className="mt-4 text-sm text-accent underline underline-offset-4">
              {loading ? "Loading…" : "Or load the ABC Oil and Gas sample (fictional data)"}
            </button>
          </div>
        ) : (
          <>
            {tab === "overview" && <Overview ds={ds} />}
            {tab === "validation" && <Validation ds={ds} />}
            {tab === "economics" && <Economics ds={ds} />}
            {tab === "cash" && <CashBalance ds={ds} />}
            {tab === "scenario" && <ScenarioLab ds={ds} />}
            {tab === "analyst" && <Analyst ds={ds} />}
            {tab === "data" && <DataView ds={ds} />}
          </>
        )}
      </main>
    </div>
  );
}
