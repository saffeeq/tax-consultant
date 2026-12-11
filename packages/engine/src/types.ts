export type Regime = "old" | "new";
export type Category = "general" | "female" | "senior" | "superSenior";
export type RoundingMode = "none" | "nearest10" | "next10";

export interface Slab {
  /** Upper end of the band in rupees; null for the top band. */
  upTo: number | null;
  rate: number;
}

export interface SurchargeBand {
  /** Surcharge applies when total income is above this amount. */
  above: number;
  rate: number;
}

export interface Rebate87A {
  max: number;
  incomeLimit: number;
  /** New regime from FY 2023-24: tax just above the limit cannot exceed the income above it. */
  marginalRelief: boolean;
}

export interface RegimeRules {
  slabs: Partial<Record<Category, Slab[]>> & { general: Slab[] };
  surcharge: SurchargeBand[];
  cess: number;
  rebate87A: Rebate87A | null;
  standardDeduction: number;
  seniorAge: number;
  /** Rebates the user types in (e.g. sections 88, 88B, 88C before FY 2005-06). */
  manualRebates: string[];
  limits?: DeductionLimits;
}

export interface DeductionLimits {
  sec80C?: number;
  sec80CCD1B?: number;
  sec80CCD2Pct?: number;
  sec80D?: { self: number; selfSenior: number; parents: number; parentsSenior: number };
  sec80DD?: { normal: number; severe: number };
  sec80DDB?: { normal: number; senior: number };
  sec80U?: { normal: number; severe: number };
  sec80TTA?: number;
  sec80TTB?: number;
  selfOccupiedInterest?: number;
  familyPension57iia?: number;
  professionTaxMax?: number;
  hraMetroPct?: number;
  hraNonMetroPct?: number;
}

export interface YearRules {
  old: RegimeRules;
  new?: RegimeRules;
  /** Set when a value still needs checking against a primary source. */
  checkNote?: string;
}

export interface RulePack {
  schemaVersion: number;
  rulesVersion: string;
  years: Record<string, YearRules>;
  /** Settings the admin chooses for every app (published with the rules). Optional: older packs have none. */
  app?: AppSettings;
}

/** Reports the apps can show; the admin can switch each one off. */
export type ReportKey = "statement" | "relief" | "consolidated" | "annexure" | "form16" | "form12bb";

export interface DaScaleRates {
  name: string;
  /** Fraction of basic pay for each salary month, March to February. */
  rates: number[];
}

export interface AppSettings {
  reports?: Partial<Record<ReportKey, boolean>>;
  /** DA rates by state and year; they replace the tables built into the apps for the years given. */
  daTables?: { state: string; years: Record<string, DaScaleRates[]> }[];
  /** Names shown for salary heads and statement lines, by key; blank or missing keeps the built-in name. */
  labels?: Record<string, string>;
  /** Heads offered for "Other" earnings and "Others" recoveries on the salary page. */
  otherEarnings?: string[];
  otherRecoveries?: string[];
}
