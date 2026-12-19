import * as XLSX from "xlsx";
import { findItem, ItemKey } from "./data";
import type { Dataset } from "./types";

// Audit workbook (spec section 7): source sheets in their original layout,
// a Calculations sheet with live formulas pointing at source cells, an Outputs
// sheet that references Calculations, and a Checks sheet with formula tie-outs.

type Row = { name: string; unit: string; tpl: string };

// {key} -> source cell for the period; {=Name} -> Calculations row of that name.
const CALCS: Row[] = [
  { name: "EBITDAX", unit: "INR crore", tpl: "{pbt}+{finance}-{otherIncome}+{dda}+{impairment}+{explWO}" },
  { name: "EBITDA", unit: "INR crore", tpl: "{pbt}+{finance}-{otherIncome}+{dda}+{impairment}" },
  { name: "EBITDAX margin", unit: "%", tpl: "{=EBITDAX}/{revenue}" },
  { name: "Net profit margin", unit: "%", tpl: "{pat}/{revenue}" },
  { name: "Effective tax rate", unit: "%", tpl: "{tax}/{pbt}" },
  { name: "Government take", unit: "INR crore", tpl: "{royalty}+{cess}+{windfall}" },
  { name: "Government take % revenue", unit: "%", tpl: "{=Government take}/{revenue}" },
  { name: "Free cash flow", unit: "INR crore", tpl: "{cfo}+{capexDev}+{capexExpl}" },
  { name: "FCF after dividends", unit: "INR crore", tpl: "{=Free cash flow}+{dividends}" },
  { name: "Net debt", unit: "INR crore", tpl: "{ltDebt}-{cash}" },
  { name: "Debt / equity", unit: "x", tpl: "{ltDebt}/{equity}" },
  { name: "Current ratio", unit: "x", tpl: "{totalCA}/{totalCL}" },
  { name: "Receivable days", unit: "days", tpl: "{receivables}/{revenue}*{days}" },
  { name: "Revenue per boe", unit: "USD/boe", tpl: "({revOil}+{revGas})*10^7/{fx}/({mmboe}*10^6)" },
  { name: "Royalty per boe", unit: "USD/boe", tpl: "{royalty}*10^7/{fx}/({mmboe}*10^6)" },
  { name: "Cess per boe", unit: "USD/boe", tpl: "{cess}*10^7/{fx}/({mmboe}*10^6)" },
  { name: "Windfall per boe", unit: "USD/boe", tpl: "{windfall}*10^7/{fx}/({mmboe}*10^6)" },
  { name: "Opex per boe", unit: "USD/boe", tpl: "{opex}*10^7/{fx}/({mmboe}*10^6)" },
  { name: "Transport per boe", unit: "USD/boe", tpl: "{transport}*10^7/{fx}/({mmboe}*10^6)" },
  { name: "Field netback per boe", unit: "USD/boe", tpl: "{=Revenue per boe}-{=Royalty per boe}-{=Cess per boe}-{=Windfall per boe}-{=Opex per boe}-{=Transport per boe}" },
  { name: "Adjusted PBT (ex impairment, write-offs)", unit: "INR crore", tpl: "{pbt}+{impairment}+{explWO}" },
  { name: "Adjusted profit (tax at effective rate)", unit: "INR crore", tpl: "{pat}+({impairment}+{explWO})*(1-{=Effective tax rate})" },
];

const CHECKS: Row[] = [
  { name: "Balance sheet balances", unit: "INR crore", tpl: "{totalAssets}-{totalEL}" },
  { name: "PBT: P&L vs cash flow", unit: "INR crore", tpl: "{pbt}-{cfPbt}" },
  { name: "Closing cash vs balance sheet", unit: "INR crore", tpl: "{closeCash}-{cash}" },
  { name: "Segment revenue vs P&L", unit: "INR crore", tpl: "{segRev}-{revenue}" },
  { name: "Segment PBT vs P&L", unit: "INR crore", tpl: "{segPbt}-{pbt}" },
  { name: "PAT = PBT - tax", unit: "INR crore", tpl: "{pat}-({pbt}-{tax})" },
];

const OUTPUTS = ["EBITDAX", "EBITDAX margin", "Free cash flow", "Net debt", "Field netback per boe", "Adjusted profit (tax at effective rate)"];

const q = (sheet: string) => `'${sheet.replace(/'/g, "''")}'`;

