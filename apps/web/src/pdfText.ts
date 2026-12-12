/** One piece of text on a PDF page, in page coordinates as seen on screen (x to the right, y downwards). */
export interface PdfItem {
  x: number;
  right: number;
  y: number;
  str: string;
}

/** One line of text: items at (nearly) the same height, left to right. */
export interface PdfLine {
  page: number;
  y: number;
  items: PdfItem[];
  text: string;
}

const ap = (x: number, y: number, m: number[]) => [x * m[0] + y * m[2] + m[4], x * m[1] + y * m[3] + m[5]];

/** Read the text of a PDF as lines. pdf.js is loaded only when a PDF is opened. */
export async function pdfLines(data: ArrayBuffer): Promise<PdfLine[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const worker = (await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
  const out: PdfLine[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const items: PdfItem[] = [];
    for (const it of tc.items) {
      if (!("str" in it) || !it.str.trim()) continue;
      // Rotated pages (SPARK bills are landscape) are turned upright with the viewport transform.
      const [x0, y0] = ap(it.transform[4], it.transform[5], vp.transform);
      const [a, b] = it.transform;
      const n = Math.hypot(a, b) || 1;
      const [x1] = ap(it.transform[4] + (it.width * a) / n, it.transform[5] + (it.width * b) / n, vp.transform);
      items.push({ x: Math.min(x0, x1), right: Math.max(x0, x1), y: y0, str: it.str.trim() });
    }
    out.push(...groupLines(items, p));
  }
  return out;
}

/** Put items into lines by height (within 3 points), top to bottom, each line left to right. */
export function groupLines(items: PdfItem[], page = 1): PdfLine[] {
  const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: PdfLine[] = [];
  for (const it of sorted) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - it.y) <= 3) last.items.push(it);
    else lines.push({ page, y: it.y, items: [it], text: "" });
  }
  for (const l of lines) {
    l.items.sort((a, b) => a.x - b.x);
    l.text = l.items.map((i) => i.str).join(" ");
  }
  return lines;
}
