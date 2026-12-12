import type { DaTable } from "./da";
import { daScales } from "./da";
import { emptyRow, MONTHS, newEmployee, withDefaults, type MonthRow, newOffice, newSalaryYear, type Employee, type Office, type SalaryYear } from "./model";
import { arrearItemsOf, hraFor, recalcYear, setHeadAmount, setHeads, withArrearItems } from "./salary";
import { nameKey, type BillEmployee, type BillOffice, type DrawnRow, type InnerBill, type SalaryDrawn } from "./spark";

export const HRA_RATES = [0.1, 0.08, 0.06, 0.04];

/** How DA and HRA of one employee are read from the bill. */
export interface PayPattern {
  /** DA scale (index in the DA table) whose rate in the bill's month matches; -1 when none does. */
  daScale: number;
  /** DA as a fraction of basic pay in the bill. */
  daRate: number;
  /** HRA rate (10%, 8%, 6% or 4%) when the bill's HRA is exactly that; 0 when there is none. */
  hraRate: number;
  /** HRA amount kept as a monthly amount when it is not one of the usual rates (a minimum or maximum applied). */
  hraAmount: number;
}

export function payPattern(e: BillEmployee, scales: { rates: number[] }[], month: number): PayPattern {
  const daRate = e.basic ? Math.round((e.da / e.basic) * 1000) / 1000 : 0;
  const daScale = scales.findIndex((s) => Math.abs((s.rates[month] ?? -1) - daRate) < 0.003);
  const exact = HRA_RATES.find((r) => e.hra > 0 && Math.abs(hraFor(e.basic, r) - e.hra) <= 1);
  return { daScale, daRate, hraRate: exact ?? 0, hraAmount: exact || !e.hra ? 0 : e.hra };
}

/** "Rural Water Supply Sub Division" -> "RWSSUBDIVISION" and "RWSSD": forms to compare office names typed differently. */
function officeKeys(name: string): string[] {
  const words = name.toUpperCase().replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  const keys = new Set<string>([words.join("")]);
  // Initials of each run of words, keeping the rest as typed: "RURAL WATER SUPPLY SUB DIVISION" -> "RWS SUB DIVISION"
  for (let i = 0; i < words.length; i++)
    for (let j = i + 2; j <= words.length; j++)
      keys.add([...words.slice(0, i), words.slice(i, j).map((w) => w[0]).join(""), ...words.slice(j)].join(""));
  return [...keys];
}

/** How well an office in the app matches an office in the bill: 3 same SPARK code, 2 same name, 1 same apart from abbreviations or place. */
export function officeMatch(o: Office, b: BillOffice): number {
  if (o.sparkCode && o.sparkCode === b.code) return 3;
  if (nameKey(o.name) === nameKey(b.name)) return 2;
  const mine = nameKey(o.name);
  if (mine.length >= 4 && officeKeys(b.name).some((k) => k === mine || k.startsWith(mine) || mine.startsWith(k))) return 1;
  return 0;
}

export type EmpMatchHow = "pen" | "name" | "chosen" | "new";

export function suggestEmployee(e: BillEmployee, list: Employee[]): { id: string | null; how: EmpMatchHow } {
  const byPen = list.find((x) => x.pen && x.pen.trim().toUpperCase() === e.pen.toUpperCase());
  if (byPen) return { id: byPen.id, how: "pen" };
  const byName = list.filter((x) => nameKey(x.name) === nameKey(e.name));
  if (byName.length === 1) return { id: byName[0].id, how: "name" };
  return { id: null, how: "new" };
}

export interface ImportChoice {
  /** For each office of the bill (same order): an existing office's id, or null for a new office. */
  offices: (string | null)[];
  /** For each office of the bill, for each employee: an existing employee's id, or null for a new one. */
  employees: (string | null)[][];
  /** Replace monthly salary already entered for the year. */
  replaceSalary: boolean;
}

export interface ImportPlanStore {
  offices: Office[];
  employeesOf: (officeId: string) => Promise<Employee[]>;
  salaryOf: (employeeId: string, fy: string) => Promise<SalaryYear | undefined>;
  putOffice: (o: Office) => Promise<void>;
  putEmployee: (e: Employee) => Promise<void>;
  putSalary: (s: SalaryYear) => Promise<void>;
}

