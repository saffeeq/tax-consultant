import type { StatementResult } from "@tax-consultant/engine";
import { amt, yearLabel } from "../format";
import { EARNINGS, LABELS, MONTHS, RECOVERIES, withDefaults, type Employee, type MonthRow, type Office, type SalaryYear } from "../model";
import { rowEarnings } from "../salary";

const DED_LABELS: [keyof StatementResult["deductions"], string][] = [
  ["sec80C", "80C (GPF, LIC, SLI, GIS, PLI, tuition fees, housing loan principal, PPF)"],
  ["sec80CCC", "80CCC (pension fund)"],
  ["sec80CCD1", "80CCD(1) (employee's NPS contribution)"],
  ["sec80CCD1B", "80CCD(1B) (additional NPS)"],
  ["sec80CCD2", "80CCD(2) (employer's NPS contribution)"],
  ["sec80D", "80D (medical insurance)"],
  ["sec80DD", "80DD (disabled dependant)"],
  ["sec80DDB", "80DDB (specified diseases)"],
  ["sec80E", "80E (education loan interest)"],
  ["sec80EEA", "80EEA (housing loan interest, affordable house)"],
  ["sec80G", "80G (donations)"],
  ["sec80GGC", "80GGC (donations to political parties)"],
  ["sec80TTA", "80TTA / 80TTB (savings or deposit interest)"],
  ["sec80U", "80U (person with disability)"],
];

type Line = [label: string, value: number | null, opts?: { bold?: boolean; indent?: boolean }];

export function statementLines(s: StatementResult): Line[] {
  const lines: Line[] = [
    ["1. Gross salary", s.totalSalary],
    ["2. Less: HRA exempt u/s 10(13A)", s.hraExemption, { indent: true }],
    ["3. Less: other exemptions u/s 10", s.section10Total, { indent: true }],
    ["4. Less: standard deduction", s.standardDeduction, { indent: true }],
    ["5. Less: profession tax", s.professionTax, { indent: true }],
    ["6. Income chargeable under the head Salaries", s.netSalary, { bold: true }],
    ["7. Income from house property", s.housePropertyIncome],
    ["8. Income from other sources", s.otherIncome],
    ["9. Gross total income", s.grossTotalIncome, { bold: true }],
    ["10. Deductions under Chapter VI-A", null],
  ];
  for (const [k, label] of DED_LABELS) {
    if (s.deductions[k]) lines.push([label, s.deductions[k], { indent: true }]);
  }
  lines.push(
    ["Total deductions", s.deductions.total],
    ["11. Total income", s.totalIncome, { bold: true }],
    ["12. Tax on total income", s.tax.slabTax],
    ["13. Less: rebate u/s 87A", s.tax.rebate87A, { indent: true }],
  );
  if (s.tax.manualRebate) lines.push(["Less: rebate u/s 88 / 88B / 88C", s.tax.manualRebate, { indent: true }]);
  lines.push(
    ["14. Add: surcharge", s.tax.surcharge, { indent: true }],
    ["15. Add: health and education cess", s.tax.cess, { indent: true }],
    ["16. Total tax", s.tax.totalTax, { bold: true }],
    ["17. Less: relief u/s 89(1)", s.relief89, { indent: true }],
    ["18. Tax payable", s.taxPayable, { bold: true }],
    ["19. Tax deducted from salary", s.taxPaid],
    [s.balance >= 0 ? "20. Balance tax to be deducted" : "20. Excess tax deducted", Math.abs(s.balance), { bold: true }],
  );
  return lines;
}

