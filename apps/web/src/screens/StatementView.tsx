import type { StatementResult } from "@tax-consultant/engine";
import { amt, yearLabel } from "../format";
import type { Employee, Office } from "../model";
import { heading as h } from "../settings";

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
    [h("st.gross"), s.totalSalary],
    [h("st.hra"), s.hraExemption, { indent: true }],
    [h("st.sec10"), s.section10Total, { indent: true }],
    [h("st.std"), s.standardDeduction, { indent: true }],
    [h("st.pt"), s.professionTax, { indent: true }],
    [h("st.salaries"), s.netSalary, { bold: true }],
    [h("st.house"), s.housePropertyIncome],
    [h("st.other"), s.otherIncome],
    [h("st.gti"), s.grossTotalIncome, { bold: true }],
    [h("st.via"), null],
  ];
  for (const [k, label] of DED_LABELS) {
    if (s.deductions[k]) lines.push([label, s.deductions[k], { indent: true }]);
  }
  lines.push(
    [h("st.dedTotal"), s.deductions.total],
    [h("st.ti"), s.totalIncome, { bold: true }],
    [h("st.tax"), s.tax.slabTax],
    [h("st.87a"), s.tax.rebate87A, { indent: true }],
  );
  if (s.tax.manualRebate) lines.push(["Less: rebate u/s 88 / 88B / 88C", s.tax.manualRebate, { indent: true }]);
  lines.push(
    [h("st.surcharge"), s.tax.surcharge, { indent: true }],
    [h("st.cess"), s.tax.cess, { indent: true }],
    [h("st.totalTax"), s.tax.totalTax, { bold: true }],
    [h("st.relief"), s.relief89, { indent: true }],
    [h("st.payable"), s.taxPayable, { bold: true }],
    [h("st.paid"), s.taxPaid],
    [s.balance >= 0 ? h("st.balance") : h("st.excess"), Math.abs(s.balance), { bold: true }],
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
