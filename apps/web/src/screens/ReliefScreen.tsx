import type { Regime, Relief89Result } from "@tax-consultant/engine";
import { printPage } from "../platform";
import { useMemo } from "react";
import { amt, form10E, yearLabel } from "../format";
import { useSalaryYear } from "../hooks/useSalaryYear";
import type { ArrearEntry, Employee, Office } from "../model";
import { rowEarnings } from "../salary";
import { arrearYearOptions, computeFor, regimesFor } from "../statement";
import { Message, Money, SaveStatus } from "../ui";
import { EmployeePicker } from "./EmployeePicker";

export function ReliefScreen(props: { office: Office; employees: Employee[]; employeeId: string | null; onPick: (id: string) => void }) {
  const emp = props.employees.find((e) => e.id === props.employeeId) ?? null;
  const fy = props.office.fy;
  const { year, status, change } = useSalaryYear(emp, fy);
  const yearOptions = useMemo(() => arrearYearOptions(fy), [fy]);

  const result = useMemo(() => {
    if (!emp || !year) return null;
    try {
      return computeFor(props.office, emp, year, emp.regime);
    } catch (e) {
      return { error: (e as Error).message } as const;
    }
  }, [emp, year, props.office]);

  if (!emp || !year) {
    return (
      <div className="box">
        <div className="row" style={{ marginTop: 0 }}>
          <h1 style={{ margin: 0 }}>Relief u/s 89(1), {form10E(fy)}</h1>
          <EmployeePicker employees={props.employees} value={null} onPick={props.onPick} />
        </div>
        <p className="muted">Choose an employee who received salary arrears of earlier years.</p>
      </div>
    );
  }

  const rows = year.arrearYears;
  const setRows = (r: ArrearEntry[]) => change({ ...year, arrearYears: r });
  const setRow = (i: number, patch: Partial<ArrearEntry>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const used = new Set(rows.map((r) => r.fy));
  const nextFy = [...yearOptions].reverse().find((y) => !used.has(y));
  const arrearsEntered = rows.reduce((s, r) => s + r.arrears, 0);
  const arrearsInSalary = rowEarnings(year.arrears);
  const relief = result && "relief" in result ? result.relief : null;

  return (
    <>
      <div className="box no-print">
        <div className="row" style={{ marginTop: 0 }}>
          <h1 style={{ margin: 0 }}>Relief u/s 89(1), {form10E(fy)}</h1>
          <EmployeePicker employees={props.employees} value={emp.id} onPick={props.onPick} />
          <SaveStatus status={status} />
          <button className="secondary" disabled={!relief} onClick={printPage}>Print Form</button>
        </div>
        {result && "error" in result && <Message text={result.error} error />}
        <p className="muted">
          Enter each earlier year the arrears relate to, with that year's total income as originally assessed (without these arrears).
          The arrears are already part of this year's salary (Salary tab, Arrears row: {amt(arrearsInSalary)}).
        </p>
        <table>
          <thead>
            <tr><th>Financial year</th><th>Regime</th><th className="num">Total income of that year</th><th className="num">Arrears for that year</th><th></th></tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td>
                  <select value={r.fy} onChange={(e) => {
                    const f = e.target.value;
                    setRow(i, { fy: f, regime: regimesFor(f).includes(r.regime) ? r.regime : defaultRegime(f) });
                  }}>
                    {[...yearOptions].reverse().filter((y) => y === r.fy || !used.has(y)).map((y) => <option key={y} value={y}>{y}</option>)}
                  </select>
                </td>
                <td>
                  <select value={r.regime} onChange={(e) => setRow(i, { regime: e.target.value as Regime })}>
                    {regimesFor(r.fy).map((g) => <option key={g} value={g}>{g === "new" ? "New" : "Old"}</option>)}
                  </select>
                </td>
                <td><Money value={r.totalIncome} onChange={(v) => setRow(i, { totalIncome: v })} /></td>
                <td><Money value={r.arrears} onChange={(v) => setRow(i, { arrears: v })} /></td>
                <td><button className="link" onClick={() => setRows(rows.filter((_, j) => j !== i))}>Remove</button></td>
              </tr>
            ))}
            <tr className="total">
              <td colSpan={3} style={{ textAlign: "right", fontWeight: 600 }}>Total arrears</td>
              <td className="num" style={{ fontWeight: 600 }}>{amt(arrearsEntered)}</td><td></td>
            </tr>
          </tbody>
        </table>
        <div className="row">
          <button className="secondary" disabled={!nextFy} onClick={() => setRows([...rows, { fy: nextFy!, regime: defaultRegime(nextFy!), totalIncome: 0, arrears: 0 }].sort((a, b) => a.fy.localeCompare(b.fy)))}>
            Add a year
          </button>
        </div>
        {arrearsEntered > 0 && arrearsEntered !== arrearsInSalary && (
          <p className="banner" style={{ marginTop: 12 }}>
            The arrears entered here ({amt(arrearsEntered)}) differ from the Arrears row in the Salary tab ({amt(arrearsInSalary)}).
            Check both; the statement uses the Salary tab for income.
          </p>
        )}
      </div>

      {relief && (
        <div className="box no-print">
          <h1>Relief: {amt(relief.item8Relief)} ({emp.regime === "new" ? "new" : "old"} regime this year)</h1>
          <AnnexureTables r={relief} />
        </div>
      )}
      {relief && (
        <div className="print-only">
          <ReliefPrint office={props.office} emp={emp} r={relief} />
        </div>
      )}
    </>
  );
}

