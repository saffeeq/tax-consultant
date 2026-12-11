import { getRulePack, type ReportKey } from "@tax-consultant/engine";
import { LABELS } from "./model";

/** Reports shown when the admin has not chosen. Form 16 / 130 comes from TRACES, so it is off until the admin turns it on. */
export const DEFAULT_REPORTS: Record<ReportKey, boolean> = {
  statement: true, relief: true, consolidated: true, annexure: true, form16: false, form12bb: true,
};

export const REPORT_NAMES: Record<ReportKey, string> = {
  statement: "Income tax statement",
  relief: "Form 10E / Form 39 (relief u/s 89)",
  consolidated: "Consolidated statement",
  annexure: "Annexure II (24Q / Form 138)",
  form16: "Form 16 / Form 130 (normally downloaded from TRACES)",
  form12bb: "Form 12BB / Form 124",
};

export const reportOn = (k: ReportKey): boolean => getRulePack().app?.reports?.[k] ?? DEFAULT_REPORTS[k];

/** Built-in names of salary heads, before any change by the admin. */
export const DEFAULT_LABELS: Record<string, string> = { ...LABELS };

/** Statement lines whose names the admin can change. */
export const STATEMENT_HEADS: Record<string, string> = {
  "st.gross": "1. Gross salary",
  "st.hra": "2. Less: HRA exempt u/s 10(13A)",
  "st.sec10": "3. Less: other exemptions u/s 10",
  "st.std": "4. Less: standard deduction",
  "st.pt": "5. Less: profession tax",
  "st.salaries": "6. Income chargeable under the head Salaries",
  "st.house": "7. Income from house property",
  "st.other": "8. Income from other sources",
  "st.gti": "9. Gross total income",
  "st.via": "10. Deductions under Chapter VI-A",
  "st.dedTotal": "Total deductions",
  "st.ti": "11. Total income",
  "st.tax": "12. Tax on total income",
  "st.87a": "13. Less: rebate u/s 87A",
  "st.surcharge": "14. Add: surcharge",
  "st.cess": "15. Add: health and education cess",
  "st.totalTax": "16. Total tax",
  "st.relief": "17. Less: relief u/s 89(1)",
  "st.payable": "18. Tax payable",
  "st.paid": "19. Tax deducted from salary",
  "st.balance": "20. Balance tax to be deducted",
  "st.excess": "20. Excess tax deducted",
};

/** The name to show for a head: the admin's name if one is published, else the built-in one. */
export function heading(key: string, fallback?: string): string {
  const v = getRulePack().app?.labels?.[key]?.trim();
  return v || fallback || STATEMENT_HEADS[key] || DEFAULT_LABELS[key] || key;
}

/** Put the admin's names of salary heads into LABELS, which every screen uses. Call after the rules change. */
export function applyAppSettings() {
  for (const k of Object.keys(DEFAULT_LABELS)) (LABELS as Record<string, string>)[k] = heading(k, DEFAULT_LABELS[k]);
}

export const otherHeads = () => ({
  earnings: getRulePack().app?.otherEarnings ?? [],
  recoveries: getRulePack().app?.otherRecoveries ?? [],
});
