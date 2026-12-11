import { useEffect, useState } from "react";
import { session, type SessionUser } from "./api";
import type { DaTable } from "./da";
import { daTables as daStore, employees as empStore, meta, offices as officeStore } from "./db";
import type { Employee, Office } from "./model";
import { syncRules } from "./rulesSync";
import { BackupScreen } from "./screens/BackupScreen";
import { EmployeesScreen } from "./screens/EmployeesScreen";
import { Login } from "./screens/Login";
import { OfficeScreen } from "./screens/OfficeScreen";
import { ReliefScreen } from "./screens/ReliefScreen";
import { ReportsScreen } from "./screens/ReportsScreen";
import { SalaryScreen } from "./screens/SalaryScreen";
import { StatementScreen } from "./screens/StatementScreen";

type Tab = "office" | "employees" | "salary" | "statement" | "relief" | "reports" | "backup";

export function App() {
  const [user, setUser] = useState<SessionUser | null>(session.user());
  const [tab, setTab] = useState<Tab>("employees");
  const [allOffices, setAllOffices] = useState<Office[]>([]);
  const [officeId, setOfficeId] = useState<string | null>(null);
  const [emps, setEmps] = useState<Employee[]>([]);
  const [salaryEmp, setSalaryEmp] = useState<string | null>(null);
  const [daTables, setDaTables] = useState<DaTable[]>([]);
  const [rulesVersion, setRulesVersion] = useState("");
  const [lastBackup, setLastBackup] = useState<string | undefined>();
  const [newOffice, setNewOffice] = useState(false);

  const office = allOffices.find((o) => o.id === officeId) ?? null;

  async function reload(preferId?: string | null) {
    const list = await officeStore.all();
    setAllOffices(list);
    const saved = preferId ?? (await meta.get<string>("activeOffice"));
    const id = list.find((o) => o.id === saved)?.id ?? list[0]?.id ?? null;
    setOfficeId(id);
    if (id) await meta.set("activeOffice", id);
    setEmps(id ? await empStore.forOffice(id) : []);
    setDaTables(await daStore.all());
    setLastBackup(await meta.get<string>("lastBackup"));
    if (!list.length) setTab("office");
  }

  useEffect(() => {
    if (!user) return;
    void reload();
    const t = session.token();
    if (t) syncRules(t).then(setRulesVersion);
  }, [user]);

  useEffect(() => {
    if (officeId) empStore.forOffice(officeId).then(setEmps);
  }, [tab, officeId]);

  if (!user) return <Login onSignedIn={setUser} />;

  const backupOld = !lastBackup || Date.now() - Date.parse(lastBackup) > 14 * 86400000;

  return (
    <>
      <header className="top">
        <span className="title">Tax Consultant</span>
        {allOffices.length > 0 && (
          <select value={officeId ?? ""} onChange={(e) => { setNewOffice(false); void reload(e.target.value); }}>
            {allOffices.map((o) => <option key={o.id} value={o.id}>{o.name} (FY {o.fy})</option>)}
          </select>
        )}
        <button onClick={() => { setNewOffice(true); setTab("office"); }}>New office</button>
        <span className="spacer" />
        <span>{user.name}</span>
        <button onClick={() => { session.clear(); setUser(null); }}>Sign out</button>
      </header>
      <nav>
        {(["office", "employees", "salary", "statement", "relief", "reports", "backup"] as Tab[]).map((t) => (
          <button key={t} className={tab === t ? "on" : ""} disabled={!office && t !== "office" && t !== "backup"} onClick={() => { setNewOffice(false); setTab(t); }}>
            {{ office: "Office", employees: "Employees", salary: "Salary", statement: "Statement", relief: "Form 10E", reports: "Reports", backup: "Backup" }[t]}
          </button>
        ))}
      </nav>
      <div className="page">
        {backupOld && allOffices.length > 0 && tab !== "backup" && (
          <div className="banner">
            {lastBackup ? "Your last backup is more than two weeks old." : "You have not saved a backup yet."}{" "}
            <button className="link" onClick={() => setTab("backup")}>Save a backup file</button>
          </div>
        )}
        {tab === "office" && (
          <OfficeScreen
            key={newOffice ? "new" : officeId ?? "none"}
            office={newOffice ? null : office}
            all={allOffices}
            onSaved={(o) => { setNewOffice(false); void reload(o.id); }}
            onDeleted={() => { setNewOffice(false); void reload(null); }}
          />
        )}
        {tab === "employees" && office && (
          <EmployeesScreen office={office} daTables={daTables} onOpenSalary={(e) => { setSalaryEmp(e.id); setTab("salary"); }} />
        )}
        {tab === "salary" && office && (
          <SalaryScreen office={office} employees={emps} employeeId={salaryEmp} daTables={daTables} onPick={setSalaryEmp} />
        )}
        {tab === "statement" && office && (
          <StatementScreen office={office} employees={emps} employeeId={salaryEmp} onPick={setSalaryEmp}
            onEmployeeChanged={() => empStore.forOffice(office.id).then(setEmps)} />
        )}
        {tab === "relief" && office && (
          <ReliefScreen office={office} employees={emps} employeeId={salaryEmp} onPick={setSalaryEmp} />
        )}
        {tab === "reports" && office && (
          <ReportsScreen key={office.id} office={office} employees={emps} onOfficeChanged={() => void reload(office.id)} />
        )}
        {tab === "backup" && <BackupScreen onRestored={() => void reload()} />}
        <p className="muted">Tax rules {rulesVersion || "built in"}. Data is kept in this browser only.</p>
      </div>
    </>
  );
}
