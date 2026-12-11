import { describe, expect, it } from "vitest";
import { computeStatement } from "@tax-consultant/engine";
import { bundledDaTables, daScales } from "../src/da";
import { newSalaryYear } from "../src/model";
import { annualTotals, copyForward, fillDa, toSalaryInput } from "../src/salary";

describe("salary grid", () => {
  it("fills DA from the Kerala table and copies a month forward", () => {
    let y = newSalaryYear("e1", "2026-27");
    y.months[0] = { ...y.months[0]!, basic: 50000, hra: 2000, gpf: 5000, tds: 1000 };
    y = copyForward(y, 0);
    expect(y.months[11]!.basic).toBe(50000);
    expect(y.months[11]!.tds).toBe(0); // TDS is not copied
    const scales = daScales(bundledDaTables, "Kerala", "2026-27");
    expect(scales).toHaveLength(4);
    y = fillDa(y, scales[0]!.rates);
    expect(y.months[0]!.da).toBe(17500); // 35% of 50,000
    const t = annualTotals(y);
    expect(t.grossSalary).toBe(12 * (50000 + 17500 + 2000));
    expect(t.basicPlusDa).toBe(12 * 67500);
    expect(t.sec80CFromSalary).toBe(12 * 5000);
    expect(t.tds).toBe(1000);
  });

  it("feeds the engine: employee A's arrears give the workbook's tax", () => {
    const y = newSalaryYear("a", "2026-27");
    y.arrears = { ...y.arrears, basic: 1728430, da: -63520, hra: 68491, other: 4140, gpf: 1518098 };
    const s = computeStatement({ fy: "2026-27", regime: "new", salary: toSalaryInput(y, false), otherIncome: { other: 75000 } });
    expect(s.totalSalary).toBe(1737541);
    expect(s.tax.totalTax).toBe(153408);
  });

  it("has DA tables for FY 2016-17 to 2027-28", () => {
    const years = Object.keys(bundledDaTables[0]!.years);
    expect(years[0]).toBe("2016-17");
    expect(years.at(-1)).toBe("2027-28");
  });
});

describe("salary entry grid", () => {
  const ctx = { daRates: Array(12).fill(0.35) as number[], hraRate: 0.1 };
  it("works out DA and HRA from basic pay, and keeps typed amounts and percentages", async () => {
    const { applyTyped, recalcRow, fillDown, recalcYear, withArrearItems, clearSalary } = await import("../src/salary");
    let y = newSalaryYear("e1", "2026-27");
    y.months[0] = recalcRow(applyTyped(y.months[0]!, "basic", "50000"), 0, ctx);
    expect(y.months[0]!.da).toBe(17500);
    expect(y.months[0]!.hra).toBe(5000);
    y.months[0] = recalcRow(applyTyped(y.months[0]!, "da", "38%"), 0, ctx);
    expect(y.months[0]!.da).toBe(19000);
    y.months[0] = recalcRow(applyTyped(y.months[0]!, "hra", "4200"), 0, ctx);
    y.months[0] = recalcRow(applyTyped(y.months[0]!, "basic", "60000"), 0, ctx);
    expect(y.months[0]!.da).toBe(22800); // still 38%
    expect(y.months[0]!.hra).toBe(4200); // typed amount kept
    y = fillDown(y, "basic", 0, ctx);
    expect(y.months[11]!.basic).toBe(60000);
    expect(y.months[11]!.da).toBe(21000); // header rate 35%
    y = recalcYear(y, { ...ctx, hraRate: 0.08 }, "hra");
    expect(y.months[0]!.hra).toBe(4800);
    y.months[0] = recalcRow(applyTyped(y.months[0]!, "da", ""), 0, ctx);
    expect(y.months[0]!.da).toBe(21000); // cleared cell goes back to header rate
    const blank = { ...newSalaryYear("x", "2026-27").arrears };
    y = withArrearItems(y, [{ label: "a", row: { ...blank, basic: 1000, da: 70 } }, { label: "b", row: { ...blank, basic: 500, gpf: 100 } }]);
    expect(y.arrears.basic).toBe(1500);
    expect(y.arrears.gpf).toBe(100);
    y = clearSalary(y);
    expect(annualTotals(y).grossSalary).toBe(0);
  });
});
