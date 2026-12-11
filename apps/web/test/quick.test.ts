import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { enterQuickDb, inQuickDb, leaveQuickDb, offices } from "../src/db";
import { newOffice } from "../src/model";

describe("quick mode storage", () => {
  it("keeps quick-mode entries apart from office data and deletes them on leaving", async () => {
    const real = { ...newOffice(), name: "Real School" };
    await offices.put(real);

    await enterQuickDb();
    expect(inQuickDb()).toBe(true);
    expect(await offices.all()).toEqual([]);
    await offices.put({ ...newOffice(), name: "Quick statement" });

    await leaveQuickDb();
    expect(inQuickDb()).toBe(false);
    expect((await offices.all()).map((o) => o.name)).toEqual(["Real School"]);

    await enterQuickDb();
    expect(await offices.all()).toEqual([]);
    await leaveQuickDb();
  });
});

describe("version check", () => {
  it("compares versions number by number", async () => {
    const { isNewer } = await import("../src/platform");
    expect(isNewer("0.10.0", "0.9.3")).toBe(true);
    expect(isNewer("0.2.0", "0.2.0")).toBe(false);
    expect(isNewer("0.2.1", "0.3")).toBe(false);
    expect(isNewer("1.0", "0.9.9")).toBe(true);
  });
});
