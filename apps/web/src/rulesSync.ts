import { diffRulePacks, getRulePack, setRulePack, type RulePack } from "@tax-consultant/engine";
import { auth } from "./api";
import { meta } from "./db";

export interface RulesUpdate {
  version: string;
  /** Financial years whose rules changed in the update just installed (empty if nothing new arrived). */
  changedYears: string[];
}

/** Load the last downloaded rule pack (works offline), then check the server for a newer one. */
export async function syncRules(token: string): Promise<RulesUpdate> {
  const saved = await meta.get<RulePack>("rulePack");
  if (saved && saved.rulesVersion !== getRulePack().rulesVersion) {
    try {
      setRulePack(saved);
    } catch {
      /* keep the bundled rules if the saved pack is unusable */
    }
  }
  let changedYears: string[] = [];
  try {
    const { rulesVersion } = await auth.ping(token);
    if (rulesVersion && rulesVersion !== getRulePack().rulesVersion) {
      const before = getRulePack();
      const pack = (await auth.latestRules()) as RulePack;
      setRulePack(pack);
      await meta.set("rulePack", pack);
      changedYears = [...new Set(diffRulePacks(before, pack).map((c) => c.fy))];
    }
  } catch {
    /* offline: carry on with what we have */
  }
  return { version: getRulePack().rulesVersion, changedYears };
}
