import type { Employee } from "../model";

export function EmployeePicker(props: { employees: Employee[]; value: string | null; onPick: (id: string) => void }) {
  return (
    <select style={{ width: 320 }} value={props.value ?? ""} onChange={(e) => props.onPick(e.target.value)}>
      <option value="">Choose an employee</option>
      {props.employees.map((e) => <option key={e.id} value={e.id}>{e.name} {e.designation ? `(${e.designation})` : ""}</option>)}
    </select>
  );
}
