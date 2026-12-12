import { describe, expect, it } from "vitest";
import { bundledDaTables, daScales } from "../src/da";
import { newEmployee, newOffice, newSalaryYear } from "../src/model";
import { groupLines, type PdfItem } from "../src/pdfText";
import { parseInnerBill, parseSalaryDrawn } from "../src/spark";
import { applyDrawn, drawnMatches, officeMatch, payPattern, yearFromBill } from "../src/sparkImport";

// Text pieces placed as in SPARK PDFs (made-up people). Numbers are right-aligned under headings that start at the column's left edge.
const at = (y: number, x: number, str: string, w = str.length * 6): PdfItem => ({ x, right: x + w, y, str });
const row = (y: number, cells: [number, string][]) => cells.map(([right, s]) => at(y, right - s.length * 6, s));

function billLines() {
  const h = [["SL No", 22], ["Employee", 68], ["B Pay/L.Sal", 254], ["Basic Less", 328], ["DA", 402], ["HRA", 462], ["CCA", 522], ["PCA", 582], ["Gross", 883], ["SLI-SUB", 944], ["GPAIS_8", 1004], ["PFKWA", 1064], ["GIS", 1124], ["LIC", 1184], ["NPSindSt", 1245], ["Sty R DB", 1305], ["Bank R", 1365], ["NPSindLA", 1425], ["PF -Loan", 1485], ["Total", 1546]] as const;
  const items: PdfItem[] = [
    at(46, 739, "KERALA WATER AUTHORITY"), at(64, 707, "Rural Water Supply Sub Division Demo"),
    at(80, 604, "PAY AND ALLOWANCE IN RESPECT OF Establishment Salary Bill FOR November 2026"),
    ...h.map(([s, x]) => at(112, x, s)),
    at(146, 22, "Office Name/Code:- Rural Water Supply Section Alpha(41120001)"),
    at(163, 22, "Assistant Engineer (State 53900-118100) - Pre.Scale 40800 - 85000"),
    at(179, 58, "1 G90001"), at(179, 121, "( )DEMO PERSON A"),
    ...row(179, [[323, "57900"], [397, "53900"], [458, "21423"], [518, "0"], [578, "0"], [639, "280"], [940, "75603"], [1000, "600"], [1578, "600"]]),
    at(196, 22, "Lascar (State 23000-52600) - Pre.Scale 17000 - 37800"),
    at(212, 58, "2 G90002"), at(212, 121, "( 17706 )LONGNAME"),
    ...row(212, [[323, "23000"], [397, "21000"], [458, "8510"], [518, "1500"], [578, "0"], [639, "0"], [940, "31010"], [1000, "1000"], [1578, "1000"]]),
    at(222, 121, "DEMO K"),
    at(240, 22, "Office Name/Code:- Rural Water Supply Sub Division Demo(41120000)"),
    at(256, 22, "Head Clerk (State 38300-93400) - Pre.Scale 28500 - 66500"),
    at(272, 58, "3 G90003"), at(272, 121, "( )DEMO PERSON C"),
    ...row(272, [[323, "60700"], [397, "56700"], [458, "22459"], [518, "6070"], [578, "0"], [639, "0"], [940, "85229"], [1000, "1500"], [1060, "1000"], [1120, "5000"], [1180, "1300"], [1241, "699"], [1301, "200"], [1361, "3000"], [1421, "7000"], [1481, "300"], [1541, "2500"], [1578, "22499"]]),
    at(300, 22, "Total 141600"),
  ];
  return groupLines(items);
}

