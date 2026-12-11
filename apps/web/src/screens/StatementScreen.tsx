import { useMemo } from "react";
import { printPage } from "../platform";
import { employees as empStore } from "../db";
import { amt } from "../format";
import { useSalaryYear } from "../hooks/useSalaryYear";
import { PAN_RE, type Employee, type Office, type YearExtras } from "../model";
import { computeBoth } from "../statement";
import { Message, Money, SaveStatus, Text } from "../ui";
import { EmployeePicker } from "./EmployeePicker";
import { ArrearSummary } from "./ArrearSplit";
import { StatementPrint, StatementTable } from "./StatementView";

export function StatementScreen(props: { office: Office; employees: Employee[]; employeeId: string | null; onPick: (id: string) => void; onEmployeeChanged: () => void }) {
  const emp = props.employees.find((e) => e.id === props.employeeId) ?? null;
  const { year, status, change } = useSalaryYear(emp, props.office.fy);

  const { results, error } = useMemo(() => {
    if (!emp || !year) return { results: [], error: "" };
    try {
      return { results: computeBoth(props.office, emp, year), error: "" };
    } catch (e) {
      return { results: [], error: (e as Error).message };
    }
  }, [emp, year, props.office]);

  if (!emp || !year) {
    return (
      <div className="box">
        <div className="row" style={{ marginTop: 0 }}>
          <h1 style={{ margin: 0 }}>Statement FY {props.office.fy}</h1>
          <EmployeePicker employees={props.employees} value={null} onPick={props.onPick} />
        </div>
        <p className="muted">Choose an employee. Enter the monthly salary first in the Salary tab.</p>
      </div>
    );
  }

  const x = year.extras;
  const setX = (patch: Partial<YearExtras>) => change({ ...year, extras: { ...x, ...patch } });
  const isOld = emp.regime === "old";
  const chosen = results.find((r) => r.regime === emp.regime) ?? results[0];
  const other = results.find((r) => r !== chosen);

  async function switchRegime(r: "old" | "new") {
    await empStore.put({ ...emp!, regime: r });
    props.onEmployeeChanged();
  }

  return (
    <>
      <div className="box no-print">
        <div className="row" style={{ marginTop: 0 }}>
          <h1 style={{ margin: 0 }}>Statement FY {props.office.fy}</h1>
          <EmployeePicker employees={props.employees} value={emp.id} onPick={props.onPick} />
          <SaveStatus status={status} />
          <button className="secondary" disabled={!chosen} onClick={printPage}>Print statement</button>
        </div>
        <Message text={error} error />
        <p className="muted">Salary, GPF, LIC, SLI, GIS, GPAIS (80C), NPS, Medisep (80D) and TDS come from the Salary tab. Enter the rest here.{!isOld && " In the new regime most deductions are not allowed; they are kept for comparison."}</p>

        <h2>Salary from the Salary tab</h2>
        <ArrearSummary year={year} />

        <h2>Salary items</h2>
        <div className="grid2">
          <Money label="Employer's NPS contribution (80CCD(2))" value={x.employerNps} onChange={(v) => setX({ employerNps: v })} />
          <Money label="Profession tax paid" value={x.professionTax} onChange={(v) => setX({ professionTax: v })} />
          <Money label="Leave travel concession (exempt part)" value={x.section10.ltc} onChange={(v) => setX({ section10: { ...x.section10, ltc: v } })} />
          <Money label="Other section 10 exemptions" value={x.section10.other} onChange={(v) => setX({ section10: { ...x.section10, other: v } })} />
        </div>

        <h2>House property and other income</h2>
        <div className="grid2">
          <Money label="Housing loan interest, own house" value={x.house.selfOccupiedInterest} onChange={(v) => setX({ house: { ...x.house, selfOccupiedInterest: v } })} />
          <Money label="Rent received, let-out house" value={x.house.letOutRent} onChange={(v) => setX({ house: { ...x.house, letOutRent: v } })} />
          {x.house.letOutRent > 0 && <>
            <Money label="Municipal tax paid, let-out house" value={x.house.municipalTax} onChange={(v) => setX({ house: { ...x.house, municipalTax: v } })} />
            <Money label="Housing loan interest, let-out house" value={x.house.letOutInterest} onChange={(v) => setX({ house: { ...x.house, letOutInterest: v } })} />
          </>}
          <Money label="Interest on deposits" value={x.otherIncome.fdInterest} onChange={(v) => setX({ otherIncome: { ...x.otherIncome, fdInterest: v } })} />
          <Money label="Savings bank interest" value={x.otherIncome.sbInterest} onChange={(v) => setX({ otherIncome: { ...x.otherIncome, sbInterest: v } })} />
          <Money label="Family pension" value={x.otherIncome.familyPension} onChange={(v) => setX({ otherIncome: { ...x.otherIncome, familyPension: v } })} />
          <Money label="Any other income" value={x.otherIncome.other} onChange={(v) => setX({ otherIncome: { ...x.otherIncome, other: v } })} />
        </div>

        <h2>Deductions (Chapter VI-A)</h2>
        <div className="grid2">
          <Money label="80C: PLI" value={x.more80C.pli} onChange={(v) => setX({ more80C: { ...x.more80C, pli: v } })} />
          <Money label="80C: tuition fees" value={x.more80C.tuition} onChange={(v) => setX({ more80C: { ...x.more80C, tuition: v } })} />
          <Money label="80C: housing loan principal" value={x.more80C.housingPrincipal} onChange={(v) => setX({ more80C: { ...x.more80C, housingPrincipal: v } })} />
          <Money label="80C: PPF" value={x.more80C.ppf} onChange={(v) => setX({ more80C: { ...x.more80C, ppf: v } })} />
          <Money label="80C: others" value={x.more80C.other} onChange={(v) => setX({ more80C: { ...x.more80C, other: v } })} />
          <Money label="80CCC: pension fund" value={x.sec80CCC} onChange={(v) => setX({ sec80CCC: v })} />
          <Money label="80CCD(1B): additional NPS" value={x.sec80CCD1B} onChange={(v) => setX({ sec80CCD1B: v })} />
          <Money label="80D: other medical insurance (Medisep is added from salary)" value={x.sec80D} onChange={(v) => setX({ sec80D: v })} />
          <Money label="80DD: disabled dependant" value={x.sec80DD} onChange={(v) => setX({ sec80DD: v })} />
          <Money label="80DDB: specified diseases" value={x.sec80DDB} onChange={(v) => setX({ sec80DDB: v })} />
          <Money label="80E: education loan interest" value={x.sec80E} onChange={(v) => setX({ sec80E: v })} />
          <Money label="80EEA: housing loan interest" value={x.sec80EEA} onChange={(v) => setX({ sec80EEA: v })} />
          <Money label="80G: donations (allowed amount)" value={x.sec80G} onChange={(v) => setX({ sec80G: v })} />
          <Money label="80GGC: political party donations" value={x.sec80GGC} onChange={(v) => setX({ sec80GGC: v })} />
          <Money label="80TTA / 80TTB: interest" value={x.sec80TTA} onChange={(v) => setX({ sec80TTA: v })} />
          <Money label="80U: person with disability" value={x.sec80U} onChange={(v) => setX({ sec80U: v })} />
        </div>

        <h2>Details for Form 12BB / 124</h2>
        <div className="grid2">
          {emp.residence === "rented" && <>
            <Text label="Landlord's name" value={x.landlordName} onChange={(v) => setX({ landlordName: v })} />
            <Text label="Landlord's address" value={x.landlordAddress} onChange={(v) => setX({ landlordAddress: v })} />
            <Text label="Landlord's PAN (rent above Rs. 1 lakh)" value={x.landlordPan} upper invalid={!!x.landlordPan && !PAN_RE.test(x.landlordPan)} onChange={(v) => setX({ landlordPan: v })} />
          </>}
          <Text label="Lender's name (housing loan)" value={x.lenderName} onChange={(v) => setX({ lenderName: v })} />
          <Text label="Lender's address" value={x.lenderAddress} onChange={(v) => setX({ lenderAddress: v })} />
          <Text label="Lender's PAN" value={x.lenderPan} upper invalid={!!x.lenderPan && !PAN_RE.test(x.lenderPan)} onChange={(v) => setX({ lenderPan: v })} />
          <Text label="LTC evidence / particulars" value={x.ltcDetails} onChange={(v) => setX({ ltcDetails: v })} />
        </div>

        <h2>Tax paid outside salary</h2>
        <div className="grid2">
          <Money label="TDS by others / advance tax" value={x.tdsOther} onChange={(v) => setX({ tdsOther: v })} />
        </div>
      </div>

      {chosen && (
        <div className="box no-print">
          <h1>Result</h1>
          {other && (
            <p className={other.statement.taxPayable < chosen.statement.taxPayable ? "banner" : "muted"}>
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
    </>
  );
}
