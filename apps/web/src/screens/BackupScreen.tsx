import { useState } from "react";
import { backupFileName, exportAll, importAll, parseBackup } from "../backup";
import { employees, meta, offices, salaries } from "../db";
import { importTdsConsultant } from "../importExcel";
import { readXlsx } from "../xlsx/read";
import { Message } from "../ui";

export function BackupScreen({ onRestored }: { onRestored: () => void }) {
  const [msg, setMsg] = useState({ text: "", error: false });
  const [importMsg, setImportMsg] = useState({ text: "", error: false });

  async function download() {
    const data = await exportAll();
    const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: backupFileName() });
    a.click();
    URL.revokeObjectURL(url);
    await meta.set("lastBackup", new Date().toISOString());
    setMsg({ text: `Saved ${data.offices.length} offices, ${data.employees.length} employees. Keep the file safe; it holds PAN and salary details.`, error: false });
  }

  async function restore(file: File, mode: "replace" | "merge") {
    try {
      const b = parseBackup(await file.text());
      if (mode === "replace" && !window.confirm("Replace ALL data in this browser with the backup?")) return;
      await importAll(b, mode);
      setMsg({ text: `Restored ${b.offices.length} offices and ${b.employees.length} employees.`, error: false });
      onRestored();
    } catch (e) {
      setMsg({ text: (e as Error).message, error: true });
    }
  }

  const pick = (mode: "replace" | "merge") => {
    const input = Object.assign(document.createElement("input"), { type: "file", accept: "application/json,.json" });
    input.onchange = () => input.files?.[0] && restore(input.files[0], mode);
    input.click();
  };

  async function importExcel(file: File) {
    try {
      const r = importTdsConsultant(readXlsx(new Uint8Array(await file.arrayBuffer())));
      if (!window.confirm(`Import office "${r.office.name}" (FY ${r.office.fy}) with ${r.employees.length} employees? It is added as a new office; your other data is not changed.`)) return;
      await offices.put(r.office);
      for (const e of r.employees) await employees.put(e);
      for (const y of r.salaries) await salaries.put(y);
      const withSalary = r.salaries.filter((y) => y.months.some((m) => m.basic)).length;
      setImportMsg({
        text: `Imported ${r.employees.length} employees (${withSalary} with monthly salary).${r.warnings.length ? " Please check: " + r.warnings.join(" ") : ""}`,
        error: false,
      });
      onRestored();
    } catch (e) {
      setImportMsg({ text: (e as Error).message, error: true });
    }
  }

  const pickExcel = () => {
    const input = Object.assign(document.createElement("input"), { type: "file", accept: ".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    input.onchange = () => input.files?.[0] && importExcel(input.files[0]);
    input.click();
  };

  return (
    <>
    <div className="box">
      <h1>Backup and restore</h1>
      <p>Your data is stored only in this browser. Clearing browser data, or using another computer, loses it. Save a backup file regularly.</p>
      <div className="row">
        <button onClick={download}>Save backup file</button>
        <button className="secondary" onClick={() => pick("merge")}>Restore and add to current data</button>
        <button className="danger" onClick={() => pick("replace")}>Restore and replace all data</button>
      </div>
      <Message {...msg} />
    </div>
    <div className="box">
      <h1>Import from the TDS Consultant Excel tool</h1>
      <p>
        Brings in the office, employees (name, designation, PAN, PEN, category, regime) and monthly salary from the Excel tool.
        Open your Excel file, choose File &gt; Save As &gt; <b>Excel Workbook (.xlsx)</b>, then pick that .xlsx file here.
      </p>
      <div className="row">
        <button className="secondary" onClick={pickExcel}>Choose .xlsx file</button>
      </div>
      <Message {...importMsg} />
    </div>
    </>
  );
}
