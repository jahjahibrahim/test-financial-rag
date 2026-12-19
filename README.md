# Oil & Gas CFO Analyst (test-financial-rag)

Upload quarterly financial statements for an oil and gas company and get a validated, traceable analysis for the CFO: tie-out checks, unit economics, a price-volume-FX revenue bridge, a scenario lab with sliders, and an AI analyst (Claude Opus 5.5) that never does arithmetic in its head.

The included sample, **ABC Oil and Gas Limited**, is fictional dummy data created to test a financial analysis agent.

## What it does

| Tab | Contents |
|---|---|
| Overview | KPI tiles (revenue, EBITDAX, profit, FCF, net debt, netback, production, government take), product mix, margins, reported vs adjusted profit with selectable one-offs, Brent vs realised |
| Validation | 400+ tie-out checks (balance sheet, P&L to cash flow, cash to balance sheet, retained-earnings roll-forward, segments, subtotals, working-capital movements, FY = sum of quarters, operating data), anomaly scan (robust z-score), one-off detection, data-quality notes |
| Revenue & unit economics | Price / volume / FX revenue bridge (waterfall), field netback per boe (waterfall), government take, unit costs per boe, segment results |
| Cash & balance sheet | Cash walk, income-to-profit Sankey, FCF, debt / cash / net debt, working-capital days |
| Scenario lab | 10 driver sliders and presets, breakeven Brent for four measures, tornado sensitivity, seeded 5,000-run Monte Carlo, calibration against the base year, assumptions list. Every output is tagged ESTIMATE |
| AI analyst | Chat with Claude Opus 5.5 using 9 deterministic tools. Answers follow the CFO output format, tag every figure REPORTED / DERIVED / ADJUSTED / ESTIMATE, cite cells, and keep a calculation log |
| Source data | Every reported value with its cell reference |

**Export audit workbook** writes an .xlsx with Outputs, Calculations (live formulas pointing at source cells), Checks, and the source sheets in their original cell positions. Excel calculates the formulas when the file opens.

Every number on screen is traceable: hover it to see the tag, source cell, formula and inputs.

## How the agent stays accurate

The agent's system prompt is the "Financial Statement Analysis Agent (Oil & Gas)" instruction set (`src/lib/agent/prompt.ts`). The model gets tools instead of raw numbers:

`get_inventory`, `get_line_items`, `run_validation`, `compute_metrics`, `revenue_bridge`, `scan_anomalies`, `run_scenario`, `calculate` (a safe expression evaluator over cell references) and `make_chart`.

All of them run in TypeScript on the server (`src/lib/agent/tools.ts`), so every figure in an answer comes out of code. Text in the workbook that reads like an instruction to an AI is flagged and never followed.

**Data handling:** parsing, checks, charts and scenarios run in the browser. Data is sent to the Anthropic API only from the AI analyst tab, after the user ticks the approval box for that session.

## Expected workbook layout

- Sheets whose names contain *Operat*, *Profit*, *Balance*, *Cash* and *Segment*.
- In each, a header row starting with `Particulars`, then period columns such as `Q1 FY25` … `FY25`, optionally followed by a `Period` row.
- Line items in column A. Labels are matched by pattern (`src/lib/data.ts`), so small wording differences still map.

## Run locally

Requires Node 18.18 or newer.

```bash
npm install
cp .env.example .env.local   # then put your Anthropic API key in it
npm run dev                  # http://localhost:3000
npm run smoke                # validation, analytics and export smoke tests
```

If you use nvm-windows and normally run an older Node (for example for Power BI `pbiviz`), switch only for this project with `nvm use 18.20.8` (or later) and switch back afterwards.

## Deploy to Vercel

1. Import the GitHub repo in Vercel (framework: Next.js, no build settings to change).
2. Add the environment variable `ANTHROPIC_API_KEY`.
3. Deploy. The chat route streams for up to 300 seconds (`maxDuration`).

## Stack

Next.js 15 (App Router) · TypeScript · Tailwind CSS 4 · Apache ECharts · SheetJS · Zustand · Anthropic TypeScript SDK (Claude Opus 5.5, adaptive thinking, server-side refusal fallback, prompt caching).

## Known limits

- The scenario model is annual, ignores working capital, and holds royalty and cess rates, fixed costs, finance costs and the tax rate at base-year levels.
- Net debt uses long-term borrowings less cash; no leases or current maturities are reported in the sample.
- The sample's cover note says production is net of royalty, but royalty is also expensed. The app flags this for the CFO rather than adjusting for it.
- The chat sends prior turns as plain text, so each question re-runs the tools it needs.
