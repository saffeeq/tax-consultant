import { printPage } from "../platform";
import { amt } from "../format";
import { claimRows, evidenceOf, setEvidence } from "../form12bb";
import { useSalaryYear } from "../hooks/useSalaryYear";
import { withDefaults, type Employee, type Office } from "../model";
import { employeeReport } from "../reports";
import { Money, SaveStatus } from "../ui";
import { EmployeeSide } from "./EmployeeSide";
import { Form12BBPrint } from "./FormsPrint";

/** Enter an employee's Form 12BB / 124 claims. Items deducted from salary fill in by themselves. */
export function Form12BBScreen(props: { office: Office; employees: Employee[]; employeeId: string | null; onPick: (id: string) => void }) {
  const emp = props.employees.find((e) => e.id === props.employeeId) ?? null;
  const { year, status, change, save, savedTick } = useSalaryYear(emp, props.office.fy);
  const neu = props.office.fy >= "2026-27";
  const title = neu ? "Form 124 (earlier Form 12BB)" : "Form 12BB";
  const idx = emp ? props.employees.findIndex((e) => e.id === emp.id) : -1;
  const prev = props.employees[idx - 1];
  const next = props.employees[idx + 1];

  const side = <EmployeeSide employees={props.employees} value={emp?.id ?? null} onPick={props.onPick} page="form12bb" fy={props.office.fy} tick={savedTick} />;
  if (!emp || !year) {
    return (
      <div className="split">
        {side}
        <div className="box"><h1>{title}</h1><p className="muted">Choose an employee on the left.</p></div>
      </div>
    );
  }
  const go = async (to: Employee | undefined, withSave: boolean) => {
    if (withSave) await save("form12bb");
    if (to) {
      props.onPick(to.id);
      window.scrollTo({ top: 0 });
    }
  };
  const nav = (
    <>
      <button className="secondary" disabled={!prev} onClick={() => go(prev, false)} title={prev ? `Previous: ${prev.name}` : ""}>‹ Previous</button>
      <span className="muted">{idx + 1} of {props.employees.length}</span>
      <button className="secondary" disabled={!next} onClick={() => go(next, false)} title={next ? `Next: ${next.name}` : ""}>Next ›</button>
      <span style={{ flex: 1 }} />
      <button className="secondary" onClick={() => go(undefined, true)}>Save</button>
      <button disabled={!next} onClick={() => go(next, true)} title={next ? `Save and open ${next.name}` : "This is the last employee"}>Save &amp; Next ›</button>
    </>
  );
  const y = withDefaults(year);
  const rows = claimRows(y, emp);
  let report = null;
  try {
    report = employeeReport(props.office, emp, y);
  } catch {
    report = null;
  }

  return (
    <>
      <div className="split no-print">
      {side}
      <div className="box">
        <div className="oi-head">
          <div>
            <h1>{title}</h1>
            <span className="muted">{emp.name}{emp.designation ? `, ${emp.designation}` : ""}{emp.pan ? ` · PAN ${emp.pan}` : ""} · FY {props.office.fy}</span>
          </div>
          <span style={{ flex: 1 }} />
          <SaveStatus status={status} />
          <button className="secondary" disabled={!report} onClick={printPage}>Print {neu ? "Form 124" : "Form 12BB"}</button>
        </div>
        <div className="emp-nav">{nav}</div>
        <p className="muted hint">
          Items marked <span className="auto-tag">From salary</span> come from the Salary tab and fill in by themselves. Type only the rest, with the evidence or particulars.
          These amounts are the same as in the Statement tab: a change here shows there too.
          {emp.residence !== "rented" && " House rent rows appear when the employee lives in a rented house (Employees tab)."}
        </p>
        <table className="f12">
          <thead>
            <tr><th style={{ width: 50 }}>Sl. No.</th><th>Nature of claim</th><th className="num" style={{ width: 150 }}>Amount (Rs.)</th><th style={{ width: "34%" }}>Evidence / particulars</th></tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const pad = { paddingLeft: 8 + r.level * 18 };
              if (r.kind === "head") return <tr key={i} className="h"><td>{r.sl}</td><td style={pad} colSpan={3}>{r.label}</td></tr>;
              if (r.kind === "auto") return (
                <tr key={i} className="auto"><td></td><td style={pad}>{r.label}</td><td className="num">{r.amount ? amt(r.amount) : "–"}</td><td><span className="auto-tag">{r.from ? `From ${r.from}` : "From salary"}</span>{r.from && <input style={{ marginTop: 4 }} placeholder="Evidence / particulars" value={evidenceOf(y, r.key)} onChange={(e) => change(setEvidence(y, r.key, e.target.value))} />}</td></tr>
              );
              if (r.kind === "text") return (
                <tr key={i}><td></td><td style={pad}>{r.label}</td>
                  <td colSpan={2}><input value={r.text} onChange={(e) => change(r.set(y, e.target.value))} /></td></tr>
              );
              return (
                <tr key={i}><td></td><td style={pad}>{r.label}</td>
                  <td><Money value={r.amount} onChange={(v) => change(r.set(y, v))} /></td>
                  <td><input placeholder={r.amount ? "Receipt, policy no., certificate..." : ""} value={evidenceOf(y, r.key)} onChange={(e) => change(setEvidence(y, r.key, e.target.value))} /></td></tr>
              );
            })}
          </tbody>
        </table>
        <div className="emp-nav">{nav}</div>
      </div>
      </div>
      {report && <div className="print-only"><Form12BBPrint office={props.office} r={report} /></div>}
    </>
  );
}
