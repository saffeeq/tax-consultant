import {
  computeRelief89, computeStatement, getRulePack, listYears,
  type Regime, type Relief89Result, type StatementInput, type StatementResult,
} from "@tax-consultant/engine";
import { withDefaults, type Employee, type Office, type SalaryYear } from "./model";
import { annualTotals, toSalaryInput } from "./salary";

export interface RegimeResult {
  regime: Regime;
  statement: StatementResult;
  relief: Relief89Result | null;
}

const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + (b || 0), 0);

/** Everything the engine needs for one employee's statement, without 10E relief. */
export function statementInput(office: Office, emp: Employee, year: SalaryYear, regime: Regime): StatementInput {
  const y = withDefaults(year);
  const x = y.extras;
  const t = annualTotals(y);
  const salary = toSalaryInput(y, emp.metro);
  salary.grossSalary += x.employerNps;
  salary.perquisites = x.perquisites ?? 0;
  salary.otherEmployerSalary = x.otherEmployerSalary ?? 0;
  if (emp.residence !== "rented") salary.rentPaid = 0;
  else if (x.rentFrom !== undefined || x.rentTo !== undefined) {
    // Only the HRA of the months for which rent was paid counts for the exemption.
    const from = x.rentFrom ?? 0, to = x.rentTo ?? 11;
    salary.hraReceived = y.months.reduce((t, m, i) => t + (i >= from && i <= to ? m.hra || 0 : 0), 0);
  }
  return {
    fy: year.fy,
    regime,
    category: emp.category,
    salary,
    // Travel concession (LTC) is not exempt in the new regime; gratuity, commuted pension and leave encashment are.
    section10Exemptions: Object.entries(x.section10).filter(([k]) => regime === "old" || k !== "ltc").map(([, v]) => v),
    professionTax: x.professionTax,
    houseProperty: {
      selfOccupiedInterest: x.house.selfOccupiedInterest,
      letOut: x.house.letOutRent ? { rent: x.house.letOutRent, municipalTax: x.house.municipalTax, interest: x.house.letOutInterest } : undefined,
    },
    otherIncome: { ...x.otherIncome },
    deductions: {
      sec80C: t.sec80CFromSalary + sum(x.more80C),
      sec80CCC: x.sec80CCC,
      sec80CCD1: t.npsEmployee,
      sec80CCD1B: x.sec80CCD1B,
      sec80CCD2: x.employerNps,
      // Medisep premium recovered from salary counts under 80D, as in the Excel tool's Form 12BB.
      sec80D: t.recoveries.medisep + x.sec80D,
      sec80DD: x.sec80DD,
      sec80DDB: x.sec80DDB,
      sec80E: x.sec80E,
      sec80EEA: x.sec80EEA,
      sec80G: x.sec80G,
      sec80GGC: x.sec80GGC,
      sec80TTA: x.sec80TTA,
      sec80U: x.sec80U,
    },
    tdsFromSalary: t.tds,
    tdsOther: x.tdsOther + (x.fdTds ?? 0),
    incomeRounding: office.incomeRounding,
    taxRounding: office.taxRounding,
  };
}

export function regimesFor(fy: string): Regime[] {
  const y = getRulePack().years[fy];
  if (!y) return [];
  return y.new ? ["old", "new"] : ["old"];
}

/** Statement for one regime, with relief under section 89(1) when arrears of earlier years are entered. */
export function computeFor(office: Office, emp: Employee, year: SalaryYear, regime: Regime): RegimeResult {
  const y = withDefaults(year);
  const input = statementInput(office, emp, y, regime);
  const first = computeStatement(input);
  const rows = y.arrearYears.filter((r) => r.arrears > 0);
  if (!rows.length) return { regime, statement: first, relief: null };
  const arrearsTotal = rows.reduce((s, r) => s + r.arrears, 0);
  const relief = computeRelief89({
    fy: year.fy,
    regime,
    category: emp.category,
    incomeExcludingArrears: first.totalIncome - arrearsTotal,
    years: rows.map((r) => ({ fy: r.fy, regime: r.regime, totalIncome: r.totalIncome, arrears: r.arrears })),
  });
  const statement = computeStatement({ ...input, relief89: relief.item8Relief });
  return { regime, statement, relief };
}

/** Both regimes where the year has two, so the employee can compare. */
export function computeBoth(office: Office, emp: Employee, year: SalaryYear): RegimeResult[] {
  return regimesFor(year.fy).map((r) => computeFor(office, emp, year, r));
}

/** Years that can carry arrears in Form 10E: FY 2000-01 up to the year before this one. */
export function arrearYearOptions(fy: string): string[] {
  return listYears().filter((y) => y >= "2000-01" && y < fy);
}
