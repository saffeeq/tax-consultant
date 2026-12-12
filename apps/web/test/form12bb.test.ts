import { describe, expect, it } from "vitest";
import { visibleClaims, type ClaimRow } from "../src/form12bb";

const set = <T,>(y: T) => y;
const rows: ClaimRow[] = [
  { kind: "head", sl: "1.", label: "HRA", level: 0 },
  { kind: "amt", key: "rent", label: "Rent", level: 1, amount: 0, set },
  { kind: "text", key: "landlordName", label: "Landlord", level: 1, text: "", set },
  { kind: "head", sl: "3.", label: "Interest", level: 0 },
  { kind: "amt", key: "interest", label: "Interest", level: 1, amount: 90000, set },
  { kind: "text", key: "lenderName", label: "Lender", level: 1, text: "", set },
  { kind: "head", sl: "4.", label: "Chapter VI-A", level: 0 },
  { kind: "head", label: "(A) 80C", level: 1 },
  { kind: "auto", key: "gpf", label: "GPF", level: 3, amount: 60000 },
  { kind: "amt", key: "tuition", label: "Tuition fees", level: 3, amount: 0, set },
  { kind: "head", label: "(B) Others", level: 1 },
  { kind: "amt", key: "80g", label: "80G", level: 3, amount: 0, set },
];

describe("Form 124 claims shown", () => {
  it("shows only claims with an amount, their particulars and headings", () => {
    expect(visibleClaims(rows, "old").map((r) => r.label)).toEqual(["Interest", "Interest", "Lender", "Chapter VI-A", "(A) 80C", "GPF"]);
  });
  it("shows tuition fees once it has an amount", () => {
    const r = rows.map((x) => (x.kind === "amt" && x.key === "tuition" ? { ...x, amount: 24000 } : x));
    expect(visibleClaims(r, "old").map((x) => x.label)).toContain("Tuition fees");
  });
  it("shows nothing in the new regime", () => {
    expect(visibleClaims(rows, "new")).toEqual([]);
  });
});
