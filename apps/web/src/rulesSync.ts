import { diffRulePacks, getRulePack, setRulePack, type RulePack } from "@tax-consultant/engine";
import { auth, session } from "./api";
import { meta } from "./db";
import { applyAppSettings } from "./settings";

export interface RulesUpdate {
  version: string;
  /** Financial years whose rules changed in the update just installed (empty if nothing new arrived). */
  changedYears: string[];
  /** The server said the sign-in is no longer valid (expired after 30 days without use, or account disabled). */
  signedOut?: boolean;
}

/** Load the last downloaded rule pack (works offline), then check the server for a newer one. */
export async function syncRules(token: string | null): Promise<RulesUpdate> {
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
    let rulesVersion: string | null;
    if (token) {
      const r = await auth.ping(token);
      rulesVersion = r.rulesVersion;
      if (r.token) session.renew(r.token);
    } else {
      // Quick mode has no sign-in: just look at the latest published rules.
      rulesVersion = ((await auth.latestRules()) as RulePack).rulesVersion;
    }
    if (rulesVersion && rulesVersion !== getRulePack().rulesVersion) {
      const before = getRulePack();
      const pack = (await auth.latestRules()) as RulePack;
      setRulePack(pack);
      await meta.set("rulePack", pack);
      changedYears = [...new Set(diffRulePacks(before, pack).map((c) => c.fy))];
    }
  } catch (e) {
    // Offline: carry on with what we have. 401: the sign-in has expired.
    applyAppSettings();
    if ((e as { status?: number }).status === 401) return { version: getRulePack().rulesVersion, changedYears, signedOut: true };
  }
  applyAppSettings();
  return { version: getRulePack().rulesVersion, changedYears };
}
