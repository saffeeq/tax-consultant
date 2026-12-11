import { useEffect, useRef, useState } from "react";
import { salaries } from "../db";
import { newSalaryYear, withDefaults, type Employee, type SalaryYear } from "../model";

type Year = ReturnType<typeof withDefaults>;

/**
 * Load and change one employee's salary year (which also holds deductions and 10E arrears).
 * Changes are saved automatically half a second after the last edit, and when the screen closes.
 */
export function useSalaryYear(emp: Employee | null, fy: string) {
  const [year, setYear] = useState<Year | null>(null);
  const [status, setStatus] = useState<"" | "unsaved" | "saved">("");
  const pending = useRef<Year | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  const flush = () => {
    clearTimeout(timer.current);
    const y = pending.current;
    pending.current = null;
    if (y) return salaries.put(y).then(() => setStatus("saved"));
  };

  useEffect(() => {
    setStatus("");
    if (!emp) return setYear(null);
    let live = true;
    salaries.get(emp.id, fy).then((s) => live && setYear(withDefaults(s ?? newSalaryYear(emp.id, fy))));
    return () => {
      live = false;
      void flush();
    };
  }, [emp?.id, fy]);

  return {
    year,
    status,
    /** Save now (changes are saved automatically too). */
    save: () => flush() ?? Promise.resolve(),
    change(y: SalaryYear) {
      const next = withDefaults(y);
      setYear(next);
      setStatus("unsaved");
      pending.current = next;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), 500);
    },
  };
}
