import type { AppSettings, Category, RegimeRules, ReportKey, RulePack, Slab } from "@tax-consultant/engine";
import { useEffect, useMemo, useState } from "react";
import { daTables as daStore } from "../db";
import type { DaScale, DaTable } from "../da";
import { MONTHS } from "../model";
import { prevFy } from "../carryOver";
import { DEFAULT_LABELS, DEFAULT_REPORTS, REPORT_NAMES, STATEMENT_HEADS } from "../settings";

type Section = "reports" | "da" | "tax" | "heads";

const pct = (r: number) => (Math.round(r * 100000) / 1000).toString();
const fromPct = (s: string) => {
  const n = Number(s.replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) ? Math.round(n * 1000) / 100000 : 0;
};

const CATEGORY_NAMES: [Category, string][] = [["general", "Below 60"], ["female", "Women (old years)"], ["senior", "Senior citizen"], ["superSenior", "Super senior (80+)"]];

/**
 * Admin only: change the settings and tax rates every app uses, in simple forms, then check and publish them
 * as a new version of the rule pack.
 */
export function SettingsEditor(props: { base: RulePack; versions: string[]; onCheck: (pack: RulePack) => void }) {
  const [draft, setDraft] = useState<RulePack>(() => structuredClone(props.base));
  const [section, setSection] = useState<Section>("reports");
  useEffect(() => setDraft(structuredClone(props.base)), [props.base]);
  const app: AppSettings = draft.app ?? {};
  const setApp = (patch: Partial<AppSettings>) => setDraft((d) => ({ ...d, app: { ...d.app, ...patch } }));

  function check() {
    const today = new Date();
    const stem = `${today.getFullYear()}.${String(today.getMonth() + 1).padStart(2, "0")}.${String(today.getDate()).padStart(2, "0")}`;
    let n = 1;
    while (props.versions.includes(`${stem}-${n}`) || props.base.rulesVersion === `${stem}-${n}`) n++;
    const a = draft.app ?? {};
    const labels = Object.fromEntries(Object.entries(a.labels ?? {}).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
    const clean = (l?: string[]) => l && l.map((x) => x.trim()).filter(Boolean);
    const appOut: AppSettings = { ...a, labels, otherEarnings: clean(a.otherEarnings), otherRecoveries: clean(a.otherRecoveries) };
    props.onCheck({ ...draft, app: JSON.parse(JSON.stringify(appOut)), rulesVersion: `${stem}-${n}` });
  }

  return (
    <div className="box">
      <h1>Settings and rates for all apps</h1>
      <p className="muted">Changes here are published together with the tax rules, as a new version. Every web, desktop and mobile app picks them up on its next check.</p>
      <div className="row">
        {([["reports", "Reports shown"], ["da", "DA rates"], ["tax", "Tax rates"], ["heads", "Heads and names"]] as [Section, string][]).map(([k, l]) => (
          <button key={k} className={section === k ? "" : "secondary"} onClick={() => setSection(k)}>{l}</button>
        ))}
      </div>

      {section === "reports" && <ReportsSection app={app} setApp={setApp} />}
      {section === "da" && <DaSection app={app} setApp={setApp} />}
      {section === "tax" && <TaxSection draft={draft} setDraft={setDraft} />}
      {section === "heads" && <HeadsSection app={app} setApp={setApp} />}

      <div className="row" style={{ marginTop: 18 }}>
        <button onClick={check}>Check changes before publishing</button>
        <button className="secondary" onClick={() => setDraft(structuredClone(props.base))}>Undo all changes</button>
      </div>
    </div>
  );
}

function ReportsSection({ app, setApp }: { app: AppSettings; setApp: (p: Partial<AppSettings>) => void }) {
  const keys = Object.keys(DEFAULT_REPORTS) as ReportKey[];
  return (
    <>
      <h2>Reports the apps show</h2>
      <div className="checks">
        {keys.map((k) => (
          <label key={k} className="check">
            <input type="checkbox" checked={app.reports?.[k] ?? DEFAULT_REPORTS[k]} onChange={(e) => setApp({ reports: { ...app.reports, [k]: e.target.checked } })} />
            {REPORT_NAMES[k]}
          </label>
        ))}
      </div>
    </>
  );
}

function DaSection({ app, setApp }: { app: AppSettings; setApp: (p: Partial<AppSettings>) => void }) {
  const [tables, setTables] = useState<DaTable[]>([]);
  const [state, setState] = useState("Kerala");
  const [fy, setFy] = useState("2026-27");
  useEffect(() => void daStore.all().then(setTables), []);

  const published = app.daTables?.find((t) => t.state === state)?.years[fy];
  const builtIn = tables.find((t) => t.state === state)?.years[fy];
  const scales: DaScale[] = published ?? builtIn ?? [];
  const years = useMemo(() => {
    const ys = new Set([...Object.keys(tables.find((t) => t.state === state)?.years ?? {}), ...Object.keys(app.daTables?.find((t) => t.state === state)?.years ?? {}), fy]);
    return [...ys].sort().reverse();
  }, [tables, app.daTables, state, fy]);

  const save = (next: DaScale[]) => {
    const others = (app.daTables ?? []).filter((t) => t.state !== state);
    const mine = app.daTables?.find((t) => t.state === state);
    setApp({ daTables: [...others, { state, years: { ...mine?.years, [fy]: next } }] });
  };
  const setRate = (si: number, mi: number, v: string) =>
    save(scales.map((s, i) => (i === si ? { ...s, rates: s.rates.map((r, j) => (j === mi ? fromPct(v) : r)) } : s)));
  const fillFrom = (si: number, mi: number) =>
    save(scales.map((s, i) => (i === si ? { ...s, rates: s.rates.map((r, j) => (j > mi ? s.rates[mi]! : r)) } : s)));
  const prevScales = app.daTables?.find((t) => t.state === state)?.years[prevFy(fy)] ?? tables.find((t) => t.state === state)?.years[prevFy(fy)];

  return (
    <>
      <h2>DA rates</h2>
      <div className="row">
        <label style={{ margin: 0 }}>State <select value={state} onChange={(e) => setState(e.target.value)}>{[...new Set(["Kerala", ...tables.map((t) => t.state)])].map((s) => <option key={s}>{s}</option>)}</select></label>
        <label style={{ margin: 0 }}>Financial year <select value={fy} onChange={(e) => setFy(e.target.value)}>
          {[...new Set([String(Number(years[0]!.slice(0, 4)) + 1) + "-" + String((Number(years[0]!.slice(0, 4)) + 2) % 100).padStart(2, "0"), ...years])].map((y) => <option key={y}>{y}</option>)}
        </select></label>
        {published && <span className="tag">changed by admin</span>}
      </div>
      <p className="muted">Percent of basic pay for the salary of each month. Use "→" to copy a month's rate to the months after it, for example when DA is revised from July.</p>
      {scales.length > 0 ? (
        <div className="sheet">
          <table className="da-edit">
            <thead><tr><th>Scale</th>{MONTHS.map((m) => <th key={m} className="num">{m}</th>)}<th></th></tr></thead>
            <tbody>
              {scales.map((s, si) => (
                <tr key={si}>
                  <td><input value={s.name} onChange={(e) => save(scales.map((x, i) => (i === si ? { ...x, name: e.target.value } : x)))} /></td>
                  {s.rates.map((r, mi) => (
                    <td key={mi} className="da-cell">
                      <input className="num" value={pct(r)} onChange={(e) => setRate(si, mi, e.target.value)} />
                      {mi < 11 && <button className="link" title="Copy to the later months" onClick={() => fillFrom(si, mi)}>→</button>}
                    </td>
                  ))}
                  <td><button className="link" onClick={() => save(scales.filter((_, i) => i !== si))}>Remove</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="muted">No DA rates for {state} FY {fy} yet.</p>}
      <div className="row">
        <button className="secondary" onClick={() => save([...scales, { name: `Scale ${scales.length + 1}`, rates: scales[scales.length - 1]?.rates.slice() ?? Array(12).fill(0) }])}>+ Add a scale</button>
        {prevScales && <button className="secondary" onClick={() => save(prevScales.map((s) => ({ name: s.name, rates: Array(12).fill(s.rates[11] ?? 0) })))}>Start from FY {prevFy(fy)} (last month's rates)</button>}
      </div>
    </>
  );
}

function TaxSection({ draft, setDraft }: { draft: RulePack; setDraft: (f: (d: RulePack) => RulePack) => void }) {
  const years = Object.keys(draft.years).sort().reverse();
  const [fy, setFy] = useState(years.find((y) => y <= "2026-27") ?? years[0]!);
  const y = draft.years[fy];
  const [regime, setRegime] = useState<"old" | "new">(y?.new ? "new" : "old");
  const r = (regime === "new" ? y?.new : y?.old) ?? y?.old;
  const cats = CATEGORY_NAMES.filter(([c]) => c === "general" || r?.slabs[c]);
  const [cat, setCat] = useState<Category>("general");
  const slabs: Slab[] = r?.slabs[cat] ?? r?.slabs.general ?? [];

  const setRegimeRules = (patch: Partial<RegimeRules>) => setDraft((d) => {
    const yr = d.years[fy]!;
    const cur = (regime === "new" ? yr.new : yr.old)!;
    return { ...d, years: { ...d.years, [fy]: { ...yr, [regime]: { ...cur, ...patch } } } };
  });
  const setSlabs = (next: Slab[]) => setRegimeRules({ slabs: { ...r!.slabs, [cat]: next } });

  function addYear() {
    const latest = years[0]!;
    const next = `${Number(latest.slice(0, 4)) + 1}-${String((Number(latest.slice(0, 4)) + 2) % 100).padStart(2, "0")}`;
    setDraft((d) => ({ ...d, years: { ...d.years, [next]: structuredClone(d.years[latest]!) } }));
    setFy(next);
  }

  if (!r) return null;
  return (
    <>
      <h2>Tax rates</h2>
      <div className="row">
        <label style={{ margin: 0 }}>Financial year <select value={fy} onChange={(e) => setFy(e.target.value)}>{years.map((x) => <option key={x}>{x}</option>)}</select></label>
        <label style={{ margin: 0 }}>Regime <select value={regime} onChange={(e) => setRegime(e.target.value as "old" | "new")}>
          <option value="old">Old regime</option>{y?.new && <option value="new">New regime</option>}
        </select></label>
        {cats.length > 1 && <label style={{ margin: 0 }}>Slabs for <select value={cat} onChange={(e) => setCat(e.target.value as Category)}>{cats.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></label>}
        <button className="secondary" onClick={addYear}>+ Add FY after {years[0]}</button>
      </div>
      <table className="slab-edit">
        <thead><tr><th>Income from</th><th>Up to (blank for "and above")</th><th className="num">Rate %</th><th></th></tr></thead>
        <tbody>
          {slabs.map((s, i) => (
            <tr key={i}>
              <td className="muted">{i === 0 ? "0" : `above ${slabs[i - 1]!.upTo?.toLocaleString("en-IN")}`}</td>
              <td>
                {i === slabs.length - 1 ? <span className="muted">and above</span> : (
                  <input className="num" value={s.upTo ?? ""} onChange={(e) => setSlabs(slabs.map((x, j) => (j === i ? { ...x, upTo: Number(e.target.value.replace(/\D/g, "")) || 0 } : x)))} />
                )}
              </td>
              <td><input className="num" value={pct(s.rate)} onChange={(e) => setSlabs(slabs.map((x, j) => (j === i ? { ...x, rate: fromPct(e.target.value) } : x)))} /></td>
              <td>{slabs.length > 1 && <button className="link" onClick={() => {
                const next = slabs.filter((_, j) => j !== i);
                next[next.length - 1] = { ...next[next.length - 1]!, upTo: null };
                setSlabs(next);
              }}>Remove</button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="row">
        <button className="secondary" onClick={() => {
          const last = slabs[slabs.length - 1]!;
          const prevTop = slabs[slabs.length - 2]?.upTo ?? 0;
          setSlabs([...slabs.slice(0, -1), { upTo: prevTop + 400000, rate: last.rate }, { upTo: null, rate: last.rate }]);
        }}>+ Add a slab</button>
      </div>
      <div className="grid2">
        <label>Standard deduction (Rs.)<input className="num" value={r.standardDeduction} onChange={(e) => setRegimeRules({ standardDeduction: Number(e.target.value.replace(/\D/g, "")) || 0 })} /></label>
        <label>Health and education cess %<input className="num" value={pct(r.cess)} onChange={(e) => setRegimeRules({ cess: fromPct(e.target.value) })} /></label>
        <label>Rebate u/s 87A: income up to (Rs., blank for none)<input className="num" value={r.rebate87A?.incomeLimit ?? ""} onChange={(e) => {
          const v = Number(e.target.value.replace(/\D/g, ""));
          setRegimeRules({ rebate87A: v ? { max: r.rebate87A?.max ?? 0, incomeLimit: v, marginalRelief: r.rebate87A?.marginalRelief ?? regime === "new" } : null });
        }} /></label>
        {r.rebate87A && <label>Rebate u/s 87A: up to (Rs.)<input className="num" value={r.rebate87A.max} onChange={(e) => setRegimeRules({ rebate87A: { ...r.rebate87A!, max: Number(e.target.value.replace(/\D/g, "")) || 0 } })} /></label>}
      </div>
      <p className="muted">Surcharge, deduction limits and other details stay as they are; change them through the rule file if ever needed.</p>
    </>
  );
}

function HeadsSection({ app, setApp }: { app: AppSettings; setApp: (p: Partial<AppSettings>) => void }) {
  const labels = app.labels ?? {};
  const setLabel = (k: string, v: string) => setApp({ labels: { ...labels, [k]: v } });
  return (
    <>
      <h2>Salary heads</h2>
      <p className="muted">Leave a box empty to keep the built-in name.</p>
      <div className="grid3">
        {Object.entries(DEFAULT_LABELS).map(([k, d]) => (
          <label key={k}>{d}<input value={labels[k] ?? ""} placeholder={d} onChange={(e) => setLabel(k, e.target.value)} /></label>
        ))}
      </div>
      <h2>Heads offered under "Other" earnings and "Others" recoveries</h2>
      <p className="muted">These appear as a list on the Salary page, so each office can pick the ones its staff have.</p>
      <div className="grid2">
        <ListEditor title="Other earnings" items={app.otherEarnings ?? []} onChange={(l) => setApp({ otherEarnings: l })} placeholder="e.g. Special allowance" />
        <ListEditor title="Other recoveries" items={app.otherRecoveries ?? []} onChange={(l) => setApp({ otherRecoveries: l })} placeholder="e.g. Society loan" />
      </div>
      <h2>Statement lines</h2>
      <div className="grid2">
        {Object.entries(STATEMENT_HEADS).map(([k, d]) => (
          <label key={k}>{d}<input value={labels[k] ?? ""} placeholder={d} onChange={(e) => setLabel(k, e.target.value)} /></label>
        ))}
      </div>
    </>
  );
}

function ListEditor(props: { title: string; items: string[]; onChange: (l: string[]) => void; placeholder: string }) {
  const [text, setText] = useState("");
  const add = () => {
    const t = text.trim();
    if (!t || props.items.some((x) => x.toLowerCase() === t.toLowerCase())) return;
    props.onChange([...props.items, t]);
    setText("");
  };
  return (
    <div className="list-edit">
      <b>{props.title}</b>
      {props.items.map((x, i) => (
        <div key={i} className="list-item">
          <input value={x} onChange={(e) => props.onChange(props.items.map((y, j) => (j === i ? e.target.value : y)))} />
          <button className="link" onClick={() => props.onChange(props.items.filter((_, j) => j !== i))}>Remove</button>
        </div>
      ))}
      <div className="list-item">
        <input value={text} placeholder={props.placeholder} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
        <button className="secondary" onClick={add}>Add</button>
      </div>
    </div>
  );
}
