import { describe, expect, it } from "vitest";
import { importTdsConsultant } from "../src/importExcel";
import { newEmployee, newOffice, newSalaryYear, withDefaults } from "../src/model";
import { annexureII, consolidated, employeeReport, quarters } from "../src/reports";
import { rupeesInWords } from "../src/words";
import { colIndex, readXlsx } from "../src/xlsx/read";
import { colName, writeXlsx, type Cell } from "../src/xlsx/write";

const office = newOffice("2026-27");

function sampleYear(id: string) {
  const y = withDefaults(newSalaryYear(id, "2026-27"));
  y.months = y.months.map((m) => ({ ...m, basic: 120000, da: 42000, hra: 2000, gpf: 5000, tds: 4000 }));
  y.festivalAllowance = 3000;
  y.lumpSumMonth = 5; // paid with August salary -> Q2
  return y;
}

describe("amount in words", () => {
  it("uses lakh and crore", () => {
    expect(rupeesInWords(153408)).toBe("One Lakh Fifty Three Thousand Four Hundred Eight");
    expect(rupeesInWords(12000000)).toBe("One Crore Twenty Lakh");
    expect(rupeesInWords(0)).toBe("Zero");
  });
});

describe("reports", () => {
  const emp = { ...newEmployee(office.id), name: "SAMPLE ONE", pan: "AAAPA1111A" };
  const r = employeeReport(office, emp, sampleYear(emp.id));

  it("splits salary and TDS by quarter, March salary in Q1", () => {
    const q = quarters(r.year);
    expect(q.map((x) => x.paid)).toEqual([492000, 495000, 492000, 492000]);
    expect(q.reduce((a, x) => a + x.paid, 0)).toBe(r.s.totalSalary);
    expect(q.map((x) => x.tds)).toEqual([12000, 12000, 12000, 12000]);
  });

  it("spreads the balance over the remaining months in the consolidated statement", () => {
    const [c] = consolidated([r], 9); // December salary: 9 months deducted so far
    expect(c!.deducted).toBe(36000);
    expect(c!.balance).toBe(r.s.taxPayable - 36000);
    expect(c!.balance).toBeGreaterThan(0);
    expect(c!.thisMonth).toBe(Math.ceil(c!.balance / 3));
  });

  it("builds Annexure II rows that add up", () => {
    const a = annexureII(office, [r]);
    const row = a.rows[0]!;
    const col = (h: string) => row[a.header.indexOf(h)];
    expect(row).toHaveLength(a.header.length);
    expect(col("PAN of the employee")).toBe("AAAPA1111A");
    expect(col("Date from")).toBe("01/04/2026");
    expect(col("Net tax liability")).toBe(r.s.taxPayable);
    expect(col("Total TDS")).toBe(48000);
    expect(col("Shortfall (+) / excess (-)")).toBe(r.s.taxPayable - 48000);
  });
});

describe("xlsx", () => {
  it("reads back what it writes", () => {
    const wb = readXlsx(writeXlsx([{ name: "One", rows: [["A & B", 12.5], [null, "x<y>"], [], ["last", -3]] }]));
    expect(wb.sheets[0]!.name).toBe("One");
    expect(wb.sheets[0]!.rows[0]).toEqual(["A & B", 12.5]);
    expect(wb.sheets[0]!.rows[1]![1]).toBe("x<y>");
    expect(wb.sheets[0]!.rows[3]).toEqual(["last", -3]);
    expect(colName(colIndex("HL"))).toBe("HL");
  });

  it("refuses old .xls files with a clear message", () => {
    expect(() => readXlsx(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]))).toThrow(/save it as .xlsx/);
  });
});

describe("import from the Excel tool", () => {
  it("reads office, staff and monthly salary from a Data6 sheet", () => {
    const rows: Cell[][] = [];
    const put = (r: number, ref: string, v: Cell) => ((rows[r] ??= [])[colIndex(ref)] = v);
    put(1, "A", "SAMPLE SCHOOL"); put(1, "B", "SAMPLE TOWN"); put(1, "C", "abcd12345e");
    put(18, "B", "2026-2027");
    const emps = [
      ["SAMPLE ONE", "HSA", "", "AAAPA1111A", "Below 60", "Female", "Owned", "Metro", 111111, "New"],
      ["SAMPLE TWO", "Clerk", "", "AAAPB2222B", "Senior", "Male", "Rented", "Non Metro", 222222, "Old"],
    ];
    emps.forEach((e, i) => {
      const r = 22 + i;
      ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"].forEach((c, j) => put(r, c, e[j] as Cell));
      ["CA", "Other", "SLI", "GIS", "GPAIS", "Medisep"].forEach((l, j) => put(r, colName(colIndex("K") + j), l));
    });
    // Second employee: March block (BY..CK) and TDS for March (BM); rent paid; 80D in Tax Relief-1.
    const block = [40000, 14000, 1000, 0, 0, 0, 4000, 0, 500, 300, 0, 750, 0];
    block.forEach((v, j) => put(23, colName(colIndex("BY") + j), v));
    put(23, "BM", 2500);
    put(23, "AE", 96000);
    put(23, "AL", "80D"); put(23, "AN", 25000);
    put(23, "AO", "80CCH"); put(23, "AQ", 1000);
    const wb = readXlsx(writeXlsx([{ name: "Home", rows: [["x"]] }, { name: "Data6", rows }]));
    const r = importTdsConsultant(wb);
    expect(r.office).toMatchObject({ name: "SAMPLE SCHOOL", place: "SAMPLE TOWN", tan: "ABCD12345E", fy: "2026-27" });
    expect(r.employees).toHaveLength(2);
    expect(r.employees[0]).toMatchObject({ gender: "female", metro: true, regime: "new", category: "general", pen: "111111" });
    expect(r.employees[1]).toMatchObject({ residence: "rented", regime: "old", category: "senior" });
    const m = r.salaries[1]!.months[0]!;
    expect(m).toMatchObject({ basic: 40000, da: 14000, daRate: 0.35, hra: 1000, gpf: 4000, sli: 500, gis: 300, medisep: 750, tds: 2500 });
    expect(r.salaries[1]!.rentPaid).toBe(96000);
    expect(r.salaries[1]!.extras!.sec80D).toBe(25000);
    expect(r.warnings.join(" ")).toMatch(/80CCH/);
  });

  it("rejects a workbook without Data6", () => {
    expect(() => importTdsConsultant(readXlsx(writeXlsx([{ name: "Sheet1", rows: [] }])))).toThrow(/Data6/);
  });
});
