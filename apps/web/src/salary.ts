import type { SalaryInput } from "@tax-consultant/engine";
import { EARNINGS, RECOVERIES, RECOVERIES_80C, type MonthRow, type RecoveryKey, type SalaryYear } from "./model";

export const rowEarnings = (r: MonthRow) => EARNINGS.reduce((s, k) => s + (r[k] || 0), 0);
export const rowRecoveries = (r: MonthRow) => RECOVERIES.reduce((s, k) => s + (r[k] || 0), 0);

/** DA = basic x rate, rounded to the rupee, for each month that has basic pay. */
export function fillDa(year: SalaryYear, rates: number[]): SalaryYear {
  const months = year.months.map((m, i) => {
    const daRate = rates[i] ?? 0;
    return { ...m, daRate, da: Math.round(m.basic * daRate) };
  });
  return { ...year, months };
}

/** Copy one month's figures (except TDS) into all later months. */
export function copyForward(year: SalaryYear, from: number): SalaryYear {
  const src = year.months[from];
  if (!src) return year;
  const months = year.months.map((m, i) => (i > from ? { ...src, tds: m.tds } : m));
  return { ...year, months };
}

export interface AnnualTotals {
  earnings: Record<string, number>;
  recoveries: Record<RecoveryKey, number>;
  grossSalary: number;
  basicPlusDa: number;
  hra: number;
  sec80CFromSalary: number;
  npsEmployee: number;
  tds: number;
}

export function annualTotals(year: SalaryYear): AnnualTotals {
  const rows = [...year.months, year.arrears];
  const sum = (k: keyof MonthRow) => rows.reduce((s, r) => s + (r[k] || 0), 0);
  const earnings = Object.fromEntries(EARNINGS.map((k) => [k, sum(k)]));
  const recoveries = Object.fromEntries(RECOVERIES.map((k) => [k, sum(k)])) as Record<RecoveryKey, number>;
  const grossSalary = EARNINGS.reduce((s, k) => s + (earnings[k] ?? 0), 0) + year.deferred - year.refundOfExcess;
  return {
    earnings,
    recoveries,
    grossSalary,
    basicPlusDa: (earnings.basic ?? 0) + (earnings.da ?? 0),
    hra: earnings.hra ?? 0,
    sec80CFromSalary: RECOVERIES_80C.reduce((s, k) => s + recoveries[k], 0),
    npsEmployee: recoveries.nps,
    tds: recoveries.tds,
  };
}

/** Salary part of the engine's statement input. */
export function toSalaryInput(year: SalaryYear, metro: boolean): SalaryInput {
  const t = annualTotals(year);
  return {
    grossSalary: t.grossSalary,
    basicPlusDa: t.basicPlusDa,
    hraReceived: t.hra,
    rentPaid: year.rentPaid,
    metro,
    leaveSurrender: year.leaveSurrender,
    bonusFestivalAllowance: year.festivalAllowance,
  };
}
