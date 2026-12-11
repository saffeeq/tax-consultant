import { emptyRow, MONTHS, newEmployee, newOffice, newSalaryYear, RECOVERIES, withDefaults, type Employee, type MonthRow, type Office, type RecoveryKey, type SalaryYear, type YearExtras } from "./model";
import type { CellValue, Workbook } from "./xlsx/read";
import { colIndex } from "./xlsx/read";

/**
 * Import offices, staff and monthly salary from the "TDS Consultant" Excel tool (sheet Data6), saved as .xlsx.
 * Column positions follow the workbook's Data6 layout (version 2.33, FY 2026-27 edition).
 */
export interface ImportResult {
  office: Office;
  employees: Employee[];
  salaries: SalaryYear[];
  warnings: string[];
}

const C = (ref: string) => colIndex(ref);
const str = (v: CellValue | undefined) => (v === null || v === undefined ? "" : String(v).trim());
const num = (v: CellValue | undefined) => {
  if (typeof v === "number") return Math.round(v);
  const n = Number(str(v).replace(/,/g, ""));
  return Number.isFinite(n) ? Math.round(n) : 0;
};

const FIRST_EMPLOYEE_ROW = 22; // 0-based row 22 = Excel row 23
const TDS_COL = C("BM");
const BLOCK_COL = C("BY");
const BLOCK_WIDTH = 13;
// Order of the 13 columns in each month's block. Earning-1/2 and Recovery-1..4 have labels per employee.
const BLOCK = ["basic", "da", "hra", "cca", "earning1", "earning2", "gpf", "lic", "rec1", "rec2", "rec3", "rec4", "nps"] as const;

function fyFrom(v: string): string | null {
  const m = v.match(/(\d{4})\s*-\s*(\d{2,4})/);
  return m ? `${m[1]}-${m[2]!.slice(-2)}` : null;
}

function category(v: string): Employee["category"] {
  const s = v.toLowerCase();
  if (s.includes("80") || s.includes("super")) return "superSenior";
  if (s.includes("60") && !s.includes("below")) return "senior";
  if (s.includes("senior")) return "senior";
  return "general";
}

function recoveryKey(label: string, fallback: RecoveryKey): RecoveryKey {
  const l = label.toLowerCase().replace(/[^a-z]/g, "");
  return (RECOVERIES as readonly string[]).includes(l) && l !== "tds" ? (l as RecoveryKey) : fallback;
}

const SECTION_FIELDS: Record<string, keyof YearExtras> = {
  "80CCC": "sec80CCC", "80CCD": "sec80CCD1B", "80CCD(1B)": "sec80CCD1B", "80D": "sec80D", "80DD": "sec80DD", "80DDB": "sec80DDB",
  "80E": "sec80E", "80EE": "sec80EEA", "80EEA": "sec80EEA", "80G": "sec80G", "80GGC": "sec80GGC", "80U": "sec80U", "80TTA": "sec80TTA", "80TTB": "sec80TTA",
};

