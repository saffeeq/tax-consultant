import { useEffect, useMemo, useState } from "react";
import { printPage } from "../platform";
import { offices, salaries } from "../db";
import { amt, yearLabel } from "../format";
import { MONTHS, newSalaryYear, receiptsFor, type Employee, type Office } from "../model";
import { annexureII, consolidated, employeeReport, monthName, type EmployeeReport } from "../reports";
import { downloadXlsx } from "../xlsx/write";
import { Message } from "../ui";
import { Form12BBPrint, Form16Print } from "./FormsPrint";
import { StatementPrint } from "./StatementView";
import { reportOn } from "../settings";

type Kind = "consolidated" | "statement" | "annexure" | "form16" | "form12bb";

export function ReportsScreen(props: { office: Office; employees: Employee[]; onOfficeChanged: () => void }) {
  const { office, employees } = props;
  const fy = office.fy;
  const neu = fy >= "2026-27";
  const [kind, setKind] = useState<Kind>(() => (["consolidated", "statement", "annexure", "form12bb", "form16"] as Kind[]).find((k) => reportOn(k)) ?? "statement");
  const [reports, setReports] = useState<EmployeeReport[]>([]);
  const [error, setError] = useState("");
  const [month, setMonth] = useState(() => {
    // Default: the salary month being prepared now (salary of a month is paid at the start of the next).
    const now = new Date();
    const idx = (now.getMonth() + 10) % 12; // Jan -> 10 (January salary), Mar -> 0
    return Math.min(11, Math.max(0, idx));
  });
  const [who, setWho] = useState<string>("all");
  const [receipts, setReceipts] = useState<string[]>(receiptsFor(office));

  useEffect(() => {
    let live = true;
    salaries.forEmployees(employees.map((e) => e.id), fy).then((years) => {
      if (!live) return;
      try {
        setReports(employees.map((e, i) => employeeReport(office, e, years[i] ?? newSalaryYear(e.id, fy))));
        setError("");
      } catch (e) {
        setError((e as Error).message);
      }
    });
    return () => { live = false; };
  }, [employees, office, fy]);

  const cons = useMemo(() => consolidated(reports, month), [reports, month]);
  const ann = useMemo(() => annexureII(office, reports), [office, reports]);
  const picked = who === "all" ? reports : reports.filter((r) => r.emp.id === who);
  const safeName = (office.name || "office").replace(/[^A-Za-z0-9]+/g, "_");

  function downloadConsolidated() {
    const header = ["Sl.No", "Name of employee", "Designation", "PAN", "Tax regime", "Gross total income", "Deductions", "Taxable income",
      "Total tax", "Relief u/s 89(1)", "Tax payable", "Tax already deducted", "Balance tax", `TDS for ${monthName(fy, month)}`];
    const rows = cons.map((c, i) => [i + 1, c.emp.name, c.emp.designation, c.emp.pan, c.emp.regime === "new" ? "New" : "Old",
      c.grossTotalIncome, c.deductions, c.totalIncome, c.totalTax, c.relief, c.taxPayable, c.deducted, c.balance, c.thisMonth]);
    const t = (k: keyof (typeof cons)[number]) => cons.reduce((a, c) => a + (c[k] as number), 0);
    rows.push(["", "Total", "", "", "", t("grossTotalIncome"), t("deductions"), t("totalIncome"), t("totalTax"), t("relief"), t("taxPayable"), t("deducted"), t("balance"), t("thisMonth")]);
    downloadXlsx(`Consolidated_${safeName}_${monthName(fy, month).replace(" ", "_")}.xlsx`, [{
      name: "Consolidated",
      rows: [[office.name], [`Consolidated statement of TDS for ${monthName(fy, month)} (salary month), FY ${fy}`], [], header, ...rows],
      boldRows: 0, widths: [6, 28, 22, 13, 8, 14, 12, 14, 12, 12, 12, 14, 12, 14],
    }]);
  }

  function downloadAnnexure() {
    downloadXlsx(`AnnexureII_${safeName}_${fy}.xlsx`, [{
      name: "Annexure II",
      rows: [ann.header, ...ann.rows],
      boldRows: 1,
      widths: ann.header.map((h, i) => (i === 2 ? 28 : Math.min(18, Math.max(10, Math.ceil(h.length / 2))))),
    }]);
  }

  async function saveReceipts(next: string[]) {
    setReceipts(next);
    await offices.put({ ...office, receiptsByFy: { ...office.receiptsByFy, [fy]: next } });
    props.onOfficeChanged();
  }

  const allTabs: [Kind, string][] = [
    ["consolidated", "Consolidated"],
    ["statement", "Statements"],
    ["annexure", "Annexure II"],
    ["form16", neu ? "Form 130 (Form 16)" : "Form 16"],
    ["form12bb", neu ? "Form 124 (12BB)" : "Form 12BB"],
  ];
  // The admin chooses which reports the apps show (Form 16 / 130 is off unless turned on).
  const tabs = allTabs.filter(([k]) => reportOn(k));

  return (
    <>
      <div className="box no-print">
        <div className="row" style={{ marginTop: 0 }}>
          <h1 style={{ margin: 0 }}>Reports FY {fy}</h1>
          {tabs.map(([k, l]) => <button key={k} className={kind === k ? "" : "secondary"} onClick={() => setKind(k)}>{l}</button>)}
        </div>
        <Message text={error} error />
        {!employees.length && <p className="muted">Add employees first.</p>}

        {kind === "consolidated" && (
          <>
            <div className="row">
              <label style={{ margin: 0 }}>Salary month</label>
              <select style={{ width: 160 }} value={month} onChange={(e) => setMonth(Number(e.target.value))}>
                {MONTHS.map((_, i) => <option key={i} value={i}>{monthName(fy, i)}</option>)}
              </select>
              <button className="secondary" onClick={printPage}>Print</button>
              <button className="secondary" onClick={downloadConsolidated}>Download Excel</button>
            </div>
            <p className="muted">"Tax already deducted" counts TDS entered for months before {monthName(fy, month)}. "TDS for the month" spreads the balance over the remaining {12 - month} month(s), rounded up to the rupee.</p>
            <ConsolidatedTable rows={cons} month={monthName(fy, month)} />
          </>
        )}

        {kind === "annexure" && (
          <>
            <div className="row">
              <button className="secondary" onClick={downloadAnnexure}>Download Excel</button>
            </div>
            <p className="muted">Salary details of each employee for the fourth quarter TDS statement ({neu ? "Form 138" : "Form 24Q"}). The return file itself (RPU format) comes in a later stage.</p>
            <div className="sheet">
              <table>
                <thead><tr>{ann.header.slice(0, 12).map((h) => <th key={h}>{h}</th>)}<th>…</th></tr></thead>
                <tbody>{ann.rows.map((r, i) => <tr key={i}>{r.slice(0, 12).map((v, j) => <td key={j} className={typeof v === "number" ? "num" : undefined}>{typeof v === "number" ? amt(v) : v}</td>)}<td></td></tr>)}</tbody>
              </table>
            </div>
          </>
        )}

        {(kind === "statement" || kind === "form16" || kind === "form12bb") && (
          <>
            <div className="row">
              <select style={{ width: 320 }} value={who} onChange={(e) => setWho(e.target.value)}>
                <option value="all">All employees ({employees.length})</option>
                {employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select>
              <button className="secondary" disabled={!picked.length} onClick={printPage}>{kind === "statement" ? "Print or save as PDF" : "Print"}</button>
            </div>
            {kind === "statement" && (
              <p className="muted">Income tax statements of FY {fy}, one page per employee, in each employee's chosen regime. To keep them as a file, choose "Save as PDF" in the print window. For another year, change the FY on the top bar.</p>
            )}
            {kind === "form16" && (
              <>
                <h2>Receipt numbers of the quarterly TDS statements</h2>
                <div className="grid2">
                  {[0, 1, 2, 3].map((q) => (
                    <label key={q}>Q{q + 1}
                      <input value={receipts[q] ?? ""} onChange={(e) => { const n = [...receipts]; n[q] = e.target.value.toUpperCase(); setReceipts(n); }}
                        onBlur={() => void saveReceipts(receipts)} />
                    </label>
                  ))}
                </div>
                <p className="muted">
                  {neu ? "Form 130" : "Form 16"} Part A is normally downloaded from TRACES. This print gives the same summary from your entries, and Part B {neu ? "(Annexure I)" : ""} with the salary details.
                  Fill the drawing officer's name, designation and PAN in the Office tab.
                </p>
              </>
            )}
            {picked.length > 0 && <p className="muted">{picked.length} form(s) ready to print, one employee per page set. {yearLabel(fy)}.</p>}
          </>
        )}
      </div>

      <div className="print-only">
        {kind === "consolidated" && (
          <div className="print-page landscape">
            <h2 className="c">{office.name}{office.place ? `, ${office.place}` : ""}</h2>
            <p className="c">Consolidated statement of TDS for {monthName(fy, month)} (salary month), FY {fy}</p>
            <ConsolidatedTable rows={cons} month={monthName(fy, month)} />
            <div className="sign"><div>Place: {office.place}<br />Date:</div><div className="r">Drawing and disbursing officer<br />{office.officerName}</div></div>
          </div>
        )}
        {kind === "statement" && picked.map((r) => <StatementPrint key={r.emp.id} office={office} emp={r.emp} s={r.s} regime={r.result.regime} year={r.year} />)}
        {kind === "form16" && picked.map((r) => <Form16Print key={r.emp.id} office={office} r={r} />)}
        {kind === "form12bb" && picked.map((r) => <Form12BBPrint key={r.emp.id} office={office} r={r} />)}
      </div>
    </>
  );
}

function ConsolidatedTable({ rows, month }: { rows: ReturnType<typeof consolidated>; month: string }) {
  const t = (k: "grossTotalIncome" | "deductions" | "totalIncome" | "totalTax" | "relief" | "taxPayable" | "deducted" | "balance" | "thisMonth") =>
    amt(rows.reduce((a, c) => a + c[k], 0));
  return (
    <div className="sheet">
      <table className="cons">
        <thead>
          <tr>
            <th>Sl.</th><th>Name</th><th>Designation</th><th>PAN</th><th>Regime</th><th className="num">Gross total income</th>
            <th className="num">Deductions</th><th className="num">Taxable income</th><th className="num">Total tax</th>
            <th className="num">Relief 89(1)</th><th className="num">Tax payable</th><th className="num">Already deducted</th>
            <th className="num">Balance</th><th className="num">TDS for {month}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c, i) => (
            <tr key={c.emp.id}>
              <td>{i + 1}</td><td>{c.emp.name}</td><td>{c.emp.designation}</td><td>{c.emp.pan}</td><td>{c.emp.regime === "new" ? "New" : "Old"}</td>
              <td className="num">{amt(c.grossTotalIncome)}</td><td className="num">{amt(c.deductions)}</td><td className="num">{amt(c.totalIncome)}</td>
              <td className="num">{amt(c.totalTax)}</td><td className="num">{amt(c.relief)}</td><td className="num">{amt(c.taxPayable)}</td>
              <td className="num">{amt(c.deducted)}</td><td className="num">{amt(c.balance)}</td><td className="num"><b>{amt(c.thisMonth)}</b></td>
            </tr>
          ))}
          <tr className="total">
            <td></td><td><b>Total</b></td><td></td><td></td><td></td>
            <td className="num">{t("grossTotalIncome")}</td><td className="num">{t("deductions")}</td><td className="num">{t("totalIncome")}</td>
            <td className="num">{t("totalTax")}</td><td className="num">{t("relief")}</td><td className="num">{t("taxPayable")}</td>
            <td className="num">{t("deducted")}</td><td className="num">{t("balance")}</td><td className="num"><b>{t("thisMonth")}</b></td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
