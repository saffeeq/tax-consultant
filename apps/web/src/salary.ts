import type { SalaryInput } from "@tax-consultant/engine";
import { EARNINGS, emptyRow, MONTHS, RECOVERIES, RECOVERIES_80C, type ArrearItem, type CellMode, type EarningKey, type MonthRow, type RecoveryKey, type SalaryYear } from "./model";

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
  const sum = (k: EarningKey | RecoveryKey) => rows.reduce((s, r) => s + (r[k] || 0), 0);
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

// ---- Entry grid helpers: automatic DA and HRA, fill down, arrear lines, clear ----

export interface RateContext {
  /** DA rate for each month (March to February) from the header's scale, or null for none. */
  daRates: number[] | null;
  /** HRA rate from the header, 0 for none. */
  hraRate: number;
}

export const modeOf = (r: MonthRow, k: "da" | "hra"): CellMode =>
  (k === "da" ? r.daMode : r.hraMode) ?? (r[k] ? "amt" : "auto");

/**
 * HRA as a percentage of basic pay, limited to the rate x Rs 1,00,000 (Kerala: 10% up to Rs 10,000,
 * 8% up to Rs 8,000, 6% up to Rs 6,000, 4% up to Rs 4,000).
 */
export function hraFor(basic: number, rate: number): number {
  const hra = Math.round(basic * rate);
  return rate > 0 ? Math.min(hra, Math.round(rate * 100000)) : hra;
}

/** Work out DA and HRA of one month from its basic pay, keeping amounts typed by hand. */
export function recalcRow(r: MonthRow, month: number | null, ctx: RateContext): MonthRow {
  const out = { ...r };
  const dm = modeOf(r, "da");
  if (dm === "auto") {
    const rate = month === null ? 0 : ctx.daRates?.[month] ?? 0;
    out.daRate = rate;
    out.da = Math.round(r.basic * rate);
    out.daMode = "auto";
  } else if (dm === "pct") out.da = Math.round(r.basic * r.daRate);
  const hm = modeOf(r, "hra");
  if (hm === "auto") {
    const rate = month === null ? 0 : ctx.hraRate;
    out.hraRate = rate;
    out.hra = hraFor(r.basic, rate);
    out.hraMode = "auto";
  } else if (hm === "pct") out.hra = hraFor(r.basic, r.hraRate ?? 0);
  return out;
}

/**
 * What the user typed in a cell. For DA and HRA, "38%" means a percentage of basic pay,
 * an empty cell goes back to the header's rate, and a number is an amount typed by hand.
 */
export function applyTyped(r: MonthRow, k: keyof MonthRow, text: string): MonthRow {
  const t = text.trim();
  const num = (x: string) => {
    const v = Number(x.replace(/[^0-9.-]/g, ""));
    return Number.isFinite(v) ? v : 0;
  };
  if (k === "da" || k === "hra") {
    const rateKey = k === "da" ? "daRate" : "hraRate";
    const modeKey = k === "da" ? "daMode" : "hraMode";
    if (!t) return { ...r, [modeKey]: "auto" };
    if (t.endsWith("%")) return { ...r, [modeKey]: "pct", [rateKey]: num(t) / 100 };
    return { ...r, [modeKey]: "amt", [k]: num(t) };
  }
  return { ...r, [k]: num(t) };
}

/** Recalculate every month (after a header rate change, every DA / HRA cell goes back to the header rate). */
export function recalcYear(year: SalaryYear, ctx: RateContext, reset?: "da" | "hra"): SalaryYear {
  const months = year.months.map((m, i) => {
    const r = reset === "da" ? { ...m, daMode: "auto" as const } : reset === "hra" ? { ...m, hraMode: "auto" as const } : m;
    return recalcRow(r, i, ctx);
  });
  return { ...year, months };
}

