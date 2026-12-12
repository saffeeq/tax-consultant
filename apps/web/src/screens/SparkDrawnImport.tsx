import { amt } from "../format";
import { ask } from "../platform";
import type { Employee, SalaryYear } from "../model";
import { pdfLines } from "../pdfText";
import { parseSalaryDrawn, type DrawnRow, type SalaryDrawn } from "../spark";
import { applyDrawn, drawnMatches, monthName } from "../sparkImport";

export async function readSalaryDrawn(f: File): Promise<SalaryDrawn> {
  return parseSalaryDrawn(await pdfLines(await f.arrayBuffer()));
}

const ded = (r: DrawnRow) => r.pf + r.sli + r.gis + r.lic + r.gpai + r.pli + r.nps + r.ptax + r.hba + r.medisep + r.tax;

/** Preview of a SPARK salary drawn statement before it fills the employee's year; warns when PEN, name or year differ. */
export function SparkDrawnImport(props: {
  emp: Employee; fy: string; year: SalaryYear; drawn: SalaryDrawn; daRates: number[] | null; daScaleName: string;
  onApply: (y: SalaryYear, pen?: string) => void; onClose: () => void;
}) {
  const { emp, drawn: raw } = props;
  // DA as it will be filled: from the DA scale of the year, month by month.
  const daOf = (r: DrawnRow) => (props.daRates ? Math.round(r.basic * (props.daRates[r.month] ?? 0)) : r.da);
  const d: SalaryDrawn = { ...raw, months: raw.months.map((r) => { const da = daOf(r); return { ...r, da, gross: r.gross - r.da + da, sparkDa: r.da } as DrawnRow; }) };
  const match = drawnMatches(emp, d);
  const wrongYear = d.fy !== props.fy;
  const empPen = emp.pen.trim().toUpperCase();
  const statementPen = (d.pen || "").trim().toUpperCase();
  const penDiffers = !!empPen && !!statementPen && empPen !== statementPen;
  const importIt = async () => {
    const y = applyDrawn(props.year, raw, props.daRates);
    // No PEN yet: take the statement's. A different PEN: ask before changing it.
    if (!statementPen) return props.onApply(y);
    if (!empPen) return props.onApply(y, statementPen);
    if (penDiffers && (await ask(`The SPARK statement has PEN ${statementPen}, but ${emp.name} has PEN ${empPen}.\n\nChange the PEN of ${emp.name} to ${statementPen}?\n\nOK: change it and import.  Cancel: import and keep PEN ${empPen}.`))) return props.onApply(y, statementPen);
    props.onApply(y);
  };
  const hasSalary = props.year.months.some((m) => m.basic > 0);
  const sum = (rows: DrawnRow[], k: keyof DrawnRow) => rows.reduce((t, r) => t + (r[k] as number), 0);
  return (
    <div className="modal-back">
      <div className="modal spark">
        <div className="oi-head">
          <div>
            <h1>Import SPARK salary drawn statement</h1>
            <span className="muted">{d.name} · PEN {d.pen || "–"} · {d.designation} · FY {d.fy}</span>
          </div>
          <span style={{ flex: 1 }} />
          <button className="secondary" onClick={props.onClose}>Cancel</button>
        </div>

        {wrongYear ? (
          <p className="msg err">This statement is for FY {d.fy}, but FY {props.fy} is open. Open FY {d.fy} with the year menu at the top, then import it again.</p>
        ) : match.ok ? (
          <div className="saved-note">✓ {match.how === "pen" ? `PEN ${d.pen} matches ${emp.name}.` : `The name matches ${emp.name}.${d.pen ? ` PEN ${d.pen} will be saved to ${emp.name}.` : ""}`}</div>
        ) : (
          <div className="banner" style={{ borderColor: "#f59e0b" }}>
            <b>⚠ Does not match the employee you chose.</b> {match.problem} Import it into <b>{emp.name}</b> only if you are sure it is the right person.
            {penDiffers && <> You will be asked whether to change the PEN of {emp.name} to {d.pen}.</>}
          </div>
        )}

        <table className="spark-emp">
          <thead>
            <tr>
              <th>Month</th><th className="num">Basic</th><th className="num">DA</th><th className="num">HRA</th><th className="num">CCA</th><th className="num">Other</th>
              <th className="num">Gross</th><th className="num">PF</th><th className="num">SLI</th><th className="num">GIS</th><th className="num">LIC</th>
              <th className="num">NPS</th><th className="num">Medisep</th><th className="num">Income tax</th><th className="num">All deductions</th>
            </tr>
          </thead>
          <tbody>
            {d.months.map((r) => (
              <tr key={r.month}>
                <td>{monthName(r.month, d.fy)}</td><td className="num">{amt(r.basic)}</td><td className="num">{amt(r.da)}<span className="muted" style={{ fontSize: 11 }}> {r.basic ? `${Math.round((r.da / r.basic) * 100)}%` : ""}</span>
                  {(r as DrawnRow & { sparkDa: number }).sparkDa !== r.da && <div className="spark-was" title="DA in the SPARK statement">SPARK {amt((r as DrawnRow & { sparkDa: number }).sparkDa)}</div>}</td>
                <td className="num">{amt(r.hra)}</td><td className="num">{amt(r.cca)}</td><td className="num">{amt(r.dpay + r.allowance)}</td><td className="num"><b>{amt(r.gross)}</b></td>
                <td className="num">{amt(r.pf)}</td><td className="num">{amt(r.sli)}</td><td className="num">{amt(r.gis)}</td><td className="num">{amt(r.lic)}</td>
                <td className="num">{amt(r.nps)}</td><td className="num">{amt(r.medisep)}</td><td className="num">{amt(r.tax)}</td><td className="num">{amt(ded(r))}</td>
              </tr>
            ))}
            <tr className="total">
              <td><b>Total</b></td>
              {(["basic", "da", "hra", "cca"] as const).map((k) => <td key={k} className="num"><b>{amt(sum(d.months, k))}</b></td>)}
              <td className="num"><b>{amt(sum(d.months, "dpay") + sum(d.months, "allowance"))}</b></td>
              <td className="num"><b>{amt(sum(d.months, "gross"))}</b></td>
              {(["pf", "sli", "gis", "lic", "nps", "medisep", "tax"] as const).map((k) => <td key={k} className="num"><b>{amt(sum(d.months, k))}</b></td>)}
              <td className="num"><b>{amt(d.months.reduce((t, r) => t + ded(r), 0))}</b></td>
            </tr>
          </tbody>
        </table>

        <div className="spark-sum">
          <div><span>Leave surrender</span><b>{amt(sum(d.surrender, "gross"))}</b>{d.surrender.map((s) => <em key={s.month}>{monthName(s.month, d.fy)}</em>)}</div>
          <div><span>Arrears not merged with salary</span><b>{amt(sum(d.arrears, "gross"))}</b><em>added as an arrear line</em></div>
          <div><span>Excess pay drawn</span><b>{amt(sum(d.excess, "gross"))}</b>{d.excess.length > 0 && <em>added as an arrear line</em>}</div>
          <div><span>PLI, profession tax</span><b>{amt(sum(d.months, "pli"))}, {amt(sum(d.months, "ptax"))}</b><em>go to Other income &amp; deductions</em></div>
        </div>
        <p className="muted">
          The months above replace what is entered for those months{hasSalary ? " (this employee already has salary for this year)" : ""}. HRA comes in as drawn. <b>DA is worked out from {props.daScaleName}</b> for each month, not taken from SPARK (SPARK shows the old rate for months not yet processed); where they differ, SPARK's figure is shown in small type.
          H.B.A. goes under "Others" recoveries.
        </p>
        <div className="row">
          <button disabled={wrongYear} className={match.ok ? "" : "danger"} onClick={importIt}>
            {match.ok ? `Fill salary of ${emp.name}` : `Import into ${emp.name} anyway`}
          </button>
          <button className="secondary" onClick={props.onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
