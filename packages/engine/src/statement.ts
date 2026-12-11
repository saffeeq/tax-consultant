import { getRegimeRules } from "./rules.js";
import { roundAmount } from "./rounding.js";
import { computeTax, type TaxBreakdown } from "./tax.js";
import type { Category, Regime, RoundingMode, RulePack } from "./types.js";

export interface SalaryInput {
  /** Salary, DA, HRA, CCA, other allowances and arrears for the year (March to February). */
  grossSalary: number;
  /** Basic pay + DA for the year, used for HRA and employer NPS limits. */
  basicPlusDa: number;
  hraReceived?: number;
  rentPaid?: number;
  metro?: boolean;
  perquisites?: number;
  profitsInLieu?: number;
  leaveSurrender?: number;
  bonusFestivalAllowance?: number;
  otherEmployerSalary?: number;
}

export interface HousePropertyInput {
  selfOccupiedInterest?: number;
  letOut?: { rent: number; municipalTax?: number; unrealisedRent?: number; interest?: number };
}

export interface OtherIncomeInput {
  fdInterest?: number;
  sbInterest?: number;
  other?: number;
  familyPension?: number;
}

export interface DeductionsInput {
  /** GPF, LIC, SLI, GIS, GPAIS, PLI, tuition fees and similar 80C items, already added up. */
  sec80C?: number;
  sec80CCC?: number;
  sec80CCD1?: number;
  sec80CCD1B?: number;
  sec80CCD2?: number;
  sec80D?: number;
  sec80DD?: number;
  sec80DDB?: number;
  sec80E?: number;
  sec80EEA?: number;
  sec80G?: number;
  sec80GGC?: number;
  sec80TTA?: number;
  sec80U?: number;
}

export interface StatementInput {
  fy: string;
  regime: Regime;
  category?: Category;
  salary: SalaryInput;
  /** Exemptions under section 10 (travel concession, gratuity, commuted pension, leave encashment, others). */
  section10Exemptions?: number[];
  professionTax?: number;
  houseProperty?: HousePropertyInput;
  otherIncome?: OtherIncomeInput;
  deductions?: DeductionsInput;
  relief89?: number;
  tdsFromSalary?: number;
  tdsOther?: number;
  incomeRounding?: RoundingMode;
  taxRounding?: RoundingMode;
  rules?: RulePack;
}

export interface StatementResult {
  totalSalary: number;
  hraExemption: number;
  section10Total: number;
  standardDeduction: number;
  professionTax: number;
  netSalary: number;
  housePropertyIncome: number;
  otherIncome: number;
  grossTotalIncome: number;
  deductions: Required<DeductionsInput> & { total: number };
  totalIncome: number;
  tax: TaxBreakdown;
  relief89: number;
  taxPayable: number;
  taxPaid: number;
  balance: number;
}

const n = (v: number | undefined) => Math.max(0, v ?? 0);

export function hraExemption(s: SalaryInput, metroPct = 0.5, nonMetroPct = 0.4): number {
  const hra = n(s.hraReceived);
  const rent = n(s.rentPaid);
  if (!hra || !rent) return 0;
  const excessRent = Math.max(0, rent - 0.1 * s.basicPlusDa);
  const pctOfSalary = (s.metro ? metroPct : nonMetroPct) * s.basicPlusDa;
  return Math.round(Math.min(hra, excessRent, pctOfSalary));
}

