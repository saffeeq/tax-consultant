import type { ReactNode } from "react";

export const rupees = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

export function Field(props: { label: string; children: ReactNode }) {
  return (
    <label>
      {props.label}
      {props.children}
    </label>
  );
}

export function Text(props: { label: string; value: string; onChange: (v: string) => void; upper?: boolean; invalid?: boolean; type?: string; placeholder?: string }) {
  return (
    <Field label={props.label}>
      <input
        type={props.type ?? "text"}
        value={props.value}
        placeholder={props.placeholder}
        className={props.invalid ? "bad" : undefined}
        onChange={(e) => props.onChange(props.upper ? e.target.value.toUpperCase() : e.target.value)}
      />
    </Field>
  );
}

export function Money(props: { value: number; onChange: (v: number) => void; label?: string }) {
  const input = (
    <input
      className="num"
      inputMode="numeric"
      value={props.value === 0 ? "" : String(props.value)}
      onChange={(e) => {
        const v = Number(e.target.value.replace(/[^0-9.-]/g, ""));
        props.onChange(Number.isFinite(v) ? v : 0);
      }}
    />
  );
  return props.label ? <Field label={props.label}>{input}</Field> : input;
}

export function Choice<T extends string>(props: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <Field label={props.label}>
      <select value={props.value} onChange={(e) => props.onChange(e.target.value as T)}>
        {props.options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function Message({ text, error }: { text: string; error?: boolean }) {
  return text ? <p className={`msg${error ? " err" : ""}`}>{text}</p> : null;
}

export function SaveStatus({ status }: { status: "" | "unsaved" | "saved" }) {
  return <span className="muted">{status === "unsaved" ? "Saving…" : status === "saved" ? "All changes saved" : ""}</span>;
}
