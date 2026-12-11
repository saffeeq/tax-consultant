import { SUPPORTED_SCHEMA } from "./rules.js";
import { computeTax } from "./tax.js";
import type { Category, Regime, RegimeRules, RulePack, Slab } from "./types.js";

/**
 * Checks a rule pack before it is published: structure, sensible values, and that every year's tax
 * can be computed. Returns a list of problems; an empty list means the pack can be published.
 */
export function validateRulePack(pack: unknown): string[] {
  const errors: string[] = [];
  const p = pack as RulePack;
  if (!p || typeof p !== "object") return ["This is not a rule pack."];
  if (p.schemaVersion !== SUPPORTED_SCHEMA) errors.push(`schemaVersion must be ${SUPPORTED_SCHEMA}.`);
  if (typeof p.rulesVersion !== "string" || !/^[\w.-]{1,40}$/.test(p.rulesVersion)) errors.push("rulesVersion must be 1 to 40 letters, digits, dots or dashes.");
  if (!p.years || typeof p.years !== "object" || !Object.keys(p.years).length) return [...errors, "The pack has no years."];

  const checkSlabs = (where: string, slabs: Slab[] | undefined) => {
    if (!Array.isArray(slabs) || !slabs.length) return errors.push(`${where}: no slabs.`);
    let prev = 0;
    slabs.forEach((s, i) => {
      const last = i === slabs.length - 1;
      if (typeof s.rate !== "number" || s.rate < 0 || s.rate > 0.5) errors.push(`${where}: slab ${i + 1} rate ${s.rate} is not between 0 and 0.5.`);
      if (last ? s.upTo !== null : typeof s.upTo !== "number" || s.upTo <= prev) errors.push(`${where}: slab ${i + 1} limit is out of order${last ? " (the last slab must have upTo null)" : ""}.`);
      if (typeof s.upTo === "number") prev = s.upTo;
    });
  };
  const checkRegime = (where: string, r: RegimeRules) => {
    checkSlabs(`${where} general`, r.slabs?.general);
    for (const c of ["female", "senior", "superSenior"] as Category[]) if (r.slabs?.[c]) checkSlabs(`${where} ${c}`, r.slabs[c]);
    if (typeof r.cess !== "number" || r.cess < 0 || r.cess > 0.1) errors.push(`${where}: cess ${r.cess} is not between 0 and 0.1.`);
    if (!Array.isArray(r.surcharge)) errors.push(`${where}: surcharge must be a list.`);
    else r.surcharge.forEach((b, i) => {
      if (b.rate < 0 || b.rate > 0.5) errors.push(`${where}: surcharge band ${i + 1} rate ${b.rate} is not between 0 and 0.5.`);
      if (i && b.above <= r.surcharge[i - 1]!.above) errors.push(`${where}: surcharge bands must go up.`);
    });
    if (typeof r.standardDeduction !== "number" || r.standardDeduction < 0) errors.push(`${where}: standardDeduction is missing.`);
  };

  for (const [fy, y] of Object.entries(p.years)) {
    if (!/^\d{4}-\d{2}$/.test(fy) || Number(fy.slice(5)) !== (Number(fy.slice(2, 4)) + 1) % 100) {
      errors.push(`${fy}: the year must look like 2026-27.`);
      continue;
    }
    if (!y?.old) {
      errors.push(`${fy}: the old regime is missing.`);
      continue;
    }
    checkRegime(`${fy} old`, y.old);
    if (y.new) checkRegime(`${fy} new`, y.new);
  }
  if (errors.length) return errors;

  // Every year and regime must compute without errors at a range of incomes.
  for (const [fy, y] of Object.entries(p.years)) {
    for (const regime of (y.new ? ["old", "new"] : ["old"]) as Regime[]) {
      for (const income of [0, 250000, 700000, 1275000, 5500000, 25000000]) {
        try {
          const t = computeTax(income, { fy, regime, rules: p });
          if (!Number.isFinite(t.totalTax) || t.totalTax < 0) errors.push(`${fy} ${regime}: tax on ${income} is ${t.totalTax}.`);
        } catch (e) {
          errors.push(`${fy} ${regime}: ${(e as Error).message}`);
        }
      }
    }
  }
  return errors;
}

export interface RuleChange {
  fy: string;
  path: string;
  from: unknown;
  to: unknown;
}

/** What changed from one pack to the next, value by value, so the admin can check before publishing. */
export function diffRulePacks(before: RulePack | null, after: RulePack): RuleChange[] {
  const out: RuleChange[] = [];
  const walk = (fy: string, path: string, a: unknown, b: unknown) => {
    if (JSON.stringify(a) === JSON.stringify(b)) return;
    const isObj = (v: unknown) => v !== null && typeof v === "object";
    if (isObj(a) && isObj(b) && Array.isArray(a) === Array.isArray(b)) {
      const keys = new Set([...Object.keys(a as object), ...Object.keys(b as object)]);
      for (const k of keys) walk(fy, path ? `${path}.${k}` : k, (a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]);
      return;
    }
    out.push({ fy, path, from: a, to: b });
  };
  const years = new Set([...Object.keys(before?.years ?? {}), ...Object.keys(after.years)]);
  for (const fy of [...years].sort()) {
    const a = before?.years[fy];
    const b = after.years[fy];
    if (!a || !b) out.push({ fy, path: "", from: a ? "year present" : undefined, to: b ? "year added" : "year removed" });
    else walk(fy, "", a, b);
  }
  return out;
}
