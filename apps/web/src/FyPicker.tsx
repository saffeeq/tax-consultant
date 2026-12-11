import { useEffect, useState } from "react";
import { carryOverYear, nextFy, prevFy } from "./carryOver";
import { daScales, type DaTable } from "./da";
import { employees as empStore, offices, salaries } from "./db";
import type { Office } from "./model";
import { ask } from "./platform";

const START = "start-next";

/** The financial year on the top bar: switch to another year, or start the next one from the last month's pay. */
export function FyPicker(props: { office: Office; daTables: DaTable[]; onChanged: () => void; readOnly?: boolean }) {
  const { office } = props;
  const [years, setYears] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    empStore.forOffice(office.id).then((list) => salaries.yearsFor(list.map((e) => e.id))).then((y) => live && setYears(y));
    return () => { live = false; };
  }, [office.id, office.fy]);

  if (props.readOnly) return <span className="fy-badge" title="Financial year of the open office">FY {office.fy}</span>;

  const all = [...new Set([...years, office.fy])].sort();
  const newest = all[all.length - 1]!;
  const next = nextFy(newest);
  const earlier = prevFy(all[0]!);
  const shown = [...all].reverse();

  async function pick(v: string) {
    if (v === START) return startNext();
    if (v === office.fy) return;
    await offices.put({ ...office, fy: v });
    props.onChanged();
  }

  async function startNext() {
    const list = await empStore.forOffice(office.id);
    if (!(await ask(`Start FY ${next} for ${office.name}? Each of the ${list.length} employees gets the basic pay and regular items (CCA, CA, GPF, LIC, SLI, GIS, GPAIS, Medisep, NPS) of their last month in FY ${newest} in every month of FY ${next}, with DA and HRA worked out at the new year's rates where they are known. TDS starts at zero. FY ${newest} stays as it is and you can switch back to it at any time.`))) return;
    setBusy(true);
    try {
      const scales = daScales(props.daTables, office.state, next);
      for (const e of list) {
        if (await salaries.get(e.id, next)) continue;
        const prev = await salaries.get(e.id, newest);
        const scaleIdx = prev?.daScale ?? e.daScale;
        const rates = scaleIdx >= 0 ? (scales[scaleIdx]?.rates ?? scales[0]?.rates) : undefined;
        await salaries.put(carryOverYear(prev, e.id, next, rates, prev?.hraRate ?? e.hraRate));
      }
      await offices.put({ ...office, fy: next });
      props.onChanged();
    } finally {
      setBusy(false);
    }
  }

  return (
    <select className="fy-badge" title="Financial year: choose another year, or start the next one" disabled={busy} value={office.fy} onChange={(e) => void pick(e.target.value)}>
      {shown.map((y) => <option key={y} value={y}>FY {y}</option>)}
      <option value={earlier}>FY {earlier} (earlier)</option>
      <option value={START}>+ Start FY {next}</option>
    </select>
  );
}
