import { getRulePack } from "@tax-consultant/engine";
import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import { bundledDaTables, type DaTable } from "./da";
import type { Employee, Office, SalaryYear } from "./model";

interface TaxDB extends DBSchema {
  offices: { key: string; value: Office };
  employees: { key: string; value: Employee; indexes: { byOffice: string } };
  salaries: { key: string; value: SalaryYear; indexes: { byEmployee: string } };
  daTables: { key: string; value: DaTable };
  meta: { key: string; value: { key: string; value: unknown } };
}

const MAIN_DB = "tax-consultant";
const QUICK_DB = "tax-consultant-quick";
let dbName = MAIN_DB;
let dbp: Promise<IDBPDatabase<TaxDB>> | null = null;

export function db() {
  dbp ??= openDB<TaxDB>(dbName, 1, {
    upgrade(d) {
      d.createObjectStore("offices", { keyPath: "id" });
      d.createObjectStore("employees", { keyPath: "id" }).createIndex("byOffice", "officeId");
      d.createObjectStore("salaries", { keyPath: "id" }).createIndex("byEmployee", "employeeId");
      d.createObjectStore("daTables", { keyPath: "state" });
      d.createObjectStore("meta", { keyPath: "key" });
    },
  });
  return dbp;
}

async function switchTo(name: string) {
  if (dbp) (await dbp).close();
  dbp = null;
  dbName = name;
}

async function deleteQuickDb() {
  await new Promise<void>((resolve) => {
    const r = indexedDB.deleteDatabase(QUICK_DB);
    r.onsuccess = r.onerror = r.onblocked = () => resolve();
  });
}

/** Quick mode (desktop, no login): work in a separate, empty database that is thrown away afterwards. */
export async function enterQuickDb() {
  await switchTo(QUICK_DB);
  if (dbp) (await dbp).close();
  await deleteQuickDb();
}

/** Leave quick mode: delete everything typed there and go back to the office data. */
export async function leaveQuickDb() {
  if (dbName !== QUICK_DB) return;
  await switchTo(MAIN_DB);
  await deleteQuickDb();
}

export const inQuickDb = () => dbName === QUICK_DB;

/** On start: throw away anything left from a quick-mode session that ended by closing the window. */
export async function discardLeftoverQuickDb() {
  if (dbName !== QUICK_DB) await deleteQuickDb();
}

/** For tests: forget the open connection. */
export function resetDbConnection() {
  dbp = null;
}

export const offices = {
  all: async () => (await db()).getAll("offices"),
  get: async (id: string) => (await db()).get("offices", id),
  put: async (o: Office) => void (await (await db()).put("offices", o)),
  async remove(id: string) {
    const d = await db();
    const emps = await d.getAllFromIndex("employees", "byOffice", id);
    const tx = d.transaction(["offices", "employees", "salaries"], "readwrite");
    for (const e of emps) {
      for (const k of await tx.objectStore("salaries").index("byEmployee").getAllKeys(e.id)) await tx.objectStore("salaries").delete(k);
      await tx.objectStore("employees").delete(e.id);
    }
    await tx.objectStore("offices").delete(id);
    await tx.done;
  },
};

export const employees = {
  forOffice: async (officeId: string) =>
    (await (await db()).getAllFromIndex("employees", "byOffice", officeId)).sort((a, b) => a.name.localeCompare(b.name)),
  put: async (e: Employee) => void (await (await db()).put("employees", e)),
  async remove(id: string) {
    const d = await db();
    const tx = d.transaction(["employees", "salaries"], "readwrite");
    for (const k of await tx.objectStore("salaries").index("byEmployee").getAllKeys(id)) await tx.objectStore("salaries").delete(k);
    await tx.objectStore("employees").delete(id);
    await tx.done;
  },
};

export const salaries = {
  get: async (employeeId: string, fy: string) => (await db()).get("salaries", `${employeeId}:${fy}`),
  put: async (s: SalaryYear) => void (await (await db()).put("salaries", s)),
  /** Financial years that have salary data for any of these employees. */
  async yearsFor(ids: string[]) {
    const d = await db();
    const years = new Set<string>();
    for (const id of ids) for (const k of await d.getAllKeysFromIndex("salaries", "byEmployee", id)) years.add(String(k).split(":").pop()!);
    return [...years].sort();
  },
  async forEmployees(ids: string[], fy: string) {
    const d = await db();
    return Promise.all(ids.map((id) => d.get("salaries", `${id}:${fy}`)));
  },
};

export const daTables = {
  /** DA tables: those built into the app, then any kept on this computer, then the admin's published rates (year by year). */
  async all(): Promise<DaTable[]> {
    const stored = await (await db()).getAll("daTables");
    const byState = new Map<string, DaTable>();
    for (const t of [...bundledDaTables, ...stored, ...(getRulePack().app?.daTables ?? [])]) {
      const prev = byState.get(t.state);
      byState.set(t.state, { state: t.state, years: { ...prev?.years, ...t.years } });
    }
    return [...byState.values()];
  },
  put: async (t: DaTable) => void (await (await db()).put("daTables", t)),
};

export const meta = {
  get: async <T,>(key: string) => (await (await db()).get("meta", key))?.value as T | undefined,
  set: async (key: string, value: unknown) => void (await (await db()).put("meta", { key, value })),
};
