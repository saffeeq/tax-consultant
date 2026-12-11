import { listYears } from "@tax-consultant/engine";
import { ask, FROM_HERE } from "../platform";
import { useState } from "react";
import { offices } from "../db";
import { newOffice, TAN_RE, type Office } from "../model";
import { Choice, Message, Text } from "../ui";

export function OfficeScreen(props: { office: Office | null; all: Office[]; onSaved: (o: Office) => void; onDeleted: () => void }) {
  const [o, setO] = useState<Office>(props.office ?? newOffice());
  const [msg, setMsg] = useState({ text: "", error: false });
  const set = <K extends keyof Office>(k: K) => (v: Office[K]) => setO({ ...o, [k]: v });
  const years = listYears().filter((y) => y >= "2020-21").reverse();
  const isNew = !props.all.some((x) => x.id === o.id);

  async function save() {
    if (!o.name.trim()) return setMsg({ text: "Enter the office name.", error: true });
    if (o.tan && !TAN_RE.test(o.tan)) return setMsg({ text: "TAN should look like ABCD12345E.", error: true });
    await offices.put(o);
    setMsg({ text: "Saved.", error: false });
    props.onSaved(o);
  }

  async function remove() {
    if (!(await ask(`Delete ${o.name} and all its staff and salary data ${FROM_HERE}?`))) return;
    await offices.remove(o.id);
    props.onDeleted();
  }

  return (
    <div className="box">
      <h1>{isNew ? "New office" : "Office details"}</h1>
      <div className="grid2">
        <Text label="Office or school name" value={o.name} onChange={set("name")} />
        <Text label="Place" value={o.place} onChange={set("place")} />
        <Text label="TAN" value={o.tan} onChange={set("tan")} upper invalid={!!o.tan && !TAN_RE.test(o.tan)} />
        <Text label="Address" value={o.address} onChange={set("address")} />
        <Text label="District" value={o.district} onChange={set("district")} />
        <Text label="PIN" value={o.pin} onChange={set("pin")} />
        <Text label="Phone" value={o.phone} onChange={set("phone")} />
        <Text label="Email" value={o.email} onChange={set("email")} />
        <Text label="State" value={o.state} onChange={set("state")} />
        <Text label="Drawing officer (name)" value={o.officerName} onChange={set("officerName")} />
        <Text label="Drawing officer (designation)" value={o.officerDesignation} onChange={set("officerDesignation")} />
        <Text label="Drawing officer (PAN)" value={o.officerPan} onChange={set("officerPan")} upper />
        <Choice label="Financial year" value={o.fy} options={years.map((y) => [y, `FY ${y}`] as [string, string])} onChange={set("fy")} />
        <Choice
          label="Round total income"
          value={o.incomeRounding}
          options={[["none", "No rounding"], ["nearest10", "Nearest ₹10"], ["next10", "Next ₹10"]]}
          onChange={set("incomeRounding")}
        />
        <Choice
          label="Round tax"
          value={o.taxRounding}
          options={[["none", "No rounding (recommended for TDS)"], ["nearest10", "Nearest ₹10"], ["next10", "Next ₹10"]]}
          onChange={set("taxRounding")}
        />
      </div>
      <div className="row">
        <button onClick={save}>Save office</button>
        {!isNew && <button className="danger" onClick={remove}>Delete office</button>}
      </div>
      <Message {...msg} />
    </div>
  );
}
