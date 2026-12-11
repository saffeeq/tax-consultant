import { bundledRules, computeStatement, diffRulePacks, getRulePack, validateRulePack, type RuleChange, type RulePack } from "@tax-consultant/engine";
import { ask } from "../platform";
import { saveFile } from "../platform";
import { useEffect, useState } from "react";
import { admin, auth, session, type PublishedPack } from "../api";
import { amt } from "../format";
import { Message } from "../ui";
import { SettingsEditor } from "./SettingsEditor";
import { AdminUsers } from "./AdminUsers";

const SAMPLE_INCOMES = [700000, 1200000, 1500000, 2500000, 6000000];

interface Candidate {
  pack: RulePack;
  errors: string[];
  changes: RuleChange[];
}

/** Admin only: check a new rule pack against the one now in use, then publish it to every app. */
export function AdminScreen() {
  const token = session.token()!;
  const [packs, setPacks] = useState<PublishedPack[]>([]);
  const [current, setCurrent] = useState<RulePack | null>(null);
  const [cand, setCand] = useState<Candidate | null>(null);
  const [msg, setMsg] = useState({ text: "", error: false });
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<"users" | "rules">("users");

  async function load() {
    try {
      setPacks((await admin.listRules(token)).packs);
      setCurrent((await auth.latestRules().catch(() => null)) as RulePack | null);
    } catch (e) {
      setMsg({ text: (e as Error).message, error: true });
    }
  }
  useEffect(() => void load(), []);

  async function pick(file: File) {
    setMsg({ text: "", error: false });
    let pack: RulePack;
    try {
      pack = JSON.parse(await file.text());
    } catch {
      return setCand({ pack: {} as RulePack, errors: ["The file is not valid JSON."], changes: [] });
    }
    checkPack(pack);
  }

  function checkPack(pack: RulePack) {
    setMsg({ text: "", error: false });
    const errors = validateRulePack(pack);
    if (!errors.length && packs.some((p) => p.rulesVersion === pack.rulesVersion)) errors.push(`Version ${pack.rulesVersion} is already published. Change rulesVersion in the file.`);
    setCand({ pack, errors, changes: errors.length ? [] : diffRulePacks(current ?? bundledRules, pack) });
    setTimeout(() => document.getElementById("rule-check")?.scrollIntoView({ behavior: "smooth" }), 50);
  }

  async function publish() {
    if (!cand || cand.errors.length) return;
    if (!(await ask(`Publish tax rules ${cand.pack.rulesVersion} to all apps? Every web, desktop and mobile app will use them from its next check.`))) return;
    setBusy(true);
    try {
      await admin.publishRules(token, cand.pack);
      setMsg({ text: `Published ${cand.pack.rulesVersion}. Apps pick it up when they next start or within 6 hours.`, error: false });
      setCand(null);
      await load();
    } catch (e) {
      setMsg({ text: (e as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  }

  async function withdraw(v: string) {
    if (!(await ask(`Withdraw rules ${v}? Apps go back to the previous published version.`))) return;
    try {
      const r = await admin.withdrawRules(token, v);
      setMsg({ text: `Withdrawn. Apps will now use ${r.current ?? "the rules built into the app"}.`, error: false });
      await load();
    } catch (e) {
      setMsg({ text: (e as Error).message, error: true });
    }
  }

  function downloadCurrent() {
    const pack = current ?? getRulePack();
    void saveFile(`tax-rules-${pack.rulesVersion}.json`, JSON.stringify(pack, null, 1), "application/json");
  }

  const changedYears = cand ? [...new Set(cand.changes.map((c) => c.fy))] : [];
  const before = current ?? bundledRules;
  const tax = (pack: RulePack, fy: string, regime: "old" | "new", income: number) => {
    try {
      // A salaried employee with this gross salary and no other deductions, so changes to the
      // standard deduction or rebate show up too, not only slab changes.
      return pack.years[fy]?.[regime]
        ? computeStatement({ fy, regime, salary: { grossSalary: income, basicPlusDa: Math.round(income * 0.7) }, rules: pack }).taxPayable
        : null;
    } catch {
      return null;
    }
  };

  const switcher = (
    <div className="row no-print" style={{ marginTop: 0, marginBottom: 12 }}>
      <button className={view === "users" ? "" : "secondary"} onClick={() => setView("users")}>Users</button>
      <button className={view === "rules" ? "" : "secondary"} onClick={() => setView("rules")}>Tax rules and settings</button>
    </div>
  );
  if (view === "users") return <>{switcher}<AdminUsers /></>;

  return (
    <>
      {switcher}
      <div className="box">
        <h1>Tax rules</h1>
        <p>
          Rules in use on the server: <b>{current?.rulesVersion ?? "none published (apps use their built-in rules)"}</b>.{" "}
          <button className="link" onClick={downloadCurrent}>Download it</button> to make changes, change <code>rulesVersion</code>, then choose the file below.
        </p>
        <div className="row">
          <label className="secondary-file">
            <input type="file" accept=".json,application/json" style={{ display: "none" }} onChange={(e) => e.target.files?.[0] && pick(e.target.files[0])} />
            <span className="btn-like">Choose rule pack file to check</span>
          </label>
        </div>
        <Message {...msg} />
      </div>

      <SettingsEditor base={current ?? getRulePack()} versions={packs.map((p) => p.rulesVersion)} onCheck={checkPack} />

      {cand && (
        <div className="box" id="rule-check">
          <h1>Check {cand.pack.rulesVersion ?? "file"}</h1>
          {cand.errors.length > 0 ? (
            <>
              <p className="msg err">This file cannot be published:</p>
              <ul>{cand.errors.slice(0, 30).map((e, i) => <li key={i}>{e}</li>)}</ul>
            </>
          ) : (
            <>
              <p>{cand.changes.length ? `${cand.changes.length} change(s): ${changedYears.map((y) => (y === "settings" ? "settings" : `FY ${y}`)).join(", ")}.` : "No changes from the rules in use (only the version differs)."}</p>
              {cand.changes.length > 0 && (
                <table>
                  <thead><tr><th>FY</th><th>Item</th><th>Now</th><th>New</th></tr></thead>
                  <tbody>
                    {cand.changes.slice(0, 200).map((c, i) => (
                      <tr key={i}><td>{c.fy === "settings" ? "Settings" : c.fy}</td><td>{c.path || "(whole year)"}</td><td><code>{JSON.stringify(c.from) ?? "-"}</code></td><td><code>{JSON.stringify(c.to) ?? "-"}</code></td></tr>
                    ))}
                  </tbody>
                </table>
              )}
              {changedYears.some((y) => y !== "settings") && (
                <>
                  <h2>Tax payable on sample gross salaries (no other deductions), now and after</h2>
                  <table>
                    <thead><tr><th>FY</th><th>Regime</th>{SAMPLE_INCOMES.map((n) => <th key={n} className="num">{amt(n)}</th>)}</tr></thead>
                    <tbody>
                      {changedYears.filter((y) => y !== "settings").flatMap((fy) => (["old", "new"] as const).map((rg) => {
                        const cells = SAMPLE_INCOMES.map((n) => [tax(before, fy, rg, n), tax(cand.pack, fy, rg, n)] as const);
                        if (cells.every(([a, b]) => a === null && b === null)) return null;
                        return (
                          <tr key={fy + rg}>
                            <td>{fy}</td><td>{rg}</td>
                            {cells.map(([a, b], i) => (
                              <td key={i} className="num" style={a !== b ? { background: "#fef3c7" } : undefined}>
                                {a === b ? amt(a ?? 0) : `${a === null ? "-" : amt(a)} → ${b === null ? "-" : amt(b)}`}
                              </td>
                            ))}
                          </tr>
                        );
                      }))}
                    </tbody>
                  </table>
                </>
              )}
              <div className="row">
                <button disabled={busy} onClick={publish}>Publish {cand.pack.rulesVersion} to all apps</button>
                <button className="secondary" onClick={() => setCand(null)}>Cancel</button>
              </div>
            </>
          )}
        </div>
      )}

      <div className="box">
        <h1>Published versions</h1>
        <table>
          <thead><tr><th>Version</th><th>Published</th><th></th></tr></thead>
          <tbody>
            {packs.map((p, i) => (
              <tr key={p.rulesVersion}>
                <td>{p.rulesVersion}{i === 0 ? " (in use)" : ""}</td>
                <td>{new Date(p.publishedAt).toLocaleString("en-IN")}</td>
                <td>{i === 0 && <button className="link" onClick={() => withdraw(p.rulesVersion)}>Withdraw</button>}</td>
              </tr>
            ))}
            {!packs.length && <tr><td colSpan={3} className="muted">None yet. Publish the built-in rules first so every app starts from the same version.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
