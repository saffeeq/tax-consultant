import { useMemo } from "react";
import { printPage } from "../platform";
import { employees as empStore } from "../db";
import { amt } from "../format";
import { useSalaryYear } from "../hooks/useSalaryYear";
import type { Employee, Office } from "../model";
import { computeBoth } from "../statement";
import { Message, SaveStatus } from "../ui";
import { ArrearSummary } from "./ArrearSplit";
import { EmployeeSide } from "./EmployeeSide";
import { StatementPrint, StatementTable } from "./StatementView";

/** Statement of each employee: list on the left, both regimes and the printout on the right. Income and deductions are typed in the Other income tab. */
export function StatementScreen(props: { office: Office; employees: Employee[]; employeeId: string | null; onPick: (id: string) => void; onEmployeeChanged: () => void; onOpenOther?: () => void }) {
  const emp = props.employees.find((e) => e.id === props.employeeId) ?? null;
  const { year, status } = useSalaryYear(emp, props.office.fy);

  const { results, error } = useMemo(() => {
    if (!emp || !year) return { results: [], error: "" };
    try {
      return { results: computeBoth(props.office, emp, year), error: "" };
    } catch (e) {
      return { results: [], error: (e as Error).message };
    }
  }, [emp, year, props.office]);

  const side = <EmployeeSide employees={props.employees} value={emp?.id ?? null} onPick={props.onPick} extra={(e) => (e.regime === "new" ? "New" : "Old")} />;
  if (!emp || !year) {
    return (
      <div className="split">
        {side}
        <div className="box"><h1>Statement FY {props.office.fy}</h1><p className="muted">Choose an employee on the left.</p></div>
      </div>
    );
  }

  const chosen = results.find((r) => r.regime === emp.regime) ?? results[0];
  const other = results.find((r) => r !== chosen);
  // Old on the left, new on the right, so the columns never swap places when the choice changes.
  const ordered = [...results].sort((a, b) => (a.regime === "old" ? -1 : 1) - (b.regime === "old" ? -1 : 1));
  // The regime with less tax; none when both are equal.
  const best = chosen && other
    ? (other.statement.taxPayable < chosen.statement.taxPayable ? other : chosen.statement.taxPayable < other.statement.taxPayable ? chosen : undefined)
    : undefined;
  const idx = props.employees.findIndex((e) => e.id === emp.id);
  const prev = props.employees[idx - 1];
  const next = props.employees[idx + 1];

  async function switchRegime(r: "old" | "new") {
    await empStore.put({ ...emp!, regime: r });
    props.onEmployeeChanged();
  }

  return (
    <div className="split">
      {side}
      <div>
        <div className="box no-print">
          <div className="oi-head">
            <div>
              <h1>Statement FY {props.office.fy}</h1>
              <span className="muted">{emp.name}{emp.designation ? `, ${emp.designation}` : ""}{emp.pan ? ` · PAN ${emp.pan}` : ""}</span>
            </div>
            <span style={{ flex: 1 }} />
            <SaveStatus status={status} />
            <button className="secondary" disabled={!prev} onClick={() => props.onPick(prev!.id)}>‹ Previous</button>
            <button className="secondary" disabled={!next} onClick={() => props.onPick(next!.id)}>Next ›</button>
            <button disabled={!chosen} onClick={printPage}>Print statement</button>
          </div>
          <Message text={error} error />
          <p className="muted">
            Salary and salary deductions come from the Salary tab; other income, house property, exemptions and deductions from the{" "}
            {props.onOpenOther ? <button className="link" onClick={props.onOpenOther}>Other income &amp; deductions</button> : "Other income & deductions"} tab.
          </p>
          <ArrearSummary year={year} />
        </div>

        {chosen && (
          <div className="box no-print">
            {other && best && best !== chosen && (
              <p className="banner" style={{ marginTop: 0 }}>
                The {best.regime} regime is more beneficial: it saves {amt(chosen.statement.taxPayable - best.statement.taxPayable)} in tax.{" "}
                <button className="link" onClick={() => switchRegime(best.regime)}>Switch to the {best.regime} regime</button>
              </p>
            )}
            {other && !best && <p className="muted" style={{ marginTop: 0 }}>Both regimes give the same tax ({amt(chosen.statement.taxPayable)}).</p>}
            {chosen.relief && chosen.relief.item8Relief > 0 && <p className="muted">Relief u/s 89(1) of {amt(chosen.relief.item8Relief)} is from the Form 10E tab.</p>}
            <div className="grid-cmp">
              {ordered.map((r) => {
                const isChosen = r === chosen;
                const isBest = r === best;
                return (
                  <div key={r.regime} className={`rg-col${isBest ? " best" : ""}${isChosen ? " chosen" : ""}`}>
                    <div className="rg-head">
                      <div>
                        <h2>{r.regime === "new" ? "New regime" : "Old regime"}</h2>
                        <div className="rg-tags">
                          {isChosen && <span className="rg-tag chosen">✓ Chosen for {emp.name}</span>}
                          {isBest && <span className="rg-tag best">★ Beneficial{other ? `: saves ${amt(Math.abs(chosen.statement.taxPayable - other.statement.taxPayable))}` : ""}</span>}
                        </div>
                      </div>
                      <div className="rg-tax"><span>Tax payable</span><b>₹{amt(r.statement.taxPayable)}</b></div>
                    </div>
                    {results.length > 1 && (isChosen
                      ? <button className="rg-btn" disabled>✓ This regime is chosen</button>
                      : <button className={`rg-btn${isBest ? "" : " secondary"}`} onClick={() => switchRegime(r.regime)}>Change to {r.regime} regime</button>)}
                    <StatementTable s={r.statement} />
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {chosen && <div className="print-only"><StatementPrint office={props.office} emp={emp} s={chosen.statement} regime={chosen.regime} year={year} /></div>}
      </div>
    </div>
  );
}
