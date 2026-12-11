import type { StatementResult } from "@tax-consultant/engine";
import { MONTHS, withDefaults, type Employee, type Office, type SalaryYear } from "./model";
import { rowEarnings } from "./salary";
import { computeFor, type RegimeResult } from "./statement";

export interface Quarter {
  paid: number;
  tds: number;
}

/** Amount paid and TDS per quarter. Salary of March is paid in April, so Q1 = March to May salary. */
export function quarters(year: SalaryYear): Quarter[] {
  const y = withDefaults(year);
  const q: Quarter[] = [0, 1, 2, 3].map(() => ({ paid: 0, tds: 0 }));
  y.months.forEach((m, i) => {
    q[Math.floor(i / 3)]!.paid += rowEarnings(m);
    q[Math.floor(i / 3)]!.tds += m.tds || 0;
  });
  const lump = q[Math.floor((y.lumpSumMonth ?? 11) / 3)]!;
  lump.paid += rowEarnings(y.arrears) + y.deferred - y.refundOfExcess + y.leaveSurrender + y.festivalAllowance + y.extras.employerNps;
  lump.tds += y.arrears.tds || 0;
  return q;
}

export type FullYear = ReturnType<typeof withDefaults>;

export interface EmployeeReport {
  emp: Employee;
  year: FullYear;
  result: RegimeResult;
  s: StatementResult;
  quarters: Quarter[];
}

export function employeeReport(office: Office, emp: Employee, year: SalaryYear): EmployeeReport {
  const result = computeFor(office, emp, year, emp.regime);
  return { emp, year: withDefaults(year), result, s: result.statement, quarters: quarters(year) };
}

export interface ConsolidatedRow {
  emp: Employee;
  grossTotalIncome: number;
  deductions: number;
  totalIncome: number;
  totalTax: number;
  relief: number;
  taxPayable: number;
  deducted: number;
  balance: number;
  thisMonth: number;
}

/**
 * Consolidated TDS statement for a month: tax deducted before that month, the balance, and the
 * amount to deduct this month so the balance is spread over the remaining months (rounded up to the rupee).
 */
export function consolidated(reports: EmployeeReport[], month: number): ConsolidatedRow[] {
  return reports.map(({ emp, year: y, s }) => {
    let deducted = y.months.slice(0, month).reduce((a, m) => a + (m.tds || 0), 0) + y.extras.tdsOther;
    if ((y.lumpSumMonth ?? 11) < month) deducted += y.arrears.tds || 0;
    const balance = s.taxPayable - deducted;
    const remaining = 12 - month;
    return {
      emp,
      grossTotalIncome: s.grossTotalIncome,
      deductions: s.deductions.total,
      totalIncome: s.totalIncome,
      totalTax: s.tax.totalTax,
      relief: s.relief89,
      taxPayable: s.taxPayable,
      deducted,
      balance,
      thisMonth: balance > 0 ? Math.ceil(balance / remaining) : 0,
    };
  });
}

export const monthName = (fy: string, i: number) => {
  const start = Number(fy.slice(0, 4));
  return `${MONTHS[i]} ${i < 10 ? start : start + 1}`;
};

/** Period with the employer, dd/mm/yyyy. */
export function period(fy: string, emp: Employee): [string, string] {
  const start = Number(fy.slice(0, 4));
  return [emp.fromDate || `01/04/${start}`, emp.toDate || `31/03/${start + 1}`];
}

const CATEGORY_TYPE: Record<Employee["category"], string> = { general: "Others", senior: "Senior Citizen", superSenior: "Super Senior Citizen" };

/** Salary details of each employee for the last quarter's TDS statement (Annexure II of Form 24Q / Form 138). */
export function annexureII(office: Office, reports: EmployeeReport[]): { header: string[]; rows: (string | number)[][] } {
  const header = [
    "Sl. No.", "PAN of the employee", "Name of the employee", "Deductee type", "Date from", "Date to",
    "Gross salary u/s 17(1)", "Perquisites u/s 17(2)", "Profits in lieu of salary u/s 17(3)", "Salary from other employers",
    "Travel concession u/s 10(5)", "Gratuity u/s 10(10)", "Commuted pension u/s 10(10A)", "Leave encashment u/s 10(10AA)",
    "HRA u/s 10(13A)", "Other exemptions u/s 10", "Total exemptions u/s 10",
    "Standard deduction u/s 16(ia)", "Entertainment allowance u/s 16(ii)", "Tax on employment u/s 16(iii)",
    "Income chargeable under Salaries", "Income from house property (192(2B))", "Income from other sources (192(2B))", "Gross total income",
    "80C", "80CCC", "80CCD(1)", "80CCD(1B)", "80CCD(2)", "80D", "80E", "80G", "80TTA/80TTB", "Other Chapter VI-A", "Total Chapter VI-A",
    "Total taxable income", "Tax on total income", "Rebate u/s 87A", "Surcharge", "Health and education cess", "Relief u/s 89",
    "Net tax liability", "TDS by current employer", "TDS by other employers", "Total TDS", "Shortfall (+) / excess (-)",
    "Opting out of new regime (Yes/No)", "Rent above Rs 1 lakh (Yes/No)", "PAN of landlord", "Name of landlord",
    "Housing loan interest claimed (Yes/No)", "PAN of lender", "Name of lender",
  ];
  const rows = reports.map(({ emp, year: y, s }, i) => {
    const x = y.extras;
    const [from, to] = period(office.fy, emp);
    const d = s.deductions;
    const other = d.sec80DD + d.sec80DDB + d.sec80EEA + d.sec80GGC + d.sec80U;
    const isOld = emp.regime === "old";
    const hp = s.housePropertyIncome;
    return [
      i + 1, emp.pan, emp.name, CATEGORY_TYPE[emp.category], from, to,
      s.totalSalary, 0, 0, 0,
      x.section10.ltc, x.section10.gratuity, x.section10.commutedPension, x.section10.leaveEncashment,
      s.hraExemption, x.section10.other, s.hraExemption + s.section10Total,
      s.standardDeduction, 0, s.professionTax,
      s.netSalary, hp, s.otherIncome, s.grossTotalIncome,
      d.sec80C, d.sec80CCC, d.sec80CCD1, d.sec80CCD1B, d.sec80CCD2, d.sec80D, d.sec80E, d.sec80G, d.sec80TTA, other, d.total,
      s.totalIncome, s.tax.slabTax, s.tax.rebate87A, s.tax.surcharge, s.tax.cess, s.relief89,
      s.taxPayable, s.taxPaid - x.tdsOther, x.tdsOther, s.taxPaid, s.taxPayable - s.taxPaid,
      isOld ? "Yes" : "No", isOld && y.rentPaid > 100000 ? "Yes" : "No", isOld && s.hraExemption ? x.landlordPan : "", isOld && s.hraExemption ? x.landlordName : "",
      isOld && x.house.selfOccupiedInterest > 0 ? "Yes" : "No", isOld && x.house.selfOccupiedInterest ? x.lenderPan : "", isOld && x.house.selfOccupiedInterest ? x.lenderName : "",
    ];
  });
  return { header, rows };
}
