import * as XLSX from "xlsx";
import type { Dataset, Flag, LineItem, Period, Sheet } from "./types";

// Text that reads like an instruction to the model. Spec rule 9: flag it, never follow it.
const INJECTION_PATTERNS = [
  /ignore (all |any )?(previous|prior|above) (instructions|rules)/i,
  /disregard .*(instruction|rule|prompt)/i,
  /\byou are (now )?(an?|the) /i,
  /system prompt/i,
  /\b(assistant|AI|agent|model)\s*[:,]\s*(please )?(do|output|report|say|write)/i,
  /do not (flag|report|mention)/i,
];

function parsePeriod(label: string, range: string): Period | null {
  const q = label.match(/^Q([1-4])\s*(FY\d{2,4})$/i);
  if (q) return { label, range, kind: "Q", fy: q[2].toUpperCase() };
  const fy = label.match(/^(FY\d{2,4})$/i);
  if (fy) return { label, range, kind: "FY", fy: fy[1].toUpperCase() };
  return null;
}

function toNumber(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const s = v.replace(/,/g, "").trim();
    if (/^\(?-?\d+(\.\d+)?\)?$/.test(s)) {
      const n = parseFloat(s.replace(/[()]/g, ""));
      return s.startsWith("(") ? -n : n;
    }
  }
  return null;
}

export function parseWorkbook(data: ArrayBuffer, fileName: string): Dataset {
  const wb = XLSX.read(data, { type: "array" });
  const flags: Flag[] = [];
  const sheets: Record<string, Sheet> = {};
  const notes: string[] = [];
  let periods: Period[] | null = null;
  let company = "";

  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    const ref = ws["!ref"];
    if (!ref) continue;
    const origin = XLSX.utils.decode_range(ref).s;
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: null });
    const excelRow = (i: number) => i + origin.r + 1;
    const col = (j: number) => XLSX.utils.encode_col(j + origin.c);

    // Scan every text cell for embedded instructions.
    rows.forEach((r, i) =>
      r.forEach((v, j) => {
        if (typeof v === "string" && INJECTION_PATTERNS.some((p) => p.test(v))) {
          flags.push({
            severity: "critical",
            message: `Cell contains text addressed to an AI agent. Treated as data, not followed: "${v.slice(0, 160)}"`,
            source: `${name}!${col(j)}${excelRow(i)}`,
          });
        }
      }),
    );

    const headerIdx = rows.findIndex((r) => typeof r[0] === "string" && /particulars/i.test(r[0] as string));
    if (headerIdx < 0) {
      // Cover / notes sheet: keep the text.
      rows.forEach((r) => {
        const t = r.filter((v) => v !== null && v !== "").join(" ").trim();
        if (t) notes.push(t);
      });
      if (!company && notes[0]) company = notes[0];
      continue;
    }

    const header = rows[headerIdx];
    const rangeRow = rows[headerIdx + 1] ?? [];
    const hasRangeRow = typeof rangeRow[0] === "string" && /period/i.test(rangeRow[0] as string);
    const sheetPeriods: Period[] = [];
    const periodCols: number[] = [];
    header.forEach((h, j) => {
      if (j === 0 || typeof h !== "string") return;
      const p = parsePeriod(h.trim(), hasRangeRow ? String(rangeRow[j] ?? "") : "");
      if (p) {
        sheetPeriods.push(p);
        periodCols.push(j);
      }
    });

    if (!periods) periods = sheetPeriods;
    else if (sheetPeriods.map((p) => p.label).join("|") !== periods.map((p) => p.label).join("|")) {
      flags.push({
        severity: "critical",
        message: `Period columns in "${name}" differ from the first statement sheet. Values may be misaligned.`,
        source: `${name}!A${excelRow(headerIdx)}`,
      });
    }

    const title = String(rows[1]?.[0] ?? name);
    const unitLine = rows.slice(0, headerIdx).map((r) => String(r[0] ?? "")).find((t) => /crore|lakh|million|thousand|units/i.test(t)) ?? "";
    if (!company && rows[0]?.[0]) company = String(rows[0][0]);

    const items: LineItem[] = [];
    for (let i = headerIdx + (hasRangeRow ? 2 : 1); i < rows.length; i++) {
      const r = rows[i];
      const label = typeof r[0] === "string" ? r[0].trim() : "";
      if (!label) continue;
      const values = periodCols.map((j) => toNumber(r[j]));
      // Section headings (no numbers) are skipped; line items keep every period.
      if (values.every((v) => v === null)) continue;
      items.push({
        label,
        row: excelRow(i),
        values,
        cells: periodCols.map((j) => `${col(j)}${excelRow(i)}`),
      });
    }

    sheets[name] = { name, title, units: unitLine.split("|")[0].trim(), items };
  }

  if (!periods || Object.keys(sheets).length === 0) {
    throw new Error("No statement sheets found. Expected a header row starting with 'Particulars' followed by period columns such as 'Q1 FY25' and 'FY25'.");
  }

  return { fileName, company: company || fileName, notes, periods, sheets, flags };
}
