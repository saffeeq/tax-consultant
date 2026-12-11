import { getRulePack, setRulePack, type RulePack } from "@tax-consultant/engine";
import { auth } from "./api";
import { meta } from "./db";

/** Load the last downloaded rule pack (works offline), then check the server for a newer one. */
export async function syncRules(token: string): Promise<string> {
  const saved = await meta.get<RulePack>("rulePack");
  if (saved && saved.rulesVersion !== getRulePack().rulesVersion) {
    try {
      setRulePack(saved);
    } catch {
      /* keep the bundled rules if the saved pack is unusable */
    }
  }
  try {
    const { rulesVersion } = await auth.ping(token);
    if (rulesVersion && rulesVersion !== getRulePack().rulesVersion) {
      const pack = (await auth.latestRules()) as RulePack;
      setRulePack(pack);
      await meta.set("rulePack", pack);
    }
  } catch {
    /* offline: carry on with what we have */
  }
  return getRulePack().rulesVersion;
}