describe("SPARK inner bill", () => {
  const bill = parseInnerBill(billLines());

  it("reads offices, employees, month and pay by column", () => {
    expect(bill.month).toBe(8);
    expect(bill.fy).toBe("2026-27");
    expect(bill.drawingOffice).toBe("Rural Water Supply Sub Division Demo");
    expect(bill.offices.map((o) => [o.name, o.code, o.employees.length])).toEqual([
      ["Rural Water Supply Section Alpha", "41120001", 2],
      ["Rural Water Supply Sub Division Demo", "41120000", 1],
    ]);
    const [a, b] = bill.offices[0].employees;
    expect(a).toMatchObject({ pen: "G90001", name: "DEMO PERSON A", designation: "Assistant Engineer", scale: "53900-118100", basic: 57900, da: 21423, hra: 0, otherAllowances: 280, gross: 75603 });
    expect(b).toMatchObject({ pen: "G90002", name: "LONGNAME DEMO K", basic: 23000, hra: 1500 });
  });

  it("works out DA scale and HRA rate, and fills March to February with DA by month", () => {
    const scales = daScales(bundledDaTables, "Kerala", "2026-27");
    const [a, b] = bill.offices[0].employees;
    const c = bill.offices[1].employees[0];
    expect(payPattern(a, scales, bill.month)).toMatchObject({ daScale: 0, daRate: 0.37, hraRate: 0, hraAmount: 0 });
    expect(payPattern(b, scales, bill.month)).toMatchObject({ hraRate: 0, hraAmount: 1500 }); // not a usual rate: kept as an amount
    const pc = payPattern(c, scales, bill.month);
    expect(pc).toMatchObject({ daScale: 0, hraRate: 0.1 });
    const y = yearFromBill(newSalaryYear("e", "2026-27"), c, pc, scales, bill.month);
    expect(y.months.map((m) => m.basic)).toEqual(Array(12).fill(60700));
    expect(y.months[0].da).toBe(Math.round(60700 * 0.35)); // March: 35%
    expect(y.months[6].da).toBe(Math.round(60700 * 0.35)); // September
    expect(y.months[7].da).toBe(22459); // October: 37%, as in the bill
    expect(y.months.every((m) => m.hra === 6070)).toBe(true);
    // Recoveries: GPF (PF KWA), SLI, GIS, LIC every month; NPS with its arrear; GPAIS only in the bill's month;
    // society, bank, PF loan and TDS left out.
    expect(c.ded).toEqual({ gpf: 5000, sli: 1500, gis: 1300, lic: 699, nps: 200 + 300, gpais: 1000, medisep: 0, fbs: 0 });
    expect(y.months[0]).toMatchObject({ gpf: 5000, sli: 1500, gis: 1300, lic: 699, nps: 500, gpais: 0, others: 0, tds: 0 });
    expect(y.months.map((m) => m.gpais)).toEqual(y.months.map((_, i) => (i === 8 ? 1000 : 0)));
    const yb = yearFromBill(newSalaryYear("e2", "2026-27"), b, payPattern(b, scales, bill.month), scales, bill.month);
    expect(yb.months.every((m) => m.hra === 1500 && m.hraMode === "amt")).toBe(true);
  });

  it("puts FBS under Others as its own head", () => {
    const scales = daScales(bundledDaTables, "Kerala", "2026-27");
    const c = { ...bill.offices[1].employees[0] };
    c.ded = { ...c.ded, fbs: 400 };
    const y = yearFromBill(newSalaryYear("e", "2026-27"), c, payPattern(c, scales, bill.month), scales, bill.month);
    expect(y.otherHeads?.recoveries).toEqual(["FBS"]);
    expect(y.months.every((m) => m.others === 400 && m.othersItems?.FBS === 400)).toBe(true);
  });

  it("matches offices by code, name or abbreviation", () => {
    const bo = bill.offices[1];
    expect(officeMatch({ ...newOffice(), name: "x", sparkCode: "41120000" }, bo)).toBe(3);
    expect(officeMatch({ ...newOffice(), name: "RURAL WATER SUPPLY SUB DIVISION DEMO" }, bo)).toBe(2);
    expect(officeMatch({ ...newOffice(), name: "RWS SUB DIVISION" }, bo)).toBe(1);
    expect(officeMatch({ ...newOffice(), name: "GHSS DEMO" }, bo)).toBe(0);
  });
});

