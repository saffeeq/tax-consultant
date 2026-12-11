export const amt = (n: number) => Math.round(n).toLocaleString("en-IN");

/** "Assessment year 2026-27" before the Income-tax Act 2025; "Tax year 2026-27" from FY 2026-27. */
export function yearLabel(fy: string): string {
  if (fy >= "2026-27") return `Tax year ${fy}`;
  const start = Number(fy.slice(0, 4)) + 1;
  return `Financial year ${fy}, Assessment year ${start}-${String(start + 1).slice(2)}`;
}

/** Form numbers changed with the Income-tax Act 2025 (from FY 2026-27). */
export const form10E = (fy: string) => (fy >= "2026-27" ? "Form No. 39 (earlier Form 10E)" : "Form No. 10E");
