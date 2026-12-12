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
  /** SPARK office code (from an inner bill), used to find this office again on the next import. */
  sparkCode?: string;
  incomeRounding: RoundingMode;
  taxRounding: RoundingMode;
  /** Receipt numbers of the quarterly TDS statements (24Q / Form 138), Q1 to Q4. */
  receiptNos?: string[];
  /** Receipt numbers for each financial year (receiptNos above is from before offices kept several years). */
  receiptsByFy?: Record<string, string[]>;
}

/** Receipt numbers of the quarterly statements for the office's open year. */
export function receiptsFor(office: Office, fy = office.fy): string[] {
  return office.receiptsByFy?.[fy] ?? office.receiptNos ?? ["", "", "", ""];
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
  /** HRA as a fraction of basic pay (0.10, 0.08, 0.06, 0.04); 0 or missing means HRA is typed by hand. */
  hraRate?: number;
  /** Period with this employer in the year (dd/mm/yyyy); blank means the whole year. */
  fromDate?: string;
  toDate?: string;
  /** Financial years in which these details were saved from the Employees tab (marked in the list). */
  savedFys?: string[];
}

/**
 * How a DA or HRA cell gets its amount: "auto" from the rate chosen in the column header,
 * "pct" from a percentage typed in the cell (kept in daRate / hraRate), "amt" an amount typed by hand.
 * Missing means "amt" when the cell has an amount (older data), otherwise "auto".
 */
export type CellMode = "auto" | "pct" | "amt";

export type MonthRow = Record<EarningKey | RecoveryKey, number> & {
  /** Amounts of the named heads under "Other" earnings / "Others" recoveries; other / others hold their total. */
  otherItems?: Record<string, number>;
  othersItems?: Record<string, number>;
  daRate: number; daMode?: CellMode; hraRate?: number; hraMode?: CellMode };

/** One arrear paid during the year (pay revision, DA arrear, ...), entered head by head as in the Excel tool. */
export interface ArrearItem {
  label: string;
  row: MonthRow;
}

export interface SalaryYear {
  /** `${employeeId}:${fy}` */
  id: string;
  employeeId: string;
  fy: string;
  months: MonthRow[];
  /** Sum of arrearItems when they are entered; older data has only this row. */
  arrears: MonthRow;
  arrearItems?: ArrearItem[];
  /** Heads (from the admin's list) shown as their own columns under "Other" earnings and "Others" recoveries. */
  otherHeads?: { earnings: string[]; recoveries: string[] };
  /** DA scale chosen in the DA column header for this year; missing means the employee's DA scale, -1 means none. */
  daScale?: number;
  /** HRA rate chosen in the HRA column header for this year; missing means the employee's HRA rate. */
  hraRate?: number;
  deferred: number;
  festivalAllowance: number;
  leaveSurrender: number;
  refundOfExcess: number;
  rentPaid: number;
  /** Month (0 = March salary ... 11 = February salary) with which arrears and lump sums were paid. Default 11. */
  lumpSumMonth?: number;
  /** Other income, deductions and other details for the statement. Older backups may not have it. */
  extras?: YearExtras;
  /** Arrears that relate to earlier years, for Form 10E (Form 39 from FY 2026-27). */
  arrearYears?: ArrearEntry[];
  /** Pages (other, form12bb, relief) where Save or Save & Next was pressed for this year: marked in the employee list. */
  savedIn?: string[];
}

