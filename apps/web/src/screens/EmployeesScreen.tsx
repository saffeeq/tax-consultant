import { useEffect, useState } from "react";
import { ask, FROM_HERE, printPage } from "../platform";
import { employeeReport, type EmployeeReport } from "../reports";
import { Form12BBPrint, Form16Print } from "./FormsPrint";
import { ReliefPrint } from "./ReliefScreen";
import { StatementPrint } from "./StatementView";
import { reportOn } from "../settings";
import { daScales, type DaTable } from "../da";
import { employees, salaries } from "../db";
import { rowEarnings } from "../salary";
import { newEmployee, PAN_RE, type Employee, type Office } from "../model";
import { Choice, Message, Text } from "../ui";

export function EmployeesScreen(props: { office: Office; daTables: DaTable[]; onOpenSalary: (e: Employee) => void; onOpenRelief: (e: Employee) => void; onImportBill?: () => void }) {
  const [list, setList] = useState<Employee[]>([]);
  const [edit, setEdit] = useState<Employee | null>(null);
  const [search, setSearch] = useState("");
  const [msg, setMsg] = useState({ text: "", error: false });
  // Whether the chosen employee has arrears in the open year: then Form 10E is offered.
  const [hasArrears, setHasArrears] = useState(false);
  // The chosen employee's figures for the open year, when salary has been entered: their reports can be printed from here.
  const [report, setReport] = useState<EmployeeReport | null>(null);
  const [printing, setPrinting] = useState<PrintKind | null>(null);
  const scales = daScales(props.daTables, props.office.state, props.office.fy);

  const load = async () => setList(await employees.forOffice(props.office.id));
  useEffect(() => void load(), [props.office.id]);

  useEffect(() => {
    setHasArrears(false);
    setReport(null);
    if (!edit) return;
    let live = true;
    const stored = list.find((x) => x.id === edit.id);
    salaries.get(edit.id, props.office.fy).then((y) => {
      if (!live) return;
      setHasArrears(!!y && (rowEarnings(y.arrears) > 0 || !!y.arrearYears?.length));
      if (!stored || !y || !y.months.some((m) => m.basic > 0)) return;
      try {
        setReport(employeeReport(props.office, stored, y));
      } catch {
        setReport(null);
      }
    });
    return () => { live = false; };
  }, [edit?.id, props.office.fy, list]);

  // Print once the chosen form is on the (hidden) print page.
  useEffect(() => {
    if (!printing) return;
    const t = setTimeout(() => { printPage(); setTimeout(() => setPrinting(null), 1000); }, 50);
    return () => clearTimeout(t);
  }, [printing]);

  const set = <K extends keyof Employee>(k: K) => (v: Employee[K]) => edit && setEdit({ ...edit, [k]: v });

  /** Save the form. With stay, the form stays open (used before moving to the next or previous employee). */
  async function save(stay = false): Promise<boolean> {
    if (!edit) return true;
    const fail = (text: string) => (setMsg({ text, error: true }), false);
    if (!edit.name.trim()) return fail("Enter the employee's name.");
    if (!edit.pan) return fail("Enter the PAN. Each employee is identified by PAN.");
    if (!PAN_RE.test(edit.pan)) return fail("PAN should look like ABCDE1234F.");
    const dup = list.find((x) => x.pan === edit.pan && x.id !== edit.id);
    if (dup) return fail(`PAN ${edit.pan} is already used by ${dup.name}. One PAN can belong to only one employee.`);
    const fy = props.office.fy;
    const savedEmp = { ...edit, name: edit.name.trim().toUpperCase(), savedFys: edit.savedFys?.includes(fy) ? edit.savedFys : [...(edit.savedFys ?? []), fy] };
    const isNew = !list.some((x) => x.id === edit.id);
    await employees.put(savedEmp);
    const fresh = await employees.forOffice(props.office.id);
    setList(fresh);
    if (stay) {
      setEdit(savedEmp);
      return true;
    }
    // Open the next employee in the list (a new blank form after adding one, or when this was the last).
    const pos = shown.findIndex((x) => x.id === edit.id);
    const nextEmp = isNew ? undefined : shown[pos + 1] && fresh.find((x) => x.id === shown[pos + 1].id);
    if (nextEmp) {
      setEdit(nextEmp);
      setMsg({ text: `${savedEmp.name} saved. Now showing the next employee, ${nextEmp.name}.`, error: false });
    } else if (isNew) {
      setEdit(newEmployee(props.office.id));
      setMsg({ text: `${savedEmp.name} saved. Fill in the next employee, or choose one on the left.`, error: false });
    } else {
      setEdit(savedEmp);
      setMsg({ text: `${savedEmp.name} saved. This is the last employee in the list.`, error: false });
    }
    return true;
  }

  async function remove(e: Employee) {
    if (!(await ask(`Delete ${e.name} and their salary data ${FROM_HERE}?`))) return;
    await employees.remove(e.id);
    setEdit(null);
    await load();
  }

  const neu = props.office.fy >= "2026-27";
  const q = search.toLowerCase();
  const shown = list.filter((e) => !q || e.name.toLowerCase().includes(q) || e.pan.toLowerCase().includes(q) || e.designation.toLowerCase().includes(q));
  const at = edit ? shown.findIndex((x) => x.id === edit.id) : -1;

  /** Show the next (+1) or previous (-1) employee in the list; changes made in the form are saved first. */
  async function step(by: 1 | -1) {
    const target = shown[at + by];
    if (!edit || !target) return;
    const stored = list.find((x) => x.id === edit.id);
    if (stored && JSON.stringify(stored) !== JSON.stringify(edit) && !(await save(true))) return;
    setMsg({ text: "", error: false });
    setEdit(target);
  }

  return (
    <div className="split-layout">
      <div className="box side-list no-print">
        <div className="side-list-head">
          <h1>Employees ({list.length})</h1>
          <span style={{ display: "flex", gap: 6 }}>
            {props.onImportBill && <button className="secondary" title="Bring in offices, employees and pay from a SPARK inner bill (PDF)" onClick={props.onImportBill}>Import bill</button>}
            <button className="secondary" onClick={() => { setMsg({ text: "", error: false }); setEdit(newEmployee(props.office.id)); }}>+ Add</button>
          </span>
        </div>
        <input placeholder="Search name, PAN, designation" value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="saved-key"><i /> Saved for FY {props.office.fy} <span>{list.filter((e) => e.savedFys?.includes(props.office.fy)).length} of {list.length}</span></div>
        <div className="side-items">
          {edit && !list.some((x) => x.id === edit.id) && (
            <div className="side-item on"><b>New employee</b><span>Fill in the details and save</span></div>
          )}
          {shown.map((e) => (
            <button key={e.id} className={`side-item${edit?.id === e.id ? " on" : e.savedFys?.includes(props.office.fy) ? " saved" : ""}`} onClick={() => { setMsg({ text: "", error: false }); setEdit(e); }}>
              <b>{e.name}</b>
              <span>{[e.pan || "No PAN", e.designation].filter(Boolean).join(" · ")}</span>
            </button>
          ))}
          {!shown.length && <p className="muted">{list.length ? "No match." : "No employees yet. Click + Add."}</p>}
        </div>
      </div>
      <div className="no-print">
      {!edit && (
        <div className="box">
          <h1>Employee details</h1>
          <p className="muted">Choose an employee on the left to see and change their details, or click + Add.</p>
          <Message {...msg} />
        </div>
      )}
      {edit && (
        <div className="box">
          {msg.text && !msg.error && <div className="saved-note">✓ {msg.text}</div>}
          <h1>{list.some((x) => x.id === edit.id) ? "Edit employee" : "Add employee"}</h1>
          <div className="grid2">
            <Text label="Name" value={edit.name} onChange={set("name")} upper />
            <Text label="Designation" value={edit.designation} onChange={set("designation")} />
            <Text label="PAN" value={edit.pan} onChange={set("pan")} upper invalid={!!edit.pan && !PAN_RE.test(edit.pan)} />
            <Text label="PEN" value={edit.pen} onChange={set("pen")} />
            <Text label="Father's name" value={edit.fatherName} onChange={set("fatherName")} />
            <Choice label="Gender" value={edit.gender} options={[["male", "Male"], ["female", "Female"]]} onChange={set("gender")} />
            <Choice
              label="Age category"
              value={edit.category}
              options={[["general", "Below 60"], ["senior", "Senior citizen (60 to 79)"], ["superSenior", "Super senior (80 and above)"]]}
              onChange={set("category")}
            />
            <Choice label="Tax regime" value={edit.regime} options={[["new", "New regime"], ["old", "Old regime"]]} onChange={set("regime")} />
            <Choice label="Residence" value={edit.residence} options={[["owned", "Own house"], ["rented", "Rented house"]]} onChange={set("residence")} />
            <Choice label="City" value={edit.metro ? "metro" : "non"} options={[["non", "Non-metro"], ["metro", "Metro"]]} onChange={(v) => set("metro")(v === "metro")} />
            <Choice
              label="DA scale"
              value={String(edit.daScale)}
              options={(scales.length ? scales : [{ name: "Scale 1" }]).map((s, i) => [String(i), s.name] as [string, string])}
              onChange={(v) => set("daScale")(Number(v))}
            />
            <Choice
              label="HRA (percentage of basic pay)"
              value={String(edit.hraRate ?? 0)}
              options={[["0.1", "10%"], ["0.08", "8%"], ["0.06", "6%"], ["0.04", "4%"], ["0", "No HRA / type by hand"]]}
              onChange={(v) => set("hraRate")(Number(v))}
            />
            <Text label="Joined during the year on (dd/mm/yyyy, blank if all year)" value={edit.fromDate ?? ""} onChange={set("fromDate")} placeholder="dd/mm/yyyy" invalid={!!edit.fromDate && !DATE_RE.test(edit.fromDate)} />
            <Text label="Left during the year on (dd/mm/yyyy, blank if all year)" value={edit.toDate ?? ""} onChange={set("toDate")} placeholder="dd/mm/yyyy" invalid={!!edit.toDate && !DATE_RE.test(edit.toDate)} />
          </div>
          <div className="row">
            <button onClick={() => void save()}>Save employee</button>
            <button className="secondary" onClick={() => setEdit(null)}>Cancel</button>
            {list.some((x) => x.id === edit.id) && <button className="secondary" onClick={() => props.onOpenSalary(edit)}>Salary</button>}
            {hasArrears && <button className="secondary" title="This employee has arrears this year" onClick={() => props.onOpenRelief(edit)}>Form 10E</button>}
            {list.some((x) => x.id === edit.id) && <button className="danger" onClick={() => remove(edit)}>Delete</button>}
          </div>
          {msg.error && <Message {...msg} />}
          {report && (
            <div className="emp-reports">
              <h2>Reports for FY {props.office.fy}</h2>
              <div className="row">
                {reportOn("statement") && <button className="secondary" onClick={() => setPrinting("statement")}>Statement</button>}
                {report.result.relief && reportOn("relief") && <button className="secondary" onClick={() => setPrinting("relief")}>{neu ? "Form 39 (10E)" : "Form 10E"}</button>}
                {reportOn("form16") && <button className="secondary" onClick={() => setPrinting("form16")}>{neu ? "Form 130 (Form 16)" : "Form 16"}</button>}
                {reportOn("form12bb") && <button className="secondary" onClick={() => setPrinting("form12bb")}>{neu ? "Form 124 (12BB)" : "Form 12BB"}</button>}
                <button onClick={() => setPrinting("all")}>All forms</button>
              </div>
              <p className="muted">Each button opens the print window; choose "Save as PDF" there to keep a file.</p>
            </div>
          )}
          {at >= 0 && (
            <div className="row step-nav">
              <button className="secondary" disabled={at <= 0} onClick={() => void step(-1)}>&larr; Previous</button>
              <span className="muted">{at + 1} of {shown.length}</span>
              <button className="secondary" disabled={at >= shown.length - 1} onClick={() => void step(1)}>Next &rarr;</button>
            </div>
          )}
        </div>
      )}
      </div>
      {report && printing && (
        <div className="print-only">
          {(printing === "statement" || (printing === "all" && reportOn("statement"))) && <StatementPrint office={props.office} emp={report.emp} s={report.s} regime={report.result.regime} year={report.year} />}
          {(printing === "relief" || (printing === "all" && reportOn("relief"))) && report.result.relief && <ReliefPrint office={props.office} emp={report.emp} r={report.result.relief} />}
          {(printing === "form16" || (printing === "all" && reportOn("form16"))) && <Form16Print office={props.office} r={report} />}
          {(printing === "form12bb" || (printing === "all" && reportOn("form12bb"))) && <Form12BBPrint office={props.office} r={report} />}
        </div>
      )}
    </div>
  );
}

type PrintKind = "statement" | "relief" | "form16" | "form12bb" | "all";

const DATE_RE = /^\d{2}\/\d{2}\/\d{4}$/;
