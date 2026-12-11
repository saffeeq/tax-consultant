import { amt, yearLabel } from "../format";
import { receiptsFor, type Office } from "../model";
import { period, type EmployeeReport } from "../reports";
import { rupeesInWords } from "../words";

const isNewAct = (fy: string) => fy >= "2026-27";
const ayOf = (fy: string) => {
  const s = Number(fy.slice(0, 4)) + 1;
  return `${s}-${String(s + 1).slice(2)}`;
};

function Sign({ office }: { office: Office }) {
  return (
    <div className="sign">
      <div>Place: {office.place}<br />Date:</div>
      <div className="r">
        (Signature of the person responsible for deduction of tax)<br />
        Full name: {office.officerName}<br />Designation: {office.officerDesignation}
      </div>
    </div>
  );
}

/** Form 16 (to FY 2025-26) or Form 130 (from FY 2026-27): Part A summary and Part B / Annexure I. */
export function Form16Print({ office, r }: { office: Office; r: EmployeeReport }) {
  const { emp, s } = r;
  const fy = office.fy;
  const neu = isNewAct(fy);
  const [from, to] = period(fy, emp);
  const d = s.deductions;
  const totalPaid = r.quarters.reduce((a, q) => a + q.paid, 0);
  const totalTds = r.quarters.reduce((a, q) => a + q.tds, 0);
  const vi = (label: string, gross: number, deductible: number) => (
    <tr><td>{label}</td><td className="num">{amt(gross)}</td><td className="num">{amt(deductible)}</td></tr>
  );
  const x = r.year.extras.section10;
  return (
    <>
      <div className="print-page">
        <h2 className="c">FORM NO. {neu ? "130" : "16"}</h2>
        <p className="c">{neu ? "[See rule 215]" : "[See rule 31(1)(a)]"}</p>
        <p className="c"><b>PART A</b></p>
        <p className="c">
          {neu
            ? "Certificate under section 395 of the Income-tax Act, 2025 for tax deducted at source on salary under section 392"
            : "Certificate under section 203 of the Income-tax Act, 1961 for tax deducted at source on salary"}
        </p>
        <table className="info">
          <tbody>
            <tr><th>Name and address of the employer</th><th>Name and designation of the employee</th></tr>
            <tr>
              <td>{office.name}{office.address ? `, ${office.address}` : ""}{office.place ? `, ${office.place}` : ""}{office.pin ? ` - ${office.pin}` : ""}</td>
              <td>{emp.name}, {emp.designation}</td>
            </tr>
          </tbody>
        </table>
        <table className="info">
          <tbody>
            <tr><th>PAN of the deductor</th><th>TAN of the deductor</th><th>PAN of the employee</th><th>Employee reference no. (PEN)</th></tr>
            <tr><td>{office.officerPan}</td><td>{office.tan}</td><td>{emp.pan}</td><td>{emp.pen}</td></tr>
            <tr><th colSpan={2}>{neu ? "Tax year" : "Assessment year"}</th><th colSpan={2}>Period with the employer</th></tr>
            <tr><td colSpan={2}>{neu ? fy : ayOf(fy)}</td><td colSpan={2}>From {from} to {to}</td></tr>
          </tbody>
        </table>
        <p><b>Summary of amount paid/credited and tax deducted at source thereon</b></p>
        <table>
          <thead><tr><th>Quarter</th><th>Receipt number of the quarterly statement</th><th className="num">Amount paid/credited</th><th className="num">Tax deducted</th><th className="num">Tax deposited/remitted</th></tr></thead>
          <tbody>
            {r.quarters.map((q, i) => (
              <tr key={i}><td>Q{i + 1}</td><td>{receiptsFor(office)[i] ?? ""}</td><td className="num">{amt(q.paid)}</td><td className="num">{amt(q.tds)}</td><td className="num">{amt(q.tds)}</td></tr>
            ))}
            <tr className="b"><td>Total</td><td></td><td className="num">{amt(totalPaid)}</td><td className="num">{amt(totalTds)}</td><td className="num">{amt(totalTds)}</td></tr>
          </tbody>
        </table>
        <h2>Verification</h2>
        <p>
          I, {office.officerName || "______________"}, working in the capacity of {office.officerDesignation || "______________"} do hereby certify that a sum of
          Rs. {amt(totalTds)} [Rupees {rupeesInWords(totalTds)} only] has been deducted and deposited to the credit of the Central Government.
          I further certify that the information given above is true, complete and correct and is based on the books of account, documents,
          TDS statements, TDS deposited and other available records.
        </p>
        <Sign office={office} />
      </div>
      <div className="print-page">
        <h2 className="c">{neu ? "FORM NO. 130 - ANNEXURE I" : "PART B (Annexure)"}</h2>
        <p className="c">Details of salary paid and any other income and tax deducted &middot; {yearLabel(fy)}</p>
        <p className="c">{emp.name}, PAN {emp.pan} &middot; {emp.regime === "new" ? "New tax regime" : "Opted out of the new tax regime (old regime)"}</p>
        <table className="stmt">
          <tbody>
            <tr className="b"><td colSpan={3}>1. Gross salary</td></tr>
            <tr><td>(a) Salary as per section 17(1)</td><td></td><td className="num">{amt(s.totalSalary)}</td></tr>
            <tr><td>(b) Value of perquisites u/s 17(2)</td><td></td><td className="num">0</td></tr>
            <tr><td>(c) Profits in lieu of salary u/s 17(3)</td><td></td><td className="num">0</td></tr>
            <tr className="b"><td>(d) Total</td><td></td><td className="num">{amt(s.totalSalary)}</td></tr>
            <tr className="b"><td colSpan={3}>2. Less: allowances to the extent exempt u/s 10</td></tr>
            <tr><td>(a) Travel concession u/s 10(5)</td><td></td><td className="num">{amt(x.ltc)}</td></tr>
            <tr><td>(b) Gratuity u/s 10(10)</td><td></td><td className="num">{amt(x.gratuity)}</td></tr>
            <tr><td>(c) Commuted pension u/s 10(10A)</td><td></td><td className="num">{amt(x.commutedPension)}</td></tr>
            <tr><td>(d) Leave salary encashment u/s 10(10AA)</td><td></td><td className="num">{amt(x.leaveEncashment)}</td></tr>
            <tr><td>(e) House rent allowance u/s 10(13A)</td><td></td><td className="num">{amt(s.hraExemption)}</td></tr>
            <tr><td>(f) Other exemptions u/s 10</td><td></td><td className="num">{amt(x.other)}</td></tr>
            <tr className="b"><td>(h) Total exemption u/s 10</td><td></td><td className="num">{amt(s.hraExemption + s.section10Total)}</td></tr>
            <tr className="b"><td>3. Total salary received from current employer [1(d) - 2(h)]</td><td></td><td className="num">{amt(s.totalSalary - s.hraExemption - s.section10Total)}</td></tr>
            <tr className="b"><td colSpan={3}>4. Less: deductions u/s 16</td></tr>
            <tr><td>(a) Standard deduction u/s 16(ia)</td><td></td><td className="num">{amt(s.standardDeduction)}</td></tr>
            <tr><td>(c) Tax on employment u/s 16(iii)</td><td></td><td className="num">{amt(s.professionTax)}</td></tr>
            <tr className="b"><td>5. Total deductions u/s 16</td><td></td><td className="num">{amt(s.standardDeduction + s.professionTax)}</td></tr>
            <tr className="b"><td>6. Income chargeable under the head "Salaries" [3 - 5]</td><td></td><td className="num">{amt(s.netSalary)}</td></tr>
            <tr className="b"><td colSpan={3}>7. Add: other income reported by the employee</td></tr>
            <tr><td>(a) Income (or admissible loss) from house property</td><td></td><td className="num">{amt(s.housePropertyIncome)}</td></tr>
            <tr><td>(b) Income under the head Other Sources</td><td></td><td className="num">{amt(s.otherIncome)}</td></tr>
            <tr className="b"><td>8. Total other income [7(a) + 7(b)]</td><td></td><td className="num">{amt(s.housePropertyIncome + s.otherIncome)}</td></tr>
            <tr className="b"><td>9. Gross total income [6 + 8]</td><td></td><td className="num">{amt(s.grossTotalIncome)}</td></tr>
            <tr className="b"><td>10. Deductions under Chapter VI-A</td><td className="num">Gross</td><td className="num">Deductible</td></tr>
            {vi("(a) Life insurance, provident fund etc. u/s 80C", d.sec80C, d.sec80C)}
            {vi("(b) Pension funds u/s 80CCC", d.sec80CCC, d.sec80CCC)}
            {vi("(c) Employee's contribution to pension scheme u/s 80CCD(1)", d.sec80CCD1, d.sec80CCD1)}
            {vi("(d) Total u/s 80C, 80CCC and 80CCD(1)", d.sec80C + d.sec80CCC + d.sec80CCD1, d.sec80C + d.sec80CCC + d.sec80CCD1)}
            {vi("(e) Notified pension scheme u/s 80CCD(1B)", d.sec80CCD1B, d.sec80CCD1B)}
            {vi("(f) Employer's contribution to pension scheme u/s 80CCD(2)", d.sec80CCD2, d.sec80CCD2)}
            {vi("(g) Health insurance u/s 80D", d.sec80D, d.sec80D)}
            {vi("(h) Interest on higher education loan u/s 80E", d.sec80E, d.sec80E)}
            {vi("(i) Donations u/s 80G", d.sec80G, d.sec80G)}
            {vi("(j) Interest on deposits u/s 80TTA / 80TTB", d.sec80TTA, d.sec80TTA)}
            {vi("(k) Other Chapter VI-A (80DD, 80DDB, 80EEA, 80GGC, 80U)", d.sec80DD + d.sec80DDB + d.sec80EEA + d.sec80GGC + d.sec80U, d.sec80DD + d.sec80DDB + d.sec80EEA + d.sec80GGC + d.sec80U)}
            <tr className="b"><td>11. Aggregate of deductible amount under Chapter VI-A</td><td></td><td className="num">{amt(d.total)}</td></tr>
            <tr className="b"><td>12. Total taxable income [9 - 11]</td><td></td><td className="num">{amt(s.totalIncome)}</td></tr>
            <tr><td>13. Tax on total income</td><td></td><td className="num">{amt(s.tax.slabTax)}</td></tr>
            <tr><td>14. Rebate u/s 87A, if applicable</td><td></td><td className="num">{amt(s.tax.rebate87A)}</td></tr>
            <tr><td>15. Surcharge, wherever applicable</td><td></td><td className="num">{amt(s.tax.surcharge)}</td></tr>
            <tr><td>16. Health and education cess</td><td></td><td className="num">{amt(s.tax.cess)}</td></tr>
            <tr className="b"><td>17. Tax payable [13 + 15 + 16 - 14]</td><td></td><td className="num">{amt(s.tax.totalTax)}</td></tr>
            <tr><td>18. Less: relief u/s 89 (attach details)</td><td></td><td className="num">{amt(s.relief89)}</td></tr>
            <tr className="b"><td>19. Net tax payable [17 - 18]</td><td></td><td className="num">{amt(s.taxPayable)}</td></tr>
          </tbody>
        </table>
        <h2>Verification</h2>
        <p>
          I, {office.officerName || "______________"}, working in the capacity of {office.officerDesignation || "______________"} do hereby certify that the
          information given above is true, complete and correct and is based on the books of account, documents, TDS statements, and other available records.
        </p>
        <Sign office={office} />
      </div>
    </>
  );
}

