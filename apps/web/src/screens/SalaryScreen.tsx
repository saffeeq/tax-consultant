import { computeStatement } from "@tax-consultant/engine";
import { useEffect, useMemo, useState } from "react";
import { daScales, type DaTable } from "../da";
import { salaries } from "../db";
import { EARNINGS, LABELS, MONTHS, newSalaryYear, RECOVERIES, type Employee, type MonthRow, type Office, type SalaryYear } from "../model";
import { annualTotals, copyForward, fillDa, rowEarnings, rowRecoveries, toSalaryInput } from "../salary";
import { Message, Money, rupees } from "../ui";

const COLS = [...EARNINGS, ...RECOVERIES];

export function SalaryScreen(props: { office: Office; employees: Employee[]; employeeId: string | null; daTables: DaTable[]; onPick: (id: string) => void }) {
  const emp = props.employees.find((e) => e.id === props.employeeId) ?? null;
  const [year, setYear] = useState<SalaryYear | null>(null);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState({ text: "", error: false });
  const fy = props.office.fy;
  const scales = daScales(props.daTables, props.office.state, fy);
  const fyStart = Number(fy.slice(0, 4));

  useEffect(() => {
    setDirty(false);
    setMsg({ text: "", error: false });
    if (!emp) return setYear(null);
    salaries.get(emp.id, fy).then((s) => setYear(s ?? newSalaryYear(emp.id, fy)));
  }, [emp?.id, fy]);

  const change = (y: SalaryYear) => { setYear(y); setDirty(true); };
  const setCell = (i: number | "arrears", k: keyof MonthRow, v: number) => {
    if (!year) return;
    if (i === "arrears") return change({ ...year, arrears: { ...year.arrears, [k]: v } });
    change({ ...year, months: year.months.map((m, j) => (j === i ? { ...m, [k]: v } : m)) });
  };

  const totals = useMemo(() => (year ? annualTotals(year) : null), [year]);
  const preview = useMemo(() => {
    if (!year || !emp || !totals) return null;
    try {
      return computeStatement({
        fy, regime: emp.regime, category: emp.category,
        salary: toSalaryInput(year, emp.metro),
        deductions: { sec80C: totals.sec80CFromSalary, sec80CCD1: totals.npsEmployee },
        tdsFromSalary: totals.tds,
        incomeRounding: props.office.incomeRounding, taxRounding: props.office.taxRounding,
      });
    } catch {
      return null;
    }
  }, [year, emp, totals]);

  async function save() {
    if (!year) return;
    await salaries.put(year);
    setDirty(false);
    setMsg({ text: "Saved.", error: false });
  }

  return (
    <>
      <div className="box">
        <div className="row" style={{ marginTop: 0 }}>
          <h1 style={{ margin: 0 }}>Salary FY {fy}</h1>
          <select style={{ width: 320 }} value={emp?.id ?? ""} onChange={(e) => {
            if (dirty && !window.confirm("You have unsaved changes. Leave without saving?")) return;
            props.onPick(e.target.value);
          }}>
            <option value="">Choose an employee</option>
            {props.employees.map((e) => <option key={e.id} value={e.id}>{e.name} {e.designation ? `(${e.designation})` : ""}</option>)}
          </select>
          {year && <>
            <button onClick={save} disabled={!dirty}>Save</button>
            <button className="secondary" disabled={!scales.length} title={scales.length ? "" : `No DA table for ${props.office.state} FY ${fy}`}
              onClick={() => change(fillDa(year, scales[emp?.daScale ?? 0]?.rates ?? scales[0]!.rates))}>
              Fill DA ({scales[emp?.daScale ?? 0]?.name ?? "no table"})
            </button>
          </>}
        </div>
        <Message {...msg} />
        {year && (
          <div className="sheet" style={{ marginTop: 12 }}>
            <table>
              <thead>
                <tr>
                  <th>Month</th>
                  {COLS.map((k) => <th key={k} className="num">{LABELS[k]}</th>)}
                  <th className="num">Earnings</th><th className="num">Recoveries</th><th></th>
                </tr>
              </thead>
              <tbody>
                {year.months.map((m, i) => (
                  <tr key={i}>
                    <td>{MONTHS[i]}-{String(i < 10 ? fyStart : fyStart + 1).slice(2)}</td>
                    {COLS.map((k) => <td key={k}><Money value={m[k]} onChange={(v) => setCell(i, k, v)} /></td>)}
                    <td className="num">{rowEarnings(m).toLocaleString("en-IN")}</td>
                    <td className="num">{rowRecoveries(m).toLocaleString("en-IN")}</td>
                    <td>{i < 11 && <button className="link" title="Copy this month to all later months" onClick={() => change(copyForward(year, i))}>Copy down</button>}</td>
                  </tr>
                ))}
                <tr>
                  <td>Arrears</td>
                  {COLS.map((k) => <td key={k}><Money value={year.arrears[k]} onChange={(v) => setCell("arrears", k, v)} /></td>)}
                  <td className="num">{rowEarnings(year.arrears).toLocaleString("en-IN")}</td>
                  <td className="num">{rowRecoveries(year.arrears).toLocaleString("en-IN")}</td><td></td>
                </tr>
                {totals && (
                  <tr className="total">
                    <td style={{ textAlign: "left" }}>Total</td>
                    {EARNINGS.map((k) => <td key={k}>{(totals.earnings[k] ?? 0).toLocaleString("en-IN")}</td>)}
                    {RECOVERIES.map((k) => <td key={k}>{totals.recoveries[k].toLocaleString("en-IN")}</td>)}
                    <td>{EARNINGS.reduce((s, k) => s + (totals.earnings[k] ?? 0), 0).toLocaleString("en-IN")}</td>
                    <td>{RECOVERIES.reduce((s, k) => s + totals.recoveries[k], 0).toLocaleString("en-IN")}</td><td></td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        {year && (
          <div className="grid2" style={{ marginTop: 8 }}>
            <Money label="Deferred salary" value={year.deferred} onChange={(v) => change({ ...year, deferred: v })} />
            <Money label="Festival allowance / bonus" value={year.festivalAllowance} onChange={(v) => change({ ...year, festivalAllowance: v })} />
            <Money label="Earned leave surrender" value={year.leaveSurrender} onChange={(v) => change({ ...year, leaveSurrender: v })} />
            <Money label="Refund of excess drawn" value={year.refundOfExcess} onChange={(v) => change({ ...year, refundOfExcess: v })} />
            {emp?.residence === "rented" && <Money label="Rent paid for the year" value={year.rentPaid} onChange={(v) => change({ ...year, rentPaid: v })} />}
          </div>
        )}
      </div>
      {preview && emp && (
        <div className="box">
          <h1>Quick tax estimate ({emp.regime === "new" ? "new" : "old"} regime)</h1>
          <p className="muted">From salary and salary recoveries only. Other income, deductions and 10E relief come in the next step.</p>
          <div className="cards">
            <div className="card">Total salary<b>{rupees(preview.totalSalary)}</b></div>
            <div className="card">Total income<b>{rupees(preview.totalIncome)}</b></div>
            <div className="card">Tax with cess<b>{rupees(preview.tax.totalTax)}</b></div>
            <div className="card">TDS so far<b>{rupees(preview.taxPaid)}</b></div>
            <div className="card">Balance to deduct<b>{rupees(preview.balance)}</b></div>
          </div>
        </div>
      )}
      {!emp && <div className="box muted">Choose an employee to enter salary.</div>}
    </>
  );
}
