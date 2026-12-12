import { getRulePack } from "@tax-consultant/engine";
import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import { bundledDaTables, type DaTable } from "./da";
import type { Employee, Office, SalaryYear } from "./model";
import { modeOf } from "./salary";

interface TaxDB extends DBSchema {
  offices: { key: string; value: Office };
  employees: { key: string; value: Employee; indexes: { byOffice: string } };
  salaries: { key: string; value: SalaryYear; indexes: { byEmployee: string } };
  daTables: { key: string; value: DaTable };
  meta: { key: string; value: { key: string; value: unknown } };
}

/** Before 0.7 every login on a computer shared this one database. It is offered once to the next login (see legacyDataSize). */
const LEGACY_DB = "tax-consultant";
const QUICK_DB = "tax-consultant-quick";
/** Used only while nobody is signed in; nothing is saved there. */
const SIGNED_OUT_DB = "tax-consultant-signed-out";
let dbName = SIGNED_OUT_DB;
let dbp: Promise<IDBPDatabase<TaxDB>> | null = null;

const STORES = ["offices", "employees", "salaries", "daTables", "meta"] as const;

function open(name: string) {
  return openDB<TaxDB>(name, 1, {
    upgrade(d) {
      d.createObjectStore("offices", { keyPath: "id" });
      d.createObjectStore("employees", { keyPath: "id" }).createIndex("byOffice", "officeId");
      d.createObjectStore("salaries", { keyPath: "id" }).createIndex("byEmployee", "employeeId");
      d.createObjectStore("daTables", { keyPath: "state" });
      d.createObjectStore("meta", { keyPath: "key" });
    },
  });
}

export function db() {
  dbp ??= open(dbName);
  return dbp;
}

function deleteDb(name: string) {
  return new Promise<void>((resolve) => {
    const r = indexedDB.deleteDatabase(name);
    r.onsuccess = r.onerror = r.onblocked = () => resolve();
  });
}

/** The database name for one login. Each login on this computer (or browser) sees only its own data. */
export const accountDbName = (userId: number) => `tax-consultant-user-${userId}`;

/** Switch to the signed-in login's own data. */
export async function openAccountDb(userId: number) {
  await switchTo(accountDbName(userId));
}

/** Signed out: close the login's data so the next login cannot see it. */
export async function closeAccountDb() {
  await switchTo(SIGNED_OUT_DB);
}

async function legacyExists() {
  // indexedDB.databases() is in all current browsers and in the desktop app's web view.
  const list = await indexedDB.databases?.().catch(() => null);
  return list ? list.some((d) => d.name === LEGACY_DB) : true;
}

/** Offices in the shared database from before 0.7, or 0 when there is none. */
export async function legacyDataSize(): Promise<number> {
  if (!(await legacyExists())) return 0;
  const d = await open(LEGACY_DB);
  const n = await d.count("offices");
  d.close();
  if (!n) await deleteDb(LEGACY_DB);
  return n;
}

/** Move the data from before 0.7 into the signed-in login's own database, then delete the shared one. */
export async function claimLegacyData() {
  const from = await open(LEGACY_DB);
  const to = await db();
  for (const s of STORES) {
    const rows = await from.getAll(s);
    const tx = to.transaction(s, "readwrite");
    for (const r of rows) await tx.store.put(r as never);
    await tx.done;
  }
  from.close();
  await deleteDb(LEGACY_DB);
}


async function switchTo(name: string) {
  if (dbp) (await dbp).close();
  dbp = null;
  dbName = name;
}

const deleteQuickDb = () => deleteDb(QUICK_DB);

/** Quick mode (desktop, no login): work in a separate, empty database that is thrown away afterwards. */
export async function enterQuickDb() {
  await switchTo(QUICK_DB);
  if (dbp) (await dbp).close();
  await deleteQuickDb();
}

/** Leave quick mode: delete everything typed there. The next login opens its own data. */
export async function leaveQuickDb() {
  if (dbName !== QUICK_DB) return;
  await switchTo(SIGNED_OUT_DB);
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

/**
 * Salary saved before the HRA limit (0.7) may hold HRA above it. HRA worked out from a percentage is
 * limited when read; an amount typed by hand is kept as typed.
 */
function capHra(s: SalaryYear | undefined): SalaryYear | undefined {
  if (!s?.months?.some((m) => modeOf(m, "hra") !== "amt" && (m.hraRate ?? 0) > 0 && m.hra > Math.round((m.hraRate ?? 0) * 100000))) return s;
  return {
    ...s,
    months: s.months.map((m) =>
      modeOf(m, "hra") !== "amt" && (m.hraRate ?? 0) > 0 ? { ...m, hra: Math.min(m.hra, Math.round((m.hraRate ?? 0) * 100000)) } : m,
    ),
  };
}

export const salaries = {
  get: async (employeeId: string, fy: string) => capHra(await (await db()).get("salaries", `${employeeId}:${fy}`)),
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
    return Promise.all(ids.map(async (id) => capHra(await d.get("salaries", `${id}:${fy}`))));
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
