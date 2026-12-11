import { describe, expect, it } from "vitest";
import { bundledRules, diffRulePacks, validateRulePack, type RulePack } from "../src/index.js";

const clone = (): RulePack => JSON.parse(JSON.stringify(bundledRules));

describe("rule pack checks", () => {
  it("accepts the bundled rules", () => {
    expect(validateRulePack(bundledRules)).toEqual([]);
  });

  it("catches wrong values", () => {
    const p = clone();
    p.years["2026-27"]!.new!.cess = 4;
    p.years["2026-27"]!.new!.slabs.general[1]!.upTo = 100;
    p.years["2030-3"] = p.years["2026-27"]!;
    const errs = validateRulePack(p).join(" | ");
    expect(errs).toMatch(/2026-27 new: cess 4/);
    expect(errs).toMatch(/slab 2 limit is out of order/);
    expect(errs).toMatch(/2030-3: the year must look like/);
    expect(validateRulePack({ schemaVersion: 2 })[0]).toMatch(/schemaVersion/);
  });

  it("lists what changed", () => {
    const p = clone();
    p.rulesVersion = "next";
    p.years["2026-27"]!.new!.standardDeduction = 100000;
    p.years["2027-28"] = p.years["2026-27"]!;
    const d = diffRulePacks(bundledRules, p);
    expect(d).toContainEqual({ fy: "2026-27", path: "new.standardDeduction", from: 75000, to: 100000 });
    expect(d.some((c) => c.fy === "2027-28" && c.to === "year added")).toBe(true);
    expect(diffRulePacks(bundledRules, bundledRules)).toEqual([]);
  });
});

describe("old senior citizen slabs", () => {
  it("FY 2005-06: income above the senior exemption is taxed at 20%", async () => {
    const { computeTax } = await import("../src/index.js");
    const t = computeTax(200000, { fy: "2005-06", regime: "old", category: "senior" });
    expect(t.slabTax).toBe(3000);
  });
});