export function importTdsConsultant(wb: Workbook): ImportResult {
  const sheet = wb.sheets.find((s) => s.name.trim().toLowerCase() === "data6");
  if (!sheet) throw new Error("This file does not look like the TDS Consultant Excel tool (no Data6 sheet).");
  const rows = sheet.rows;
  const cell = (r: number, ref: string | number) => rows[r]?.[typeof ref === "number" ? ref : C(ref)];
  const warnings: string[] = [];

  const fy = fyFrom(str(cell(18, "B"))) ?? "2026-27";
  const office: Office = {
    ...newOffice(fy),
    name: str(cell(1, "A")), place: str(cell(1, "B")), tan: str(cell(1, "C")).toUpperCase(),
    address: [str(cell(1, "D")), str(cell(1, "E"))].filter(Boolean).join(", "), district: str(cell(1, "F")), pin: str(cell(1, "G")),
    phone: str(cell(1, "H")), email: str(cell(1, "I")), officerName: str(cell(1, "J")), officerDesignation: str(cell(1, "K")),
    officerPan: str(cell(1, "L")).toUpperCase(),
  };
  if (!office.name) office.name = "Imported office";

  const employees: Employee[] = [];
  const salaries: SalaryYear[] = [];
  const seenPan = new Map<string, string>();
  for (let r = FIRST_EMPLOYEE_ROW; r < rows.length; r++) {
    const name = str(cell(r, "A"));
    if (!name) break;
    const emp: Employee = {
      ...newEmployee(office.id),
      name, designation: str(cell(r, "B")), fatherName: str(cell(r, "C")), pan: str(cell(r, "D")).toUpperCase(),
      category: category(str(cell(r, "E"))), gender: /^f/i.test(str(cell(r, "F"))) ? "female" : "male",
      residence: /rent/i.test(str(cell(r, "G"))) ? "rented" : "owned", metro: /^metro/i.test(str(cell(r, "H"))),
      pen: str(cell(r, "I")), regime: /old/i.test(str(cell(r, "J"))) ? "old" : "new",
    };
    // PAN identifies an employee: a second row with the same PAN is left out.
    if (emp.pan && seenPan.has(emp.pan)) {
      warnings.push(`${name}: PAN ${emp.pan} is already used by ${seenPan.get(emp.pan)}, so this row was not imported.`);
      continue;
    }
    if (emp.pan) seenPan.set(emp.pan, name);
    else warnings.push(`${name}: no PAN in the Excel file; add it in the Employees tab.`);
    employees.push(emp);

    const rec: RecoveryKey[] = [
      recoveryKey(str(cell(r, "M")), "sli"), recoveryKey(str(cell(r, "N")), "gis"),
      recoveryKey(str(cell(r, "O")), "gpais"), recoveryKey(str(cell(r, "P")), "others"),
    ];
    const y = withDefaults(newSalaryYear(emp.id, fy));
    y.months = MONTHS.map((_, m) => {
      const row: MonthRow = emptyRow();
      const base = BLOCK_COL + m * BLOCK_WIDTH;
      BLOCK.forEach((k, i) => {
        const v = num(cell(r, base + i));
        if (!v) return;
        if (k === "earning1") row.ca += v;
        else if (k === "earning2") row.other += v;
        else if (k === "rec1" || k === "rec2" || k === "rec3" || k === "rec4") row[rec[Number(k.slice(3)) - 1]!] += v;
        else row[k] += v;
      });
      row.tds = num(cell(r, TDS_COL + m));
      if (row.basic && row.da) row.daRate = Math.round((row.da / row.basic) * 10000) / 10000;
      return row;
    });
    const x = y.extras;
    x.otherIncome.sbInterest = num(cell(r, "V"));
    x.otherIncome.familyPension = num(cell(r, "AB"));
    x.house.letOutRent = num(cell(r, "Y"));
    x.house.municipalTax = num(cell(r, "Z"));
    x.house.selfOccupiedInterest = num(cell(r, "AC"));
    x.house.letOutInterest = num(cell(r, "AD"));
    x.professionTax = num(cell(r, "AI"));
    x.employerNps = num(cell(r, "AJ"));
    y.rentPaid = num(cell(r, "AE"));
    y.festivalAllowance = num(cell(r, "BD"));
    y.leaveSurrender = num(cell(r, "BE"));
    for (const start of ["AL", "AO", "AR", "AU", "AX", "BA"]) {
      const c = C(start);
      const sec = str(cell(r, c)).toUpperCase().replace(/\s/g, "");
      const amount = num(cell(r, c + 2));
      if (!sec || !amount) continue;
      const field = SECTION_FIELDS[sec];
      if (field) (x[field] as number) += amount;
      else warnings.push(`${name}: deduction under ${sec} (${amount}) was not imported; enter it in the Statement tab.`);
    }
    if (num(cell(r, "W"))) warnings.push(`${name}: perquisites were not imported; check the Statement tab.`);
    salaries.push(y);
  }
  if (!employees.length) warnings.push("No employees were found in the Data6 sheet.");
  return { office, employees, salaries, warnings };
}
