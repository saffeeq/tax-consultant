import type { PdfItem, PdfLine } from "./pdfText";

/** Columns of a table header: each column starts at the left edge of its heading. */
interface Column {
  name: string;
  x: number;
}

const num = (s: string) => Number(s.replace(/,/g, ""));
const isNum = (s: string) => /^-?[\d,]+(\.\d+)?$/.test(s);

/** The column a number belongs to: numbers are right-aligned under headings that start at the column's left edge. */
function columnOf(cols: Column[], it: PdfItem): string | undefined {
  let best: Column | undefined;
  for (const c of cols) if (c.x <= it.right - 1 && (!best || c.x > best.x)) best = c;
  return best?.name;
}

function numbersByColumn(cols: Column[], items: PdfItem[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const it of items) {
    if (!isNum(it.str)) continue;
    const c = columnOf(cols, it);
    if (c) out[c] = (out[c] ?? 0) + num(it.str);
  }
  return out;
}

/** Key for comparing names: capitals and letters only. */
export const nameKey = (s: string) => s.toUpperCase().replace(/[^A-Z]/g, "");

// ---------------------------------------------------------------- Inner bill

export interface BillEmployee {
  sl: number;
  pen: string;
  name: string;
  designation: string;
  /** Scale of pay, as in the bill, e.g. "53900-118100". */
  scale: string;
  /** Basic pay (B Pay column; the bill's "Basic less OA/SA" is what was paid after leave or other cuts that month). */
  basic: number;
  da: number;
  hra: number;
  cca: number;
  /** Other allowances in the bill (PCA, NSA, special allowances...). */
  otherAllowances: number;
  gross: number;
  /** Recoveries that go into the statement: GPF (PF KWA), SLI, GIS, LIC, NPS (with NPS arrear), GPAIS, Medisep, FBS. Advances, loans, society and bank recoveries are left out. */
  ded: BillDeductions;
}

export interface BillDeductions {
  gpf: number; sli: number; gis: number; lic: number; nps: number; gpais: number; medisep: number;
  /** Family Benefit Scheme: goes under Others recoveries as its own head. */
  fbs: number;
}

/** Which statement recovery a bill column is, or undefined for columns that are left out (advances, loans, society, bank, totals). */
export function billDeduction(col: string): keyof BillDeductions | undefined {
  const c = col.toUpperCase().replace(/\s+/g, "");
  if (/ADV|LOAN|ONAM|STY|SOC|BANK|TOTAL|AMOUNT|FEST/.test(c)) return undefined;
  if (/^GPAI/.test(c)) return "gpais";
  if (/^(G?PF|GPF)/.test(c)) return "gpf";
  if (/^SLI/.test(c)) return "sli";
  if (/^GIS/.test(c)) return "gis";
  if (/^LIC/.test(c)) return "lic";
  if (/^NPS/.test(c)) return "nps";
  if (/^MEDISEP/.test(c)) return "medisep";
  if (/^(FBS|FAMILYBEN)/.test(c)) return "fbs";
  return undefined;
}

export interface BillOffice {
  name: string;
  code: string;
  employees: BillEmployee[];
}

export interface InnerBill {
  /** The organisation and the office that drew the bill, as in the bill's heading. */
  organisation: string;
  drawingOffice: string;
  /** Salary month of the bill: 0 = March ... 11 = February, and the financial year. */
  month: number;
  fy: string;
  monthLabel: string;
  offices: BillOffice[];
}

const MONTH_NAMES = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** Salary month (0 = March) and financial year of a calendar month. */
export function fyMonth(month1to12: number, year: number): { month: number; fy: string } {
  const start = month1to12 >= 3 ? year : year - 1;
  return { month: (month1to12 + 9) % 12, fy: `${start}-${String((start + 1) % 100).padStart(2, "0")}` };
}

