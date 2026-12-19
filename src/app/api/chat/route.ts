import Anthropic from "@anthropic-ai/sdk";
import { SYSTEM_PROMPT } from "@/lib/agent/prompt";
import { executeTool, TOOLS } from "@/lib/agent/tools";
import type { Dataset } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 300;

const MODEL = "claude-opus-5-5";
const MAX_TURNS = 24;

interface ChatRequest {
  messages: { role: "user" | "assistant"; content: string }[];
  dataset: Dataset;
  consent: boolean;
}

// Events streamed to the browser as NDJSON, one JSON object per line.
export type AgentEvent =
  | { type: "text"; delta: string }
  | { type: "tool_call"; id: string; name: string; input: unknown }
  | { type: "tool_result"; id: string; output: unknown; error?: boolean }
  | { type: "chart"; id: string; spec: unknown }
  | { type: "status"; message: string }
  | { type: "done"; usage: { input: number; output: number; cacheRead: number } }
  | { type: "error"; message: string };

export async function POST(req: Request) {
  if (!process.env.ANTHROPIC_API_KEY) return Response.json({ error: "ANTHROPIC_API_KEY is not set on the server." }, { status: 500 });

  let body: ChatRequest;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  // Spec rule 8: data leaves the browser only with the user's approval.
  if (!body.consent) return Response.json({ error: "Consent to send data to the Anthropic API is required." }, { status: 403 });
  if (!body.dataset?.sheets || !Array.isArray(body.messages) || body.messages.length === 0)
    return Response.json({ error: "messages and dataset are required" }, { status: 400 });

  const ds = body.dataset;
  const client = new Anthropic();
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: AgentEvent) => controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
      const usage = { input: 0, output: 0, cacheRead: 0 };
      let emittedText = false;
      const messages: Anthropic.Beta.BetaMessageParam[] = body.messages.map((m) => ({ role: m.role, content: m.content }));

      try {
        for (let turn = 0; turn < MAX_TURNS; turn++) {
          const s = client.beta.messages.stream(
            {
              model: MODEL,
              max_tokens: 64000,
              betas: ["server-side-fallback-2026-07-01"],
              fallbacks: "default",
              output_config: { effort: "high" },
              thinking: { type: "adaptive" },
              system: [
                { type: "text", text: SYSTEM_PROMPT },
                // The file name is stable for a session, so the prefix stays cacheable.
                { type: "text", text: `Loaded file: ${ds.fileName} (${ds.company}). Periods: ${ds.periods.map((p) => p.label).join(", ")}.`, cache_control: { type: "ephemeral" } },
              ],
              tools: TOOLS,
              messages,
            },
            { signal: req.signal },
          );
          // Separate text from successive model turns so markdown headings start on a new line.
          let first = true;
          s.on("text", (delta) => {
            send({ type: "text", delta: first && emittedText ? `\n\n${delta}` : delta });
            first = false;
            emittedText = true;
          });
          const msg = await s.finalMessage();
          usage.input += msg.usage.input_tokens;
          usage.output += msg.usage.output_tokens;
          usage.cacheRead += msg.usage.cache_read_input_tokens ?? 0;

          if (msg.stop_reason === "refusal") {
            send({ type: "error", message: "The model declined this request." });
            break;
          }
          if (msg.stop_reason === "pause_turn") {
            messages.push({ role: "assistant", content: msg.content });
            continue;
          }
          const calls = msg.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
          if (msg.stop_reason === "max_tokens") {
            send({ type: "error", message: "Response hit the output limit and was cut off." });
            break;
          }
          if (calls.length === 0) break;

          messages.push({ role: "assistant", content: msg.content });
          const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
          for (const call of calls) {
            send({ type: "tool_call", id: call.id, name: call.name, input: call.input });
            try {
              const output = executeTool(ds, call.name, (call.input ?? {}) as Record<string, unknown>);
              if (call.name === "make_chart") send({ type: "chart", id: call.id, spec: call.input });
              send({ type: "tool_result", id: call.id, output });
              results.push({ type: "tool_result", tool_use_id: call.id, content: JSON.stringify(output) });
            } catch (err) {
              const message = err instanceof Error ? err.message : String(err);
              send({ type: "tool_result", id: call.id, output: message, error: true });
              results.push({ type: "tool_result", tool_use_id: call.id, content: message, is_error: true });
            }
          }
          messages.push({ role: "user", content: results });
          if (turn === MAX_TURNS - 1) send({ type: "error", message: `Stopped after ${MAX_TURNS} tool rounds.` });
        }
        send({ type: "done", usage });
      } catch (err) {
        if (err instanceof Anthropic.AuthenticationError) send({ type: "error", message: "The server's Anthropic API key was rejected." });
        else if (err instanceof Anthropic.RateLimitError) send({ type: "error", message: "Rate limited by the Anthropic API. Try again shortly." });
        else if (err instanceof Anthropic.APIError) send({ type: "error", message: `Anthropic API error ${err.status}: ${err.message}` });
        else if (!(err instanceof Error && err.name === "AbortError")) send({ type: "error", message: err instanceof Error ? err.message : String(err) });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}
