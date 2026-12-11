import { getRegimeRules } from "./rules.js";
import type { Category, Regime, RegimeRules, RulePack, Slab } from "./types.js";

export interface TaxOptions {
  fy: string;
  regime: Regime;
  category?: Category;
  /** Rebates under sections 88, 88B, 88C typed in by the user (only for years that allow them). */
  manualRebate?: number;
  rules?: RulePack;
}

export interface TaxBreakdown {
  totalIncome: number;
  slabTax: number;
  rebate87A: number;
  manualRebate: number;
  surcharge: number;
  cess: number;
  totalTax: number;
}

export function slabsFor(rules: RegimeRules, category: Category): Slab[] {
  if (category === "superSenior") return rules.slabs.superSenior ?? rules.slabs.senior ?? rules.slabs.general;
  return rules.slabs[category] ?? rules.slabs.general;
}

export function slabTax(income: number, slabs: Slab[]): number {
  let tax = 0;
  let lower = 0;
  for (const s of slabs) {
    const upper = s.upTo ?? Infinity;
    if (upper <= lower) continue; // a band swallowed by a higher exemption limit
    if (income > lower) tax += (Math.min(income, upper) - lower) * s.rate;
    lower = upper;
  }
  return Math.round(tax);
}

function taxAfterRebates(income: number, rules: RegimeRules, slabs: Slab[], manual: number) {
  const base = slabTax(income, slabs);
  let rebate = 0;
  const r = rules.rebate87A;
  if (r) {
    if (income <= r.incomeLimit) rebate = Math.min(base, r.max);
    else if (r.marginalRelief && base > income - r.incomeLimit) rebate = base - (income - r.incomeLimit);
  }
  const manualRebate = Math.min(Math.max(0, manual), base - rebate);
  return { base, rebate, manualRebate, net: base - rebate - manualRebate };
}

function surchargeOn(income: number, tax: number, rules: RegimeRules, slabs: Slab[], manual: number): number {
  const crossed = rules.surcharge.filter((b) => income > b.above);
  const band = crossed[crossed.length - 1];
  if (!band || tax <= 0) return 0;
  const full = tax * band.rate;
  // Marginal relief: tax + surcharge may rise by no more than the income above the threshold.
  const atThreshold = taxAfterRebates(band.above, rules, slabs, manual).net;
  const below = rules.surcharge.filter((b) => band.above > b.above);
  const lowerBand = below[below.length - 1];
  const atThresholdTotal = atThreshold + (lowerBand ? atThreshold * lowerBand.rate : 0);
  const cap = atThresholdTotal + (income - band.above) - tax;
  return Math.round(Math.max(0, Math.min(full, cap)));
}

/** Tax on a total income for any supported year, regime and category. */
export function computeTax(totalIncome: number, opts: TaxOptions): TaxBreakdown {
  const rules = getRegimeRules(opts.fy, opts.regime, opts.rules);
  const category = opts.category ?? "general";
  const slabs = slabsFor(rules, category);
  const income = Math.max(0, Math.round(totalIncome));
  const manual = rules.manualRebates.length ? opts.manualRebate ?? 0 : 0;
  const t = taxAfterRebates(income, rules, slabs, manual);
  const surcharge = surchargeOn(income, t.net, rules, slabs, manual);
  const cess = Math.round((t.net + surcharge) * rules.cess);
  return {
    totalIncome: income,
    slabTax: t.base,
    rebate87A: t.rebate,
    manualRebate: t.manualRebate,
    surcharge,
    cess,
    totalTax: t.net + surcharge + cess,
  };
}
