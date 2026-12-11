import type { Regime, Relief89Result } from "@tax-consultant/engine";
import { printPage } from "../platform";
import { useMemo, useState } from "react";
import { amt, form10E, yearLabel } from "../format";
import { useSalaryYear } from "../hooks/useSalaryYear";
import type { ArrearEntry, Employee, Office } from "../model";
import { rowEarnings } from "../salary";
import { arrearYearOptions, computeFor, regimesFor } from "../statement";
import { Message, Money, SaveStatus } from "../ui";
import { EmployeeSide } from "./EmployeeSide";

export function ReliefScreen(props: { office: Office; employees: Employee[]; employeeId: string | null; onPick: (id: string) => void }) {
  const emp = props.employees.find((e) => e.id === props.employeeId) ?? null;
  const fy = props.office.fy;
  const { year, status, change, save, savedTick } = useSalaryYear(emp, fy);
  const yearOptions = useMemo(() => arrearYearOptions(fy), [fy]);
  const [capped, setCapped] = useState<{ row: number; left: number } | null>(null);
  const [focus, setFocus] = useState<number | null>(null);

  const result = useMemo(() => {
    if (!emp || !year) return null;
    try {
      return computeFor(props.office, emp, year, emp.regime);
    } catch (e) {
      return { error: (e as Error).message } as const;
    }
  }, [emp, year, props.office]);

  const side = <EmployeeSide employees={props.employees} value={emp?.id ?? null} onPick={props.onPick} page="relief" fy={props.office.fy} tick={savedTick} />;
  if (!emp || !year) {
    return (
      <div className="split">
        {side}
        <div className="box">
          <h1>Relief u/s 89(1), {form10E(fy)}</h1>
          <p className="muted">Choose an employee on the left who received salary arrears of earlier years.</p>
        </div>
      </div>
    );
  }

  const idx = props.employees.findIndex((e) => e.id === emp.id);
  const prev = props.employees[idx - 1];
  const next = props.employees[idx + 1];
  const go = async (to: Employee | undefined, withSave: boolean) => {
    if (withSave) await save("relief");
    if (to) {
      setCapped(null);
      setFocus(null);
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

  const rows = year.arrearYears;
  const setRows = (r: ArrearEntry[]) => change({ ...year, arrearYears: r });
  const setRow = (i: number, patch: Partial<ArrearEntry>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const used = new Set(rows.map((r) => r.fy));
  const nextFy = [...yearOptions].reverse().find((y) => !used.has(y));
  const arrearsEntered = rows.reduce((s, r) => s + r.arrears, 0);
  const arrearsInSalary = rowEarnings(year.arrears);
  const remaining = arrearsInSalary - arrearsEntered;
  const over = arrearsEntered > arrearsInSalary;
  // Arrears spread over earlier years can never be more than the arrears entered in the Salary tab.
  const relief = result && "relief" in result && !over ? result.relief : null;
  const leftFor = (i: number) => Math.max(0, arrearsInSalary - (arrearsEntered - (rows[i]?.arrears ?? 0)));
  const setArrears = (i: number, v: number) => {
    const max = leftFor(i);
    if (v > max) {
      setCapped({ row: i, left: max });
      v = max;
    } else setCapped(null);
    setRow(i, { arrears: v });
  };

  return (
    <>
      <div className="split no-print">
      {side}
      <div>
      <div className="box">
        <div className="oi-head">
          <div>
            <h1>Relief u/s 89(1), {form10E(fy)}</h1>
            <span className="muted">{emp.name}{emp.designation ? `, ${emp.designation}` : ""}{emp.pan ? ` · PAN ${emp.pan}` : ""} · FY {fy}</span>
          </div>
          <span style={{ flex: 1 }} />
          <SaveStatus status={status} />
          <button className="secondary" disabled={!relief} onClick={printPage}>Print Form</button>
          {nav}
        </div>
        {result && "error" in result && <Message text={result.error} error />}
        <p className="muted">
          Add each earlier year the arrears relate to, one by one, with that year's total income as originally assessed (without these arrears).
          The arrears spread over the years cannot be more than the arrears entered in the Salary tab.
        </p>
        <div className={`arrear-meter${over ? " bad" : remaining === 0 && arrearsInSalary > 0 ? " done" : ""}`}>
          <div><span>Arrears in salary</span><b>{amt(arrearsInSalary)}</b></div>
          <div><span>Spread over earlier years</span><b>{amt(arrearsEntered)}</b></div>
          <div><span>Still to spread</span><b>{amt(Math.max(0, remaining))}</b></div>
        </div>
        {arrearsInSalary === 0 && <Message text="No arrears are entered for this year. Enter the arrears in the Salary tab first; then they can be spread over earlier years here." error />}
        {over && <Message text={`The arrears spread here (${amt(arrearsEntered)}) are more than the arrears in salary (${amt(arrearsInSalary)}). Reduce them by ${amt(-remaining)}; until then Form 10E cannot be prepared.`} error />}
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
                <td className="arrear-cell" onFocus={() => setFocus(i)} onBlur={() => { setFocus(null); setCapped(null); }}>
                  <Money value={r.arrears} onChange={(v) => setArrears(i, v)} />
                  {focus === i && (
                    <div className={`arrear-pop${capped?.row === i ? " bad" : ""}`}>
                      {capped?.row === i
                        ? <>Only {amt(capped.left)} is left to spread. The amount was set to {amt(capped.left)}.</>
                        : <>Left to spread after this year: <b>{amt(leftFor(i) - r.arrears)}</b></>}
                    </div>
                  )}
                </td>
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
          <button className="secondary" disabled={!nextFy || remaining <= 0} title={remaining <= 0 ? "All the arrears are spread already" : ""}
            onClick={() => setRows([...rows, { fy: nextFy!, regime: defaultRegime(nextFy!), totalIncome: 0, arrears: Math.max(0, remaining) }].sort((a, b) => a.fy.localeCompare(b.fy)))}>
            + Add a year
          </button>
          {remaining > 0 && rows.length > 0 && <span className="muted">{amt(remaining)} still to spread: add another year.</span>}
        </div>
        {arrearsEntered > 0 && remaining > 0 && (
          <p className="banner" style={{ marginTop: 12 }}>
            {amt(remaining)} of the arrears in salary is not spread over any earlier year yet. Form 10E counts only the arrears spread here.
          </p>
        )}
      </div>

      {relief && (
        <div className="box">
          <h1>Relief: {amt(relief.item8Relief)} ({emp.regime === "new" ? "new" : "old"} regime this year)</h1>
          <AnnexureTables r={relief} />
        </div>
      )}
      <div className="emp-nav" style={{ marginTop: 0 }}>{nav}</div>
      </div>
      </div>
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

export function ReliefPrint({ office, emp, r }: { office: Office; emp: Employee; r: Relief89Result }) {
  const neu = office.fy >= "2026-27";
  const items: [string, number][] = [
    ["Total income (excluding salary received in arrears or advance)", r.item1IncomeExcludingArrears],
    ["Salary received in arrears or advance", r.item2Arrears],
    ["Total income (as increased by salary received in arrears or advance) [1 + 2]", r.item3IncreasedIncome],
    ["Tax on total income [as per item 3]", r.item4TaxOnIncreased],
    ["Tax on total income [as per item 1]", r.item5TaxOnIncome],
    ["Tax on salary received in arrears or advance [4 − 5]", r.item6TaxOnArrears],
    ["Tax computed in accordance with Table A [total of column 7]", r.item7TableATotal],
    ["Relief under section 89(1) [6 − 7]", r.item8Relief],
  ];
  return (
    <div className="print-page f10e">
      <div className="f10e-head">
        <div className="f10e-title">{neu ? "FORM NO. 39" : "FORM NO. 10E"}</div>
        {!neu && <div className="f10e-rule">[See rule 21AA]</div>}
        <div className="f10e-sub">Form for furnishing particulars of income for claiming relief under section 89(1) when salary is paid in arrears or in advance</div>
        <div className="f10e-year">{yearLabel(office.fy)}</div>
      </div>

      <table className="f10e-info">
        <tbody>
          <tr><th>1. Name and address of the employee</th><td>{emp.name}{emp.designation ? `, ${emp.designation}` : ""}<br />{office.name}{office.place ? `, ${office.place}` : ""}</td></tr>
          <tr><th>2. Permanent Account Number (PAN)</th><td className="mono">{emp.pan}</td></tr>
          <tr><th>3. Residential status</th><td>Resident</td></tr>
          <tr><th>4. Salary received in arrears or advance</th><td><b>Rs. {amt(r.item2Arrears)}</b></td></tr>
        </tbody>
      </table>

      <div className="f10e-sec">Annexure I <span>Arrears or advance salary</span></div>
      <table className="f10e-ann">
        <tbody>
          {items.map(([l, v], i) => (
            <tr key={i} className={i === 7 ? "relief" : undefined}>
              <td className="n">{i + 1}.</td><td>{l}</td><td className="num">{amt(v)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="f10e-sec">Table A <span>See item 7 of Annexure I</span></div>
      <table className="f10e-ta">
        <thead>
          <tr>
            <th>Previous year(s)</th><th>Total income of the relevant previous year</th>
            <th>Salary received in arrears relating to the relevant previous year</th>
            <th>Total income as increased [2 + 3]</th><th>Tax on total income [as per 2]</th>
            <th>Tax on total income [as per 4]</th><th>Difference [6 − 5]</th>
          </tr>
          <tr className="cols">{[1, 2, 3, 4, 5, 6, 7].map((n) => <th key={n}>({n})</th>)}</tr>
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
            <td>Total</td><td></td><td className="num">{amt(r.item2Arrears)}</td><td></td><td></td><td></td>
            <td className="num">{amt(r.item7TableATotal)}</td>
          </tr>
        </tbody>
      </table>

      <div className="f10e-sec">Verification</div>
      <div className="f10e-ver">
        <p>I, <b>{emp.name}</b>, do hereby declare that what is stated above is true to the best of my knowledge and belief.</p>
        <div className="f10e-sign">
          <div>Place: {office.place}<br />Date:</div>
          <div className="line">Signature of the employee</div>
        </div>
      </div>
    </div>
  );
}
