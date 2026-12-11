import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { computeTax, listYears, roundAmount } from "../src/index.js";
import type { Category, Regime } from "../src/index.js";

const csv = readFileSync(new URL("./fixtures/test-cases.csv", import.meta.url), "utf8").trim().split("\n");
const header = csv[0]!.split(",");
const rows = csv.slice(1).map((line) => {
  const cells = line.match(/("([^"]|"")*"|[^,]*)(,|$)/g)!.map((c) => c.replace(/,$/, "").replace(/^"|"$/g, ""));
  return Object.fromEntries(header.map((h, i) => [h, cells[i] ?? ""]));
});

describe("tax on total income: Stage 1 test cases", () => {
  for (const r of rows.filter((r) => r.type === "tax")) {
    it(`${r.id}: FY ${r.fy} ${r.regime} ${r.category} on ${r.taxable_income}`, () => {
      const t = computeTax(Number(r.taxable_income), { fy: r.fy!, regime: r.regime as Regime, category: r.category as Category });
      expect(t.totalTax).toBe(Number(r.expected_total_tax));
    });
  }
});

describe("rules coverage", () => {
  it("has every year from FY 2000-01 to FY 2026-27", () => {
    const years = listYears();
    expect(years[0]).toBe("2000-01");
    expect(years.at(-1)).toBe("2026-27");
    expect(years).toHaveLength(27);
  });
  it("new regime exists only from FY 2020-21", () => {
    expect(() => computeTax(500000, { fy: "2019-20", regime: "new" })).toThrow();
    expect(computeTax(500000, { fy: "2020-21", regime: "new" }).totalTax).toBe(0);
  });
});

describe("rebate and marginal relief", () => {
  it("FY 2026-27 new regime: no tax up to 12 lakh", () => {
    expect(computeTax(1200000, { fy: "2026-27", regime: "new" }).totalTax).toBe(0);
  });
  it("FY 2026-27 new regime: tax just above 12 lakh is limited to the excess", () => {
    const t = computeTax(1210000, { fy: "2026-27", regime: "new" });
    expect(t.slabTax - t.rebate87A).toBe(10000);
  });
  it("surcharge marginal relief at 50 lakh", () => {
    const at = computeTax(5000000, { fy: "2026-27", regime: "old" });
    const above = computeTax(5001000, { fy: "2026-27", regime: "old" });
    const beforeCess = (t: typeof at) => t.totalTax - t.cess;
    expect(beforeCess(above) - beforeCess(at)).toBeLessThanOrEqual(1000);
  });
  it("manual 88 rebate applies only to years that allow it", () => {
    const with88 = computeTax(180000, { fy: "2004-05", regime: "old", manualRebate: 10000 });
    expect(with88.manualRebate).toBe(10000);
    const ignored = computeTax(500000, { fy: "2012-13", regime: "old", manualRebate: 10000 });
    expect(ignored.manualRebate).toBe(0);
  });
});

describe("rounding", () => {
  it("defaults to no rounding", () => {
    expect(roundAmount(41973)).toBe(41973);
  });
  it("supports nearest and next ten", () => {
    expect(roundAmount(41973, "nearest10")).toBe(41970);
    expect(roundAmount(41973, "next10")).toBe(41980);
  });
});