/** The new regime became the default from FY 2023-24. */
const defaultRegime = (fy: string): Regime => (fy >= "2023-24" && regimesFor(fy).includes("new") ? "new" : "old");

function AnnexureTables({ r }: { r: Relief89Result }) {
  const items: [string, number][] = [
    ["1. Total income (excluding salary received in arrears or advance)", r.item1IncomeExcludingArrears],
    ["2. Salary received in arrears or advance", r.item2Arrears],
    ["3. Total income (as increased by salary received in arrears or advance) [1 + 2]", r.item3IncreasedIncome],
    ["4. Tax on total income [as per item 3]", r.item4TaxOnIncreased],
    ["5. Tax on total income [as per item 1]", r.item5TaxOnIncome],
    ["6. Tax on salary received in arrears or advance [4 − 5]", r.item6TaxOnArrears],
    ["7. Tax computed in accordance with Table A [column 7 total]", r.item7TableATotal],
    ["8. Relief under section 89(1) [6 − 7]", r.item8Relief],
  ];
  return (
    <>
      <h2>Annexure I</h2>
      <table className="stmt">
        <tbody>{items.map(([l, v], i) => <tr key={i} className={i === 7 ? "b" : undefined}><td>{l}</td><td className="num">{amt(v)}</td></tr>)}</tbody>
      </table>
      <h2>Table A</h2>
      <table>
        <thead>
          <tr>
            <th>Previous year(s)</th><th className="num">Total income of the relevant previous year</th>
            <th className="num">Salary received in arrears relating to the relevant previous year</th>
            <th className="num">Total income as increased [2 + 3]</th><th className="num">Tax on total income [as per 2]</th>
            <th className="num">Tax on total income [as per 4]</th><th className="num">Difference [6 − 5]</th>
          </tr>
          <tr>{[1, 2, 3, 4, 5, 6, 7].map((n) => <th key={n} className={n > 1 ? "num" : undefined}>({n})</th>)}</tr>
        </thead>
        <tbody>
          {r.tableA.map((t) => (
            <tr key={t.fy}>
              <td>{t.fy}{t.regime === "new" ? " (new)" : ""}</td>
              <td className="num">{amt(t.totalIncome)}</td><td className="num">{amt(t.arrears)}</td>
              <td className="num">{amt(t.increasedIncome)}</td><td className="num">{amt(t.taxWithout)}</td>
              <td className="num">{amt(t.taxWith)}</td><td className="num">{amt(t.difference)}</td>
            </tr>
          ))}
          <tr className="total">
            <td><b>Total</b></td><td></td><td className="num"><b>{amt(r.item2Arrears)}</b></td><td></td><td></td><td></td>
            <td className="num"><b>{amt(r.item7TableATotal)}</b></td>
          </tr>
        </tbody>
      </table>
    </>
  );
}

function ReliefPrint({ office, emp, r }: { office: Office; emp: Employee; r: Relief89Result }) {
  return (
    <div className="print-page">
      <h2 className="c">{form10E(office.fy).toUpperCase()}</h2>
      <p className="c">Statement of particulars for claiming relief under section 89(1) for {yearLabel(office.fy)}</p>
      <table className="info">
        <tbody>
          <tr><td>Name and address of the employee</td><td>{emp.name}, {emp.designation}, {office.name}{office.place ? `, ${office.place}` : ""}</td></tr>
          <tr><td>Permanent Account Number</td><td>{emp.pan}</td></tr>
          <tr><td>Residential status</td><td>Resident</td></tr>
          <tr><td>Salary received in arrears or advance</td><td>{amt(r.item2Arrears)}</td></tr>
        </tbody>
      </table>
      <AnnexureTables r={r} />
      <h2>Verification</h2>
      <p>
        I, {emp.name}, do hereby declare that what is stated above is true to the best of my knowledge and belief.
      </p>
      <div className="sign">
        <div>Place:<br />Date:</div>
        <div className="r">Signature of the employee</div>
      </div>
    </div>
  );
}
