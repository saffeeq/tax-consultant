import { describe, expect, it } from "vitest";
import { carryOverYear, nextFy, prevFy } from "../src/carryOver";
import { newSalaryYear } from "../src/model";

describe("next financial year", () => {
  it("names the years", () => {
    expect(nextFy("2026-27")).toBe("2027-28");
    expect(nextFy("1999-00")).toBe("2000-01");
    expect(prevFy("2000-01")).toBe("1999-00");
  });

  it("carries the last basic pay and regular items into every month", () => {
    const prev = newSalaryYear("e1", "2026-27");
    prev.months[10] = { ...prev.months[10]!, basic: 40000, daRate: 0.1, da: 4000, gpf: 3000, lic: 500, tds: 2000 };
    prev.months[11] = { ...prev.months[11]!, basic: 41200, daRate: 0.1, da: 4120, gpf: 3000, lic: 500, tds: 2500, other: 900 };
    prev.extras!.landlordName = "SAMPLE OWNER";
    const y = carryOverYear(prev, "e1", "2027-28");
    expect(y.id).toBe("e1:2027-28");
    expect(y.months.every((m) => m.basic === 41200 && m.gpf === 3000 && m.lic === 500 && m.tds === 0 && m.other === 0)).toBe(true);
    expect(y.months[0]!.da).toBe(4120);
    expect(y.extras!.landlordName).toBe("SAMPLE OWNER");
    const withRates = carryOverYear(prev, "e1", "2027-28", Array(12).fill(0.2));
    expect(withRates.months[5]!.da).toBe(8240);
  });

  it("starts empty when there was no salary", () => {
    expect(carryOverYear(undefined, "e2", "2027-28").months[0]!.basic).toBe(0);
  });
});
