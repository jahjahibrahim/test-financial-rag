import { has, ItemKey, prevIndex, quartersOf, rep, val } from "./data";
import type { Dataset } from "./types";

// Spec Step 3. Differences up to this many INR crore are treated as rounding.
export const TOLERANCE_CRORE = 0.05;
export const TOLERANCE_RATE = 0.011; // operating rates are shown to 2 dp

export type Status = "PASS" | "FAIL" | "N/A";

export interface CheckResult {
  id: string;
  group: string;
  name: string;
  period: string;
  status: Status;
  lhs: number | null;
  rhs: number | null;
  diff: number | null;
  formula: string;
  sources: string[];
  note?: string;
}

const src = (ds: Dataset, keys: ItemKey[], p: number) =>
  keys.map((k) => rep(ds, k, p).source).filter((s): s is string => !!s);

export function runValidation(ds: Dataset): CheckResult[] {
  const out: CheckResult[] = [];
  const P = ds.periods;

  const push = (
    id: string,
    group: string,
    name: string,
    p: number,
    lhs: number | null,
    rhs: number | null,
    formula: string,
    keys: ItemKey[],
    tol = TOLERANCE_CRORE,
    note?: string,
  ) => {
    const missing = lhs === null || rhs === null;
    const diff = missing ? null : lhs - rhs;
    out.push({
      id: `${id}:${P[p].label}`,
      group,
      name,
      period: P[p].label,
      status: missing ? "N/A" : Math.abs(diff!) <= tol ? "PASS" : "FAIL",
      lhs,
      rhs,
      diff,
      formula,
      sources: src(ds, keys, p),
      note: missing ? note ?? "Inputs not available in the provided data" : note,
    });
  };

  const sum = (keys: ItemKey[], p: number) => keys.reduce((s, k) => s + val(ds, k, p), 0);
  const need = (keys: ItemKey[]) => keys.every((k) => has(ds, k));

  P.forEach((period, p) => {
    // 1. Balance sheet balances
    if (need(["totalAssets", "totalEL"]))
      push("bs-balance", "Balance sheet", "Total assets = total equity and liabilities", p, val(ds, "totalAssets", p), val(ds, "totalEL", p), "TOTAL ASSETS - TOTAL EQUITY AND LIABILITIES", ["totalAssets", "totalEL"]);

    // 2. Profit in P&L = profit at top of cash flow (this cash flow starts from PBT)
    if (need(["pbt", "cfPbt"]))
      push("pl-cf-pbt", "Cross-statement", "Profit before tax: P&L = cash flow", p, val(ds, "pbt", p), val(ds, "cfPbt", p), "P&L PBT - Cash flow PBT", ["pbt", "cfPbt"], TOLERANCE_CRORE, "Cash flow starts from profit before tax, so PBT is compared rather than net profit");

    // 3. Closing cash = balance sheet cash
    if (need(["closeCash", "cash"]))
      push("cash-tie", "Cross-statement", "Closing cash (cash flow) = cash (balance sheet)", p, val(ds, "closeCash", p), val(ds, "cash", p), "CF closing cash - BS cash", ["closeCash", "cash"]);

    // 4. Opening cash = prior closing cash
    if (need(["openCash", "closeCash"])) {
      const prior = period.kind === "Q" ? prevIndex(ds, p) : prevIndex(ds, p);
      push("cash-open", "Cross-statement", "Opening cash = prior period closing cash", p, val(ds, "openCash", p), prior >= 0 ? val(ds, "closeCash", prior) : null, "Opening cash - prior closing cash", ["openCash"], TOLERANCE_CRORE, prior < 0 ? "No prior period in the file" : undefined);
    }

    // 5. Retained earnings roll-forward: opening + profit - dividends = closing
    if (need(["otherEquity", "pat", "dividends"])) {
      const prior = prevIndex(ds, p);
      const expected = prior >= 0 ? val(ds, "otherEquity", prior) + val(ds, "pat", p) + val(ds, "dividends", p) : null;
      push("re-roll", "Equity", "Other equity roll-forward: opening + profit - dividends = closing", p, val(ds, "otherEquity", p), expected, "Closing other equity - (opening + PAT - dividends paid)", ["otherEquity", "pat", "dividends"], TOLERANCE_CRORE, prior < 0 ? "Opening balance for this period is not in the file" : undefined);
    }

    // 6. Segments reconcile to consolidated
    if (need(["segRev", "revenue"]))
      push("seg-rev", "Segments", "Total segment revenue = revenue from operations", p, val(ds, "segRev", p), val(ds, "revenue", p), "Segment revenue - P&L revenue", ["segRev", "revenue"]);
    if (need(["segPbt", "pbt"]))
      push("seg-pbt", "Segments", "Segment reconciliation PBT = P&L PBT", p, val(ds, "segPbt", p), val(ds, "pbt", p), "Segment PBT - P&L PBT", ["segPbt", "pbt"]);
    if (need(["segRes", "segResOil", "segResGas"]))
      push("seg-res", "Segments", "Total segment result = crude + gas", p, val(ds, "segRes", p), sum(["segResOil", "segResGas"], p), "Total - sum of segments", ["segRes", "segResOil", "segResGas"]);
    if (need(["segPbt", "segRes", "segCorp", "segFin", "segOI"]))
      push("seg-recon", "Segments", "Segment result - corporate - finance + other income = PBT", p, val(ds, "segPbt", p), sum(["segRes", "segCorp", "segFin", "segOI"], p), "PBT - reconciling items", ["segPbt", "segRes", "segCorp", "segFin", "segOI"]);

    // 7. Subtotals equal the sum of their parts
    const subs: [string, ItemKey, ItemKey[], string][] = [
      ["Revenue from operations", "revenue", ["revOil", "revGas", "revOther"], "P&L"],
      ["Total income", "totalIncome", ["revenue", "otherIncome"], "P&L"],
      ["Total expenses", "totalExp", ["royalty", "cess", "windfall", "opex", "transport", "employee", "otherExp", "explWO", "dda", "impairment", "finance"], "P&L"],
      ["Total tax expense", "tax", ["currentTax", "deferredTax"], "P&L"],
      ["Total non-current assets", "totalNCA", ["ogProps", "eAndE", "otherNCA"], "Balance sheet"],
      ["Total current assets", "totalCA", ["inventories", "receivables", "cash", "otherCA"], "Balance sheet"],
      ["Total assets", "totalAssets", ["totalNCA", "totalCA"], "Balance sheet"],
      ["Total equity", "equity", ["shareCap", "otherEquity"], "Balance sheet"],
      ["Total non-current liabilities", "totalNCL", ["ltDebt", "decom", "dtl"], "Balance sheet"],
      ["Total current liabilities", "totalCL", ["payables", "otherCL", "taxLiab"], "Balance sheet"],
      ["Total equity and liabilities", "totalEL", ["equity", "totalNCL", "totalCL"], "Balance sheet"],
      ["Operating profit before WC changes", "opBeforeWC", ["cfPbt", "cfDda", "cfImp", "cfExpl", "cfFin", "cfOI"], "Cash flow"],
      ["Cash generated from operations", "cashGen", ["opBeforeWC", "dRec", "dInv", "dOCA", "dPay", "dOCL"], "Cash flow"],
      ["Net cash from operating activities", "cfo", ["cashGen", "taxPaid"], "Cash flow"],
      ["Net cash used in investing", "cfi", ["capexDev", "capexExpl", "oiReceived"], "Cash flow"],
      ["Net cash used in financing", "cff", ["debtRepay", "interestPaid", "dividends"], "Cash flow"],
      ["Net change in cash", "netCash", ["cfo", "cfi", "cff"], "Cash flow"],
      ["Closing cash", "closeCash", ["openCash", "netCash"], "Cash flow"],
    ];
    for (const [name, total, parts, group] of subs) {
      if (!need([total, ...parts])) continue;
      push(`sub-${total}`, `Subtotals - ${group}`, `${name} = sum of components`, p, val(ds, total, p), sum(parts, p), `${name} - (${parts.length} components)`, [total, ...parts]);
    }
    if (need(["pbt", "totalIncome", "totalExp"]))
      push("sub-pbt", "Subtotals - P&L", "PBT = total income - total expenses", p, val(ds, "pbt", p), val(ds, "totalIncome", p) - val(ds, "totalExp", p), "PBT - (total income - total expenses)", ["pbt", "totalIncome", "totalExp"]);
    if (need(["pat", "pbt", "tax"]))
      push("sub-pat", "Subtotals - P&L", "Profit = PBT - tax", p, val(ds, "pat", p), val(ds, "pbt", p) - val(ds, "tax", p), "PAT - (PBT - tax)", ["pat", "pbt", "tax"]);

    // 8. Working-capital lines in the cash flow agree with balance sheet movements
    const wc: [string, ItemKey, ItemKey, 1 | -1][] = [
      ["Trade receivables", "receivables", "dRec", -1],
      ["Inventories", "inventories", "dInv", -1],
      ["Other current assets", "otherCA", "dOCA", -1],
      ["Trade payables", "payables", "dPay", 1],
      ["Other current liabilities", "otherCL", "dOCL", 1],
    ];
    for (const [name, bs, cf, sign] of wc) {
      if (!need([bs, cf])) continue;
      const prior = prevIndex(ds, p);
      const movement = prior >= 0 ? sign * (val(ds, bs, p) - val(ds, bs, prior)) : null;
      push(`wc-${bs}`, "Cross-statement", `${name}: cash flow movement = balance sheet movement`, p, val(ds, cf, p), movement, "CF line - sign x (closing - opening BS)", [cf, bs], TOLERANCE_CRORE, prior < 0 ? "Opening balance sheet for this period is not in the file" : undefined);
    }

    // 9. Full year = sum of quarters (flows) or Q4 (balances)
    if (period.kind === "FY") {
      const qs = quartersOf(ds, period.fy);
      if (qs.length === 4) {
        const flows: ItemKey[] = ["revenue", "pbt", "pat", "royalty", "cess", "dda", "cfo", "capexDev", "dividends", "segRev"];
        for (const k of flows)
          if (has(ds, k)) push(`fy-sum-${k}`, "Period consistency", `FY ${rep(ds, k, p).note} = sum of quarters`, p, val(ds, k, p), qs.reduce((s, q) => s + val(ds, k, q), 0), "FY - (Q1+Q2+Q3+Q4)", [k]);
        const stocks: ItemKey[] = ["totalAssets", "cash", "ltDebt", "equity"];
        for (const k of stocks)
          if (has(ds, k)) push(`fy-q4-${k}`, "Period consistency", `FY ${rep(ds, k, p).note} = Q4 closing balance`, p, val(ds, k, p), val(ds, k, qs[3]), "FY - Q4", [k]);
        if (need(["mmboe"]))
          push("fy-mmboe", "Period consistency", "FY production (million boe) = sum of quarters", p, val(ds, "mmboe", p), qs.reduce((s, q) => s + val(ds, "mmboe", q), 0), "FY - sum of quarters", ["mmboe"], 0.05);
      }
    }

    // 10. Operating data internal consistency (6 mcf = 1 boe, stated on the Cover)
    if (need(["kboepd", "oilKbpd", "gasMmscfd"]))
      push("boe-conv", "Operating data", "Total kboepd = oil + gas / 6", p, val(ds, "kboepd", p), val(ds, "oilKbpd", p) + val(ds, "gasMmscfd", p) / 6, "kboepd - (kbpd + mmscfd/6)", ["kboepd", "oilKbpd", "gasMmscfd"], TOLERANCE_RATE);
    if (need(["mmboe", "kboepd", "days"]))
      push("boe-days", "Operating data", "Million boe = kboepd x days / 1000", p, val(ds, "mmboe", p), (val(ds, "kboepd", p) * val(ds, "days", p)) / 1000, "mmboe - kboepd x days / 1000", ["mmboe", "kboepd", "days"], 0.02);
    if (need(["brent", "realisedOil", "discount"]))
      push("disc", "Operating data", "Realised price = Brent - discount", p, val(ds, "realisedOil", p), val(ds, "brent", p) - val(ds, "discount", p), "Realised - (Brent - discount)", ["realisedOil", "brent", "discount"], TOLERANCE_RATE);
    if (period.kind === "Q" && need(["revOil", "oilKbpd", "days", "realisedOil", "fx"]))
      push("oil-rev", "Operating data", "Crude revenue = kbpd x days x realised price x USD/INR", p, val(ds, "revOil", p), (val(ds, "oilKbpd", p) * 1000 * val(ds, "days", p) * val(ds, "realisedOil", p) * val(ds, "fx", p)) / 1e7, "Reported - rebuilt crude revenue (INR crore)", ["revOil", "oilKbpd", "days", "realisedOil", "fx"], 1, "Tolerance 1 INR crore: inputs are rounded averages");
  });

  return out;
}

export function summarize(results: CheckResult[]) {
  return {
    pass: results.filter((r) => r.status === "PASS").length,
    fail: results.filter((r) => r.status === "FAIL").length,
    na: results.filter((r) => r.status === "N/A").length,
  };
}
