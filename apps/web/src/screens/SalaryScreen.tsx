import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { SalaryDrawn } from "../spark";
import { pickPdf } from "./SparkBillImport";
import { readSalaryDrawn, SparkDrawnImport } from "./SparkDrawnImport";
import { daScales, type DaTable } from "../da";
import { employees as empStore } from "../db";
import { useSalaryYear } from "../hooks/useSalaryYear";
import { ask } from "../platform";
import { EARNINGS, emptyRow, LABELS, MONTHS, RECOVERIES, type Employee, type MonthRow, type Office } from "../model";
import {
  annualTotals, applyTyped, arrearItemsOf, clearSalary, copyForward, fillDown, modeOf, recalcRow, recalcYear,
  rowEarnings, rowRecoveries, withArrearItems, type RateContext,
  fillHeadDown, headAmount, setHeadAmount, setHeads, type HeadSide,
} from "../salary";
import { computeBoth } from "../statement";
import { rupees, Money, SaveStatus } from "../ui";
import { otherHeads } from "../settings";
import { EmployeePicker } from "./EmployeePicker";

const COLS = [...EARNINGS, ...RECOVERIES] as const;
type Col = (typeof COLS)[number];
export const HRA_RATES = [0.1, 0.08, 0.06, 0.04];

const inr = (n: number) => (n ? Math.round(n).toLocaleString("en-IN") : "");
const pct = (r: number) => `${Math.round(r * 10000) / 100}%`;

/** Move focus to another cell of the same grid, as in a spreadsheet. */
function focusCell(grid: string, r: number, c: number) {
  const el = document.querySelector<HTMLInputElement>(`input[data-grid="${grid}"][data-r="${r}"][data-c="${c}"]`);
  if (el) {
    el.focus();
    el.select();
  }
  return !!el;
}

function Cell(props: {
  grid: string; r: number; c: number; value: number; editText?: string;
  badge?: { text: string; kind: "auto" | "pct" | "amt" }; onText: (t: string) => void; onFocus?: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const selectNext = useRef(false);
  // Select the whole cell on arrival (after the text to edit is shown), so typing replaces it as in Excel.
  useLayoutEffect(() => {
    if (selectNext.current && input.current) input.current.select();
    selectNext.current = false;
  }, [draft]);
  const shown = draft ?? (props.value ? String(props.value) : "");
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const el = e.currentTarget;
    const atStart = el.selectionStart === 0 && el.selectionEnd === 0;
    const atEnd = el.selectionStart === el.value.length && el.selectionEnd === el.value.length;
    const all = el.selectionStart === 0 && el.selectionEnd === el.value.length;
    let dr = 0, dc = 0;
    if (e.key === "ArrowDown" || (e.key === "Enter" && !e.shiftKey)) dr = 1;
    else if (e.key === "ArrowUp" || (e.key === "Enter" && e.shiftKey)) dr = -1;
    else if (e.key === "ArrowRight" && (atEnd || all)) dc = 1;
    else if (e.key === "ArrowLeft" && (atStart || all)) dc = -1;
    else if (e.key === "Escape") { setDraft(null); el.blur(); return; }
    else return;
    e.preventDefault();
    focusCell(props.grid, props.r + dr, props.c + dc);
  };
  return (
    <div className={`cell${props.badge ? ` has-badge b-${props.badge.kind}` : ""}`}>
      <input
        ref={input}
        className="num"
        inputMode="decimal"
        data-grid={props.grid} data-r={props.r} data-c={props.c}
        value={shown}
        onFocus={(e) => { selectNext.current = true; e.target.select(); setDraft(props.editText ?? (props.value ? String(props.value) : "")); props.onFocus?.(); }}
        onBlur={() => setDraft(null)}
        onChange={(e) => { setDraft(e.target.value); props.onText(e.target.value); }}
        onKeyDown={onKey}
      />
      {props.badge && <span className="badge">{props.badge.text}</span>}
    </div>
  );
}

