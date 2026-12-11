import { computeTax } from "./tax.js";
import type { Category, Regime, RulePack } from "./types.js";

export interface ArrearYear {
  fy: string;
  regime: Regime;
  /** Total income of that year as originally assessed, without these arrears. */
  totalIncome: number;
  arrears: number;
  /** Category in that year (senior age and women's limits changed over time). Defaults to the current category. */
  category?: Category;
  manualRebate?: number;
}

export interface Relief89Input {
  fy: string;
  regime: Regime;
  category?: Category;
  /** Item 1 of Annexure I: total income this year excluding the arrears. */
  incomeExcludingArrears: number;
  years: ArrearYear[];
  rules?: RulePack;
}

export interface TableARow extends ArrearYear {
  increasedIncome: number;
  taxWithout: number;
  taxWith: number;
  difference: number;
}

export interface Relief89Result {
  item1IncomeExcludingArrears: number;
  item2Arrears: number;
  item3IncreasedIncome: number;
  item4TaxOnIncreased: number;
  item5TaxOnIncome: number;
  item6TaxOnArrears: number;
  item7TableATotal: number;
  item8Relief: number;
  tableA: TableARow[];
}

/** Relief under section 89(1) as in Form 10E (Form No. 39 from FY 2026-27): Annexure I with Table A. */
export function computeRelief89(input: Relief89Input): Relief89Result {
  const { fy, regime, rules } = input;
  const category = input.category ?? "general";
  const item2 = input.years.reduce((s, y) => s + y.arrears, 0);
  const item1 = Math.max(0, input.incomeExcludingArrears);
  const item3 = item1 + item2;
  const item4 = computeTax(item3, { fy, regime, category, rules }).totalTax;
  const item5 = computeTax(item1, { fy, regime, category, rules }).totalTax;
  const tableA = [...input.years]
    .sort((a, b) => a.fy.localeCompare(b.fy))
    .map((y) => {
      const cat = y.category ?? category;
      const increasedIncome = y.totalIncome + y.arrears;
      const opts = { fy: y.fy, regime: y.regime, category: cat, manualRebate: y.manualRebate, rules };
      const taxWithout = y.totalIncome + y.arrears < 1 ? 0 : computeTax(y.totalIncome, opts).totalTax;
      const taxWith = increasedIncome < 1 ? 0 : computeTax(increasedIncome, opts).totalTax;
      return { ...y, increasedIncome, taxWithout, taxWith, difference: taxWith - taxWithout };
    });
  const item6 = item4 - item5;
  const item7 = tableA.reduce((s, r) => s + r.difference, 0);
  return {
    item1IncomeExcludingArrears: item1,
    item2Arrears: item2,
    item3IncreasedIncome: item3,
    item4TaxOnIncreased: item4,
    item5TaxOnIncome: item5,
    item6TaxOnArrears: item6,
    item7TableATotal: item7,
    item8Relief: item2 > 0 ? Math.max(0, item6 - item7) : 0,
    tableA,
  };
}
