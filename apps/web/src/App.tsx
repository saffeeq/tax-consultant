import { getRulePack } from "@tax-consultant/engine";
import { ask } from "./platform";
import { useEffect, useState } from "react";
import { APP_VERSION, session, type SessionUser } from "./api";
import type { DaTable } from "./da";
import { claimLegacyData, daTables as daStore, employees as empStore, discardLeftoverQuickDb, enterQuickDb, inQuickDb, leaveQuickDb, legacyDataSize, meta, offices as officeStore, openAccountDb, closeAccountDb } from "./db";
import { newEmployee, newOffice as blankOffice, type Employee, type Office } from "./model";
import { syncRules, type RulesUpdate } from "./rulesSync";
import { autoBackupNow } from "./backup";
import { FyPicker } from "./FyPicker";
import { beforeClose, DOWNLOAD_PAGE, isDesktop, newerDesktopVersion, openExternal } from "./platform";
import { AdminScreen } from "./screens/AdminScreen";
import { BackupScreen } from "./screens/BackupScreen";
import { pickPdf, readInnerBill, SparkBillImport } from "./screens/SparkBillImport";
import type { InnerBill } from "./spark";
import { EmployeesScreen } from "./screens/EmployeesScreen";
import { Login, Logo } from "./screens/Login";
import { OfficeScreen } from "./screens/OfficeScreen";
import { ReliefScreen } from "./screens/ReliefScreen";
import { Form12BBScreen } from "./screens/Form12BBScreen";
import { OtherScreen } from "./screens/OtherScreen";
import { ReportsScreen } from "./screens/ReportsScreen";
import { SalaryScreen } from "./screens/SalaryScreen";
import { StatementScreen } from "./screens/StatementScreen";

type Tab = "office" | "employees" | "salary" | "other" | "statement" | "form12bb" | "relief" | "reports" | "backup" | "admin";

