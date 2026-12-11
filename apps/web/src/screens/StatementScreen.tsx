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
            {other && (
              <p className={other.statement.taxPayable < chosen.statement.taxPayable ? "banner" : "muted"} style={{ marginTop: 0 }}>
                {chosen.regime === "new" ? "New" : "Old"} regime (chosen): tax {amt(chosen.statement.taxPayable)}.{" "}
                {other.regime === "new" ? "New" : "Old"} regime: tax {amt(other.statement.taxPayable)}.{" "}
                {other.statement.taxPayable < chosen.statement.taxPayable && <>The {other.regime} regime saves {amt(chosen.statement.taxPayable - other.statement.taxPayable)}. </>}
                <button className="link" onClick={() => switchRegime(other.regime)}>Use the {other.regime} regime</button>
              </p>
            )}
            {chosen.relief && <p className="muted">Relief u/s 89(1) of {amt(chosen.relief.item8Relief)} is from the Form 10E tab.</p>}
            <div className="grid-cmp">
              {[chosen, other].filter(Boolean).map((r) => (
                <div key={r!.regime}>
                  <h2>{r!.regime === "new" ? "New regime" : "Old regime"}{r === chosen ? " (chosen)" : ""}</h2>
                  <StatementTable s={r!.statement} />
                </div>
              ))}
            </div>
          </div>
        )}
        {chosen && <div className="print-only"><StatementPrint office={props.office} emp={emp} s={chosen.statement} regime={chosen.regime} year={year} /></div>}
      </div>
    </div>
  );
}