export function StatementTable({ s }: { s: StatementResult }) {
  return (
    <table className="stmt">
      <tbody>
        {statementLines(s).map(([label, value, o], i) => (
          <tr key={i} className={o?.bold ? "b" : undefined}>
            <td style={o?.indent ? { paddingLeft: 22 } : undefined}>{label}</td>
            <td className="num">{value === null ? "" : amt(value)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The printed statement, with office and employee details and signatures. */
export function StatementPrint({ office, emp, s, regime, year }: { office: Office; emp: Employee; s: StatementResult; regime: "old" | "new"; year?: SalaryYear }) {
  return (
    <>
    <div className="print-page stp">
      <h2 className="c">STATEMENT OF INCOME TAX</h2>
      <p className="c">{yearLabel(office.fy)} &middot; {regime === "new" ? `New tax regime (section ${office.fy >= "2026-27" ? "202" : "115BAC"})` : "Old tax regime"}</p>
      <table className="info">
        <tbody>
          <tr><td>Name</td><td>{emp.name}</td><td>PAN</td><td>{emp.pan}</td></tr>
          <tr><td>Designation</td><td>{emp.designation}</td><td>PEN</td><td>{emp.pen}</td></tr>
          <tr><td>Office</td><td colSpan={3}>{office.name}{office.place ? `, ${office.place}` : ""}</td></tr>
        </tbody>
      </table>
      <StatementTable s={s} />
      <div className="sign">
        <div>Place:<br />Date:</div>
        <div className="r">Signature of the employee<br />{emp.name}</div>
      </div>
    </div>
    {year && <SalaryDrawnPrint office={office} emp={emp} year={year} />}
    </>
  );
}

const DED = RECOVERIES.filter((k) => k !== "tds");
const dedTotal = (r: MonthRow) => DED.reduce((t, k) => t + (r[k] || 0), 0);
const cell = (n: number) => (n ? amt(n) : "");

/** Page 2 of the statement: particulars of salary drawn, month by month, as in the Excel tool. */
export function SalaryDrawnPrint({ office, emp, year: y0 }: { office: Office; emp: Employee; year: SalaryYear }) {
  const y = withDefaults(y0);
  const start = Number(office.fy.slice(0, 4));
  const mon = (i: number) => `${MONTHS[i]}-${String(i < 10 ? start : start + 1).slice(2)}`;
  const rows = [...y.months, y.arrears];
  const sum = (k: keyof MonthRow) => rows.reduce((t, r) => t + (Number(r[k]) || 0), 0);
  const lump = [
    ["Deferred salary", y.deferred],
    ["Bonus / Festival allowance", y.festivalAllowance],
    ["Earned leave surrender", y.leaveSurrender],
    ["Refund of excess drawn, if any", -y.refundOfExcess],
  ] as const;
  const earnTotal = rows.reduce((t, r) => t + rowEarnings(r), 0) + lump.reduce((t, [, v]) => t + v, 0);
  const span = EARNINGS.length + 1;
  return (
    <div className="print-page stp sd">
      <table className="sd-head">
        <tbody>
          <tr><td>Name: <b>{emp.name}</b></td><td>Designation: <b>{emp.designation}</b></td><td>PAN: <b>{emp.pan}</b></td><td>FY {office.fy}</td></tr>
        </tbody>
      </table>
      <table className="sd-tab">
        <colgroup>
          <col style={{ width: "6%" }} />
          {EARNINGS.map((k) => <col key={k} style={{ width: { basic: "7.2%", da: "7.2%", hra: "6%", cca: "4.5%", ca: "4.2%", other: "4.5%" }[k] }} />)}
          <col style={{ width: "8%" }} />
          {DED.map((k) => <col key={k} style={{ width: "5.8%" }} />)}
          <col style={{ width: "6%" }} />
        </colgroup>
        <thead>
          <tr><th colSpan={1 + span + DED.length + 1} className="sd-title">PARTICULARS OF SALARY DRAWN</th></tr>
          <tr><th rowSpan={2}>Month</th><th colSpan={span}>Earnings</th><th colSpan={DED.length + 1}>Deductions</th></tr>
          <tr>
            {EARNINGS.map((k) => <th key={k}>{LABELS[k]}</th>)}<th>Total</th>
            {DED.map((k) => <th key={k}>{LABELS[k]}</th>)}<th>Total</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td className="m">{i < 12 ? mon(i) : "Arrear"}</td>
              {EARNINGS.map((k) => <td key={k}>{cell(r[k])}</td>)}<td className="t">{cell(rowEarnings(r))}</td>
              {DED.map((k) => <td key={k}>{cell(r[k])}</td>)}<td className="t">{cell(dedTotal(r))}</td>
            </tr>
          ))}
          {lump.map(([label, v]) => (
            <tr key={label}>
              <td colSpan={span} className="l">{label}</td><td className="t">{cell(v)}</td>
              <td colSpan={DED.length + 1}></td>
            </tr>
          ))}
          <tr className="tot">
            <td className="m">Total</td>
            {EARNINGS.map((k) => <td key={k}>{cell(sum(k))}</td>)}<td>{cell(earnTotal)}</td>
            {DED.map((k) => <td key={k}>{cell(sum(k))}</td>)}<td>{cell(rows.reduce((t, r) => t + dedTotal(r), 0))}</td>
          </tr>
        </tbody>
      </table>
      <table className="sd-tds">
        <colgroup><col style={{ width: "10%" }} />{rows.map((_, i) => <col key={i} />)}<col style={{ width: "8%" }} /></colgroup>
        <tbody>
          <tr><th rowSpan={2}>TDS deducted</th>{MONTHS.map((_, i) => <th key={i}>{mon(i)}</th>)}<th>Arrear</th><th>Total</th></tr>
          <tr>{rows.map((r, i) => <td key={i}>{cell(r.tds)}</td>)}<td className="t">{cell(sum("tds"))}</td></tr>
        </tbody>
      </table>
    </div>
  );
}
