import type { Dataset, Fig, LineItem } from "./types";

// Canonical line items, matched by sheet-name and label patterns so that
// workbooks with slightly different wording still map onto the same model.
type Spec = { sheet: RegExp; label: RegExp; unit: string };

export const ITEMS = {
  // Operating data
  brent: { sheet: /operat/i, label: /^brent/i, unit: "USD/bbl" },
  realisedOil: { sheet: /operat/i, label: /realis(e|z)d crude price/i, unit: "USD/bbl" },
  discount: { sheet: /operat/i, label: /discount to brent/i, unit: "USD/bbl" },
  gasPrice: { sheet: /operat/i, label: /gas price/i, unit: "USD/mmbtu" },
  fx: { sheet: /operat/i, label: /usd\/inr/i, unit: "INR per USD" },
  days: { sheet: /operat/i, label: /days in/i, unit: "days" },
  oilKbpd: { sheet: /operat/i, label: /crude oil production/i, unit: "kbpd" },
  gasMmscfd: { sheet: /operat/i, label: /natural gas production/i, unit: "mmscfd" },
  kboepd: { sheet: /operat/i, label: /total production \(kboepd/i, unit: "kboepd" },
  mmboe: { sheet: /operat/i, label: /total production \(million boe/i, unit: "million boe" },
  opexBoe: { sheet: /operat/i, label: /production opex/i, unit: "USD/boe" },
  ddaBoe: { sheet: /operat/i, label: /dd&a \(usd/i, unit: "USD/boe" },
  // P&L
  revOil: { sheet: /profit/i, label: /revenue from crude/i, unit: "INR crore" },
  revGas: { sheet: /profit/i, label: /revenue from natural gas/i, unit: "INR crore" },
  revOther: { sheet: /profit/i, label: /other operating revenue/i, unit: "INR crore" },
  revenue: { sheet: /profit/i, label: /^revenue from operations/i, unit: "INR crore" },
  otherIncome: { sheet: /profit/i, label: /^other income/i, unit: "INR crore" },
  totalIncome: { sheet: /profit/i, label: /^total income/i, unit: "INR crore" },
  royalty: { sheet: /profit/i, label: /^royalty/i, unit: "INR crore" },
  cess: { sheet: /profit/i, label: /^cess/i, unit: "INR crore" },
  windfall: { sheet: /profit/i, label: /windfall|special additional excise/i, unit: "INR crore" },
  opex: { sheet: /profit/i, label: /production and operating/i, unit: "INR crore" },
  transport: { sheet: /profit/i, label: /transportation/i, unit: "INR crore" },
  employee: { sheet: /profit/i, label: /employee benefit/i, unit: "INR crore" },
  otherExp: { sheet: /profit/i, label: /^other expenses/i, unit: "INR crore" },
  explWO: { sheet: /profit/i, label: /exploration costs written off/i, unit: "INR crore" },
  dda: { sheet: /profit/i, label: /^depreciation, depletion/i, unit: "INR crore" },
  impairment: { sheet: /profit/i, label: /^impairment/i, unit: "INR crore" },
  finance: { sheet: /profit/i, label: /^finance costs/i, unit: "INR crore" },
  totalExp: { sheet: /profit/i, label: /^total expenses/i, unit: "INR crore" },
  pbt: { sheet: /profit/i, label: /^profit before tax/i, unit: "INR crore" },
  currentTax: { sheet: /profit/i, label: /^current tax/i, unit: "INR crore" },
  deferredTax: { sheet: /profit/i, label: /^deferred tax/i, unit: "INR crore" },
  tax: { sheet: /profit/i, label: /^total tax/i, unit: "INR crore" },
  pat: { sheet: /profit/i, label: /^profit for the period/i, unit: "INR crore" },
  eps: { sheet: /profit/i, label: /^earnings per share/i, unit: "INR" },
  // Balance sheet
  ogProps: { sheet: /balance/i, label: /^oil and gas properties/i, unit: "INR crore" },
  eAndE: { sheet: /balance/i, label: /^exploration and evaluation/i, unit: "INR crore" },
  otherNCA: { sheet: /balance/i, label: /^other non-current assets/i, unit: "INR crore" },
  totalNCA: { sheet: /balance/i, label: /^total non-current assets/i, unit: "INR crore" },
  inventories: { sheet: /balance/i, label: /^inventories/i, unit: "INR crore" },
  receivables: { sheet: /balance/i, label: /^trade receivables/i, unit: "INR crore" },
  cash: { sheet: /balance/i, label: /^cash and cash equivalents/i, unit: "INR crore" },
  otherCA: { sheet: /balance/i, label: /^other current assets/i, unit: "INR crore" },
  totalCA: { sheet: /balance/i, label: /^total current assets/i, unit: "INR crore" },
  totalAssets: { sheet: /balance/i, label: /^total assets/i, unit: "INR crore" },
  shareCap: { sheet: /balance/i, label: /^equity share capital/i, unit: "INR crore" },
  otherEquity: { sheet: /balance/i, label: /^other equity/i, unit: "INR crore" },
  equity: { sheet: /balance/i, label: /^total equity$/i, unit: "INR crore" },
  ltDebt: { sheet: /balance/i, label: /^long-term borrowings/i, unit: "INR crore" },
  decom: { sheet: /balance/i, label: /decommissioning/i, unit: "INR crore" },
  dtl: { sheet: /balance/i, label: /^deferred tax liabilities/i, unit: "INR crore" },
  totalNCL: { sheet: /balance/i, label: /^total non-current liabilities/i, unit: "INR crore" },
  payables: { sheet: /balance/i, label: /^trade payables/i, unit: "INR crore" },
  otherCL: { sheet: /balance/i, label: /^other current liabilities/i, unit: "INR crore" },
  taxLiab: { sheet: /balance/i, label: /^current tax liabilities/i, unit: "INR crore" },
  totalCL: { sheet: /balance/i, label: /^total current liabilities/i, unit: "INR crore" },
  totalEL: { sheet: /balance/i, label: /^total equity and liabilities/i, unit: "INR crore" },
  // Cash flow
  cfPbt: { sheet: /cash/i, label: /^profit before tax/i, unit: "INR crore" },
  cfDda: { sheet: /cash/i, label: /^depreciation/i, unit: "INR crore" },
  cfImp: { sheet: /cash/i, label: /^impairment/i, unit: "INR crore" },
  cfExpl: { sheet: /cash/i, label: /^exploration costs/i, unit: "INR crore" },
  cfFin: { sheet: /cash/i, label: /^finance costs/i, unit: "INR crore" },
  cfOI: { sheet: /cash/i, label: /^interest and other income$/i, unit: "INR crore" },
  opBeforeWC: { sheet: /cash/i, label: /^operating profit before working/i, unit: "INR crore" },
  dRec: { sheet: /cash/i, label: /trade receivables/i, unit: "INR crore" },
  dInv: { sheet: /cash/i, label: /inventories/i, unit: "INR crore" },
  dOCA: { sheet: /cash/i, label: /other current assets/i, unit: "INR crore" },
  dPay: { sheet: /cash/i, label: /trade payables/i, unit: "INR crore" },
  dOCL: { sheet: /cash/i, label: /other current liabilities/i, unit: "INR crore" },
  cashGen: { sheet: /cash/i, label: /^cash generated from operations/i, unit: "INR crore" },
  taxPaid: { sheet: /cash/i, label: /^income taxes paid/i, unit: "INR crore" },
  cfo: { sheet: /cash/i, label: /^net cash from operating/i, unit: "INR crore" },
  capexDev: { sheet: /cash/i, label: /capital expenditure - development/i, unit: "INR crore" },
  capexExpl: { sheet: /cash/i, label: /capital expenditure - exploration/i, unit: "INR crore" },
  oiReceived: { sheet: /cash/i, label: /interest and other income received/i, unit: "INR crore" },
  cfi: { sheet: /cash/i, label: /^net cash used in investing/i, unit: "INR crore" },
  debtRepay: { sheet: /cash/i, label: /^repayment of long-term/i, unit: "INR crore" },
  interestPaid: { sheet: /cash/i, label: /^interest paid/i, unit: "INR crore" },
  dividends: { sheet: /cash/i, label: /^dividends paid/i, unit: "INR crore" },
  cff: { sheet: /cash/i, label: /^net cash used in financing/i, unit: "INR crore" },
  netCash: { sheet: /cash/i, label: /^net increase/i, unit: "INR crore" },
  openCash: { sheet: /cash/i, label: /opening$/i, unit: "INR crore" },
  closeCash: { sheet: /cash/i, label: /closing$/i, unit: "INR crore" },
  // Segments
  segRevOil: { sheet: /segment/i, label: /segment revenue - crude/i, unit: "INR crore" },
  segRevGas: { sheet: /segment/i, label: /segment revenue - natural gas/i, unit: "INR crore" },
  segRev: { sheet: /segment/i, label: /^total segment revenue/i, unit: "INR crore" },
  segResOil: { sheet: /segment/i, label: /segment result - crude/i, unit: "INR crore" },
  segResGas: { sheet: /segment/i, label: /segment result - natural gas/i, unit: "INR crore" },
  segRes: { sheet: /segment/i, label: /^total segment result/i, unit: "INR crore" },
  segCorp: { sheet: /segment/i, label: /unallocable/i, unit: "INR crore" },
  segFin: { sheet: /segment/i, label: /less: finance/i, unit: "INR crore" },
  segOI: { sheet: /segment/i, label: /add: other income/i, unit: "INR crore" },
  segPbt: { sheet: /segment/i, label: /^profit before tax/i, unit: "INR crore" },
} satisfies Record<string, Spec>;

export type ItemKey = keyof typeof ITEMS;

export function findItem(ds: Dataset, key: ItemKey): { sheet: string; item: LineItem } | null {
  const spec: Spec = ITEMS[key];
  for (const [name, sheet] of Object.entries(ds.sheets)) {
    if (!spec.sheet.test(name)) continue;
    const item = sheet.items.find((i) => spec.label.test(i.label));
    if (item) return { sheet: name, item };
  }
  return null;
}

export function periodIndex(ds: Dataset, label: string): number {
  const norm = (s: string) => s.replace(/\s+/g, "").toUpperCase();
  return ds.periods.findIndex((p) => norm(p.label) === norm(label));
}

/** A reported figure with its cell reference. */
export function rep(ds: Dataset, key: ItemKey, p: number): Fig {
  const found = findItem(ds, key);
  if (!found || p < 0) return { value: null, tag: "REPORTED", unit: ITEMS[key].unit, note: "Not available in the provided data" };
  return {
    value: found.item.values[p],
    tag: "REPORTED",
    unit: ITEMS[key].unit,
    source: `${found.sheet}!${found.item.cells[p]}`,
    note: found.item.label,
  };
}

/** Value only, 0 if missing. Use only where a missing line genuinely means zero. */
export function val(ds: Dataset, key: ItemKey, p: number): number {
  return rep(ds, key, p).value ?? 0;
}

export function has(ds: Dataset, key: ItemKey): boolean {
  return findItem(ds, key) !== null;
}

export const quarters = (ds: Dataset) => ds.periods.map((p, i) => ({ p, i })).filter((x) => x.p.kind === "Q");
export const years = (ds: Dataset) => ds.periods.map((p, i) => ({ p, i })).filter((x) => x.p.kind === "FY");
export const quartersOf = (ds: Dataset, fy: string) => quarters(ds).filter((x) => x.p.fy === fy).map((x) => x.i);

/** Previous period of the same kind (Q2 -> Q1, Q1 FY26 -> Q4 FY25, FY26 -> FY25). */
export function prevIndex(ds: Dataset, i: number): number {
  const kind = ds.periods[i].kind;
  for (let j = i - 1; j >= 0; j--) if (ds.periods[j].kind === kind) return j;
  return -1;
}

/** Same quarter of the prior year (Q3 FY26 -> Q3 FY25), or prior FY. */
export function yoyIndex(ds: Dataset, i: number): number {
  const p = ds.periods[i];
  const fyNum = parseInt(p.fy.replace(/\D/g, ""), 10);
  const prevFy = `FY${fyNum - 1}`;
  const target = p.kind === "FY" ? prevFy : `${p.label.split(" ")[0]} ${prevFy}`;
  return periodIndex(ds, target);
}

export const fmt = (v: number | null | undefined, dp = 0) =>
  v === null || v === undefined || !Number.isFinite(v)
    ? "n/a"
    : v.toLocaleString("en-IN", { minimumFractionDigits: dp, maximumFractionDigits: dp });

export const pct = (v: number | null | undefined, dp = 1) =>
  v === null || v === undefined || !Number.isFinite(v) ? "n/a" : `${(v * 100).toFixed(dp)}%`;