describe("SPARK salary drawn statement", () => {
  const h: [string, number][] = [["Mnth/Yr", 12], ["Basic", 41], ["D.A.", 65], ["D.Pay", 98], ["Allowance", 127], ["H.R.A.", 163], ["C.C.A.", 192], ["Gross", 221], ["PF", 249], ["S.L.I", 273], ["GIS/AI", 297], ["LIC", 321], ["GPAI", 350], ["PLI", 378], ["NPS", 407], ["P.Tax", 436], ["H.B.A.", 465], ["MediSe", 493], ["I.Tax", 522], ["Total", 551]];
  const month = (y: number, mm: string, v: string[]) =>
    [at(y, 18, mm), ...row(y, [61, 94, 122, 159, 188, 217, 245, 269, 293, 317, 346, 374, 403, 432, 461, 489, 518, 547, 583].map((r, i) => [r, v[i]] as [number, string]))];
  const items = [
    at(22, 203, "Salary Drawn Statement For 2026 - 2027"), at(37, 12, "[G90003 ] DEMO PERSON C"), at(37, 221, "Head Clerk"),
    ...h.map(([s, x]) => at(54, x, s)),
    ...month(70, "3/2026", ["59300", "20755", "0", "0", "5930", "0", "85985", "5000", "1500", "1200", "699", "0", "100", "0", "0", "0", "500", "2000", "11000"]),
    ...month(80, "10/2026", ["60700", "22459", "0", "0", "6070", "0", "89229", "5000", "1500", "1300", "699", "1000", "100", "0", "1250", "0", "500", "2000", "13349"]),
    at(100, 300, "LEAVE SURRENDER DRAWN"),
    ...[["Mnth/Yr", 12], ["Basic", 41], ["D.A.", 65], ["H.R.A.", 163], ["Gross", 221], ["I.Tax", 522]].map(([s, x]) => at(110, x as number, s as string)),
    at(120, 18, "3/2026"), ...row(120, [[61, "59300"], [94, "20755"], [188, "5930"], [245, "85985"], [547, "500"]]),
    at(140, 300, "SUMMARY OF ARREAR DRAWN DETAILS WHICH ARE NOT MERGED WITH SALARY"),
    ...[["Basic", 41], ["D.A.", 65], ["H.R.A.", 163], ["Gross", 221], ["NPS", 407], ["I.Tax", 522]].map(([s, x]) => at(150, x as number, s as string)),
    ...row(160, [[61, "10000"], [94, "3700"], [188, "1000"], [245, "14700"], [432, "0"], [547, "0"]]),
    at(180, 300, "EXCESS PAY DRAWN DETAILS WHICH ARE NOT MERGED WITH SALARY"),
    ...[["Basic", 41], ["D.A.", 65], ["Gross", 221]].map(([s, x]) => at(190, x as number, s as string)),
    ...row(200, [[61, "0"], [94, "0"], [245, "0"]]),
  ];
  const d = parseSalaryDrawn(groupLines(items));

  it("reads the person, months, surrender and arrears", () => {
    expect(d).toMatchObject({ pen: "G90003", name: "DEMO PERSON C", designation: "Head Clerk", fy: "2026-27" });
    expect(d.months.map((m) => m.month)).toEqual([0, 7]);
    expect(d.months[1]).toMatchObject({ basic: 60700, da: 22459, hra: 6070, gross: 89229, pf: 5000, gis: 1300, gpai: 1000, pli: 100, ptax: 1250, medisep: 500, tax: 2000 });
    expect(d.surrender).toEqual([expect.objectContaining({ month: 0, gross: 85985, tax: 500 })]);
    expect(d.arrears).toEqual([expect.objectContaining({ basic: 10000, da: 3700, hra: 1000, gross: 14700 })]);
    expect(d.excess).toEqual([]);
  });

  it("checks the employee and fills the year", () => {
    const emp = { ...newEmployee("o"), name: "DEMO PERSON C", pen: "G90003" };
    expect(drawnMatches(emp, d)).toMatchObject({ ok: true, how: "pen" });
    expect(drawnMatches({ ...emp, pen: "G11111" }, d).ok).toBe(false);
    expect(drawnMatches({ ...emp, pen: "" }, d)).toMatchObject({ ok: true, how: "name" });
    const rates = daScales(bundledDaTables, "Kerala", "2026-27")[0].rates;
    const y = applyDrawn(newSalaryYear("e", "2026-27"), d, rates);
    expect(y.months[7]).toMatchObject({ basic: 60700, da: 22459, daMode: "auto", hra: 6070, gpf: 5000, gpais: 1000, medisep: 500, tds: 2000 });
    expect(y.months[0].tds).toBe(2500);
    expect(y.months[0]).toMatchObject({ da: 20755, daMode: "auto" }); // 35% of 59,300 from the DA scale // surrender's income tax goes with that month
    expect(y.months[3].basic).toBe(0); // months not in the statement keep what was there
    expect(y.leaveSurrender).toBe(85985);
    expect(y.arrearItems).toEqual([expect.objectContaining({ label: "Arrear (SPARK)" })]);
    expect(y.arrears.basic).toBe(10000);
    expect(y.extras!.professionTax).toBe(1250);
    expect(y.extras!.more80C.pli).toBe(200);
    // Importing again replaces the SPARK arrear line instead of adding a second one.
    expect(applyDrawn(y, d, rates).arrearItems).toHaveLength(1);
  });
});
