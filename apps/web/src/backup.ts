import { db, inQuickDb, meta } from "./db";
import { autoBackups, isDesktop } from "./platform";
import type { DaTable } from "./da";
import type { Employee, Office, SalaryYear } from "./model";

export interface BackupFile {
  app: "tax-consultant";
  format: 1;
  createdAt: string;
  offices: Office[];
  employees: Employee[];
  salaries: SalaryYear[];
  daTables: DaTable[];
}

export async function exportAll(): Promise<BackupFile> {
  const d = await db();
  return {
    app: "tax-consultant",
    format: 1,
    createdAt: new Date().toISOString(),
    offices: await d.getAll("offices"),
    employees: await d.getAll("employees"),
    salaries: await d.getAll("salaries"),
    daTables: await d.getAll("daTables"),
  };
}

export function parseBackup(text: string): BackupFile {
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("This file is not a Tax Consultant backup.");
  }
  if (data?.app !== "tax-consultant" || data.format !== 1 || !Array.isArray(data.offices) || !Array.isArray(data.employees) || !Array.isArray(data.salaries)) {
    throw new Error("This file is not a Tax Consultant backup.");
  }
  data.daTables ??= [];
  return data as BackupFile;
}

/** Restore a backup. "replace" clears everything first; "merge" adds or overwrites records with the same id. */
export async function importAll(b: BackupFile, mode: "replace" | "merge"): Promise<void> {
  const d = await db();
  const tx = d.transaction(["offices", "employees", "salaries", "daTables"], "readwrite");
  if (mode === "replace") for (const s of ["offices", "employees", "salaries", "daTables"] as const) await tx.objectStore(s).clear();
  for (const o of b.offices) await tx.objectStore("offices").put(o);
  for (const e of b.employees) await tx.objectStore("employees").put(e);
  for (const s of b.salaries) await tx.objectStore("salaries").put(s);
  for (const t of b.daTables) await tx.objectStore("daTables").put(t);
  await tx.done;
}

export function backupFileName(date = new Date()) {
  return `tax-consultant-backup-${date.toISOString().slice(0, 10)}.json`;
}

/** Desktop app: write today's automatic backup (Documents/Tax Consultant Backups). Skipped when there is no data. */
export async function autoBackupNow(): Promise<void> {
  if (!isDesktop || inQuickDb()) return;
  const data = await exportAll();
  if (!data.offices.length && !data.employees.length) return;
  await autoBackups.write(JSON.stringify(data));
  await meta.set("lastAutoBackup", data.createdAt);
}
