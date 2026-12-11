import bundled from "../rules/tax-rules.json";
import type { Regime, RegimeRules, RulePack } from "./types.js";

/** Rules shipped inside the app. Apps replace these with a newer pack downloaded from the server. */
export const bundledRules = bundled as unknown as RulePack;

let active: RulePack = bundledRules;

export const SUPPORTED_SCHEMA = 1;

/** Install a rule pack downloaded from the server. Throws if the pack is not one this engine understands. */
export function setRulePack(pack: RulePack): void {
  if (pack.schemaVersion !== SUPPORTED_SCHEMA) {
    throw new Error(`Rule pack schema ${pack.schemaVersion} is not supported (expected ${SUPPORTED_SCHEMA})`);
  }
  for (const [fy, y] of Object.entries(pack.years)) {
    if (!/^\d{4}-\d{2}$/.test(fy) || !y.old?.slabs?.general?.length) {
      throw new Error(`Rule pack has an invalid entry for ${fy}`);
    }
  }
  active = pack;
}

export function getRulePack(): RulePack {
  return active;
}

export function listYears(pack: RulePack = active): string[] {
  return Object.keys(pack.years).sort();
}

export function getRegimeRules(fy: string, regime: Regime, pack: RulePack = active): RegimeRules {
  const year = pack.years[fy];
  if (!year) throw new Error(`No tax rules for FY ${fy}`);
  const rules = year[regime];
  if (!rules) throw new Error(`The ${regime} regime does not exist for FY ${fy}`);
  return rules;
}
