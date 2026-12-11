import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { exportAll, importAll, parseBackup } from "../src/backup";
import { daTables, employees, offices, salaries } from "../src/db";
import { newEmployee, newOffice, newSalaryYear } from "../src/model";

describe("browser storage and backup", () => {
  it("saves offices, employees and salary, and round-trips a backup", async () => {
    const o = { ...newOffice(), name: "Test School" };
    await offices.put(o);
    const e = { ...newEmployee(o.id), name: "EMPLOYEE A", pan: "AAAAA1111A" };
    await employees.put(e);
    const s = newSalaryYear(e.id, o.fy);
    s.months[0]!.basic = 40000;
    await salaries.put(s);

    expect((await employees.forOffice(o.id)).map((x) => x.name)).toEqual(["EMPLOYEE A"]);
    expect((await salaries.get(e.id, o.fy))!.months[0]!.basic).toBe(40000);
    expect((await daTables.all()).map((t) => t.state)).toContain("Kerala");

    const backup = await exportAll();
    const text = JSON.stringify(backup);
    await offices.remove(o.id);
    expect(await employees.forOffice(o.id)).toEqual([]);
    expect(await salaries.get(e.id, o.fy)).toBeUndefined();

    await importAll(parseBackup(text), "replace");
    expect((await offices.all()).map((x) => x.name)).toEqual(["Test School"]);
    expect((await salaries.get(e.id, o.fy))!.months[0]!.basic).toBe(40000);
  });

  it("rejects files that are not backups", () => {
    expect(() => parseBackup("{}")).toThrow(/not a Tax Consultant backup/);
    expect(() => parseBackup("hello")).toThrow(/not a Tax Consultant backup/);
  });
});
