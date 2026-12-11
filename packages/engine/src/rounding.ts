import type { RoundingMode } from "./types.js";

/** Default is no rounding: offices deduct TDS to the rupee, so rounding down never causes a short deduction. */
export function roundAmount(amount: number, mode: RoundingMode = "none"): number {
  if (amount <= 0) return 0;
  switch (mode) {
    case "nearest10":
      return Math.round(amount / 10) * 10;
    case "next10":
      return Math.ceil(amount / 10) * 10;
    default:
      return Math.round(amount);
  }
}
