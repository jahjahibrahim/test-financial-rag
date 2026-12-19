"use client";
import { useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { AgentEvent } from "@/app/api/chat/route";
import { ChatMessage, ChartSpec, useStore } from "@/lib/store";
import type { Dataset } from "@/lib/types";
import { base, Chart, useTheme, waterfallOption } from "../Chart";
import { Card } from "../ui";

const SUGGESTIONS = [
  "Run the validation checks and give me an FY26 vs FY25 performance summary for the CFO.",
  "Bridge FY25 to FY26 revenue into price, volume and FX, with a chart.",
  "List the one-off items and show reported vs adjusted profit for each quarter, with a reconciliation.",
  "What Brent price does FY26's cost base need to fund capex and the dividend? Show the sensitivity range.",
  "Explain the Q1 FY25 operating cash flow. Anything the CFO should question?",
  "Compute field netback per boe for each quarter and comment on the trend.",
];

function ChatChart({ spec }: { spec: ChartSpec }) {
  const t = useTheme();
  const option = useMemo(() => {
    if (!t) return null;
    if (spec.type === "waterfall") {
      const v = spec.series[0]?.data ?? [];
      return waterfallOption(t, spec.unit, spec.categories, v, new Set([0, v.length - 1]));
    }
    const b = base(t, spec.unit);
    return {
      ...b,
      tooltip: { ...(b.tooltip as object), ...(spec.type === "line" ? { axisPointer: { type: "line", lineStyle: { color: t.axis } } } : {}) },
      xAxis: { ...(b.xAxis as object), data: spec.categories },
      series: spec.series.slice(0, 5).map((s, i) => ({
        name: s.name,
        type: spec.type === "line" ? ("line" as const) : ("bar" as const),
        stack: spec.type === "stacked_bar" ? "s" : undefined,
        data: s.data,
        barMaxWidth: 36,
        symbolSize: 8,
        lineStyle: { width: 2, color: t.series[i] },
        itemStyle: { color: t.series[i], borderColor: t.surface, borderWidth: spec.type === "line" ? 2 : 1, borderRadius: spec.type === "bar" ? [4, 4, 0, 0] : 0 },
      })),
    };
  }, [t, spec]);
  return (
    <div className="my-3 rounded-lg border border-line p-3">
      <div className="text-sm font-semibold">{spec.title}</div>
      <div className="text-xs text-muted">{spec.unit}</div>
      <Chart option={option} height={260} ariaLabel={spec.title} />
      <div className="mt-1 text-[11px] text-muted">Source: {spec.source}</div>
    </div>
  );
}

function ToolLog({ parts }: { parts: Extract<ChatMessage["parts"][number], { kind: "tool" }>[] }) {
  if (!parts.length) return null;
  return (
    <details className="mt-3 rounded-lg border border-line bg-surface-2 p-2 text-xs">
      <summary className="cursor-pointer text-ink-2">Calculation log: {parts.length} tool call{parts.length > 1 ? "s" : ""} (inputs and outputs, for audit)</summary>
      <ol className="mt-2 space-y-2">
        {parts.map((p) => (
          <li key={p.id} className="rounded border border-line bg-surface p-2">
            <div className="font-mono text-[11px] font-semibold">
              {p.name} {p.error && <span className="text-critical">error</span>} {p.output === undefined && <span className="text-muted">running…</span>}
            </div>
            <pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap text-[10px] text-ink-2">{JSON.stringify(p.input, null, 1)}</pre>
            {p.output !== undefined && <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap border-t border-line pt-1 text-[10px] text-muted">{typeof p.output === "string" ? p.output : JSON.stringify(p.output, null, 1).slice(0, 6000)}</pre>}
          </li>
        ))}
      </ol>
    </details>
  );
}

function Message({ m }: { m: ChatMessage }) {
  if (m.role === "user") return <div className="ml-auto max-w-[85%] rounded-xl bg-accent px-3 py-2 text-sm text-white">{(m.parts[0] as { text: string }).text}</div>;
  const tools = m.parts.filter((p): p is Extract<typeof p, { kind: "tool" }> => p.kind === "tool");
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      {m.parts.map((p, i) =>
        p.kind === "text" ? (
          <div key={i} className="prose-fin">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{p.text}</ReactMarkdown>
          </div>
        ) : p.kind === "chart" ? (
          <ChatChart key={i} spec={p.spec} />
        ) : null,
      )}
      {m.parts.length === 0 && !m.error && <p className="animate-pulse text-sm text-muted">Working…</p>}
      {m.error && <p className="mt-2 text-sm text-critical">{m.error}</p>}
      <ToolLog parts={tools} />
      {m.usage && <p className="mt-2 text-[10px] text-muted">Tokens: {m.usage.input.toLocaleString()} in ({m.usage.cacheRead.toLocaleString()} cached) · {m.usage.output.toLocaleString()} out</p>}
    </div>
  );
}

export function Analyst({ ds }: { ds: Dataset }) {
  const { consent, setConsent, chat, setChat } = useStore();
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const patchLast = (fn: (m: ChatMessage) => ChatMessage) => setChat((c) => [...c.slice(0, -1), fn(c[c.length - 1])]);

  async function send(text: string) {
    if (!text.trim() || busy || !consent) return;
    const history = [...chat, { role: "user" as const, parts: [{ kind: "text" as const, text }] }];
    setChat(() => [...history, { role: "assistant", parts: [] }]);
    setInput("");
    setBusy(true);
    abort.current = new AbortController();
    // Prior turns go back as plain text; the server re-runs tools as needed.
    const messages = history.map((m) => ({ role: m.role, content: m.parts.filter((p) => p.kind === "text").map((p) => (p as { text: string }).text).join("\n") || "(analysis with tool calls)" }));
    try {
      const res = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages, dataset: ds, consent }), signal: abort.current.signal });
      if (!res.ok || !res.body) {
        const err = await res.json().catch(() => ({ error: res.statusText }));
        patchLast((m) => ({ ...m, error: err.error ?? "Request failed" }));
        return;
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const e = JSON.parse(line) as AgentEvent;
          patchLast((m) => {
            const parts = [...m.parts];
            const last = parts[parts.length - 1];
            switch (e.type) {
              case "text":
                if (last?.kind === "text") parts[parts.length - 1] = { ...last, text: last.text + e.delta };
                else parts.push({ kind: "text", text: e.delta });
                return { ...m, parts };
              case "tool_call":
                return { ...m, parts: [...parts, { kind: "tool", id: e.id, name: e.name, input: e.input }] };
              case "tool_result":
                return { ...m, parts: parts.map((p) => (p.kind === "tool" && p.id === e.id ? { ...p, output: e.output, error: e.error } : p)) };
              case "chart":
                return { ...m, parts: [...parts, { kind: "chart", id: e.id, spec: e.spec as ChartSpec }] };
              case "error":
                return { ...m, error: e.message };
              case "done":
                return { ...m, usage: e.usage };
              default:
                return m;
            }
          });
        }
        endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) patchLast((m) => ({ ...m, error: err instanceof Error ? err.message : String(err) }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <Card title="AI financial analyst" subtitle="Claude Opus 5.5 with calculation tools. It follows your system instructions: every number comes from a tool, carries a tag and a source, and the calculation log is kept below each answer.">
        <label className="flex items-start gap-2 rounded-lg border border-line bg-surface-2 p-3 text-xs text-ink-2">
          <input type="checkbox" className="mt-0.5" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <span>
            I approve sending this file&apos;s data to the Anthropic API for analysis in this session (system instructions, rule 8). Charts and checks on the other tabs run in your browser and never leave it.
          </span>
        </label>
      </Card>

      {chat.length === 0 && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {SUGGESTIONS.map((s) => (
            <button key={s} disabled={!consent} onClick={() => send(s)} className="rounded-xl border border-line bg-surface p-3 text-left text-sm text-ink-2 hover:border-accent disabled:opacity-50">
              {s}
            </button>
          ))}
        </div>
      )}

      <div className="space-y-3">
        {chat.map((m, i) => (
          <Message key={i} m={m} />
        ))}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className="sticky bottom-3 flex gap-2 rounded-xl border border-line bg-surface p-2 shadow-lg"
      >
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send(input);
            }
          }}
          rows={2}
          placeholder={consent ? "Ask about the statements…" : "Tick the approval box above to enable the analyst"}
          disabled={!consent}
          className="flex-1 resize-none bg-transparent px-2 py-1 text-sm outline-none"
        />
        {busy ? (
          <button type="button" onClick={() => abort.current?.abort()} className="rounded-lg border border-line px-4 text-sm">
            Stop
          </button>
        ) : (
          <button disabled={!consent || !input.trim()} className="rounded-lg bg-accent px-4 text-sm font-medium text-white disabled:opacity-40">
            Send
          </button>
        )}
      </form>
    </div>
  );
}