/** The annual income tax statement for one employee, as in the Statement and Statement-N sheets. */
export function computeStatement(input: StatementInput): StatementResult {
  const rules = getRegimeRules(input.fy, input.regime, input.rules);
  const lim = rules.limits ?? {};
  const isOld = input.regime === "old";
  const s = input.salary;

  const totalSalary =
    n(s.grossSalary) + n(s.perquisites) + n(s.profitsInLieu) + n(s.leaveSurrender) +
    n(s.bonusFestivalAllowance) + n(s.otherEmployerSalary);
  const hra = isOld ? hraExemption(s, lim.hraMetroPct, lim.hraNonMetroPct) : 0;
  const section10Total = (input.section10Exemptions ?? []).reduce((a, b) => a + n(b), 0);
  const standardDeduction = Math.min(rules.standardDeduction, Math.max(0, totalSalary - hra - section10Total));
  const professionTax = isOld ? Math.min(n(input.professionTax), lim.professionTaxMax ?? Infinity) : 0;
  const netSalary = Math.max(0, totalSalary - hra - section10Total - standardDeduction - professionTax);

  // House property: a self-occupied loss is allowed only in the old regime, capped; a let-out loss
  // cannot be set off in the new regime.
  const hp = input.houseProperty ?? {};
  let letOut = 0;
  if (hp.letOut) {
    const nav = Math.max(0, hp.letOut.rent - n(hp.letOut.municipalTax) - n(hp.letOut.unrealisedRent));
    letOut = Math.round(nav * 0.7) - n(hp.letOut.interest);
  }
  const selfOcc = isOld ? -Math.min(n(hp.selfOccupiedInterest), lim.selfOccupiedInterest ?? 200000) : 0;
  let housePropertyIncome = letOut + selfOcc;
  if (housePropertyIncome < 0) housePropertyIncome = isOld ? Math.max(housePropertyIncome, -200000) : 0;

  const o = input.otherIncome ?? {};
  const fp = n(o.familyPension);
  const fpDeduction = Math.min(Math.round(fp / 3), lim.familyPension57iia ?? 15000);
  const otherIncome = n(o.fdInterest) + n(o.sbInterest) + n(o.other) + fp - fpDeduction;

  const grossTotalIncome = Math.max(0, netSalary + housePropertyIncome + otherIncome);

  const d = input.deductions ?? {};
  const ccd2Cap = (lim.sec80CCD2Pct ?? (isOld ? 0.1 : 0.14)) * s.basicPlusDa;
  const zero: Required<DeductionsInput> = {
    sec80C: 0, sec80CCC: 0, sec80CCD1: 0, sec80CCD1B: 0, sec80CCD2: 0, sec80D: 0, sec80DD: 0, sec80DDB: 0,
    sec80E: 0, sec80EEA: 0, sec80G: 0, sec80GGC: 0, sec80TTA: 0, sec80U: 0,
  };
  const ded: Required<DeductionsInput> = { ...zero, sec80CCD2: Math.round(Math.min(n(d.sec80CCD2), ccd2Cap)) };
  if (isOld) {
    // 80C, 80CCC and 80CCD(1) share one ceiling.
    let room = lim.sec80C ?? 150000;
    for (const k of ["sec80C", "sec80CCC", "sec80CCD1"] as const) {
      ded[k] = Math.min(n(d[k]), room);
      room -= ded[k];
    }
    const senior = input.category === "senior" || input.category === "superSenior";
    const d80 = lim.sec80D;
    ded.sec80CCD1B = Math.min(n(d.sec80CCD1B), lim.sec80CCD1B ?? 50000);
    ded.sec80D = Math.min(n(d.sec80D), d80 ? d80.selfSenior + d80.parentsSenior : Infinity);
    ded.sec80DD = Math.min(n(d.sec80DD), lim.sec80DD?.severe ?? Infinity);
    ded.sec80DDB = Math.min(n(d.sec80DDB), senior ? lim.sec80DDB?.senior ?? Infinity : lim.sec80DDB?.normal ?? Infinity);
    ded.sec80E = n(d.sec80E);
    ded.sec80EEA = Math.min(n(d.sec80EEA), 150000);
    ded.sec80G = n(d.sec80G);
    ded.sec80GGC = n(d.sec80GGC);
    ded.sec80TTA = Math.min(n(d.sec80TTA), senior ? lim.sec80TTB ?? Infinity : lim.sec80TTA ?? Infinity);
    ded.sec80U = Math.min(n(d.sec80U), lim.sec80U?.severe ?? Infinity);
  }
  const deductionTotal = Math.min(grossTotalIncome, Object.values(ded).reduce((a, b) => a + b, 0));

  const totalIncome = roundAmount(grossTotalIncome - deductionTotal, input.incomeRounding);
  const tax = computeTax(totalIncome, { fy: input.fy, regime: input.regime, category: input.category, rules: input.rules });
  const relief89 = Math.min(n(input.relief89), tax.totalTax);
  const taxPayable = roundAmount(tax.totalTax - relief89, input.taxRounding);
  const taxPaid = n(input.tdsFromSalary) + n(input.tdsOther);

  return {
    totalSalary,
    hraExemption: hra,
    section10Total,
    standardDeduction,
    professionTax,
    netSalary,
    housePropertyIncome,
    otherIncome,
    grossTotalIncome,
    deductions: { ...ded, total: deductionTotal },
    totalIncome,
    tax,
    relief89,
    taxPayable,
    taxPaid,
    balance: taxPayable - taxPaid,
  };
}
