import { useEffect, useState } from "react";
import { ask } from "../platform";
import { backupFileName, exportAll, importAll, parseBackup } from "../backup";
import { employees, meta, offices, salaries } from "../db";
import { importTdsConsultant } from "../importExcel";
import { readXlsx } from "../xlsx/read";
import { Message } from "../ui";
import { autoBackups, isDesktop, saveFile, type AutoBackup } from "../platform";

export function BackupScreen({ onRestored, onImportBill }: { onRestored: (officeId?: string) => void; onImportBill: () => void }) {
  const [msg, setMsg] = useState({ text: "", error: false });
  const [importMsg, setImportMsg] = useState({ text: "", error: false });

  async function download() {
    const data = await exportAll();
    if (!(await saveFile(backupFileName(), JSON.stringify(data), "application/json"))) return;
    await meta.set("lastBackup", new Date().toISOString());
    setMsg({ text: `Saved ${data.offices.length} offices, ${data.employees.length} employees. Keep the file safe; it holds PAN and salary details.`, error: false });
  }

  const [auto, setAuto] = useState<{ folder: string; files: AutoBackup[] } | null>(null);
  useEffect(() => {
    if (isDesktop) autoBackups.list().then(setAuto).catch(() => setAuto(null));
  }, []);

  async function restoreAuto(name: string) {
    try {
      const b = parseBackup(await autoBackups.read(name));
      if (!(await ask(`Replace ALL data on this computer with the automatic backup ${name} (${b.offices.length} offices, ${b.employees.length} employees)?`))) return;
      await importAll(b, "replace");
      setMsg({ text: `Restored ${b.offices.length} offices and ${b.employees.length} employees from ${name}.`, error: false });
      onRestored();
    } catch (e) {
      setMsg({ text: (e as Error).message, error: true });
    }
  }

  async function restore(file: File, mode: "replace" | "merge") {
    try {
      const b = parseBackup(await file.text());
      if (mode === "replace" && !(await ask(`Replace ALL data ${isDesktop ? "on this computer" : "in this browser"} with the backup?`))) return;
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
      const same = (await offices.all()).filter((o) => o.name.trim().toLowerCase() === r.office.name.trim().toLowerCase() && o.fy === r.office.fy);
      if (same.length) r.office.name = `${r.office.name} (imported ${new Date().toLocaleDateString("en-IN")})`;
      if (!(await ask(`Import office "${r.office.name}" (FY ${r.office.fy}) with ${r.employees.length} employees? It is added as a new office; your other data is not changed.${same.length ? " You already have an office with this name, so the imported one gets the date added to its name." : ""}`))) return;
      await offices.put(r.office);
      for (const e of r.employees) await employees.put(e);
      for (const y of r.salaries) await salaries.put(y);
      const withSalary = r.salaries.filter((y) => y.months.some((m) => m.basic)).length;
      setImportMsg({
        text: `Imported ${r.employees.length} employees (${withSalary} with monthly salary) into "${r.office.name}", which is now the open office.${r.warnings.length ? " Please check: " + r.warnings.join(" ") : ""}`,
        error: false,
      });
      onRestored(r.office.id);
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
      {isDesktop ? (
        <p>Your data is stored only on this computer. The app also saves an automatic backup every day (see below). To move to another computer, save a backup file and restore it there.</p>
      ) : (
        <p>Your data is stored only in this browser. Clearing browser data, or using another computer, loses it. Save a backup file regularly.</p>
      )}
      <div className="row">
        <button onClick={download}>Save backup file</button>
        <button className="secondary" onClick={() => pick("merge")}>Restore and add to current data</button>
        <button className="danger" onClick={() => pick("replace")}>Restore and replace all data</button>
      </div>
      <Message {...msg} />
    </div>
    {isDesktop && auto && (
      <div className="box">
        <h1>Automatic backups</h1>
        <p>Saved when the app starts each day and when it closes, in <code>{auto.folder}</code>. The newest 30 are kept.</p>
        {auto.files.length ? (
          <table>
            <thead><tr><th>File</th><th>Saved</th><th className="num">Size</th><th></th></tr></thead>
            <tbody>
              {auto.files.map((f) => (
                <tr key={f.name}>
                  <td>{f.name}</td>
                  <td>{new Date(f.modified).toLocaleString("en-IN")}</td>
                  <td className="num">{Math.max(1, Math.round(f.size / 1024))} KB</td>
                  <td><button className="link" onClick={() => restoreAuto(f.name)}>Restore</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className="muted">None yet.</p>}
      </div>
    )}
    <div className="box">
      <h1>Import from a SPARK inner bill (PDF)</h1>
      <p>
        Brings in the offices, employees (name, PEN, designation) and each employee's Basic pay, DA and HRA for the whole financial year
        from a SPARK inner bill PDF. Offices and employees you already have are matched by SPARK code, PEN or name, and you can change the matches before importing.
      </p>
      <div className="row">
        <button className="secondary" onClick={onImportBill}>Choose inner bill PDF</button>
      </div>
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