export interface ImportOutcome {
  officesAdded: number;
  employeesAdded: number;
  employeesUpdated: number;
  salariesFilled: number;
  salariesKept: number;
  firstOfficeId: string | null;
  /** Every office the bill's employees went into. */
  officeIds: string[];
}

/** Fill Basic, DA and HRA of every month of the year from the bill's pattern. DA follows the DA scale month by month. */
export function yearFromBill(base: SalaryYear, e: BillEmployee, p: PayPattern, scales: { rates: number[] }[], billMonth: number): SalaryYear {
  const months = base.months.map((m, i) => ({
    ...m,
    // Recoveries every month as in the bill; GPAIS only in the bill's month (it is paid once a year). TDS is typed by hand.
    gpf: e.ded.gpf, sli: e.ded.sli, gis: e.ded.gis, lic: e.ded.lic, nps: e.ded.nps, medisep: e.ded.medisep,
    gpais: i === billMonth ? e.ded.gpais : 0,
    basic: e.basic,
    cca: e.cca,
    daMode: p.daScale >= 0 ? ("auto" as const) : ("pct" as const),
    daRate: p.daScale >= 0 ? 0 : p.daRate,
    hraMode: p.hraAmount ? ("amt" as const) : ("auto" as const),
    hra: p.hraAmount,
  }));
  let year: SalaryYear = { ...base, months, daScale: p.daScale >= 0 ? p.daScale : -1, hraRate: p.hraRate };
  if (e.ded.fbs) {
    // FBS goes under Others recoveries as its own head.
    const heads = year.otherHeads?.recoveries ?? [];
    year = setHeads(year, "recoveries", heads.includes("FBS") ? heads : [...heads, "FBS"]);
    year = { ...year, months: year.months.map((m) => setHeadAmount(m, "recoveries", "FBS", e.ded.fbs)) };
  }
  return recalcYear(year, { daRates: p.daScale >= 0 ? scales[p.daScale].rates : null, hraRate: p.hraRate });
}

export async function applyInnerBill(bill: InnerBill, choice: ImportChoice, store: ImportPlanStore, daTables: DaTable[]): Promise<ImportOutcome> {
  const out: ImportOutcome = { officesAdded: 0, employeesAdded: 0, employeesUpdated: 0, salariesFilled: 0, salariesKept: 0, firstOfficeId: null, officeIds: [] };
  for (const [oi, bo] of bill.offices.entries()) {
    let office = store.offices.find((o) => o.id === choice.offices[oi]);
    if (!office) {
      office = { ...newOffice(bill.fy), name: bo.name.toUpperCase(), sparkCode: bo.code, state: "Kerala" };
      await store.putOffice(office);
      out.officesAdded++;
    } else if (!office.sparkCode && bo.code) {
      office = { ...office, sparkCode: bo.code };
      await store.putOffice(office);
    }
    out.firstOfficeId ??= office.id;
    out.officeIds.push(office.id);
    const scales = daScales(daTables, office.state || "Kerala", bill.fy);
    const existing = await store.employeesOf(office.id);
    for (const [ei, be] of bo.employees.entries()) {
      const old = existing.find((x) => x.id === choice.employees[oi]?.[ei]);
      const p0 = payPattern(be, scales, bill.month);
      // DA always follows a DA scale: the one matching the bill, else the employee's own (or the first).
      const p = { ...p0, daScale: p0.daScale >= 0 ? p0.daScale : scales.length ? Math.min(old?.daScale ?? 0, scales.length - 1) : -1 };
      const emp: Employee = old
        ? { ...old, pen: old.pen || be.pen, designation: old.designation || be.designation, hraRate: p.hraRate, daScale: p.daScale >= 0 ? p.daScale : old.daScale }
        : { ...newEmployee(office.id), name: be.name.toUpperCase(), designation: be.designation, pen: be.pen, hraRate: p.hraRate, daScale: Math.max(0, p.daScale) };
      await store.putEmployee(emp);
      if (old) out.employeesUpdated++;
      else out.employeesAdded++;
      const prev = await store.salaryOf(emp.id, bill.fy);
      if (prev && prev.months.some((m) => m.basic > 0) && !choice.replaceSalary) {
        out.salariesKept++;
        continue;
      }
      await store.putSalary(yearFromBill(prev ?? newSalaryYear(emp.id, bill.fy), be, p, scales, bill.month));
      out.salariesFilled++;
    }
  }
  return out;
}

