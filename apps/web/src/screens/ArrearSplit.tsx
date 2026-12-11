import { useState } from "react";
import { amt } from "../format";
import { EARNINGS, LABELS, RECOVERIES, type SalaryYear } from "../model";
import { arrearItemsOf, rowEarnings, rowRecoveries } from "../salary";

/** Consolidated arrears with a link that opens the split-up of each arrear entered in the Salary tab. */
export function ArrearSummary({ year }: { year: SalaryYear }) {
  const [open, setOpen] = useState(false);
  const items = arrearItemsOf(year);
  const total = rowEarnings(year.arrears);
  const months = year.months.reduce((s, m) => s + rowEarnings(m), 0);
  return (
    <>
      <div className="sal-sum">
        <div><span>Monthly salary (Mar to Feb)</span><b>{amt(months)}</b></div>
        <div>
          <span>Arrears paid this year</span>
          {items.length
            ? <button className="link big" onClick={() => setOpen(true)} title="See the split-up of each arrear">{amt(total)} <small>({items.length} {items.length === 1 ? "arrear" : "arrears"}, see split-up)</small></button>
            : <b>{amt(0)}</b>}
        </div>
        <div><span>Other lump sums</span><b>{amt(year.deferred + year.festivalAllowance + year.leaveSurrender - year.refundOfExcess)}</b></div>
      </div>
      {open && (
        <div className="modal-back" onClick={() => setOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="row" style={{ marginTop: 0 }}>
              <h1 style={{ margin: 0, flex: 1 }}>Arrears paid this year: split-up</h1>
              <button className="secondary" onClick={() => setOpen(false)}>Close</button>
            </div>
            <div className="sheet sal" style={{ marginTop: 12 }}>
              <table>
                <thead>
                  <tr>
                    <th className="stick">Arrear</th>
                    {EARNINGS.map((k) => <th key={k} className="num h-earn">{LABELS[k]}</th>)}
                    <th className="num tot">Gross</th>
                    {RECOVERIES.map((k) => <th key={k} className="num h-rec">{LABELS[k]}</th>)}
                    <th className="num tot">Recoveries</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((it, i) => (
                    <tr key={i}>
                      <td className="stick mon">{i + 1}. {it.label || "Arrear"}</td>
                      {EARNINGS.map((k) => <td key={k} className="num">{it.row[k] ? amt(it.row[k]) : ""}</td>)}
                      <td className="num tot">{amt(rowEarnings(it.row))}</td>
                      {RECOVERIES.map((k) => <td key={k} className="num">{it.row[k] ? amt(it.row[k]) : ""}</td>)}
                      <td className="num tot">{amt(rowRecoveries(it.row))}</td>
                    </tr>
                  ))}
                  <tr className="total">
                    <td className="stick">Total</td>
                    {EARNINGS.map((k) => <td key={k}>{amt(year.arrears[k])}</td>)}
                    <td>{amt(total)}</td>
                    {RECOVERIES.map((k) => <td key={k}>{amt(year.arrears[k])}</td>)}
                    <td>{amt(rowRecoveries(year.arrears))}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="muted">Arrears are entered in the Salary tab (Arrears paid this year). For arrears of earlier years, Form 10E spreads them over those years.</p>
          </div>
        </div>
      )}
    </>
  );
}
