import { describe, expect, it } from "vitest";
import { newEmployee, newOffice, newSalaryYear, withDefaults, type SalaryYear } from "../src/model";
import { arrearYearOptions, computeBoth, computeFor, regimesFor } from "../src/statement";

const office = newOffice("2026-27");
const emp = { ...newEmployee(office.id), name: "Employee A", regime: "new" as const };

function employeeA(): SalaryYear {
  const y = withDefaults(newSalaryYear(emp.id, "2026-27"));
  y.arrears = { ...y.arrears, basic: 1728430, da: -63520, hra: 68491, other: 4140, gpf: 1518098 };
  y.extras.otherIncome.other = 75000;
  y.arrearYears = [
    { fy: "2020-21", regime: "new", totalIncome: 0, arrears: 32077 },
    { fy: "2021-22", regime: "new", totalIncome: 0, arrears: 576284 },
    { fy: "2022-23", regime: "new", totalIncome: 0, arrears: 577311 },
    { fy: "2023-24", regime: "new", totalIncome: 254420, arrears: 324693 },
    { fy: "2024-25", regime: "new", totalIncome: 463511, arrears: 124421 },
    { fy: "2025-26", regime: "new", totalIncome: 208120, arrears: 102755 },
  ];
  return y;
}

describe("statement and 10E from saved data", () => {
  it("gives the workbook's relief and tax payable for employee A", () => {
    const r = computeFor(office, emp, employeeA(), "new");
    expect(r.relief?.item1IncomeExcludingArrears).toBe(0);
    expect(r.relief?.item8Relief).toBe(111435);
    expect(r.statement.tax.totalTax).toBe(153408);
    expect(r.statement.relief89).toBe(111435);
    expect(r.statement.taxPayable).toBe(41973);
  });

  it("gives no relief when no earlier-year arrears are entered", () => {
    const y = employeeA();
    y.arrearYears = [];
    const r = computeFor(office, emp, y, "new");
    expect(r.relief).toBeNull();
    expect(r.statement.taxPayable).toBe(153408);
  });

  it("uses deductions only in the old regime, except employer NPS", () => {
    const y = withDefaults(newSalaryYear(emp.id, "2026-27"));
    y.months = y.months.map((m) => ({ ...m, basic: 80000, da: 28000, gpf: 8000, tds: 5000 }));
    y.extras.employerNps = 100000;
    y.extras.sec80D = 25000;
    y.extras.more80C.tuition = 40000;
    const [old, neu] = computeBoth(office, emp, y);
    expect(old!.regime).toBe("old");
    expect(old!.statement.totalSalary).toBe(12 * 108000 + 100000);
    expect(old!.statement.deductions.sec80C).toBe(136000); // 96,000 GPF + 40,000 tuition
    expect(old!.statement.deductions.sec80D).toBe(25000);
    expect(neu!.statement.deductions.sec80C).toBe(0);
    expect(neu!.statement.deductions.sec80CCD2).toBe(100000);
    expect(neu!.statement.taxPaid).toBe(60000);
  });

  it("offers earlier years back to FY 2000-01, with the new regime only from FY 2020-21", () => {
    const years = arrearYearOptions("2026-27");
    expect(years[0]).toBe("2000-01");
    expect(years.at(-1)).toBe("2025-26");
    expect(regimesFor("2005-06")).toEqual(["old"]);
    expect(regimesFor("2020-21")).toEqual(["old", "new"]);
  });

  it("reads salary years saved before deductions existed", () => {
    const y = newSalaryYear(emp.id, "2026-27");
    delete y.extras;
    delete y.arrearYears;
    const r = computeFor(office, emp, y, "new");
    expect(r.statement.totalIncome).toBe(0);
  });
});