export const monthName = (i: number, fy: string) => `${MONTHS[i]} ${i <= 9 ? fy.slice(0, 4) : Number(fy.slice(0, 4)) + 1}`;

// ---------------------------------------------------------------- Salary drawn statement of one employee

/** Does the statement belong to this employee? PEN first; the name when either has no PEN. */
export function drawnMatches(emp: Employee, d: SalaryDrawn): { ok: boolean; how: "pen" | "name" | "none"; problem?: string } {
  const pen = emp.pen.trim().toUpperCase();
  if (pen && d.pen) {
    if (pen === d.pen.toUpperCase()) return { ok: true, how: "pen" };
    return { ok: false, how: "none", problem: `The statement is for PEN ${d.pen} (${d.name}), but ${emp.name} has PEN ${pen}.` };
  }
  if (nameKey(emp.name) === nameKey(d.name)) return { ok: true, how: "name" };
  return { ok: false, how: "none", problem: `The statement is for ${d.name}${d.pen ? ` (PEN ${d.pen})` : ""}, not ${emp.name}.` };
}

function earningsRow(r: DrawnRow): MonthRow {
  return { ...emptyRow(), basic: r.basic, da: r.da, daMode: "amt", hra: r.hra, hraMode: "amt", cca: r.cca, other: r.dpay + r.allowance };
}

/**
 * Put a SPARK salary drawn statement into the year: monthly pay and deductions, leave surrender,
 * arrears and excess pay drawn as arrear lines, PLI and profession tax into the statement's deductions.
 * Months the statement does not have keep what was entered. DA is worked out from the year's DA scale, not taken from SPARK.
 */
export function applyDrawn(base: SalaryYear, d: SalaryDrawn, daRates: number[] | null): SalaryYear {
  const y = withDefaults(base);
  const months = y.months.map((m, i) => {
    const r = d.months.find((x) => x.month === i);
    if (!r) return m;
    const surrenderTax = d.surrender.filter((s) => s.month === i).reduce((t, s) => t + s.tax, 0);
    // DA always follows the DA scale of the year (SPARK shows the old rate for months not yet processed).
    const da = daRates ? { daMode: "auto" as const, daRate: daRates[i] ?? 0, da: Math.round(r.basic * (daRates[i] ?? 0)) } : {};
    return {
      ...earningsRow(r),
      ...da,
      gpf: r.pf, sli: r.sli, gis: r.gis, lic: r.lic, gpais: r.gpai, nps: r.nps, medisep: r.medisep, others: r.hba,
      tds: r.tax + surrenderTax,
    };
  });
  const kept = arrearItemsOf(y).filter((it) => !/\(SPARK\)$/.test(it.label));
  const items = [
    ...kept,
    ...d.arrears.map((r, i) => ({ label: `Arrear${d.arrears.length > 1 ? ` ${i + 1}` : ""} (SPARK)`, row: { ...earningsRow(r), nps: r.nps, tds: r.tax } })),
    ...d.excess.map((r, i) => ({ label: `Excess pay drawn${d.excess.length > 1 ? ` ${i + 1}` : ""} (SPARK)`, row: { ...earningsRow(r), nps: r.nps, tds: r.tax } })),
  ];
  const sum = (k: keyof DrawnRow) => d.months.reduce((t, r) => t + (r[k] as number), 0);
  const extras = {
    ...y.extras,
    professionTax: sum("ptax") || y.extras.professionTax,
    more80C: { ...y.extras.more80C, pli: sum("pli") || y.extras.more80C.pli },
  };
  const leaveSurrender = d.surrender.reduce((t, s) => t + s.gross, 0);
  return withArrearItems({ ...y, months, extras, leaveSurrender: leaveSurrender || y.leaveSurrender }, items);
}
