import { MONTHS, newSalaryYear, withDefaults, type MonthRow, type SalaryYear } from "./model";
import { fillDa } from "./salary";

/** FY after "2026-27" is "2027-28". */
export function nextFy(fy: string): string {
  const y = Number(fy.slice(0, 4)) + 1;
  return `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
}

export function prevFy(fy: string): string {
  const y = Number(fy.slice(0, 4)) - 1;
  return `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
}

/** Items that are usually the same every month and are copied into the new year. TDS, arrears and one-off amounts are not. */
const FIXED: (keyof MonthRow)[] = ["basic", "hra", "cca", "ca", "gpf", "lic", "sli", "gis", "gpais", "medisep", "nps"];

/**
 * A new salary year that starts from the last month of the previous year:
 * last basic pay and the regular items in every month, DA worked out with the new year's rates when they are known.
 */
export function carryOverYear(prev: SalaryYear | undefined, employeeId: string, fy: string, daRates?: number[]): SalaryYear {
  const fresh = withDefaults(newSalaryYear(employeeId, fy));
  if (!prev) return fresh;
  const last = [...prev.months].reverse().find((m) => m.basic > 0);
  if (!last) return fresh;
  const template = { ...fresh.months[0]! };
  for (const k of FIXED) template[k] = last[k] || 0;
  const p = withDefaults(prev).extras;
  let year: SalaryYear = {
    ...fresh,
    months: MONTHS.map(() => ({ ...template, daRate: last.daRate })),
    extras: {
      ...fresh.extras,
      landlordName: p.landlordName, landlordAddress: p.landlordAddress, landlordPan: p.landlordPan,
      lenderName: p.lenderName, lenderAddress: p.lenderAddress, lenderPan: p.lenderPan,
    },
  };
  year = daRates?.length ? fillDa(year, daRates) : { ...year, months: year.months.map((m) => ({ ...m, da: Math.round(m.basic * m.daRate) })) };
  return year;
}
