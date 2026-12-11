import { strFromU8, unzipSync } from "fflate";

export type CellValue = string | number | boolean | null;
export interface Workbook {
  sheets: { name: string; rows: CellValue[][] }[];
}

const unescape = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&");

/** Text of all <t> elements inside a fragment (handles rich text runs). */
const textOf = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => unescape(m[1]!)).join("");

const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];

export function colIndex(ref: string): number {
  const letters = ref.match(/^[A-Z]+/)?.[0] ?? "A";
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/**
 * Read the values of an .xlsx file (cached values for formulas). Older .xls files are not supported:
 * open them in Excel or LibreOffice and save as .xlsx first.
 */
export function readXlsx(data: Uint8Array): Workbook {
  if (data[0] !== 0x50 || data[1] !== 0x4b) {
    throw new Error("This is not an .xlsx file. Open it in Excel or LibreOffice and save it as .xlsx (Excel Workbook), then try again.");
  }
  const files = unzipSync(data, { filter: (f) => f.name.startsWith("xl/") && f.name.endsWith(".xml") || f.name.endsWith(".rels") });
  const get = (p: string) => (files[p] ? strFromU8(files[p]!) : "");

  const shared = [...get("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]!));
  const rels = new Map(
    [...get("xl/_rels/workbook.xml.rels").matchAll(/<Relationship\b[^>]*>/g)].map((m) => [attr(m[0], "Id"), attr(m[0], "Target")] as const),
  );
  const sheets = [...get("xl/workbook.xml").matchAll(/<sheet\b[^>]*>/g)].map((m) => {
    const name = unescape(attr(m[0], "name") ?? "");
    const target = rels.get(attr(m[0], "r:id")) ?? "";
    const path = target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;
    const rows: CellValue[][] = [];
    const xml = get(path);
    for (const rm of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const r = Number(attr(rm[0], "r") ?? rows.length + 1) - 1;
      const row: CellValue[] = [];
      let next = 0;
      for (const cm of (rm[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const tag = `<c${cm[1]}>`;
        const ref = attr(tag, "r");
        const c = ref ? colIndex(ref) : next;
        next = c + 1;
        const t = attr(tag, "t");
        const inner = cm[2] ?? "";
        const v = inner.match(/<v>([\s\S]*?)<\/v>/)?.[1];
        let value: CellValue = null;
        if (t === "s") value = v !== undefined ? shared[Number(v)] ?? "" : null;
        else if (t === "inlineStr") value = textOf(inner);
        else if (t === "str" || t === "e") value = v !== undefined ? unescape(v) : null;
        else if (t === "b") value = v === "1";
        else if (v !== undefined) value = Number(v);
        row[c] = value;
      }
      rows[r] = row;
    }
    for (let i = 0; i < rows.length; i++) rows[i] ??= [];
    return { name, rows };
  });
  return { sheets };
}
