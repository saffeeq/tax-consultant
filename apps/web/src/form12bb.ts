import type { Employee, YearExtras } from "./model";
import { managedByRows } from "./otherIncome";
import type { FullYear } from "./reports";

/** One line of Form 12BB / 124. Lines deducted from salary fill in by themselves; the rest are typed. */
export type ClaimRow =
  | { kind: "head"; sl?: string; label: string; level: number }
  | { kind: "auto"; key: string; label: string; level: number; amount: number; from?: string }
  | { kind: "amt"; key: string; label: string; level: number; amount: number; set: (y: FullYear, v: number) => FullYear }
  | { kind: "text"; key: string; label: string; level: number; text: string; set: (y: FullYear, v: string) => FullYear };

const ex = (y: FullYear, patch: Partial<YearExtras>): FullYear => ({ ...y, extras: { ...y.extras, ...patch } });

export function salaryDeductions(y: FullYear) {
  const rows = [...y.months, y.arrears];
  const sum = (k: "gpf" | "lic" | "sli" | "gis" | "gpais" | "nps" | "medisep") => rows.reduce((t, r) => t + (r[k] || 0), 0);
  return { lic: sum("lic"), gpf: sum("gpf"), sli: sum("sli"), gis: sum("gis"), gpais: sum("gpais"), nps: sum("nps"), medisep: sum("medisep") };
}

export function claimRows(y: FullYear, emp: Employee): ClaimRow[] {
  const x = y.extras;
  const d = salaryDeductions(y);
  const m = x.more80C;
  // Amounts worked out on the Other income screen (rows, mediclaim, disability) are shown, not typed, here.
  const managed = managedByRows(x) as Set<string>;
  if (x.mediclaim) managed.add("sec80D");
  if (x.disability80U) managed.add("sec80U");
  if (x.disability80DD) managed.add("sec80DD");
  const FIELD: Record<string, string> = { "80ccc": "sec80CCC", "80ddb": "sec80DDB", "80e": "sec80E", "80g": "sec80G", "80ggc": "sec80GGC", "80tta": "sec80TTA", "80d": "sec80D", "80dd": "sec80DD", "80u": "sec80U" };
  const amt = (key: string, label: string, level: number, amount: number, set: (y: FullYear, v: number) => FullYear): ClaimRow =>
    FIELD[key] && managed.has(FIELD[key]!) ? { kind: "auto", key, label, level, amount, from: "Other income & deductions" } : { kind: "amt", key, label, level, amount, set };
  const text = (key: string, label: string, level: number, t: string, set: (y: FullYear, v: string) => FullYear): ClaimRow => ({ kind: "text", key, label, level, text: t, set });
  const auto = (key: string, label: string, level: number, amount: number): ClaimRow => ({ kind: "auto", key, label, level, amount });
  const rows: ClaimRow[] = [{ kind: "head", sl: "1.", label: "House Rent Allowance", level: 0 }];
  if (emp.residence === "rented") {
    rows.push(
      amt("rent", "Rent paid to the landlord", 1, y.rentPaid, (y, v) => ({ ...y, rentPaid: v })),
      text("landlordName", "Name of the landlord", 1, x.landlordName, (y, v) => ex(y, { landlordName: v })),
      text("landlordAddress", "Address of the landlord", 1, x.landlordAddress, (y, v) => ex(y, { landlordAddress: v })),
      text("landlordPan", "PAN of the landlord (if rent is above Rs. 1 lakh)", 1, x.landlordPan, (y, v) => ex(y, { landlordPan: v.toUpperCase() })),
    );
  }
  rows.push(
    { kind: "head", sl: "2.", label: "Leave travel concession or assistance", level: 0 },
    amt("ltc", "Amount of LTC claimed", 1, x.section10.ltc, (y, v) => ex(y, { section10: { ...y.extras.section10, ltc: v } })),
    { kind: "head", sl: "3.", label: "Deduction of interest on borrowing", level: 0 },
    amt("interest", "Interest payable / paid to the lender", 1, x.house.selfOccupiedInterest, (y, v) => ex(y, { house: { ...y.extras.house, selfOccupiedInterest: v } })),
    text("lenderName", "Name of the lender", 1, x.lenderName, (y, v) => ex(y, { lenderName: v })),
    text("lenderAddress", "Address of the lender", 1, x.lenderAddress, (y, v) => ex(y, { lenderAddress: v })),
    text("lenderPan", "PAN of the lender", 1, x.lenderPan, (y, v) => ex(y, { lenderPan: v.toUpperCase() })),
    { kind: "head", sl: "4.", label: "Deduction under Chapter VI-A", level: 0 },
    { kind: "head", label: "(A) Section 80C, 80CCC and 80CCD", level: 1 },
    { kind: "head", label: "(i) Section 80C", level: 2 },
    auto("lic", "LIC deducted from salary", 3, d.lic),
    auto("gpf", "Contribution towards GPF", 3, d.gpf),
    auto("sli", "SLI", 3, d.sli),
    auto("gis", "GIS", 3, d.gis),
    auto("gpais", "GPAIS", 3, d.gpais),
    amt("pli", "PLI", 3, m.pli, (y, v) => ex(y, { more80C: { ...y.extras.more80C, pli: v } })),
    amt("tuition", "Tuition fees", 3, m.tuition, (y, v) => ex(y, { more80C: { ...y.extras.more80C, tuition: v } })),
    amt("principal", "Housing loan principal", 3, m.housingPrincipal, (y, v) => ex(y, { more80C: { ...y.extras.more80C, housingPrincipal: v } })),
    amt("ppf", "PPF", 3, m.ppf, (y, v) => ex(y, { more80C: { ...y.extras.more80C, ppf: v } })),
    amt("other80c", "Other 80C (LIC paid directly, NSC, ELSS, Sukanya etc.)", 3, m.other, (y, v) => ex(y, { more80C: { ...y.extras.more80C, other: v } })),
    { kind: "head", label: "(ii) Section 80CCC", level: 2 },
    amt("80ccc", "Pension fund", 3, x.sec80CCC, (y, v) => ex(y, { sec80CCC: v })),
    { kind: "head", label: "(iii) Section 80CCD", level: 2 },
    auto("nps", "NPS deducted from salary (80CCD(1))", 3, d.nps),
    amt("80ccd1b", "Additional NPS (80CCD(1B))", 3, x.sec80CCD1B, (y, v) => ex(y, { sec80CCD1B: v })),
    { kind: "head", label: "(B) Other sections (e.g. 80D, 80E, 80G, 80TTA, etc.) under Chapter VI-A", level: 1 },
    auto("medisep", "80D: Medisep deducted from salary", 3, d.medisep),
    amt("80d", "80D: other health insurance", 3, x.sec80D, (y, v) => ex(y, { sec80D: v })),
    amt("80dd", "80DD: disabled dependant", 3, x.sec80DD, (y, v) => ex(y, { sec80DD: v })),
    amt("80ddb", "80DDB: specified diseases", 3, x.sec80DDB, (y, v) => ex(y, { sec80DDB: v })),
    amt("80e", "80E: education loan interest", 3, x.sec80E, (y, v) => ex(y, { sec80E: v })),
    amt("80eea", "80EEA: housing loan interest", 3, x.sec80EEA, (y, v) => ex(y, { sec80EEA: v })),
    amt("80g", "80G: donations", 3, x.sec80G, (y, v) => ex(y, { sec80G: v })),
    amt("80ggc", "80GGC: donations to political parties", 3, x.sec80GGC, (y, v) => ex(y, { sec80GGC: v })),
    amt("80tta", "80TTA / 80TTB: interest", 3, x.sec80TTA, (y, v) => ex(y, { sec80TTA: v })),
    amt("80u", "80U: person with disability", 3, x.sec80U, (y, v) => ex(y, { sec80U: v })),
  );
  return rows;
}

