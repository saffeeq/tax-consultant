import type { Category, Regime, RoundingMode } from "@tax-consultant/engine";

export const MONTHS = ["Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb"] as const;

export const EARNINGS = ["basic", "da", "hra", "cca", "ca", "other"] as const;
export const RECOVERIES = ["gpf", "lic", "sli", "gis", "gpais", "medisep", "nps", "others", "tds"] as const;
export type EarningKey = (typeof EARNINGS)[number];
export type RecoveryKey = (typeof RECOVERIES)[number];

export const LABELS: Record<EarningKey | RecoveryKey, string> = {
  basic: "Basic Pay", da: "DA", hra: "HRA", cca: "CCA", ca: "CA", other: "Other",
  gpf: "GPF", lic: "LIC", sli: "SLI", gis: "GIS", gpais: "GPAIS", medisep: "Medisep", nps: "NPS", others: "Others", tds: "TDS",
};

/** Recoveries that count towards section 80C. */
export const RECOVERIES_80C: RecoveryKey[] = ["gpf", "lic", "sli", "gis", "gpais"];

export interface Office {
  id: string;
  name: string;
  place: string;
  tan: string;
  address: string;
  district: string;
  pin: string;
  phone: string;
  email: string;
  state: string;
  officerName: string;
  officerDesignation: string;
  officerPan: string;
  fy: string;
  incomeRounding: RoundingMode;
  taxRounding: RoundingMode;
}

export interface Employee {
  id: string;
  officeId: string;
  name: string;
  designation: string;
  pan: string;
  pen: string;
  fatherName: string;
  gender: "male" | "female";
  category: Exclude<Category, "female">;
  regime: Regime;
  residence: "rented" | "owned";
  metro: boolean;
  /** Index of the DA scale in the state's DA table for the year. */
  daScale: number;
}

export type MonthRow = Record<EarningKey | RecoveryKey, number> & { daRate: number };

export interface SalaryYear {
  /** `${employeeId}:${fy}` */
  id: string;
  employeeId: string;
  fy: string;
  months: MonthRow[];
  arrears: MonthRow;
  deferred: number;
  festivalAllowance: number;
  leaveSurrender: number;
  refundOfExcess: number;
  rentPaid: number;
}

export const emptyRow = (): MonthRow =>
  ({ daRate: 0, ...Object.fromEntries([...EARNINGS, ...RECOVERIES].map((k) => [k, 0])) }) as MonthRow;

export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);

export function newOffice(fy = "2026-27"): Office {
  return {
    id: newId(), name: "", place: "", tan: "", address: "", district: "", pin: "", phone: "", email: "", state: "Kerala",
    officerName: "", officerDesignation: "", officerPan: "", fy, incomeRounding: "none", taxRounding: "none",
  };
}

export function newEmployee(officeId: string): Employee {
  return {
    id: newId(), officeId, name: "", designation: "", pan: "", pen: "", fatherName: "", gender: "male", category: "general",
    regime: "new", residence: "owned", metro: false, daScale: 0,
  };
}

export function newSalaryYear(employeeId: string, fy: string): SalaryYear {
  return {
    id: `${employeeId}:${fy}`, employeeId, fy, months: MONTHS.map(emptyRow), arrears: emptyRow(),
    deferred: 0, festivalAllowance: 0, leaveSurrender: 0, refundOfExcess: 0, rentPaid: 0,
  };
}

export const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const TAN_RE = /^[A-Z]{4}[0-9]{5}[A-Z]$/;
