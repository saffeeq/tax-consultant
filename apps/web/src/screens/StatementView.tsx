import type { StatementResult } from "@tax-consultant/engine";
import { amt, yearLabel } from "../format";
import type { Employee, Office } from "../model";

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
export function StatementPrint({ office, emp, s, regime }: { office: Office; emp: Employee; s: StatementResult; regime: "old" | "new" }) {
  return (
    <div className="print-page">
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
  );
}
