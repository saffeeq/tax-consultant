import { MONTHS, newSalaryYear, withDefaults, type MonthRow, type SalaryYear } from "./model";
import { recalcYear } from "./salary";
import type { EarningKey, RecoveryKey } from "./model";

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
const FIXED: (EarningKey | RecoveryKey)[] = ["basic", "cca", "ca", "gpf", "lic", "sli", "gis", "gpais", "medisep", "nps"];

/**
 * A new salary year that starts from the last month of the previous year:
 * last basic pay and the regular items in every month, DA worked out with the new year's rates when they are known.
 */
export function carryOverYear(prev: SalaryYear | undefined, employeeId: string, fy: string, daRates?: number[], hraRate?: number): SalaryYear {
  const fresh = withDefaults(newSalaryYear(employeeId, fy));
  if (!prev) return fresh;
  const last = [...prev.months].reverse().find((m) => m.basic > 0);
  if (!last) return fresh;
  const template: MonthRow = { ...fresh.months[0]!, daMode: "auto", hraMode: "auto" };
  for (const k of FIXED) template[k] = last[k] || 0;
  // Named heads under Other / Others (from the admin's list) go on with their last amounts.
  if (prev.otherHeads?.earnings.length && last.otherItems) { template.otherItems = { ...last.otherItems }; template.other = last.other; }
  if (prev.otherHeads?.recoveries.length && last.othersItems) { template.othersItems = { ...last.othersItems }; template.others = last.others; }
  const p = withDefaults(prev).extras;
  const year: SalaryYear = {
    ...fresh,
    // The DA scale and HRA rate chosen for the year go on to the next year.
    daScale: prev.daScale,
    hraRate: prev.hraRate,
    otherHeads: prev.otherHeads,
    months: MONTHS.map(() => ({ ...template })),
    extras: {
      ...fresh.extras,
      landlordName: p.landlordName, landlordAddress: p.landlordAddress, landlordPan: p.landlordPan,
      lenderName: p.lenderName, lenderAddress: p.lenderAddress, lenderPan: p.lenderPan,
    },
  };
  // DA and HRA are worked out from basic pay at the new year's rates (the last DA rate if the new rates are not known yet).
  const hra = hraRate ?? prev.hraRate ?? last.hraRate ?? (last.basic ? last.hra / last.basic : 0);
  return recalcYear(year, { daRates: daRates?.length ? daRates : Array(12).fill(last.daRate), hraRate: hra });
}
