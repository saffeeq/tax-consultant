import { useMemo, useState, type ReactNode } from "react";
import { amt } from "../format";
import { salaryDeductions } from "../form12bb";
import { useSalaryYear } from "../hooks/useSalaryYear";
import {
  MONTHS, RELIEF_SECTIONS, withDefaults, type Employee, type FdRow, type Mediclaim, type MediclaimRow, type Office,
  type ReliefRow, type ReliefSection, type YearExtras,
} from "../model";
import { mediclaimAllowed, syncExtras } from "../otherIncome";
import type { FullYear } from "../reports";
import { computeBoth } from "../statement";
import { Money, SaveStatus } from "../ui";
import { EmployeeSide } from "./EmployeeSide";

type Tab = 1 | 2 | 3;

function Sec(props: { title: string; total?: number; children: ReactNode; wide?: boolean }) {
  return (
    <section className="sec" style={props.wide ? { gridColumn: "1 / -1" } : undefined}>
      <h3>{props.title}{props.total !== undefined && <span className="tot">{amt(props.total)}</span>}</h3>
      <div className="body">{props.children}</div>
    </section>
  );
}

/** Other income, house property, exemptions and Chapter VI-A deductions of one employee, in three parts as in the Excel tool. */
export function OtherScreen(props: { office: Office; employees: Employee[]; employeeId: string | null; onPick: (id: string) => void }) {
  const emp = props.employees.find((e) => e.id === props.employeeId) ?? null;
  const fy = props.office.fy;
  const { year, status, change, save, savedTick } = useSalaryYear(emp, fy);
  const [tab, setTab] = useState<Tab>(1);
  const start = Number(fy.slice(0, 4));
  const mon = (i: number) => `${MONTHS[i]}-${String(i < 10 ? start : start + 1).slice(2)}`;

  const y = year ? withDefaults(year) : null;
  const ded = useMemo(() => (y ? salaryDeductions(y) : null), [year]);
  const result = useMemo(() => {
    if (!y || !emp) return null;
    try {
      return computeBoth(props.office, emp, y);
    } catch {
      return null;
    }
  }, [year, emp, props.office]);

  const side = <EmployeeSide employees={props.employees} value={emp?.id ?? null} onPick={props.onPick} page="other" fy={props.office.fy} tick={savedTick} />;
  if (!emp || !y || !ded) {
    return (
      <div className="split">
        {side}
        <div className="box"><h1>Other income &amp; deductions</h1><p className="muted">Choose an employee on the left.</p></div>
      </div>
    );
  }

  const idx = props.employees.findIndex((e) => e.id === emp.id);
  const prev = props.employees[idx - 1];
  const next = props.employees[idx + 1];
  const go = async (to: Employee | undefined, withSave: boolean) => {
    if (withSave) await save("other");
    if (to) {
      props.onPick(to.id);
      window.scrollTo({ top: 0 });
    }
  };
  const nav = (
    <>
      <button className="secondary" disabled={!prev} onClick={() => go(prev, false)}>‹ Previous</button>
      <button className="secondary" disabled={!next} onClick={() => go(next, false)}>Next ›</button>
      <button className="secondary" onClick={() => go(undefined, true)}>Save</button>
      <button disabled={!next} onClick={() => go(next, true)} title={next ? `Save and open ${next.name}` : "This is the last employee"}>Save &amp; Next ›</button>
    </>
  );

  const x = y.extras;
  const put = (next: FullYear) => change(syncExtras(next, emp, ded.medisep));
  const setX = (patch: Partial<YearExtras>) => put({ ...y, extras: { ...x, ...patch } });
  const M = (label: string, value: number, on: (v: number) => void) => <Money label={label} value={value} onChange={on} />;

  // Row lists
  const fd: FdRow[] = x.fdRows ?? (x.otherIncome.fdInterest ? [{ bank: "", interest: x.otherIncome.fdInterest, tds: 0 }] : []);
  const setFd = (rows: FdRow[]) => setX({ fdRows: rows });
  const relief: ReliefRow[] = x.reliefRows ?? [];
  const setRelief = (rows: ReliefRow[]) => setX({ reliefRows: rows });
  const med: Mediclaim = x.mediclaim ?? { selfSenior: false, parentsSenior: false, rows: x.sec80D ? [{ who: "self", kind: "insurance", label: "", amount: x.sec80D }] : [] };
  const setMed = (m: Mediclaim) => setX({ mediclaim: m });
  const medRes = mediclaimAllowed({ ...x, mediclaim: med }, ded.medisep, fy);
  const setMedRow = (i: number, patch: Partial<MediclaimRow>) => setMed({ ...med, rows: med.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const d80U = x.disability80U ?? { on: x.sec80U > 0, severe: x.sec80U > 75000 };
  const d80DD = x.disability80DD ?? { on: x.sec80DD > 0, severe: x.sec80DD > 75000 };
  const more = x.more80C;
  const s10 = x.section10;
  const extra = x.housingExtraKind ?? (x.sec80EEA > 0 ? "80EEA" : "none");

  const medRows = (who: "self" | "parents") => (
    <>
      {med.rows.map((r, i) => r.who !== who ? null : (
        <tr key={i}>
          <td style={{ width: 170 }}>
            <select value={r.kind} onChange={(e) => setMedRow(i, { kind: e.target.value as MediclaimRow["kind"] })}>
              <option value="insurance">Health insurance</option>
              <option value="checkup">Preventive checkup</option>
            </select>
          </td>
          <td><input placeholder="Insurer / policy no." value={r.label} onChange={(e) => setMedRow(i, { label: e.target.value })} /></td>
          <td style={{ width: 130 }}><Money value={r.amount} onChange={(v) => setMedRow(i, { amount: v })} /></td>
          <td style={{ width: 30 }}><button className="link" title="Remove" onClick={() => setMed({ ...med, rows: med.rows.filter((_, j) => j !== i) })}>×</button></td>
        </tr>
      ))}
    </>
  );

  return (
    <div className="split">
      {side}
      <div className="box">
        <div className="oi-head">
          <div>
            <h1>Other income &amp; deductions</h1>
            <span className="muted">{emp.name}{emp.designation ? `, ${emp.designation}` : ""}{emp.pan ? ` · PAN ${emp.pan}` : ""} · FY {fy}</span>
          </div>
          <span style={{ flex: 1 }} />
          <SaveStatus status={status} />
          {nav}
        </div>
        <div className="oi-tabs">
          <button className={tab === 1 ? "on" : ""} onClick={() => setTab(1)}><b>1</b> Other income, interest</button>
          <button className={tab === 2 ? "on" : ""} onClick={() => setTab(2)}><b>2</b> Tax relief, mediclaim</button>
          <button className={tab === 3 ? "on" : ""} onClick={() => setTab(3)}><b>3</b> Exemptions u/s 10</button>
        </div>

        {tab === 1 && (
          <div className="cards2">
            <Sec title="Interest and other income" total={x.otherIncome.fdInterest + x.otherIncome.sbInterest + x.otherIncome.other + x.otherIncome.familyPension}>
              <table className="rows">
                <thead><tr><th>Fixed deposit (bank)</th><th className="num">Interest received</th><th className="num">Tax deducted</th><th></th></tr></thead>
                <tbody>
                  {fd.map((r, i) => (
                    <tr key={i}>
                      <td><input placeholder={`Deposit ${i + 1}`} value={r.bank} onChange={(e) => setFd(fd.map((z, j) => (j === i ? { ...z, bank: e.target.value } : z)))} /></td>
                      <td><Money value={r.interest} onChange={(v) => setFd(fd.map((z, j) => (j === i ? { ...z, interest: v } : z)))} /></td>
                      <td><Money value={r.tds} onChange={(v) => setFd(fd.map((z, j) => (j === i ? { ...z, tds: v } : z)))} /></td>
                      <td><button className="link" title="Remove" onClick={() => setFd(fd.filter((_, j) => j !== i))}>×</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <button className="secondary add" onClick={() => setFd([...fd, { bank: "", interest: 0, tds: 0 }])}>+ Add deposit</button>
              <div className="fields">
                {M("SB account interest", x.otherIncome.sbInterest, (v) => setX({ otherIncome: { ...x.otherIncome, sbInterest: v } }))}
                {M("Family pension received", x.otherIncome.familyPension, (v) => setX({ otherIncome: { ...x.otherIncome, familyPension: v } }))}
                {M("Capital gain / any other income", x.otherIncome.other, (v) => setX({ otherIncome: { ...x.otherIncome, other: v } }))}
              </div>
            </Sec>

            <Sec title="Salary items" total={(x.perquisites ?? 0) + (x.otherEmployerSalary ?? 0) + x.employerNps}>
              <div className="fields">
                {M("Value of perquisites (17(2))", x.perquisites ?? 0, (v) => setX({ perquisites: v }))}
                {M("Salary from other employer", x.otherEmployerSalary ?? 0, (v) => setX({ otherEmployerSalary: v }))}
                {M("Employer's NPS contribution", x.employerNps, (v) => setX({ employerNps: v }))}
                {M("Profession tax paid", x.professionTax, (v) => setX({ professionTax: v }))}
              </div>
              <p className="note">Employer's NPS is added to salary and allowed under 80CCD(2).</p>
            </Sec>

            <Sec title="Housing loan interest and house property">
              <div className="fields">
                {M("Interest, own house (24(b))", x.house.selfOccupiedInterest, (v) => setX({ house: { ...x.house, selfOccupiedInterest: v } }))}
                {M("Rent received, let-out house", x.house.letOutRent, (v) => setX({ house: { ...x.house, letOutRent: v } }))}
                {M("Municipal tax paid", x.house.municipalTax, (v) => setX({ house: { ...x.house, municipalTax: v } }))}
                {M("Interest, let-out house", x.house.letOutInterest, (v) => setX({ house: { ...x.house, letOutInterest: v } }))}
              </div>
              <div className="radio">
                <span>Additional deduction:</span>
                {(["none", "80EE", "80EEA"] as const).map((k) => (
                  <label key={k}>
                    <input type="radio" checked={extra === k} onChange={() => setX(k === "none" ? { housingExtraKind: undefined, sec80EEA: 0 } : { housingExtraKind: k })} />
                    {k === "none" ? "None" : k}
                  </label>
                ))}
              </div>
              {extra !== "none" && <div className="fields">{M(`Interest claimed u/s ${extra}`, x.sec80EEA, (v) => setX({ sec80EEA: v }))}</div>}
              <div className="fields">
                <label>Lender's name<input value={x.lenderName} onChange={(e) => setX({ lenderName: e.target.value })} /></label>
                <label>Lender's PAN<input value={x.lenderPan} onChange={(e) => setX({ lenderPan: e.target.value.toUpperCase() })} /></label>
              </div>
              <label style={{ fontSize: 12.5 }}>Lender's address<input value={x.lenderAddress} onChange={(e) => setX({ lenderAddress: e.target.value })} /></label>
            </Sec>

            <Sec title="Rent, tax paid and NPS">
              {emp.residence === "rented" ? (
                <>
                  <div className="fields">
                    {M("Rent paid for the year", y.rentPaid, (v) => put({ ...y, rentPaid: v }))}
                    <label>Rent paid from
                      <select value={x.rentFrom ?? 0} onChange={(e) => setX({ rentFrom: Number(e.target.value) })}>{MONTHS.map((_, i) => <option key={i} value={i}>{mon(i)}</option>)}</select>
                    </label>
                    <label>to
                      <select value={x.rentTo ?? 11} onChange={(e) => setX({ rentTo: Number(e.target.value) })}>{MONTHS.map((_, i) => <option key={i} value={i}>{mon(i)}</option>)}</select>
                    </label>
                  </div>
                  <div className="fields">
                    <label>Landlord's name<input value={x.landlordName} onChange={(e) => setX({ landlordName: e.target.value })} /></label>
                    <label>Landlord's PAN<input value={x.landlordPan} onChange={(e) => setX({ landlordPan: e.target.value.toUpperCase() })} /></label>
                  </div>
                  <label style={{ fontSize: 12.5 }}>Landlord's address<input value={x.landlordAddress} onChange={(e) => setX({ landlordAddress: e.target.value })} /></label>
                </>
              ) : <p className="note">Rent and HRA rows show when the employee lives in a rented house (Employees tab).</p>}
              <div className="fields">
                {M("Advance tax / other TDS", x.tdsOther, (v) => setX({ tdsOther: v }))}
                {M("NPS paid outside salary (80CCD(1B))", x.sec80CCD1B, (v) => setX({ sec80CCD1B: v }))}
              </div>
              {(x.fdTds ?? 0) > 0 && <div className="ro"><span>Tax deducted on deposits (from the deposits above)</span><b>{amt(x.fdTds ?? 0)}</b></div>}
            </Sec>
          </div>
        )}

        {tab === 2 && (
          <div className="cards2">
            <Sec title="80C paid outside salary" total={more.pli + more.tuition + more.housingPrincipal + more.ppf + more.other}>
              <div className="ro"><span>From salary: GPF, LIC, SLI, GIS, GPAIS</span><b>{amt(ded.gpf + ded.lic + ded.sli + ded.gis + ded.gpais)}</b></div>
              <div className="fields">
                {M("PLI", more.pli, (v) => setX({ more80C: { ...more, pli: v } }))}
                {M("Tuition fees", more.tuition, (v) => setX({ more80C: { ...more, tuition: v } }))}
                {M("Housing loan principal", more.housingPrincipal, (v) => setX({ more80C: { ...more, housingPrincipal: v } }))}
                {M("PPF", more.ppf, (v) => setX({ more80C: { ...more, ppf: v } }))}
                {M("Others (NSC, ELSS, Sukanya...)", more.other, (v) => setX({ more80C: { ...more, other: v } }))}
              </div>
            </Sec>

            <Sec title="Mediclaim u/s 80D" total={medRes.allowed}>
              <div className="radio"><b>a) Self &amp; family</b>
                <label><input type="checkbox" checked={med.selfSenior} onChange={(e) => setMed({ ...med, selfSenior: e.target.checked })} /> Includes senior citizen</label>
                <span className="muted">limit {amt(medRes.selfCap)}</span>
              </div>
              <table className="rows"><tbody>
                {ded.medisep > 0 && <tr><td colSpan={2}>Medisep (deducted from salary)</td><td className="num" style={{ paddingRight: 8 }}>{amt(ded.medisep)}</td><td></td></tr>}
                {medRows("self")}
              </tbody></table>
              <button className="secondary add" onClick={() => setMed({ ...med, rows: [...med.rows, { who: "self", kind: "insurance", label: "", amount: 0 }] })}>+ Add for self &amp; family</button>
              <div className="radio" style={{ marginTop: 14 }}><b>b) Parents</b>
                <label><input type="checkbox" checked={med.parentsSenior} onChange={(e) => setMed({ ...med, parentsSenior: e.target.checked })} /> Includes senior citizen</label>
                <span className="muted">limit {amt(medRes.parentsCap)}</span>
              </div>
              <table className="rows"><tbody>{medRows("parents")}</tbody></table>
              <button className="secondary add" onClick={() => setMed({ ...med, rows: [...med.rows, { who: "parents", kind: "insurance", label: "", amount: 0 }] })}>+ Add for parents</button>
              <p className="note">Allowed: self &amp; family {amt(medRes.self)}, parents {amt(medRes.parents)}. Preventive checkups count up to 5,000 in all, within the limits.</p>
            </Sec>

            <Sec title="Other deductions (Chapter VI-A)" total={relief.reduce((t, r) => t + (r.amount || 0), 0)} wide>
              {relief.length > 0 && (
                <table className="rows">
                  <thead><tr><th style={{ width: 140 }}>Section</th><th>Description</th><th className="num" style={{ width: 150 }}>Amount</th><th style={{ width: 30 }}></th></tr></thead>
                  <tbody>
                    {relief.map((r, i) => (
                      <tr key={i}>
                        <td><select value={r.section} onChange={(e) => setRelief(relief.map((z, j) => (j === i ? { ...z, section: e.target.value as ReliefSection } : z)))}>
                          {RELIEF_SECTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
                        </select></td>
                        <td><input placeholder={hint(r.section)} value={r.description} onChange={(e) => setRelief(relief.map((z, j) => (j === i ? { ...z, description: e.target.value } : z)))} /></td>
                        <td><Money value={r.amount} onChange={(v) => setRelief(relief.map((z, j) => (j === i ? { ...z, amount: v } : z)))} /></td>
                        <td><button className="link" title="Remove" onClick={() => setRelief(relief.filter((_, j) => j !== i))}>×</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <button className="secondary add" onClick={() => setRelief([...relief, { section: "80G", description: "", amount: 0 }])}>+ Add deduction</button>
              <p className="note">For 80CCC pension fund, 80DDB treatment, 80E education loan, 80G donations, 80GGC, 80TTA / 80TTB interest. Housing loan 80EE / 80EEA is in part 1.</p>
            </Sec>

            <Sec title="Disability under section 80U" total={x.sec80U}>
              <div className="radio">
                <label><input type="checkbox" checked={d80U.on} onChange={(e) => setX({ disability80U: { ...d80U, on: e.target.checked } })} /> Self (80U)</label>
                <label><input type="radio" disabled={!d80U.on} checked={!d80U.severe} onChange={() => setX({ disability80U: { ...d80U, severe: false } })} /> 40% to 79%</label>
                <label><input type="radio" disabled={!d80U.on} checked={d80U.severe} onChange={() => setX({ disability80U: { ...d80U, severe: true } })} /> 80% and above</label>
              </div>
            </Sec>
            <Sec title="Disability under section 80DD" total={x.sec80DD}>
              <div className="radio">
                <label><input type="checkbox" checked={d80DD.on} onChange={(e) => setX({ disability80DD: { ...d80DD, on: e.target.checked } })} /> Dependant (80DD)</label>
                <label><input type="radio" disabled={!d80DD.on} checked={!d80DD.severe} onChange={() => setX({ disability80DD: { ...d80DD, severe: false } })} /> 40% to 79%</label>
                <label><input type="radio" disabled={!d80DD.on} checked={d80DD.severe} onChange={() => setX({ disability80DD: { ...d80DD, severe: true } })} /> 80% and above</label>
              </div>
            </Sec>
          </div>
        )}

        {tab === 3 && (
          <div className="cards2">
            <Sec title="Deduction under section 10" total={s10.ltc + s10.gratuity + s10.commutedPension + s10.leaveEncashment + s10.other}>
              <div className="fields">
                {M("Travel concession or assistance (LTC)", s10.ltc, (v) => setX({ section10: { ...s10, ltc: v } }))}
                {M("Death-cum-retirement gratuity", s10.gratuity, (v) => setX({ section10: { ...s10, gratuity: v } }))}
                {M("Commuted value of pension", s10.commutedPension, (v) => setX({ section10: { ...s10, commutedPension: v } }))}
                {M("Leave salary encashment", s10.leaveEncashment, (v) => setX({ section10: { ...s10, leaveEncashment: v } }))}
                {M("Other exemptions u/s 10", s10.other, (v) => setX({ section10: { ...s10, other: v } }))}
              </div>
              <label style={{ fontSize: 12.5 }}>LTC particulars (for Form 12BB / 124)<input value={x.ltcDetails} onChange={(e) => setX({ ltcDetails: e.target.value })} /></label>
            </Sec>
            <Sec title="Relief for arrears u/s 89(1)">
              <p className="note" style={{ marginTop: 4 }}>Arrears of earlier years are spread in the Form 10E tab. The relief then comes into the statement by itself.</p>
            </Sec>
          </div>
        )}

        {result && result.length > 0 && (
          <div className="sumbar">
            {result.map((r) => (
              <div key={r.regime} style={r.regime === emp.regime ? { borderColor: "var(--brand)", background: "#f0fdf4" } : undefined}>
                <span>{r.regime === "new" ? "New" : "Old"} regime{r.regime === emp.regime ? " (chosen)" : ""}: taxable income {amt(r.statement.totalIncome)}</span>
                <b>Tax {amt(r.statement.taxPayable)}</b>
                <span>Deductions {amt(r.statement.deductions.total)} · balance to deduct {amt(r.statement.balance)}</span>
              </div>
            ))}
          </div>
        )}
        <div className="emp-nav">{nav}</div>
      </div>
    </div>
  );
}

function hint(s: ReliefSection) {
  return ({ "80CCC": "Pension fund / policy no.", "80DDB": "Treatment, patient", "80E": "Education loan, bank", "80EE": "Housing loan interest, bank", "80EEA": "Housing loan interest, bank",
    "80G": "Donation to (name of fund)", "80GGC": "Political party", "80TTA": "Savings bank interest", "80TTB": "Deposit interest (senior citizen)" } as Record<string, string>)[s] ?? "";
}
