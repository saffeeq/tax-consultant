import { useEffect, useMemo, useState } from "react";
import { daScales, type DaTable } from "../da";
import { employees as empStore, offices as officeStore, salaries } from "../db";
import { amt } from "../format";
import type { Employee, Office } from "../model";
import { pdfLines } from "../pdfText";
import { parseInnerBill, type BillDeductions, type InnerBill } from "../spark";
import { applyInnerBill, monthName, officeMatch, payPattern, suggestEmployee, type ImportOutcome } from "../sparkImport";
import { Message } from "../ui";

/** Choose a SPARK inner bill PDF; the wizard then opens. */
export function pickPdf(onFile: (f: File) => void) {
  const input = Object.assign(document.createElement("input"), { type: "file", accept: "application/pdf,.pdf" });
  input.onchange = () => input.files?.[0] && onFile(input.files[0]);
  input.click();
}

export async function readInnerBill(f: File): Promise<InnerBill> {
  return parseInnerBill(await pdfLines(await f.arrayBuffer()));
}

const pct = (r: number) => `${Math.round(r * 1000) / 10}%`;

/**
 * Bring offices, employees and the year's Basic / DA / HRA from a SPARK inner bill.
 * Offices and employees already in the app are matched (SPARK code, PEN, name) and can be changed by hand.
 */
