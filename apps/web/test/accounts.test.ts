import "fake-indexeddb/auto";
import { openDB } from "idb";
import { describe, expect, it } from "vitest";
import { claimLegacyData, closeAccountDb, legacyDataSize, offices, openAccountDb } from "../src/db";
import { newOffice } from "../src/model";

describe("each login has its own data", () => {
  it("does not show one login's offices to another", async () => {
    await openAccountDb(101);
    await offices.put({ ...newOffice(), name: "Office of login A" });
    await openAccountDb(102);
    expect(await offices.all()).toEqual([]);
    await offices.put({ ...newOffice(), name: "Office of login B" });
    await closeAccountDb();
    expect(await offices.all()).toEqual([]);
    await openAccountDb(101);
    expect((await offices.all()).map((o) => o.name)).toEqual(["Office of login A"]);
  });

  it("offers data saved before the update to one login only", async () => {
    // The shared database used before 0.7.
    const old = await openDB("tax-consultant", 1, {
      upgrade(d) {
        d.createObjectStore("offices", { keyPath: "id" });
        d.createObjectStore("employees", { keyPath: "id" }).createIndex("byOffice", "officeId");
        d.createObjectStore("salaries", { keyPath: "id" }).createIndex("byEmployee", "employeeId");
        d.createObjectStore("daTables", { keyPath: "state" });
        d.createObjectStore("meta", { keyPath: "key" });
      },
    });
    await old.put("offices", { ...newOffice(), id: "old-1", name: "Office from before" });
    old.close();

    await openAccountDb(201);
    expect(await legacyDataSize()).toBe(1);
    await claimLegacyData();
    expect((await offices.all()).map((o) => o.name)).toEqual(["Office from before"]);
    await openAccountDb(202);
    expect(await legacyDataSize()).toBe(0);
    expect(await offices.all()).toEqual([]);
  });
});