/** Read a SPARK "Inner bill" (pay and allowance) PDF: offices, employees with PEN, designation, scale and pay. */
export function parseInnerBill(lines: PdfLine[]): InnerBill {
  const forLine = lines.find((l) => /PAY AND ALLOWANCE IN RESPECT OF/i.test(l.text));
  const m = forLine?.text.match(/FOR\s+([A-Za-z]+)\s+(\d{4})/);
  const mi = m ? MONTH_NAMES.indexOf(m[1].toLowerCase()) : -1;
  if (!forLine || mi < 0) throw new Error("This does not look like a SPARK inner bill: the line \"PAY AND ALLOWANCE IN RESPECT OF ... FOR <month> <year>\" was not found.");
  const { month, fy } = fyMonth(mi + 1, Number(m![2]));
  const idx = lines.indexOf(forLine);
  const organisation = lines[idx - 2]?.page === forLine.page ? lines[idx - 2].text : "";
  const drawingOffice = lines[idx - 1]?.page === forLine.page ? lines[idx - 1].text : "";

  const offices: BillOffice[] = [];
  let cols: Column[] = [];
  let designation = "";
  let scale = "";
  let last: BillEmployee | null = null;
  for (const l of lines) {
    const t = l.text;
    if (/^SL No\b/i.test(t)) {
      cols = l.items.map((i) => ({ name: i.str.toUpperCase(), x: i.x }));
      last = null;
      continue;
    }
    const off = t.match(/^Office Name\/Code\s*:-?\s*(.+?)\s*\((\d+)\)\s*$/i);
    if (off) {
      offices.push({ name: off[1].trim(), code: off[2], employees: [] });
      last = null;
      continue;
    }
    const des = t.match(/^(.+?)\s*\(\s*State\s+([\d\s-]+?)\s*\)/i);
    if (des && !/^\d+\s/.test(t)) {
      designation = des[1].trim();
      scale = des[2].replace(/\s+/g, "");
      last = null;
      continue;
    }
    // "12 G12508 ( )SHINOJ P  32000 ..." (the bracket holds an old code, often empty)
    const emp = t.match(/^(\d+)\s+([A-Z]{1,2}\d{3,})\s*\(\s*[\w\s]*\)\s*(.+?)\s+-?[\d,]+(\s|$)/);
    if (emp && cols.length) {
      if (!offices.length) offices.push({ name: drawingOffice || "Office", code: "", employees: [] });
      const v = numbersByColumn(cols, l.items.filter((i) => isNum(i.str)));
      const get = (...names: string[]) => names.reduce((s, n) => s + (Object.entries(v).find(([k]) => k.startsWith(n))?.[1] ?? 0), 0);
      const basic = get("B PAY");
      const da = get("DA");
      const hra = get("HRA");
      const cca = get("CCA");
      const gross = get("GROSS");
      const known = new Set(["B PAY", "BASIC", "DA", "HRA", "CCA", "GROSS"]);
      const firstDed = cols.findIndex((c) => c.name.startsWith("GROSS"));
      const allowanceCols = cols.slice(0, firstDed).filter((c) => ![...known].some((k) => c.name.startsWith(k)) && !/^(SL|EMPLOYEE)/.test(c.name));
      const otherAllowances = allowanceCols.reduce((s, c) => s + (v[c.name] ?? 0), 0);
      const ded: BillDeductions = { gpf: 0, sli: 0, gis: 0, lic: 0, nps: 0, gpais: 0, medisep: 0, fbs: 0 };
      for (const c of cols.slice(firstDed + 1)) {
        const k = billDeduction(c.name);
        if (k) ded[k] += v[c.name] ?? 0;
      }
      last = { sl: Number(emp[1]), pen: emp[2], name: emp[3].trim(), designation, scale, basic, da, hra, cca, otherAllowances, gross, ded };
      offices[offices.length - 1].employees.push(last);
      continue;
    }
    // A long name runs on to the next line: "MUHAMMED" / "ANSHAK E"
    if (last && /^[A-Za-z][A-Za-z .']{0,40}$/.test(t) && l.items.length <= 2 && l.items[0].x < (cols[2]?.x ?? 250)) {
      last.name = `${last.name} ${t}`.replace(/\s+/g, " ").trim();
      continue;
    }
    last = null;
  }
  if (!offices.some((o) => o.employees.length)) throw new Error("No employees were found in this bill.");
  return { organisation, drawingOffice, month, fy, monthLabel: `${m![1]} ${m![2]}`, offices: offices.filter((o) => o.employees.length) };
}

// ---------------------------------------------------------------- Salary drawn statement

export interface DrawnRow {
  /** 0 = March ... 11 = February */
  month: number;
  basic: number; da: number; dpay: number; allowance: number; hra: number; cca: number; gross: number;
  pf: number; sli: number; gis: number; lic: number; gpai: number; pli: number; nps: number; ptax: number; hba: number; medisep: number; tax: number;
}

export interface SalaryDrawn {
  pen: string;
  name: string;
  designation: string;
  fy: string;
  months: DrawnRow[];
  surrender: DrawnRow[];
  arrears: DrawnRow[];
  excess: DrawnRow[];
}

const DRAWN_KEYS: [keyof DrawnRow, RegExp][] = [
  ["basic", /^BASIC/], ["da", /^D\.?A/], ["dpay", /^D\.?PAY/], ["allowance", /^ALLOW/], ["hra", /^H\.?R\.?A/], ["cca", /^C\.?C\.?A/], ["gross", /^GROSS/],
  ["pf", /^(PF|G\.?P\.?F)/], ["sli", /^S\.?L\.?I/], ["gis", /^GIS/], ["lic", /^LIC/], ["gpai", /^GPAI/], ["pli", /^PLI/], ["nps", /^NPS/],
  ["ptax", /^P\.?TAX/], ["hba", /^H\.?B\.?A/], ["medisep", /^MEDIS/], ["tax", /^I\.?TAX/],
];

function drawnRow(cols: Column[], items: PdfItem[], month: number): DrawnRow {
  const v = numbersByColumn(cols, items.filter((i) => isNum(i.str)));
  const row = { month } as DrawnRow;
  for (const [k, re] of DRAWN_KEYS) {
    if (k === "month") continue;
    const col = Object.keys(v).find((c) => re.test(c));
    (row as unknown as Record<string, number>)[k] = col ? v[col] : 0;
  }
  return row;
}

/** Read a SPARK "Salary Drawn Statement" PDF of one employee for one financial year. */
export function parseSalaryDrawn(lines: PdfLine[]): SalaryDrawn {
  const title = lines.find((l) => /Salary Drawn Statement For/i.test(l.text));
  const fyM = title?.text.match(/(\d{4})\s*-\s*(\d{4})/);
  if (!title || !fyM) throw new Error("This does not look like a SPARK salary drawn statement: the title \"Salary Drawn Statement For yyyy - yyyy\" was not found.");
  const fy = `${fyM[1]}-${fyM[2].slice(2)}`;
  const who = lines.find((l) => /^\[\s*[A-Z]{1,2}\d+\s*\]/.test(l.text));
  const wm = who?.items[0].str.match(/^\[\s*([A-Z]{1,2}\d+)\s*\]\s*(.*)$/);
  const pen = wm?.[1] ?? "";
  const name = (wm?.[2] || who?.items[1]?.str || "").trim();
  const designation = who && who.items.length > 1 ? who.items[who.items.length - 1].str : "";

  const out: SalaryDrawn = { pen, name, designation, fy, months: [], surrender: [], arrears: [], excess: [] };
  let section: "months" | "surrender" | "arrears" | "excess" | "total" = "months";
  let cols: Column[] = [];
  for (const l of lines) {
    const t = l.text;
    if (/LEAVE SURRENDER/i.test(t)) { section = "surrender"; continue; }
    if (/ARREAR DRAWN/i.test(t)) { section = "arrears"; continue; }
    if (/EXCESS PAY/i.test(t)) { section = "excess"; continue; }
    if (/^Total\b/i.test(t)) { section = "total"; continue; }
    if (l.items.some((i) => /^Basic$/i.test(i.str)) && l.items.some((i) => /^(D\.A\.|Gross)$/i.test(i.str))) {
      cols = l.items.map((i) => ({ name: i.str.toUpperCase(), x: i.x }));
      continue;
    }
    if (!cols.length || section === "total") continue;
    const mm = l.items[0]?.str.match(/^(\d{1,2})\/(\d{4})$/);
    if (mm) {
      const { month } = fyMonth(Number(mm[1]), Number(mm[2]));
      const row = drawnRow(cols, l.items.slice(1), month);
      if (section === "months") out.months.push(row);
      else if (section !== "excess" && section !== "arrears") out[section].push(row);
      else out[section].push(row);
      continue;
    }
    // Arrear and excess summaries have no month: one line of numbers.
    if ((section === "arrears" || section === "excess") && l.items.every((i) => isNum(i.str))) {
      const row = drawnRow(cols, l.items, -1);
      if (row.gross || row.basic || row.da) out[section].push(row);
    }
  }
  if (!out.months.length) throw new Error("No monthly salary rows were found in this statement.");
  return out;
}
