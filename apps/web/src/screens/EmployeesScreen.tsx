import { useEffect, useState } from "react";
import { ask, FROM_HERE } from "../platform";
import { daScales, type DaTable } from "../da";
import { employees } from "../db";
import { newEmployee, PAN_RE, type Employee, type Office } from "../model";
import { Choice, Message, Text } from "../ui";

export function EmployeesScreen(props: { office: Office; daTables: DaTable[]; onOpenSalary: (e: Employee) => void }) {
  const [list, setList] = useState<Employee[]>([]);
  const [edit, setEdit] = useState<Employee | null>(null);
  const [search, setSearch] = useState("");
  const [msg, setMsg] = useState({ text: "", error: false });
  const scales = daScales(props.daTables, props.office.state, props.office.fy);

  const load = async () => setList(await employees.forOffice(props.office.id));
  useEffect(() => void load(), [props.office.id]);

  const set = <K extends keyof Employee>(k: K) => (v: Employee[K]) => edit && setEdit({ ...edit, [k]: v });

  async function save() {
    if (!edit) return;
    if (!edit.name.trim()) return setMsg({ text: "Enter the employee's name.", error: true });
    // PAN identifies an employee: it is required and may be used only once in an office.
    if (!edit.pan) return setMsg({ text: "Enter the PAN. Each employee is identified by PAN.", error: true });
    if (!PAN_RE.test(edit.pan)) return setMsg({ text: "PAN should look like ABCDE1234F.", error: true });
    const dup = list.find((x) => x.pan === edit.pan && x.id !== edit.id);
    if (dup) return setMsg({ text: `PAN ${edit.pan} is already used by ${dup.name}. One PAN can belong to only one employee.`, error: true });
    await employees.put({ ...edit, name: edit.name.trim().toUpperCase() });
    setEdit(null);
    setMsg({ text: "Saved.", error: false });
    await load();
  }

  async function remove(e: Employee) {
    if (!(await ask(`Delete ${e.name} and their salary data ${FROM_HERE}?`))) return;
    await employees.remove(e.id);
    setEdit(null);
    await load();
  }

  const q = search.toLowerCase();
  const shown = list.filter((e) => !q || e.name.toLowerCase().includes(q) || e.pan.toLowerCase().includes(q) || e.designation.toLowerCase().includes(q));

  return (
    <div className="split-layout">
      <div className="box side-list">
        <div className="side-list-head">
          <h1>Employees ({list.length})</h1>
          <button className="secondary" onClick={() => { setMsg({ text: "", error: false }); setEdit(newEmployee(props.office.id)); }}>+ Add</button>
        </div>
        <input placeholder="Search name, PAN, designation" value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="side-items">
          {edit && !list.some((x) => x.id === edit.id) && (
            <div className="side-item on"><b>New employee</b><span>Fill in the details and save</span></div>
          )}
          {shown.map((e) => (
            <button key={e.id} className={`side-item${edit?.id === e.id ? " on" : ""}`} onClick={() => { setMsg({ text: "", error: false }); setEdit(e); }}>
              <b>{e.name}</b>
              <span>{[e.pan || "No PAN", e.designation].filter(Boolean).join(" · ")}</span>
            </button>
          ))}
          {!shown.length && <p className="muted">{list.length ? "No match." : "No employees yet. Click + Add."}</p>}
        </div>
      </div>
      <div>
      {!edit && (
        <div className="box">
          <h1>Employee details</h1>
          <p className="muted">Choose an employee on the left to see and change their details, or click + Add.</p>
          <Message {...msg} />
        </div>
      )}
      {edit && (
        <div className="box">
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
            <Text label="Joined during the year on (dd/mm/yyyy, blank if all year)" value={edit.fromDate ?? ""} onChange={set("fromDate")} placeholder="dd/mm/yyyy" invalid={!!edit.fromDate && !DATE_RE.test(edit.fromDate)} />
            <Text label="Left during the year on (dd/mm/yyyy, blank if all year)" value={edit.toDate ?? ""} onChange={set("toDate")} placeholder="dd/mm/yyyy" invalid={!!edit.toDate && !DATE_RE.test(edit.toDate)} />
          </div>
          <div className="row">
            <button onClick={save}>Save employee</button>
            <button className="secondary" onClick={() => setEdit(null)}>Cancel</button>
            {list.some((x) => x.id === edit.id) && <button className="secondary" onClick={() => props.onOpenSalary(edit)}>Salary</button>}
            {list.some((x) => x.id === edit.id) && <button className="danger" onClick={() => remove(edit)}>Delete</button>}
          </div>
          <Message {...msg} />
        </div>
      )}
      </div>
    </div>
  );
}

const DATE_RE = /^\d{2}\/\d{2}\/\d{4}$/;
