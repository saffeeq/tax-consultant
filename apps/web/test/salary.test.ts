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
    expect(y.months[7]!.da).toBe(18500); // 37% from October 2026
    expect(t.grossSalary).toBe(12 * (50000 + 2000) + 7 * 17500 + 5 * 18500);
    expect(t.basicPlusDa).toBe(12 * 50000 + 7 * 17500 + 5 * 18500);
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

describe("other income and deductions", () => {
  it("adds up deposit, deduction and mediclaim rows into the statement fields", async () => {
    const { syncExtras, mediclaimAllowed } = await import("../src/otherIncome");
    const { withDefaults, newEmployee } = await import("../src/model");
    const emp = { ...newEmployee("o"), regime: "old" as const };
    let y = withDefaults(newSalaryYear(emp.id, "2025-26"));
    y = { ...y, extras: { ...y.extras,
      fdRows: [{ bank: "SBI", interest: 12000, tds: 1200 }, { bank: "KSFE", interest: 8000, tds: 0 }],
      reliefRows: [{ section: "80G", description: "CMDRF", amount: 5000 }, { section: "80G", description: "Temple", amount: 1000 }, { section: "80E", description: "Loan", amount: 20000 }],
      disability80U: { on: true, severe: false },
      mediclaim: { selfSenior: false, parentsSenior: true, rows: [
        { who: "self", kind: "insurance", label: "", amount: 20000 }, { who: "self", kind: "checkup", label: "", amount: 4000 },
        { who: "parents", kind: "insurance", label: "", amount: 60000 }, { who: "parents", kind: "checkup", label: "", amount: 3000 }] },
    } };
    y = syncExtras(y, emp, 6000);
    expect(y.extras.otherIncome.fdInterest).toBe(20000);
    expect(y.extras.fdTds).toBe(1200);
    expect(y.extras.sec80G).toBe(6000);
    expect(y.extras.sec80E).toBe(20000);
    expect(y.extras.sec80U).toBe(75000);
    const m = mediclaimAllowed(y.extras, 6000, "2025-26");
    expect(m.self).toBe(25000); // 6,000 Medisep + 20,000 + 4,000 checkup, capped at 25,000
    expect(m.parents).toBe(50000); // senior limit; checkup room used up to 1,000 only
    expect(y.extras.sec80D).toBe(75000 - 6000);
  });
});

describe("named heads under Other / Others", () => {
  it("keeps the total in other and moves a typed amount into the first head", async () => {
    const { setHeads, setHeadAmount, headAmount } = await import("../src/salary");
    const { newSalaryYear } = await import("../src/model");
    let y = newSalaryYear("e1", "2026-27");
    y.months[0] = { ...y.months[0]!, other: 500 };
    y = setHeads(y, "earnings", ["Special allowance"]);
    expect(headAmount(y.months[0]!, "earnings", "Special allowance")).toBe(500);
    y = setHeads(y, "earnings", ["Special allowance", "Spark allowance"]);
    y.months[0] = setHeadAmount(y.months[0]!, "earnings", "Spark allowance", 300);
    expect(y.months[0]!.other).toBe(800);
    y = setHeads(y, "earnings", ["Spark allowance"]);
    expect(y.months[0]!.other).toBe(300);
    y = setHeads(y, "earnings", []);
    expect(y.months[0]!.other).toBe(300);
    expect(y.months[0]!.otherItems).toBeUndefined();
  });
});

describe("HRA limit", () => {
  it("limits HRA to the rate x Rs 1,00,000", async () => {
    const { hraFor } = await import("../src/salary");
    expect(hraFor(80000, 0.1)).toBe(8000);
    expect(hraFor(118100, 0.1)).toBe(10000);
    expect(hraFor(150000, 0.08)).toBe(8000);
    expect(hraFor(120000, 0.06)).toBe(6000);
    expect(hraFor(166800, 0.04)).toBe(4000);
    expect(hraFor(50000, 0.04)).toBe(2000);
    expect(hraFor(50000, 0)).toBe(0);
  });
});
