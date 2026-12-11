import { getRegimeRules } from "@tax-consultant/engine";
import type { Employee, YearExtras } from "./model";
import type { FullYear } from "./reports";

/** Section field each Chapter VI-A row adds to. */
const SECTION_FIELD = {
  "80CCC": "sec80CCC", "80DDB": "sec80DDB", "80E": "sec80E",
  "80G": "sec80G", "80GGC": "sec80GGC", "80TTA": "sec80TTA", "80TTB": "sec80TTA",
} as const;

export const managedByRows = (x: YearExtras) => new Set((x.reliefRows ?? []).map((r) => SECTION_FIELD[r.section]));

function limits(fy: string) {
  try {
    return getRegimeRules(fy, "old").limits ?? {};
  } catch {
    return {};
  }
}

export interface MediclaimResult { self: number; parents: number; selfCap: number; parentsCap: number; allowed: number }

/** 80D allowed: self & family (Medisep counts here) and parents each within their limit; checkups at most 5,000 in all. */
export function mediclaimAllowed(x: YearExtras, medisep: number, fy: string): MediclaimResult {
  const lim = limits(fy).sec80D ?? { self: 25000, selfSenior: 50000, parents: 25000, parentsSenior: 50000 };
  const m = x.mediclaim ?? { selfSenior: false, parentsSenior: false, rows: [] };
  let checkRoom = 5000;
  const part = (who: "self" | "parents") => {
    let ins = 0, chk = 0;
    for (const r of m.rows) if (r.who === who) (r.kind === "checkup" ? (chk += r.amount || 0) : (ins += r.amount || 0));
    chk = Math.min(chk, checkRoom);
    checkRoom -= chk;
    return ins + chk;
  };
  const selfCap = m.selfSenior ? lim.selfSenior : lim.self;
  const parentsCap = m.parentsSenior ? lim.parentsSenior : lim.parents;
  const self = Math.min(selfCap, medisep + part("self"));
  const parents = Math.min(parentsCap, part("parents"));
  return { self, parents, selfCap, parentsCap, allowed: self + parents };
}

/** Write the totals of the rows and choices on the Other income screen into the fields the statement uses. */
export function syncExtras(y: FullYear, emp: Employee, medisep: number): FullYear {
  const x: YearExtras = { ...y.extras };
  if (x.fdRows) {
    x.otherIncome = { ...x.otherIncome, fdInterest: x.fdRows.reduce((t, r) => t + (r.interest || 0), 0) };
    x.fdTds = x.fdRows.reduce((t, r) => t + (r.tds || 0), 0);
  }
  if (x.reliefRows) {
    for (const f of new Set(Object.values(SECTION_FIELD))) {
      const rows = x.reliefRows.filter((r) => SECTION_FIELD[r.section] === f);
      if (rows.length || (y.extras.reliefRows ?? []).some((r) => SECTION_FIELD[r.section] === f)) x[f] = rows.reduce((t, r) => t + (r.amount || 0), 0);
    }
  }
  const lim = limits(y.fy);
  if (x.disability80U) x.sec80U = x.disability80U.on ? (x.disability80U.severe ? lim.sec80U?.severe ?? 125000 : lim.sec80U?.normal ?? 75000) : 0;
  if (x.disability80DD) x.sec80DD = x.disability80DD.on ? (x.disability80DD.severe ? lim.sec80DD?.severe ?? 125000 : lim.sec80DD?.normal ?? 75000) : 0;
  if (x.mediclaim) x.sec80D = Math.max(0, mediclaimAllowed(x, medisep, y.fy).allowed - medisep);
  void emp;
  return { ...y, extras: x };
}