export function SalaryScreen(props: {
  office: Office; employees: Employee[]; employeeId: string | null; daTables: DaTable[];
  onPick: (id: string) => void; onEmployeeChanged: () => void; onOpenRelief?: () => void;
}) {
  const emp = props.employees.find((e) => e.id === props.employeeId) ?? null;
  const fy = props.office.fy;
  const { year, status, change, save } = useSalaryYear(emp, fy);
  const scales = daScales(props.daTables, props.office.state, fy);
  const fyStart = Number(fy.slice(0, 4));
  const [saved, setSaved] = useState("");
  // A SPARK salary drawn statement read from a PDF, waiting for the user to confirm.
  const [drawn, setDrawn] = useState<SalaryDrawn | null>(null);
  const [drawnErr, setDrawnErr] = useState("");
  const wantFocus = useRef(false);
  useEffect(() => {
    if (year && wantFocus.current) {
      wantFocus.current = false;
      requestAnimationFrame(() => focusCell("m", 0, 0));
    }
  }, [year?.id]);
  const lastFocus = useRef<{ r: number; c: number } | null>(null);
  const monthName = (i: number) => `${MONTHS[i]}-${String(i < 10 ? fyStart : fyStart + 1).slice(2)}`;

  const daScaleIdx = year?.daScale ?? emp?.daScale ?? 0;
  const ctx: RateContext = {
    daRates: daScaleIdx >= 0 ? scales[daScaleIdx]?.rates ?? null : null,
    hraRate: year?.hraRate ?? emp?.hraRate ?? 0,
  };

  const totals = useMemo(() => (year ? annualTotals(year) : null), [year]);
  const results = useMemo(() => {
    if (!year || !emp) return [];
    try {
      return computeBoth(props.office, emp, year);
    } catch {
      return [];
    }
  }, [year, emp, props.office]);

  if (!emp || !year) {
    return (
      <div className="box">
        <div className="row" style={{ marginTop: 0 }}>
          <h1 style={{ margin: 0 }}>Salary FY {fy}</h1>
          <EmployeePicker employees={props.employees} value={emp?.id ?? null} onPick={props.onPick} />
        </div>
        <p className="muted">Choose an employee to enter salary.</p>
      </div>
    );
  }

  // Named heads under Other / Others (chosen from the admin's list) get their own columns.
  const chosenHeads = year.otherHeads ?? { earnings: [], recoveries: [] };
  const adminHeads = otherHeads();
  type GridCol = { id: string; k: Col; head?: string; side?: HeadSide };
  const earnCols: GridCol[] = EARNINGS.flatMap<GridCol>((k) => (k === "other" && chosenHeads.earnings.length
    ? chosenHeads.earnings.map((h) => ({ id: `o:${h}`, k, head: h, side: "earnings" as const }))
    : [{ id: k, k }]));
  const recCols: GridCol[] = RECOVERIES.flatMap<GridCol>((k) => (k === "others" && chosenHeads.recoveries.length
    ? chosenHeads.recoveries.map((h) => ({ id: `r:${h}`, k, head: h, side: "recoveries" as const }))
    : [{ id: k, k }]));
  const gridCols = [...earnCols, ...recCols];
  const cIdx = (c: GridCol) => gridCols.findIndex((x) => x.id === c.id);
  const valueOf = (m: MonthRow, c: GridCol) => (c.head ? headAmount(m, c.side!, c.head) : m[c.k]);
  const typeHead = (i: number, c: GridCol, text: string) => {
    const v = Number(text.replace(/[^0-9.-]/g, ""));
    change({ ...year, months: year.months.map((m, j) => (j === i ? setHeadAmount(m, c.side!, c.head!, Number.isFinite(v) ? v : 0) : m)) });
  };
  const pickHead = (side: HeadSide, h: string) => h && change(setHeads(year, side, [...chosenHeads[side], h]));
  const dropHead = (side: HeadSide, h: string) => change(setHeads(year, side, chosenHeads[side].filter((x) => x !== h)));
  const headPicker = (side: HeadSide) => {
    const left = adminHeads[side].filter((h) => !chosenHeads[side].includes(h));
    if (!left.length || chosenHeads[side].length >= 3) return null;
    return (
      <select className="hsel" value="" onChange={(e) => pickHead(side, e.target.value)} title="Add a head from the list">
        <option value="">+ Add head</option>
        {left.map((h) => <option key={h} value={h}>{h}</option>)}
      </select>
    );
  };

  const typeCell = (i: number, k: Col, text: string) => {
    const months = year.months.map((m, j) => (j === i ? recalcRow(applyTyped(m, k, text), i, ctx) : m));
    change({ ...year, months });
  };
  const setDaScale = (idx: number) => {
    const rates = idx >= 0 ? scales[idx]?.rates ?? null : null;
    change(recalcYear({ ...year, daScale: idx }, { ...ctx, daRates: rates }, "da"));
  };
  const setHraRate = (rate: number) => change(recalcYear({ ...year, hraRate: rate }, { ...ctx, hraRate: rate }, "hra"));
  const fill = (k: Col) => {
    const c = gridCols.findIndex((x) => x.id === k);
    const from = lastFocus.current?.c === c ? lastFocus.current.r : 0;
    change(fillDown(year, k, Math.min(from, 10), ctx));
  };
  async function clearAll() {
    if (!(await ask(`Clear all salary figures of ${emp!.name} for FY ${fy}? Months, arrears and lump sums are cleared; Statement deductions and Form 10E stay.`))) return;
    change(clearSalary(year!));
  }

  const badge = (m: MonthRow, k: Col): { text: string; kind: "auto" | "pct" | "amt" } | undefined => {
    if (k !== "da" && k !== "hra") return undefined;
    const mode = modeOf(m, k);
    const rate = k === "da" ? m.daRate : m.hraRate ?? 0;
    if (mode === "amt") return { text: "typed", kind: "amt" };
    if (!rate && !m[k]) return undefined;
    return { text: pct(rate), kind: mode };
  };
  const editText = (m: MonthRow, k: Col) =>
    (k === "da" || k === "hra") && modeOf(m, k) === "pct" ? pct(k === "da" ? m.daRate : m.hraRate ?? 0) : undefined;

  // Arrear lines
  const items = arrearItemsOf(year);
  const setItems = (next: typeof items) => change(withArrearItems(year, next));
  const typeArrear = (i: number, k: Col, text: string) =>
    setItems(items.map((it, j) => (j === i ? { ...it, row: recalcRow(applyTyped(it.row, k, text), null, ctx) } : it)));

  const chosen = results.find((r) => r.regime === emp.regime) ?? results[0];
  const best = results.length > 1 ? results.reduce((a, b) => (b.statement.taxPayable < a.statement.taxPayable ? b : a)) : null;
  async function useRegime(r: "old" | "new") {
    await empStore.put({ ...emp!, regime: r });
    props.onEmployeeChanged();
  }

  const idx = props.employees.findIndex((e) => e.id === emp.id);
  const prev = props.employees[idx - 1];
  const next = props.employees[idx + 1];
  const go = async (to: Employee | undefined, withSave: boolean) => {
    if (withSave) await save();
    if (to) {
      props.onPick(to.id);
      window.scrollTo({ top: 0 });
      wantFocus.current = true;
    } else if (withSave) {
      setSaved(`Saved ${emp.name}.`);
      setTimeout(() => setSaved(""), 2500);
    }
  };
  const navBar = (
    <div className="emp-nav">
      <button className="secondary" disabled={!prev} onClick={() => go(prev, false)} title={prev ? `Previous: ${prev.name}` : ""}>‹ Previous</button>
      <span className="muted">{idx + 1} of {props.employees.length}</span>
      <button className="secondary" disabled={!next} onClick={() => go(next, false)} title={next ? `Next: ${next.name}` : ""}>Next ›</button>
      <span style={{ flex: 1 }} />
      {saved && <span className="ok">{saved}</span>}
      <button className="secondary" onClick={() => go(undefined, true)}>Save</button>
      <button disabled={!next} onClick={() => go(next, true)} title={next ? `Save and open ${next.name}` : "This is the last employee"}>Save &amp; Next ›</button>
    </div>
  );

  const earn = (r: MonthRow) => inr(rowEarnings(r));
  const rec = (r: MonthRow) => inr(rowRecoveries(r));
  const net = (r: MonthRow) => inr(rowEarnings(r) - rowRecoveries(r));

  return (
    <>
      <div className="box sal-box">
        {drawn && (
          <SparkDrawnImport emp={emp} fy={fy} year={year} drawn={drawn} daRates={ctx.daRates} daScaleName={daScaleIdx >= 0 ? `DA ${scales[daScaleIdx]?.name ?? "scale"}` : "the DA typed"} onClose={() => setDrawn(null)}
            onApply={async (y, pen) => {
              change(y); setDrawn(null);
              if (pen) { await empStore.put({ ...emp, pen }); props.onEmployeeChanged(); }
              setSaved(`Salary of ${emp.name} filled from the SPARK statement.${pen ? ` PEN ${pen} saved.` : ""}`);
            }} />
        )}
        <div className="sal-head">
          <div>
            <h1 style={{ margin: 0 }}>Salary FY {fy}</h1>
            <SaveStatus status={status} />
          </div>
          <EmployeePicker employees={props.employees} value={emp.id} onPick={props.onPick} />
          <div className="chips">
            <span className="chip">{emp.designation || "No designation"}</span>
            <span className="chip">DA: {daScaleIdx >= 0 ? scales[daScaleIdx]?.name ?? "no table" : "typed"}</span>
            <span className="chip">HRA: {ctx.hraRate ? pct(ctx.hraRate) : "not set"}</span>
            <span className={`chip ${emp.regime}`}>{emp.regime === "new" ? "New regime" : "Old regime"}</span>
          </div>
          <span style={{ flex: 1 }} />
          {props.onOpenRelief && (rowEarnings(year.arrears) > 0 || (year.arrearYears?.length ?? 0) > 0) && (
            <button className="secondary" title="Arrears were paid this year: work out relief u/s 89(1)" onClick={props.onOpenRelief}>Form 10E</button>
          )}
          <button className="secondary" title="Fill this year from the employee's SPARK salary drawn statement (PDF)" onClick={() => pickPdf(async (f) => {
            setDrawnErr("");
            try { setDrawn(await readSalaryDrawn(f)); } catch (e) { setDrawnErr(`${f.name}: ${(e as Error).message}`); }
          })}>Import SPARK statement</button>
          <button className="danger" onClick={clearAll} title="Clear all months, arrears and lump sums of this year">Clear all</button>
        </div>
        {drawnErr && <p className="msg err">{drawnErr}</p>}
        {navBar}
        <p className="muted hint">
          Type and press <kbd>Enter</kbd> or the arrow keys to move. DA and HRA fill in from basic pay at the rate chosen in the column header.
          In a DA or HRA cell type an amount, or a percentage such as <b>38%</b>; clear the cell to go back to the header rate.
          <b> ↓</b> in a header copies that column from the selected month (or March) to the months below.
        </p>
        <div className="sheet sal" key={year.id}>
          <table>
            <thead>
              <tr className="grp">
                <th className="stick"></th>
                <th colSpan={earnCols.length + 1} className="g-earn">Earnings</th>
                <th colSpan={recCols.length + 1} className="g-rec">Recoveries</th>
                <th colSpan={2}></th>
              </tr>
              <tr>
                <th className="stick">Month</th>
                {earnCols.map(({ id, k, head, side }) => head ? (
                  <HeadCol key={id} name={head} earn onFill={() => change(fillHeadDown(year, side!, head, Math.min(lastFocus.current?.c === gridCols.findIndex((x) => x.id === id) ? lastFocus.current.r : 0, 10)))}
                    onRemove={() => dropHead(side!, head)}>{head === chosenHeads.earnings[chosenHeads.earnings.length - 1] && headPicker("earnings")}</HeadCol>
                ) : <ColHead key={k} k={k} onFill={() => fill(k)}>
                  {k === "other" && headPicker("earnings")}
                  {k === "da" && (
                    <select className="hsel" value={daScaleIdx} onChange={(e) => setDaScale(Number(e.target.value))} title="DA rate for all months">
                      {scales.map((s, i) => <option key={i} value={i}>{s.name} ({rateRange(s.rates)})</option>)}
                      <option value={-1}>None (type DA)</option>
                    </select>
                  )}
                  {k === "hra" && (
                    <select className="hsel" value={ctx.hraRate} onChange={(e) => setHraRate(Number(e.target.value))} title="HRA rate for all months">
                      {HRA_RATES.map((r) => <option key={r} value={r}>{pct(r)} of basic</option>)}
                      <option value={0}>None (type HRA)</option>
                    </select>
                  )}
                </ColHead>)}
                <th className="num tot">Gross</th>
                {recCols.map(({ id, k, head, side }) => head ? (
                  <HeadCol key={id} name={head} onFill={() => change(fillHeadDown(year, side!, head, Math.min(lastFocus.current?.c === gridCols.findIndex((x) => x.id === id) ? lastFocus.current.r : 0, 10)))}
                    onRemove={() => dropHead(side!, head)}>{head === chosenHeads.recoveries[chosenHeads.recoveries.length - 1] && headPicker("recoveries")}</HeadCol>
                ) : <ColHead key={k} k={k} onFill={() => fill(k)}>{k === "others" && headPicker("recoveries")}</ColHead>)}
                <th className="num tot">Total</th>
                <th className="num tot">Net</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {year.months.map((m, i) => (
                <tr key={i}>
                  <td className="stick mon">{monthName(i)}</td>
                  {earnCols.map((c) => (
                    <td key={c.id}><Cell grid="m" r={i} c={cIdx(c)} value={valueOf(m, c)} editText={c.head ? undefined : editText(m, c.k)} badge={c.head ? undefined : badge(m, c.k)}
                      onText={(t) => (c.head ? typeHead(i, c, t) : typeCell(i, c.k, t))} onFocus={() => (lastFocus.current = { r: i, c: cIdx(c) })} /></td>
                  ))}
                  <td className="num tot">{earn(m)}</td>
                  {recCols.map((c) => (
                    <td key={c.id}><Cell grid="m" r={i} c={cIdx(c)} value={valueOf(m, c)}
                      onText={(t) => (c.head ? typeHead(i, c, t) : typeCell(i, c.k, t))} onFocus={() => (lastFocus.current = { r: i, c: cIdx(c) })} /></td>
                  ))}
                  <td className="num tot">{rec(m)}</td>
                  <td className="num tot">{net(m)}</td>
                  <td>{i < 11 && <button className="fill" title={`Copy ${monthName(i)} to all later months (except TDS)`} onClick={() => change(copyForward(year, i))}>↓</button>}</td>
                </tr>
              ))}
              <tr className="arr-row">
                <td className="stick mon">Arrears</td>
                {earnCols.map((c) => <td key={c.id} className="num">{c.head ? (c.head === chosenHeads.earnings[0] ? inr(year.arrears.other) : "") : inr(year.arrears[c.k])}</td>)}
                <td className="num tot">{earn(year.arrears)}</td>
                {recCols.map((c) => <td key={c.id} className="num">{c.head ? (c.head === chosenHeads.recoveries[0] ? inr(year.arrears.others) : "") : inr(year.arrears[c.k])}</td>)}
                <td className="num tot">{rec(year.arrears)}</td>
                <td className="num tot">{net(year.arrears)}</td>
                <td></td>
              </tr>
              {totals && (
                <tr className="total">
                  <td className="stick">Total</td>
                  {earnCols.map((c) => <td key={c.id}>{inr(c.head ? year.months.reduce((a, m) => a + headAmount(m, "earnings", c.head!), 0) + (c.head === chosenHeads.earnings[0] ? year.arrears.other : 0) : totals.earnings[c.k] ?? 0)}</td>)}
                  <td>{inr(EARNINGS.reduce((s, k) => s + (totals.earnings[k] ?? 0), 0))}</td>
                  {recCols.map((c) => <td key={c.id}>{inr(c.head ? year.months.reduce((a, m) => a + headAmount(m, "recoveries", c.head!), 0) + (c.head === chosenHeads.recoveries[0] ? year.arrears.others : 0) : totals.recoveries[c.k as typeof RECOVERIES[number]])}</td>)}
                  <td>{inr(RECOVERIES.reduce((s, k) => s + totals.recoveries[k], 0))}</td>
                  <td>{inr(EARNINGS.reduce((s, k) => s + (totals.earnings[k] ?? 0), 0) - RECOVERIES.reduce((s, k) => s + totals.recoveries[k], 0))}</td>
                  <td></td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="box sal-box">
        <div className="sal-head">
          <h1 style={{ margin: 0 }}>Arrears paid this year</h1>
          <span style={{ flex: 1 }} />
          <label className="inline">
            Paid with the salary of
            <select value={year.lumpSumMonth ?? 11} onChange={(e) => change({ ...year, lumpSumMonth: Number(e.target.value) })}>
              {MONTHS.map((_, i) => <option key={i} value={i}>{monthName(i)}</option>)}
            </select>
          </label>
          <button className="secondary" onClick={() => setItems([...items, { label: "", row: emptyRow() }])}>+ Add arrear</button>
        </div>
        <p className="muted hint">Enter each arrear head by head, as in the Excel tool. In the DA cell you can type a percentage of the arrear basic pay, such as 7%. The total goes into the Arrears row above. For arrears of earlier years, also fill the Form 10E tab.</p>
        {items.length > 0 ? (
          <div className="sheet sal" key={`a-${year.id}`}>
            <table>
              <thead>
                <tr>
                  <th className="stick">Arrear of</th>
                  {COLS.map((k) => <th key={k} className={`num ${EARNINGS.includes(k as never) ? "h-earn" : "h-rec"}`}>{LABELS[k]}</th>)}
                  <th className="num tot">Gross</th><th></th>
                </tr>
              </thead>
              <tbody>
                {items.map((it, i) => (
                  <tr key={i}>
                    <td className="stick"><input className="lbl" placeholder="e.g. DA arrear Jan-Jun" value={it.label}
                      onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} /></td>
                    {COLS.map((k, c) => (
                      <td key={k}><Cell grid="a" r={i} c={c} value={it.row[k]} editText={editText(it.row, k)}
                        badge={(k === "da" || k === "hra") && modeOf(it.row, k) === "pct" ? badge(it.row, k) : undefined}
                        onText={(t) => typeArrear(i, k, t)} /></td>
                    ))}
                    <td className="num tot">{earn(it.row)}</td>
                    <td><button className="icon del" title="Remove this arrear" onClick={() => setItems(items.filter((_, j) => j !== i))}>×</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="muted">No arrears. Click + Add arrear.</p>}
        <div className="grid2" style={{ marginTop: 8 }}>
          <Money label="Deferred salary" value={year.deferred} onChange={(v) => change({ ...year, deferred: v })} />
          <Money label="Festival allowance / bonus" value={year.festivalAllowance} onChange={(v) => change({ ...year, festivalAllowance: v })} />
          <Money label="Earned leave surrender" value={year.leaveSurrender} onChange={(v) => change({ ...year, leaveSurrender: v })} />
          <Money label="Refund of excess drawn" value={year.refundOfExcess} onChange={(v) => change({ ...year, refundOfExcess: v })} />
          {emp.residence === "rented" && <Money label="Rent paid for the year" value={year.rentPaid} onChange={(v) => change({ ...year, rentPaid: v })} />}
        </div>
        <div style={{ marginTop: 14 }}>{navBar}</div>
      </div>

      {results.length > 0 && (
        <div className="box">
          <h1>Tax estimate</h1>
          <p className="muted">Includes the deductions and other income from the Statement tab and relief from the Form 10E tab. The regime you choose here is saved to the employee and used for the statement, Form 16 / 130 and bulk printing.</p>
          <div className="regimes">
            {results.map((r) => {
              const s = r.statement;
              const on = r === chosen;
              return (
                <div key={r.regime} className={`regime${on ? " on" : ""}`}>
                  <div className="rh">
                    <b>{r.regime === "new" ? "New regime" : "Old regime"}</b>
                    {best === r && results.length > 1 && best.statement.taxPayable !== results.find((x) => x !== r)!.statement.taxPayable && <span className="save">Saves {rupees(results.find((x) => x !== r)!.statement.taxPayable - s.taxPayable)}</span>}
                    {on && <span className="tick">✓ Chosen</span>}
                  </div>
                  <table className="kv">
                    <tbody>
                      <tr><td>Total salary</td><td>{rupees(s.totalSalary)}</td></tr>
                      <tr><td>Taxable income</td><td>{rupees(s.totalIncome)}</td></tr>
                      <tr><td>Tax with cess</td><td>{rupees(s.tax.totalTax)}</td></tr>
                      <tr><td>Tax payable</td><td><b>{rupees(s.taxPayable)}</b></td></tr>
                      <tr><td>TDS so far</td><td>{rupees(s.taxPaid)}</td></tr>
                      <tr><td>Balance to deduct</td><td><b>{rupees(s.balance)}</b></td></tr>
                    </tbody>
                  </table>
                  {on ? <button disabled>Chosen for {emp.name}</button> : <button className="secondary" onClick={() => useRegime(r.regime)}>Choose {r.regime} regime</button>}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}

function rateRange(rates: number[]) {
  const lo = Math.min(...rates), hi = Math.max(...rates);
  return lo === hi ? pct(lo) : `${pct(lo)}–${pct(hi)}`;
}

function HeadCol(props: { name: string; earn?: boolean; onFill: () => void; onRemove: () => void; children?: React.ReactNode }) {
  return (
    <th className={`num ${props.earn ? "h-earn" : "h-rec"} h-named`}>
      <div className="ch">
        <span title={props.earn ? "Under Other earnings" : "Under Others recoveries"}>{props.name}</span>
        <button className="fill" title={`Fill ${props.name} down`} onClick={props.onFill}>↓</button>
        <button className="fill x" title={`Remove ${props.name}`} onClick={props.onRemove}>×</button>
      </div>
      {props.children}
    </th>
  );
}

function ColHead(props: { k: Col; onFill: () => void; children?: React.ReactNode }) {
  const earn = (EARNINGS as readonly string[]).includes(props.k);
  return (
    <th className={`num ${earn ? "h-earn" : "h-rec"}`}>
      <div className="ch">
        <span>{LABELS[props.k]}</span>
        <button className="fill" title={`Fill ${LABELS[props.k]} down: copy from the selected month (or March) to the months below`} onClick={props.onFill}>↓</button>
      </div>
      {props.children}
    </th>
  );
}
