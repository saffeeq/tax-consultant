import { useState, type ReactNode } from "react";
import type { Employee } from "../model";

/** Employee list down the left side; the chosen employee's details show on the right. */
export function EmployeeSide(props: { employees: Employee[]; value: string | null; onPick: (id: string) => void; extra?: (e: Employee) => ReactNode }) {
  const [q, setQ] = useState("");
  const s = q.toLowerCase();
  const shown = props.employees.filter((e) => !s || e.name.toLowerCase().includes(s) || e.designation.toLowerCase().includes(s) || e.pan.toLowerCase().includes(s));
  return (
    <aside className="emp-side no-print">
      <input placeholder={`Search ${props.employees.length} employees`} value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="emp-list">
        {shown.map((e, i) => (
          <button key={e.id} className={`emp-item${e.id === props.value ? " on" : ""}`} onClick={() => props.onPick(e.id)}>
            <span className="n">{i + 1}. {e.name}</span>
            <span className="d">{e.designation || " "}{props.extra && <span className="x">{props.extra(e)}</span>}</span>
          </button>
        ))}
        {!shown.length && <p className="muted" style={{ padding: 8 }}>No employees.</p>}
      </div>
    </aside>
  );
}