export function SparkBillImport(props: { bill: InnerBill; daTables: DaTable[]; onClose: () => void; onDone: (officeIds: string[]) => void }) {
  const { bill } = props;
  const [all, setAll] = useState<Office[]>([]);
  const [emps, setEmps] = useState<Record<string, Employee[]>>({});
  const [officeChoice, setOfficeChoice] = useState<(string | null)[]>([]);
  const [empChoice, setEmpChoice] = useState<(string | null)[][]>([]);
  const [replace, setReplace] = useState(false);
  const [open, setOpen] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ text: "", error: false });
  const [done, setDone] = useState<ImportOutcome | null>(null);

  useEffect(() => {
    (async () => {
      const os = (await officeStore.all()).sort((a, b) => a.name.localeCompare(b.name));
      const byOffice: Record<string, Employee[]> = {};
      for (const o of os) byOffice[o.id] = await empStore.forOffice(o.id);
      setAll(os);
      setEmps(byOffice);
      // Best existing office for each office of the bill, each used once.
      const used = new Set<string>();
      const oc = bill.offices.map((bo) => {
        const best = os.map((o) => ({ o, s: officeMatch(o, bo) })).filter((x) => x.s > 0 && !used.has(x.o.id)).sort((a, b) => b.s - a.s)[0];
        if (best) used.add(best.o.id);
        return best?.o.id ?? null;
      });
      setOfficeChoice(oc);
      setEmpChoice(bill.offices.map((bo, i) => bo.employees.map((e) => (oc[i] ? suggestEmployee(e, byOffice[oc[i]!] ?? []).id : null))));
    })();
  }, [bill]);

  const setOffice = (i: number, id: string | null) => {
    setOfficeChoice(officeChoice.map((x, j) => (j === i ? id : x)));
    setEmpChoice(empChoice.map((row, j) => (j === i ? bill.offices[i].employees.map((e) => (id ? suggestEmployee(e, emps[id] ?? []).id : null)) : row)));
  };
  const setEmp = (oi: number, ei: number, id: string | null) => setEmpChoice(empChoice.map((row, j) => (j === oi ? row.map((x, k) => (k === ei ? id : x)) : row)));

  const scales = useMemo(() => daScales(props.daTables, "Kerala", bill.fy), [props.daTables, bill.fy]);
  const daSteps = useMemo(() => {
    const r = scales[0]?.rates ?? [];
    const steps: string[] = [];
    r.forEach((v, i) => (i === 0 || v !== r[i - 1]) && steps.push(`${pct(v)} from ${monthName(i, bill.fy)}`));
    return steps.join(", ");
  }, [scales, bill.fy]);
  const total = bill.offices.reduce((s, o) => s + o.employees.length, 0);
  const lastMonth = `February ${Number(bill.fy.slice(0, 4)) + 1}`;

  async function run() {
    setBusy(true);
    try {
      const out = await applyInnerBill(bill, { offices: officeChoice, employees: empChoice, replaceSalary: replace }, {
        offices: all,
        employeesOf: (id) => empStore.forOffice(id),
        salaryOf: (id, fy) => salaries.get(id, fy),
        putOffice: officeStore.put,
        putEmployee: empStore.put,
        putSalary: salaries.put,
      }, props.daTables);
      setDone(out);
    } catch (e) {
      setMsg({ text: (e as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="modal-back">
        <div className="modal spark">
          <h1>Imported from the SPARK bill</h1>
          <div className="saved-note">
            ✓ {done.officesAdded ? `${done.officesAdded} new office${done.officesAdded > 1 ? "s" : ""}, ` : ""}
            {done.employeesAdded} new employees, {done.employeesUpdated} matched employees updated.
            Salary of {done.salariesFilled} employees filled for March {bill.fy.slice(0, 4)} to {lastMonth}.
          </div>
          {done.salariesKept > 0 && <p className="banner">{done.salariesKept} employees already had salary for FY {bill.fy}; it was kept as it was.</p>}
          <p className="muted">New employees have no PAN yet: add it in the Employees tab before printing statements.</p>
          <div className="row"><button onClick={() => props.onDone(done.officeIds)}>Done</button></div>
        </div>
      </div>
    );
  }

  return (
    <div className="modal-back">
      <div className="modal spark">
        <div className="oi-head">
          <div>
            <h1>Import from a SPARK inner bill</h1>
            <span className="muted">{bill.organisation} · {bill.drawingOffice} · bill for {bill.monthLabel} (FY {bill.fy}) · {bill.offices.length} offices, {total} employees</span>
          </div>
          <span style={{ flex: 1 }} />
          <button className="secondary" onClick={props.onClose}>Cancel</button>
        </div>
        <p className="spark-how">
          For each employee, <b>Basic pay</b> of the bill is filled for every month from March {bill.fy.slice(0, 4)} to {lastMonth}.{" "}
          <b>DA</b> follows the DA table month by month ({daSteps || "no DA table for this year"}). <b>HRA</b> rate is read from the bill
          (no HRA in the bill: left blank). <b>Deductions</b> GPF, SLI, GIS, LIC, NPS (with NPS arrear), Medisep and FBS are filled
          every month; GPAIS only in {monthName(bill.month, bill.fy)}. Advances, loans, society, bank recoveries and TDS are not taken. Check the months where pay changed in the Salary tab, or import each employee's SPARK salary drawn statement there.
        </p>

        <h2>1. Offices</h2>
        <table className="spark-off">
          <thead><tr><th>Office in the bill</th><th className="num">Employees</th><th>Put into</th><th></th></tr></thead>
          <tbody>
            {bill.offices.map((bo, i) => {
              const id = officeChoice[i] ?? null;
              const o = all.find((x) => x.id === id);
              const score = o ? officeMatch(o, bo) : 0;
              return (
                <tr key={i}>
                  <td><b>{bo.name}</b> <span className="muted">({bo.code})</span></td>
                  <td className="num">{bo.employees.length}</td>
                  <td>
                    <select value={id ?? ""} onChange={(e) => setOffice(i, e.target.value || null)}>
                      <option value="">+ Add as a new office: {bo.name.toUpperCase()}</option>
                      {all.map((x) => <option key={x.id} value={x.id} disabled={officeChoice.some((c, j) => c === x.id && j !== i)}>{x.name}</option>)}
                    </select>
                  </td>
                  <td>{!o ? <span className="tag new">New office</span> : score === 3 ? <span className="tag ok">Same SPARK code</span> : score === 2 ? <span className="tag ok">Same name</span> : score === 1 ? <span className="tag warn">Similar name: check</span> : <span className="tag ok">Chosen by you</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <h2>2. Employees</h2>
        <div className="oi-tabs">
          {bill.offices.map((bo, i) => (
            <button key={i} className={open === i ? "on" : ""} onClick={() => setOpen(i)}>{bo.name} <span className="muted">({bo.employees.length})</span></button>
          ))}
        </div>
        {bill.offices[open] && (() => {
          const bo = bill.offices[open];
          const target = officeChoice[open];
          const list = target ? emps[target] ?? [] : [];
          return (
            <table className="spark-emp">
              <thead>
                <tr><th>Sl.</th><th>PEN</th><th>Name in the bill</th><th>Designation</th><th className="num">Basic</th><th className="num">DA</th><th className="num">HRA</th><th>Deductions</th><th>Employee in the app</th></tr>
              </thead>
              <tbody>
                {bo.employees.map((e, ei) => {
                  const p = payPattern(e, scales, bill.month);
                  const id = empChoice[open]?.[ei] ?? null;
                  const sug = suggestEmployee(e, list);
                  const how = !id ? "new" : id === sug.id ? sug.how : "chosen";
                  return (
                    <tr key={ei} className={how === "new" ? "" : "matched"}>
                      <td>{e.sl}</td>
                      <td className="mono">{e.pen}</td>
                      <td><b>{e.name}</b></td>
                      <td className="muted">{e.designation}<br /><span style={{ fontSize: 11.5 }}>Scale {e.scale}</span></td>
                      <td className="num">{amt(e.basic)}</td>
                      <td className="num">{pct(p.daRate)}{p.daScale < 0 && <div className="tag warn">not in DA table: {scales[0]?.name ?? "scale"} used</div>}</td>
                      <td className="num">{p.hraRate ? pct(p.hraRate) : p.hraAmount ? <>{amt(p.hraAmount)}<div className="muted" style={{ fontSize: 11 }}>fixed amount</div></> : <span className="muted">none</span>}</td>
                      <td className="ded-list">{dedText(e.ded) || <span className="muted">none</span>}</td>
                      <td>
                        <select value={id ?? ""} onChange={(ev) => setEmp(open, ei, ev.target.value || null)} disabled={!target}>
                          <option value="">+ New employee</option>
                          {list.map((x) => <option key={x.id} value={x.id}>{x.name}{x.pen ? ` (${x.pen})` : ""}{x.pan ? ` · ${x.pan}` : ""}</option>)}
                        </select>
                        {how === "pen" && <span className="tag ok">Same PEN</span>}
                        {how === "name" && <span className="tag warn">Same name: check</span>}
                        {how === "chosen" && <span className="tag ok">Chosen by you</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          );
        })()}

        <label className="check" style={{ marginTop: 14 }}>
          <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} /> Replace salary already entered for FY {bill.fy} (otherwise employees who already have salary keep it)
        </label>
        <Message {...msg} />
        <div className="row">
          <button disabled={busy || !officeChoice.length} onClick={run}>{busy ? "Importing…" : `Import ${total} employees`}</button>
          <button className="secondary" onClick={props.onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

const DED_LABELS: [keyof BillDeductions, string][] = [
  ["gpf", "GPF"], ["sli", "SLI"], ["gis", "GIS"], ["lic", "LIC"], ["nps", "NPS"], ["medisep", "Medisep"], ["fbs", "FBS"], ["gpais", "GPAIS"],
];

function dedText(d: BillDeductions): string {
  return DED_LABELS.filter(([k]) => d[k] > 0).map(([k, l]) => `${l} ${d[k].toLocaleString("en-IN")}`).join(" · ");
}
