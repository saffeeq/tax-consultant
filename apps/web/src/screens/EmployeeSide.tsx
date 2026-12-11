import { useEffect, useState, type ReactNode } from "react";
import { salaries } from "../db";
import type { Employee } from "../model";

/**
 * Employee list down the left side; the chosen employee's details show on the right.
 * With page and fy, employees already saved on that page for the year get a light colour.
 */
export function EmployeeSide(props: {
  employees: Employee[]; value: string | null; onPick: (id: string) => void; extra?: (e: Employee) => ReactNode;
  page?: string; fy?: string; tick?: number;
}) {
  const [q, setQ] = useState("");
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const ids = props.employees.map((e) => e.id).join(",");
  useEffect(() => {
    if (!props.page || !props.fy) return;
    let live = true;
    salaries.forEmployees(props.employees.map((e) => e.id), props.fy).then((ys) => {
      if (live) setSaved(new Set(ys.filter((y) => y?.savedIn?.includes(props.page!)).map((y) => y!.employeeId)));
    });
    return () => { live = false; };
  }, [ids, props.page, props.fy, props.tick]);
  const s = q.toLowerCase();
  const shown = props.employees.filter((e) => !s || e.name.toLowerCase().includes(s) || e.designation.toLowerCase().includes(s) || e.pan.toLowerCase().includes(s));
  return (
    <aside className="emp-side no-print">
      <input placeholder={`Search ${props.employees.length} employees`} value={q} onChange={(e) => setQ(e.target.value)} />
      {props.page && <div className="saved-key"><i /> Saved for FY {props.fy} <span>{saved.size} of {props.employees.length}</span></div>}
      <div className="emp-list">
        {shown.map((e, i) => (
          <button key={e.id} className={`emp-item${e.id === props.value ? " on" : saved.has(e.id) ? " saved" : ""}`} onClick={() => props.onPick(e.id)}>
            <span className="n">{i + 1}. {e.name}{saved.has(e.id) && e.id !== props.value && <span className="tick">✓</span>}</span>
            <span className="d">{e.designation || " "}{props.extra && <span className="x">{props.extra(e)}</span>}</span>
          </button>
        ))}
        {!shown.length && <p className="muted" style={{ padding: 8 }}>No employees.</p>}
      </div>
    </aside>
  );
}