export const evidenceOf = (y: FullYear, key: string) => (key === "ltc" ? y.extras.ltcDetails : y.extras.evidence?.[key] ?? "");
export const setEvidence = (y: FullYear, key: string, v: string): FullYear =>
  key === "ltc" ? ex(y, { ltcDetails: v }) : ex(y, { evidence: { ...y.extras.evidence, [key]: v } });

/**
 * The lines worth showing on Form 124 / 12BB: only claims that have an amount, with their particulars
 * (landlord, lender) and the headings above them. Under the new regime none of these deductions apply,
 * so nothing is shown.
 */
export function visibleClaims(rows: ClaimRow[], regime: Employee["regime"]): ClaimRow[] {
  if (regime === "new") return [];
  const keep = rows.map(() => false);
  let groupHasAmount = false;
  rows.forEach((r, i) => {
    if (r.kind === "head") {
      groupHasAmount = false;
      return;
    }
    if (r.kind === "text") keep[i] = groupHasAmount || !!r.text.trim();
    else {
      keep[i] = r.amount > 0;
      groupHasAmount = keep[i]!;
    }
  });
  // A heading stays when something under it (before the next heading at its level or above) stays.
  rows.forEach((r, i) => {
    if (r.kind !== "head") return;
    for (let j = i + 1; j < rows.length; j++) {
      const s = rows[j]!;
      if (s.kind === "head" && s.level <= r.level) break;
      if (s.kind !== "head" && keep[j]) {
        keep[i] = true;
        break;
      }
    }
  });
  return rows.filter((_, i) => keep[i]);
}