/** Copy one column from a month to all later months (DA and HRA copy their percentage or typed amount). */
export function fillDown(year: SalaryYear, k: keyof MonthRow, from: number, ctx: RateContext): SalaryYear {
  const src = year.months[from];
  if (!src) return year;
  const months = year.months.map((m, i) => {
    if (i <= from) return m;
    let r: MonthRow;
    if (k === "da") r = { ...m, da: src.da, daMode: modeOf(src, "da"), daRate: src.daRate };
    else if (k === "hra") r = { ...m, hra: src.hra, hraMode: modeOf(src, "hra"), hraRate: src.hraRate };
    else r = { ...m, [k]: src[k] };
    return recalcRow(r, i, ctx);
  });
  return { ...year, months };
}

/** Arrear lines as entered; older data shows its single arrears row as one line. */
export function arrearItemsOf(year: SalaryYear): ArrearItem[] {
  if (year.arrearItems) return year.arrearItems;
  return rowEarnings(year.arrears) || rowRecoveries(year.arrears) ? [{ label: "Arrears", row: year.arrears }] : [];
}

/** Set the arrear lines and the arrears row (their total) that the statement uses. */
export function withArrearItems(year: SalaryYear, items: ArrearItem[]): SalaryYear {
  const arrears = emptyRow();
  for (const it of items) for (const k of [...EARNINGS, ...RECOVERIES]) arrears[k] += it.row[k] || 0;
  return { ...year, arrearItems: items, arrears };
}

/** Clear the salary entered for the year (months, arrears, lump sums); statement deductions and 10E stay. */
export function clearSalary(year: SalaryYear): SalaryYear {
  return {
    ...year,
    months: MONTHS.map(emptyRow),
    arrears: emptyRow(),
    arrearItems: [],
    deferred: 0, festivalAllowance: 0, leaveSurrender: 0, refundOfExcess: 0, rentPaid: 0,
  };
}

// ---- Named heads under "Other" earnings and "Others" recoveries (chosen from the admin's list) ----

export type HeadSide = "earnings" | "recoveries";
const itemsKey = (side: HeadSide) => (side === "earnings" ? "otherItems" : "othersItems");
const totalKey = (side: HeadSide) => (side === "earnings" ? "other" : "others");

export const headAmount = (r: MonthRow, side: HeadSide, head: string) => r[itemsKey(side)]?.[head] ?? 0;

/** Set one head's amount in a month; the Other / Others total follows. */
export function setHeadAmount(r: MonthRow, side: HeadSide, head: string, amount: number): MonthRow {
  const items = { ...r[itemsKey(side)], [head]: amount };
  return { ...r, [itemsKey(side)]: items, [totalKey(side)]: Object.values(items).reduce((a, b) => a + (b || 0), 0) };
}

/** Add or remove a head for the year. A removed head's amounts are taken out of the total. */
export function setHeads(year: SalaryYear, side: HeadSide, heads: string[]): SalaryYear {
  const keep = new Set(heads);
  const fix = (r: MonthRow): MonthRow => {
    const old = r[itemsKey(side)];
    if (!old && heads.length) {
      // The first head takes over what was typed in the plain Other / Others column.
      const first = heads[0]!;
      return r[totalKey(side)] ? { ...r, [itemsKey(side)]: { [first]: r[totalKey(side)] } } : r;
    }
    if (!old) return r;
    if (!heads.length) {
      // No named heads any more: the total stays in the plain Other / Others column.
      const out = { ...r };
      delete out[itemsKey(side)];
      return out;
    }
    const items = Object.fromEntries(Object.entries(old).filter(([h]) => keep.has(h)));
    return { ...r, [itemsKey(side)]: items, [totalKey(side)]: Object.values(items).reduce((a, b) => a + (b || 0), 0) };
  };
  const cur = year.otherHeads ?? { earnings: [], recoveries: [] };
  return { ...year, otherHeads: { ...cur, [side]: heads }, months: year.months.map(fix) };
}

/** Copy one head from a month to the later months. */
export function fillHeadDown(year: SalaryYear, side: HeadSide, head: string, from: number): SalaryYear {
  const v = headAmount(year.months[from]!, side, head);
  return { ...year, months: year.months.map((m, i) => (i > from ? setHeadAmount(m, side, head, v) : m)) };
}
