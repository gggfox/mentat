export type FixturePage = { text: string };
export type FixtureChapter = { title: string; page: number };

/**
 * Builds a small PDF in memory. Each page has text that the builder wraps into lines, or no text when the string is empty.
 * `chapters` adds chapter data that points at pages (from 0).
 */
export function buildPdf(
  pages: readonly string[],
  chapters: readonly FixtureChapter[] = []
): Uint8Array {
  const objects: string[] = [];
  const add = (body: string) => objects.push(body) && objects.length;

  const catalog = add("");
  const pagesRoot = add("");
  const font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const pageIds: number[] = [];
  for (const text of pages) {
    const lines = (text.replace(/[()\\]/g, "").match(/.{1,80}(\s|$)/g) ?? []).map(
      (line) => `(${line.trim()}) Tj 0 -14 Td`
    );
    const stream = text ? `BT /F1 12 Tf 50 740 Td ${lines.join(" ")} ET` : "";
    const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    pageIds.push(
      add(
        `<< /Type /Page /Parent ${pagesRoot} 0 R /MediaBox [0 0 612 792] /Contents ${content} 0 R /Resources << /Font << /F1 ${font} 0 R >> >> >>`
      )
    );
  }

  let outlines = "";
  if (chapters.length > 0) {
    const root = add("");
    const itemIds = chapters.map(() => add(""));
    chapters.forEach((chapter, i) => {
      const links = [
        i > 0 ? `/Prev ${itemIds[i - 1]} 0 R` : "",
        i < chapters.length - 1 ? `/Next ${itemIds[i + 1]} 0 R` : "",
      ].join(" ");
      objects[itemIds[i] - 1] =
        `<< /Title (${chapter.title.replace(/[()\\]/g, "")}) /Parent ${root} 0 R ${links} /Dest [${pageIds[chapter.page]} 0 R /Fit] >>`;
    });
    objects[root - 1] =
      `<< /Type /Outlines /First ${itemIds[0]} 0 R /Last ${itemIds.at(-1)} 0 R /Count ${chapters.length} >>`;
    outlines = `/Outlines ${root} 0 R`;
  }
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${pagesRoot} 0 R ${outlines} >>`;
  objects[pagesRoot - 1] =
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) out += `${String(offset).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}