/** Form 12BB (to FY 2025-26) or Form 124 (from FY 2026-27): the employee's claims with evidence. */
export function Form12BBPrint({ office, r }: { office: Office; r: EmployeeReport }) {
  const { emp, s, year } = r;
  const neu = isNewAct(office.fy);
  const x = year.extras;
  const rec = (year.months.concat(year.arrears)).reduce(
    (a, m) => ({ gpf: a.gpf + m.gpf, lic: a.lic + m.lic, sli: a.sli + m.sli, gis: a.gis + m.gis, gpais: a.gpais + m.gpais, nps: a.nps + m.nps, medisep: a.medisep + m.medisep }),
    { gpf: 0, lic: 0, sli: 0, gis: 0, gpais: 0, nps: 0, medisep: 0 },
  );
  const more = x.more80C;
  const row = (sl: string, label: string, amount: number | string, ev = "") => (
    <tr><td>{sl}</td><td>{label}</td><td className="num">{typeof amount === "number" ? (amount ? amt(amount) : "") : amount}</td><td>{ev}</td></tr>
  );
  return (
    <div className="print-page">
      <h2 className="c">FORM NO. {neu ? "124" : "12BB"}</h2>
      {!neu && <p className="c">(See rule 26C)</p>}
      <p className="c">Statement showing particulars of claims by an employee for deduction of tax under section {neu ? "392" : "192"}</p>
      <table className="info">
        <tbody>
          <tr><td>Name and address of the employee</td><td>{emp.name}, {emp.designation}, {office.name}{office.place ? `, ${office.place}` : ""}</td></tr>
          <tr><td>Permanent Account Number of the employee</td><td>{emp.pan}</td></tr>
          <tr><td>{neu ? "Tax year" : "Financial year"}</td><td>{office.fy}</td></tr>
        </tbody>
      </table>
      <p><b>Details of claims and evidence thereof</b></p>
      <table>
        <thead><tr><th>Sl.</th><th>Nature of claim</th><th className="num">Amount (Rs.)</th><th>Evidence / particulars</th></tr></thead>
        <tbody>
          {row("1.", "House rent allowance", "")}
          {row("", "(i) Rent paid to the landlord", emp.residence === "rented" ? year.rentPaid : 0)}
          {row("", "(ii) Name of the landlord", x.landlordName)}
          {row("", "(iii) Address of the landlord", x.landlordAddress)}
          {row("", "(iv) PAN of the landlord", x.landlordPan, "Required if rent paid exceeds Rs. 1 lakh in the year")}
          {row("2.", "Leave travel concession or assistance", x.section10.ltc, x.ltcDetails)}
          {row("3.", "Deduction of interest on borrowing", "")}
          {row("", "(i) Interest payable/paid to the lender", x.house.selfOccupiedInterest + x.house.letOutInterest)}
          {row("", "(ii) Name of the lender", x.lenderName)}
          {row("", "(iii) Address of the lender", x.lenderAddress)}
          {row("", "(iv) PAN of the lender", x.lenderPan)}
          {row("4.", "Deduction under Chapter VI-A", "")}
          {row("", "(A) Section 80C, 80CCC and 80CCD", "")}
          {row("", "    GPF deducted from salary", rec.gpf)}
          {row("", "    LIC deducted from salary", rec.lic)}
          {row("", "    SLI", rec.sli)}
          {row("", "    GIS", rec.gis)}
          {row("", "    GPAIS", rec.gpais)}
          {row("", "    PLI", more.pli)}
          {row("", "    Tuition fees", more.tuition)}
          {row("", "    Housing loan principal", more.housingPrincipal)}
          {row("", "    PPF", more.ppf)}
          {row("", "    Others", more.other)}
          {row("", "    Section 80CCC", x.sec80CCC)}
          {row("", "    Section 80CCD(1) (NPS deducted from salary)", rec.nps)}
          {row("", "    Section 80CCD(1B)", x.sec80CCD1B)}
          {row("", "(B) Other sections", "")}
          {row("", "    80D - Medisep premium (deducted from salary)", rec.medisep)}
          {row("", "    80D - Mediclaim / other health insurance", x.sec80D)}
          {row("", "    80DD", x.sec80DD)}
          {row("", "    80DDB", x.sec80DDB)}
          {row("", "    80E", x.sec80E)}
          {row("", "    80EEA", x.sec80EEA)}
          {row("", "    80G", x.sec80G)}
          {row("", "    80GGC", x.sec80GGC)}
          {row("", "    80TTA / 80TTB", x.sec80TTA)}
          {row("", "    80U", x.sec80U)}
        </tbody>
      </table>
      <h2>Verification</h2>
      <p>I, {emp.name}{emp.fatherName ? `, son/daughter of ${emp.fatherName},` : ""} do hereby certify that the information given above is complete and correct.</p>
      <div className="sign">
        <div>Place: {office.place}<br />Date:</div>
        <div className="r">(Signature of the employee)<br />Full name: {emp.name}<br />Designation: {emp.designation}</div>
      </div>
      <p className="muted">Regime chosen: {emp.regime === "new" ? "new" : "old"}. Tax payable as computed: Rs. {amt(s.taxPayable)}.</p>
    </div>
  );
}
