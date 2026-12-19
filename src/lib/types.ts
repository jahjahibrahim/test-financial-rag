// Shared data model. Every number in the app is a Fig: a value plus where it came from.

export type Tag = "REPORTED" | "DERIVED" | "ADJUSTED" | "ESTIMATE";

export interface Period {
  label: string; // "Q1 FY25", "FY26"
  range: string; // "Apr-Jun 2024"
  kind: "Q" | "FY";
  fy: string; // "FY25"
}

export interface LineItem {
  label: string;
  row: number; // 1-based Excel row
  values: (number | null)[]; // one per period
  cells: string[]; // "C7" per period
}

export interface Sheet {
  name: string;
  title: string;
  units: string;
  items: LineItem[];
}

export interface Flag {
  severity: "info" | "warning" | "critical";
  message: string;
  source?: string;
}

export interface Dataset {
  fileName: string;
  company: string;
  notes: string[];
  periods: Period[];
  sheets: Record<string, Sheet>;
  flags: Flag[];
}

export interface FigInput {
  name: string;
  value: number;
  source: string;
}

export interface Fig {
  value: number | null;
  tag: Tag;
  unit: string;
  source?: string; // "Profit and Loss!C7"
  formula?: string;
  inputs?: FigInput[];
  note?: string;
}