export function buildAuditWorkbook(ds: Dataset): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const periods = ds.periods.map((p) => p.label);
  const col = (k: number) => XLSX.utils.encode_col(k + 2); // C onward: A name, B unit

  // 1. Source sheets, same cell positions as the uploaded file so references match.
  for (const sheet of Object.values(ds.sheets)) {
    const ws: XLSX.WorkSheet = {};
    let maxR = 5;
    let maxC = 1;
    ws["A1"] = { t: "s", v: sheet.title };
    ws["A2"] = { t: "s", v: sheet.units };
    for (const item of sheet.items) {
      ws[`A${item.row}`] = { t: "s", v: item.label };
      item.cells.forEach((c, k) => {
        const v = item.values[k];
        if (v !== null) ws[c] = { t: "n", v };
        const d = XLSX.utils.decode_cell(c);
        maxC = Math.max(maxC, d.c);
      });
      maxR = Math.max(maxR, item.row);
    }
    // Period headers above the first item, in the same columns.
    const first = sheet.items[0];
    if (first) first.cells.forEach((c, k) => (ws[`${c.replace(/\d+$/, "")}${Math.max(1, first.row - 2)}`] = { t: "s", v: periods[k] }));
    ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: maxR, c: maxC } });
    ws["!cols"] = [{ wch: 52 }];
    XLSX.utils.book_append_sheet(wb, ws, `Src ${sheet.name}`.slice(0, 31));
  }
  const srcName = (sheet: string) => `Src ${sheet}`.slice(0, 31);

  const build = (rows: Row[], sheetName: string) => {
    const ws: XLSX.WorkSheet = {};
    ws["A1"] = { t: "s", v: sheetName === "Calculations" ? "Derived metrics. Every cell is a live formula on the Src sheets." : "Tie-out checks. Zero (within rounding) = PASS." };
    ws["A3"] = { t: "s", v: "Metric" };
    ws["B3"] = { t: "s", v: "Unit" };
    periods.forEach((p, k) => (ws[`${col(k)}3`] = { t: "s", v: p }));
    ws[`${col(periods.length)}3`] = { t: "s", v: "Formula" };
    const rowOf = new Map(rows.map((r, i) => [r.name, i + 4]));
    rows.forEach((r, i) => {
      const R = i + 4;
      ws[`A${R}`] = { t: "s", v: r.name };
      ws[`B${R}`] = { t: "s", v: r.unit };
      ws[`${col(periods.length)}${R}`] = { t: "s", v: r.tpl };
      periods.forEach((_, k) => {
        let missing = false;
        const f = r.tpl
          .replace(/\{=([^}]+)\}/g, (_m, n: string) => `${col(k)}${rowOf.get(n)}`)
          .replace(/\{(\w+)\}/g, (_m, key: string) => {
            const found = findItem(ds, key as ItemKey);
            if (!found) {
              missing = true;
              return "0";
            }
            return `${q(srcName(found.sheet))}!${found.item.cells[k]}`;
          });
        ws[`${col(k)}${R}`] = missing ? { t: "s", v: "n/a" } : { t: "n", f, z: r.unit === "%" ? "0.0%" : r.unit === "INR crore" ? "#,##0.00" : "0.00" };
      });
    });
    ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length + 4, c: periods.length + 2 } });
    ws["!cols"] = [{ wch: 44 }, { wch: 10 }, ...periods.map(() => ({ wch: 11 })), { wch: 70 }];
    return ws;
  };

  XLSX.utils.book_append_sheet(wb, build(CALCS, "Calculations"), "Calculations");
  XLSX.utils.book_append_sheet(wb, build(CHECKS, "Checks"), "Checks");

  // Outputs reference the Calculations sheet.
  const out: XLSX.WorkSheet = {};
  out["A1"] = { t: "s", v: `${ds.company}: key outputs. DERIVED; formulas link to Calculations.` };
  out["A3"] = { t: "s", v: "Metric" };
  periods.forEach((p, k) => (out[`${col(k)}3`] = { t: "s", v: p }));
  OUTPUTS.forEach((name, i) => {
    const R = i + 4;
    const calcRow = CALCS.findIndex((c) => c.name === name) + 4;
    out[`A${R}`] = { t: "s", v: name };
    out[`B${R}`] = { t: "s", v: CALCS[calcRow - 4].unit };
    periods.forEach((_, k) => (out[`${col(k)}${R}`] = { t: "n", f: `Calculations!${col(k)}${calcRow}`, z: CALCS[calcRow - 4].unit === "%" ? "0.0%" : "#,##0.00" }));
  });
  out["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: OUTPUTS.length + 4, c: periods.length + 2 } });
  out["!cols"] = [{ wch: 44 }, { wch: 10 }, ...periods.map(() => ({ wch: 11 }))];
  XLSX.utils.book_append_sheet(wb, out, "Outputs");
  wb.SheetNames = ["Outputs", "Calculations", "Checks", ...wb.SheetNames.filter((n) => !["Outputs", "Calculations", "Checks"].includes(n))];
  return wb;
}

export function downloadAuditWorkbook(ds: Dataset) {
  const wb = buildAuditWorkbook(ds);
  XLSX.writeFile(wb, `${ds.fileName.replace(/\.xlsx?$/i, "")}_audit.xlsx`, { compression: true });
}