export interface YearExtras {
  /** Employer's contribution to NPS: added to salary and allowed under 80CCD(2). */
  employerNps: number;
  professionTax: number;
  section10: { ltc: number; gratuity: number; commutedPension: number; leaveEncashment: number; other: number };
  house: { selfOccupiedInterest: number; letOutRent: number; municipalTax: number; letOutInterest: number };
  otherIncome: { fdInterest: number; sbInterest: number; familyPension: number; other: number };
  /** 80C items paid outside salary (salary recoveries GPF, LIC, SLI, GIS, GPAIS are added automatically). */
  more80C: { pli: number; tuition: number; housingPrincipal: number; ppf: number; other: number };
  sec80CCC: number;
  sec80CCD1B: number;
  sec80D: number;
  sec80DD: number;
  sec80DDB: number;
  sec80E: number;
  sec80EEA: number;
  sec80G: number;
  sec80GGC: number;
  sec80TTA: number;
  sec80U: number;
  tdsOther: number;
  /** For Form 12BB / 124 and Annexure II. */
  landlordName: string;
  landlordAddress: string;
  landlordPan: string;
  lenderName: string;
  lenderAddress: string;
  lenderPan: string;
  ltcDetails: string;
  /** Evidence / particulars typed against each Form 12BB (124) claim, by claim key. */
  evidence?: Record<string, string>;
  // ---- Other income and deductions screen (all optional: older data has none) ----
  /** Fixed deposits: interest received and tax deducted by the bank. Their totals feed otherIncome.fdInterest and fdTds. */
  fdRows?: FdRow[];
  fdTds?: number;
  /** Value of perquisites (section 17(2)), added to salary. */
  perquisites?: number;
  /** Salary received from another employer during the year. */
  otherEmployerSalary?: number;
  /** Which extra housing loan deduction the 80EEA amount is claimed under. */
  housingExtraKind?: "80EE" | "80EEA";
  /** Months (0 = March ... 11 = February) for which rent was paid; HRA of those months only counts. */
  rentFrom?: number;
  rentTo?: number;
  /** Chapter VI-A deductions typed as section + description + amount; totals feed the section fields. */
  reliefRows?: ReliefRow[];
  disability80U?: { on: boolean; severe: boolean };
  disability80DD?: { on: boolean; severe: boolean };
  /** Health insurance and checkups under 80D; the allowed total (with Medisep) feeds sec80D. */
  mediclaim?: Mediclaim;
}

export interface FdRow { bank: string; interest: number; tds: number }
export const RELIEF_SECTIONS = ["80CCC", "80DDB", "80E", "80G", "80GGC", "80TTA", "80TTB"] as const;
export type ReliefSection = (typeof RELIEF_SECTIONS)[number];
export interface ReliefRow { section: ReliefSection; description: string; amount: number }
export interface MediclaimRow { who: "self" | "parents"; kind: "insurance" | "checkup"; label: string; amount: number }
export interface Mediclaim { selfSenior: boolean; parentsSenior: boolean; rows: MediclaimRow[] }

export interface ArrearEntry {
  fy: string;
  regime: Regime;
  /** Total income of that year as originally assessed, without these arrears. */
  totalIncome: number;
  arrears: number;
}

export function newExtras(): YearExtras {
  return {
    employerNps: 0, professionTax: 0,
    section10: { ltc: 0, gratuity: 0, commutedPension: 0, leaveEncashment: 0, other: 0 },
    house: { selfOccupiedInterest: 0, letOutRent: 0, municipalTax: 0, letOutInterest: 0 },
    otherIncome: { fdInterest: 0, sbInterest: 0, familyPension: 0, other: 0 },
    more80C: { pli: 0, tuition: 0, housingPrincipal: 0, ppf: 0, other: 0 },
    sec80CCC: 0, sec80CCD1B: 0, sec80D: 0, sec80DD: 0, sec80DDB: 0, sec80E: 0, sec80EEA: 0, sec80G: 0, sec80GGC: 0,
    sec80TTA: 0, sec80U: 0, tdsOther: 0,
    landlordName: "", landlordAddress: "", landlordPan: "", lenderName: "", lenderAddress: "", lenderPan: "", ltcDetails: "",
  };
}

/** Fill in parts that a salary year saved by an older version does not have. */
export function withDefaults(y: SalaryYear): SalaryYear & { extras: YearExtras; arrearYears: ArrearEntry[] } {
  const base = newExtras();
  const e = y.extras ?? base;
  return {
    ...y,
    extras: {
      ...base, ...e,
      section10: { ...base.section10, ...e.section10 },
      house: { ...base.house, ...e.house },
      otherIncome: { ...base.otherIncome, ...e.otherIncome },
      more80C: { ...base.more80C, ...e.more80C },
    },
    arrearYears: y.arrearYears ?? [],
  };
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
    extras: newExtras(), arrearYears: [],
  };
}

export const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const TAN_RE = /^[A-Z]{4}[0-9]{5}[A-Z]$/;