/** Keeps --top-h in step with the fixed title bar + menu, so side lists stick just below it. */
function watchTopHeight(el: HTMLDivElement | null) {
  if (!el || (el as HTMLDivElement & { _ro?: ResizeObserver })._ro) return;
  const set = () => document.documentElement.style.setProperty("--top-h", `${el.offsetHeight}px`);
  const ro = new ResizeObserver(set);
  ro.observe(el);
  (el as HTMLDivElement & { _ro?: ResizeObserver })._ro = ro;
  set();
}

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
  const [rulesNotice, setRulesNotice] = useState<RulesUpdate | null>(null);
  const [quick, setQuick] = useState(false);
  // The login whose own data is open. Screens wait for it, so one login never sees another's data.
  const [dbUser, setDbUser] = useState<number | null>(null);
  const [newVersion, setNewVersion] = useState<string | null>(null);
  // SPARK inner bill being imported, an error reading one, and a counter that makes the lists load again after an import.
  const [sparkBill, setSparkBill] = useState<InnerBill | null>(null);
  const [sparkErr, setSparkErr] = useState("");
  const [importTick, setImportTick] = useState(0);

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

  function clearScreens() {
    setAllOffices([]);
    setOfficeId(null);
    setEmps([]);
    setSalaryEmp(null);
    setSparkBill(null);
    setNewOffice(false);
    setLastBackup(undefined);
    setTab("employees");
  }

  async function signOut() {
    if (isDesktop) await autoBackupNow().catch(() => undefined);
    session.clear();
    setUser(null);
    setDbUser(null);
    clearScreens();
    await closeAccountDb();
  }

  // Open the signed-in login's own data. Data saved before 0.7 (one shared store for every login on this
  // computer) is offered once to a login, which can take it or leave it for the login it belongs to.
  useEffect(() => {
    if (!user) return;
    let gone = false;
    void (async () => {
      await openAccountDb(user.id);
      const n = await legacyDataSize().catch(() => 0);
      if (n && !gone && (await ask(
        `This computer has office data saved before this update (${n} office${n === 1 ? "" : "s"}), not yet linked to any login.\n\n` +
        `Is it the data of ${user.name} (${user.email})?\n\nYes: it moves into this login.\nNo: it stays for the login it belongs to (sign in with that login to take it).`,
      ))) await claimLegacyData();
      if (gone) return;
      setDbUser(user.id);
      await reload();
      // Desktop app: an automatic backup of this login's data once a day.
      if (isDesktop) {
        const last = await meta.get<string>("lastAutoBackup");
        if (!last || last.slice(0, 10) !== new Date().toISOString().slice(0, 10)) void autoBackupNow().catch(() => undefined);
      }
    })();
    return () => {
      gone = true;
    };
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const check = () => {
      const t = session.token();
      if (t) syncRules(t).then((u) => {
        if (u.signedOut) {
          void signOut();
          return;
        }
        setRulesVersion(u.version);
        if (u.changedYears.length) setRulesNotice(u);
      });
    };
    check();
    // Offices keep the app open all day: look for rule updates every 6 hours too.
    const timer = setInterval(check, 6 * 3600 * 1000);
    return () => clearInterval(timer);
  }, [user]);

  // Desktop app: an automatic backup of the signed-in login's data every time the window closes
  // (and once a day on sign-in, above).
  useEffect(() => {
    if (!isDesktop) return;
    const look = () => void newerDesktopVersion(APP_VERSION).then(setNewVersion);
    look();
    const timer = setInterval(look, 6 * 3600 * 1000);
    void discardLeftoverQuickDb();
    // In quick mode nothing is done on close (switching databases here would break the screens if the
    // window stayed open); the quick-mode data is deleted the next time the app starts.
    void beforeClose(async () => {
      if (!inQuickDb()) await autoBackupNow();
    });
    return () => clearInterval(timer);
  }, []);

  // Quick mode (desktop app, no login): one person's statement and Form 10E in a throw-away database.
  async function startQuick() {
    setRulesVersion((await syncRules(null)).version);
    await enterQuickDb();
    const o = { ...blankOffice(), name: "Quick statement" };
    await officeStore.put(o);
    const e = { ...newEmployee(o.id), name: "EMPLOYEE" };
    await empStore.put(e);
    setSalaryEmp(e.id);
    setQuick(true);
    setTab("employees");
    await reload(o.id);
  }

  async function exitQuick() {
    if (!(await ask("Leave quick mode? Everything typed here will be deleted."))) return;
    await leaveQuickDb();
    setQuick(false);
    clearScreens();
  }

  useEffect(() => {
    if (officeId) empStore.forOffice(officeId).then(setEmps);
  }, [tab, officeId]);

  const importBill = () =>
    pickPdf(async (f) => {
      setSparkErr("");
      try {
        setSparkBill(await readInnerBill(f));
      } catch (e) {
        setSparkErr(`${f.name}: ${(e as Error).message}`);
      }
    });

  if (!user && !quick) return <Login onSignedIn={setUser} onQuick={() => void startQuick()} />;
  if (user && !quick && dbUser !== user.id) return <div className="page"><p className="muted">Opening your data…</p></div>;

  const backupOld = !isDesktop && (!lastBackup || Date.now() - Date.parse(lastBackup) > 14 * 86400000);

  return (
    <>
      <div className="app-top" ref={watchTopHeight}>
      <header className="top">
        <Logo small />
        {quick ? (
          <>
            {office && <FyPicker office={office} daTables={daTables} onChanged={() => void reload(office.id)} readOnly />}
            <span className="spacer" />
            <span>Quick mode: nothing is saved</span>
            <button onClick={() => void exitQuick()}>Exit quick mode</button>
          </>
        ) : (
        <>
        {allOffices.length > 0 && (
          <select value={officeId ?? ""} onChange={(e) => { setNewOffice(false); void reload(e.target.value); }}>
            {allOffices.map((o) => <option key={o.id} value={o.id}>{o.name} (FY {o.fy})</option>)}
          </select>
        )}
        {office && !newOffice && <FyPicker office={office} daTables={daTables} onChanged={() => void reload(office.id)} />}
        <button onClick={() => { setNewOffice(true); setTab("office"); }}>New office</button>
        <span className="spacer" />
        <span>{user?.name}</span>
        <button onClick={() => void signOut()}>Sign out</button>
        </>
        )}
      </header>
      <nav>
        {((quick
          ? ["office", "employees", "salary", "other", "statement", "form12bb", "relief"]
          : ["office", "employees", "salary", "other", "statement", "form12bb", "relief", "reports", "backup", ...(user?.role === "admin" ? ["admin"] : [])]
        ) as Tab[]).map((t) => (
          <button key={t} className={tab === t ? "on" : ""} disabled={!office && t !== "office" && t !== "backup" && t !== "admin"} onClick={() => { setNewOffice(false); setTab(t); }}>
            {{ office: "Office", employees: "Employees", salary: "Salary", other: "Other income & deductions", statement: "Statement", form12bb: office && office.fy >= "2026-27" ? "Form 124 (12BB)" : "Form 12BB", relief: "Form 10E", reports: "Reports", backup: "Backup", admin: "Admin" }[t]}
          </button>
        ))}
      </nav>
      </div>
      <div className="page">
        {newVersion && (
          <div className="banner no-print">
            A new version of Tax Consultant ({newVersion}) is available. You have {APP_VERSION}.{" "}
            <button className="link" onClick={() => void openExternal(DOWNLOAD_PAGE)}>Open the download page</button>{" "}
            <button className="link" onClick={() => setNewVersion(null)}>Later</button>
          </div>
        )}
        {rulesNotice && (
          <div className="banner no-print">
            Tax rules were updated to version {rulesNotice.version} ({[
              ...(rulesNotice.changedYears.some((y) => y !== "settings") ? [`changes for FY ${rulesNotice.changedYears.filter((y) => y !== "settings").join(", ")}`] : []),
              ...(rulesNotice.changedYears.includes("settings") ? ["settings and rates from the admin"] : []),
            ].join("; ")}).
            All statements now use the new rules; please check and print again where needed.{" "}
            <button className="link" onClick={() => setRulesNotice(null)}>OK</button>
          </div>
        )}
        {backupOld && allOffices.length > 0 && tab !== "backup" && (
          <div className="banner">
            {lastBackup ? "Your last backup is more than two weeks old." : "You have not saved a backup yet."}{" "}
            <button className="link" onClick={() => setTab("backup")}>Save a backup file</button>
          </div>
        )}
        {sparkErr && <div className="banner no-print">{sparkErr} <button className="link" onClick={() => setSparkErr("")}>OK</button></div>}
        {sparkBill && (
          <SparkBillImport bill={sparkBill} daTables={daTables} onClose={() => setSparkBill(null)}
            onDone={(ids) => { setSparkBill(null); setImportTick((t) => t + 1); void reload(officeId && ids.includes(officeId) ? officeId : ids[0] ?? officeId); }} />
        )}
        {tab === "office" && (
          <OfficeScreen
            key={newOffice ? "new" : officeId ?? "none"}
            office={newOffice ? null : office}
            all={allOffices}
            onSaved={(o) => { setNewOffice(false); void reload(o.id); }}
            onDeleted={() => { setNewOffice(false); void reload(null); }}
            onSelect={quick ? undefined : (id) => { setNewOffice(false); void reload(id); }}
            onNew={() => setNewOffice(true)}
          />
        )}
        {tab === "employees" && office && (
          <EmployeesScreen key={importTick} office={office} daTables={daTables} onImportBill={quick ? undefined : importBill} onOpenSalary={(e) => { setSalaryEmp(e.id); setTab("salary"); }}
            onOpenRelief={(e) => { setSalaryEmp(e.id); setTab("relief"); }} />
        )}
        {tab === "salary" && office && (
          <SalaryScreen office={office} employees={emps} employeeId={salaryEmp} daTables={daTables} onPick={setSalaryEmp}
            onEmployeeChanged={() => empStore.forOffice(office.id).then(setEmps)} onOpenRelief={() => setTab("relief")} />
        )}
        {tab === "statement" && office && (
          <StatementScreen office={office} employees={emps} employeeId={salaryEmp} onPick={setSalaryEmp}
            onEmployeeChanged={() => empStore.forOffice(office.id).then(setEmps)} onOpenOther={() => setTab("other")} />
        )}
        {tab === "other" && office && (
          <OtherScreen office={office} employees={emps} employeeId={salaryEmp} onPick={setSalaryEmp} />
        )}
        {tab === "form12bb" && office && (
          <Form12BBScreen office={office} employees={emps} employeeId={salaryEmp} onPick={setSalaryEmp} />
        )}
        {tab === "relief" && office && (
          <ReliefScreen office={office} employees={emps} employeeId={salaryEmp} onPick={setSalaryEmp} />
        )}
        {tab === "reports" && office && (
          <ReportsScreen key={`${office.id}:${office.fy}`} office={office} employees={emps} onOfficeChanged={() => void reload(office.id)} />
        )}
        {tab === "admin" && user?.role === "admin" && <AdminScreen />}
        {tab === "backup" && <BackupScreen onRestored={(id) => void reload(id)} onImportBill={importBill} />}
        <div className="print-date">Date: {new Date().toLocaleDateString("en-GB")}</div>
        <div className="print-only print-foot">Prepared with Tax Consultant (tax.keralaservice.org) &middot; tax rules {rulesVersion || getRulePack().rulesVersion}</div>
        <p className="muted no-print">Tax rules {rulesVersion || "built in"}. {quick ? "Quick mode: nothing is saved." : isDesktop ? "Data is kept on this computer only." : "Data is kept in this browser only."}</p>
      </div>
    </>
  );
}
