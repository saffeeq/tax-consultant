import { describe, expect, it } from "vitest";
import { computeRelief89, computeStatement } from "../src/index.js";

// Employee A from the workbook (name and PAN removed). All arrears belong to earlier years.
const employeeA = {
  fy: "2026-27",
  regime: "new" as const,
  incomeExcludingArrears: 0,
  years: [
    { fy: "2020-21", regime: "new" as const, totalIncome: 0, arrears: 32077 },
    { fy: "2021-22", regime: "new" as const, totalIncome: 0, arrears: 576284 },
    { fy: "2022-23", regime: "new" as const, totalIncome: 0, arrears: 577311 },
    { fy: "2023-24", regime: "new" as const, totalIncome: 254420, arrears: 324693 },
    { fy: "2024-25", regime: "new" as const, totalIncome: 463511, arrears: 124421 },
    { fy: "2025-26", regime: "new" as const, totalIncome: 208120, arrears: 102755 },
  ],
};

describe("Form 10E relief u/s 89(1)", () => {
  it("matches the workbook for employee A", () => {
    const r = computeRelief89(employeeA);
    expect(r.item2Arrears).toBe(1737541);
    expect(r.item4TaxOnIncreased).toBe(153408);
    expect(r.item5TaxOnIncome).toBe(0);
    expect(r.item7TableATotal).toBe(41973);
    expect(r.item8Relief).toBe(111435);
    expect(r.tableA.map((x) => x.difference)).toEqual([0, 20933, 21040, 0, 0, 0]);
  });

  it("gives no relief when the arrears cause no tax this year (10E-2)", () => {
    const r = computeRelief89({
      fy: "2026-27",
      regime: "new",
      incomeExcludingArrears: 900000,
      years: [
        { fy: "2003-04", regime: "old", totalIncome: 120000, arrears: 40000 },
        { fy: "2009-10", regime: "old", totalIncome: 250000, arrears: 60000 },
      ],
    });
    expect(r.item6TaxOnArrears).toBe(0);
    expect(r.item7TableATotal).toBe(16210);
    expect(r.item8Relief).toBe(0);
  });

  it("10E-3: relief never goes below zero", () => {
    const r = computeRelief89({
      fy: "2026-27",
      regime: "new",
      incomeExcludingArrears: 1500000,
      years: [
        { fy: "2016-17", regime: "old", totalIncome: 420000, arrears: 90000 },
        { fy: "2019-20", regime: "old", totalIncome: 600000, arrears: 110000 },
      ],
    });
    expect(r.item6TaxOnArrears).toBe(36400);
    expect(r.item7TableATotal).toBe(38330);
    expect(r.item8Relief).toBe(0);
  });
});

describe("annual statement", () => {
  it("reproduces employee A's new regime statement", () => {
    const s = computeStatement({
      fy: "2026-27",
      regime: "new",
      salary: { grossSalary: 1737541, basicPlusDa: 1664910 },
      otherIncome: { other: 75000 },
      deductions: { sec80C: 1519898 },
      relief89: 111435,
    });
    expect(s.standardDeduction).toBe(75000);
    expect(s.netSalary).toBe(1662541);
    expect(s.grossTotalIncome).toBe(1737541);
    expect(s.deductions.total).toBe(0); // 80C is not allowed in the new regime
    expect(s.tax.slabTax).toBe(147508);
    expect(s.tax.cess).toBe(5900);
    expect(s.tax.totalTax).toBe(153408);
    expect(s.taxPayable).toBe(41973);
    expect(s.balance).toBe(41973);
  });

  it("old regime: HRA, standard deduction, profession tax and 80C cap", () => {
    const s = computeStatement({
      fy: "2026-27",
      regime: "old",
      salary: { grossSalary: 900000, basicPlusDa: 700000, hraReceived: 60000, rentPaid: 120000, metro: false },
      professionTax: 2500,
      deductions: { sec80C: 200000, sec80CCD1B: 60000 },
    });
    expect(s.hraExemption).toBe(50000); // least of 60,000 / 120,000 - 70,000 / 2,80,000
    expect(s.netSalary).toBe(900000 - 50000 - 50000 - 2500);
    expect(s.deductions.sec80C).toBe(150000);
    expect(s.deductions.sec80CCD1B).toBe(50000);
    expect(s.totalIncome).toBe(797500 - 200000);
  });
});
