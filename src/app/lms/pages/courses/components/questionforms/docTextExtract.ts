// ─────────────────────────────────────────────────────────────────────────────
// Client-side "document -> plain text" for the Add Question via -> Document flows.
//
// Trainers hand us the assessment paper they already wrote (.docx / .pdf) or a
// plain .txt. Every parser downstream (parseQuestionsTxt.ts) reads line-structured
// text - "Input:" on one line, the literal on the next - so extraction MUST
// preserve line breaks. That rules out the server's /api/extract-doc endpoints:
// they collapse every whitespace run (newlines included) into a single space,
// which is fine for a summary but destroys the structure a parser needs.
//
//   .docx -> a zip of XML; one <w:p> is one paragraph -> one line. JSZip is
//            imported lazily so the inflater only loads for trainers who
//            actually import a document.
//   .pdf  -> pdf.js text items carry no line breaks, so lines are rebuilt by
//            grouping items on a shared baseline (Y) and ordering them by X.
//            pdf.js comes from the same CDN build the PDF viewers already use.
// ─────────────────────────────────────────────────────────────────────────────

/** `accept` for the hidden file inputs behind every "Upload via Document" button. */
export const DOC_ACCEPT =
  '.txt,.docx,.pdf,text/plain,application/pdf,' +
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** Human-readable list of what those inputs take - keep UI copy in sync with DOC_ACCEPT. */
export const DOC_ACCEPT_LABEL = '.txt, .docx or .pdf';

export interface ExtractOptions {
  /**
   * .docx only: start every Word list item's line with a level mark,
   * "\u0001L<n>\u0001 " (n = 0 for the outermost level). Word keeps a list's
   * own numbering ("1.", "a.") out of the text, so without this a document
   * numbered by Word reads as unnumbered lines. Opt-in: only the database
   * parser asks for it; every other caller gets exactly the text it always did.
   */
  listLevels?: boolean;
}

/** The mark {@link ExtractOptions.listLevels} puts at the start of a list item's line. */
export const LIST_LEVEL_MARK = /^\u0001L(\d)\u0001 ?/;

// pdf.js build already used by pdfView.tsx / pdf-viewer.tsx - same version so
// the browser serves one cached copy for all three.
const PDFJS_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174';

// ─── Shared cleanup ──────────────────────────────────────────────────────────

// Soft hyphen, zero-width space/non-joiner/joiner, BOM, non-breaking space.
const INVISIBLES = /[­​‌‍﻿]/g;
const NBSP = / /g;

/**
 * Word and PDF both smuggle these through copy-paste, and they silently break
 * literal matching - a "nums" carrying a soft hyphen is not the "nums" the
 * argument splitter looks for.
 */
const stripInvisibles = (s: string): string => s.replace(INVISIBLES, '').replace(NBSP, ' ');

// Word draws list bullets with the Symbol / Wingdings fonts, and pdf.js reports
// those as the private-use codepoints the font maps them to rather than the
// character they look like. Fold the common ones back to a real bullet so the
// question parser can recognise (and strip) them like any other list marker.
const PUA_BULLETS = /[]/g;
const BULLET = String.fromCharCode(0x2022); // U+2022, the bullet the parser strips
const foldPuaBullets = (s: string): string => s.replace(PUA_BULLETS, BULLET);

// ─── DOCX ────────────────────────────────────────────────────────────────────

const XML_ENTITIES: Record<string, string> = {
  lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
};

const decodeXmlEntities = (s: string): string =>
  s
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&(lt|gt|quot|apos|nbsp);/g, (_, n) => XML_ENTITIES[n])
    // &amp; last so "&amp;lt;" decodes to "&lt;" and not to "<".
    .replace(/&amp;/g, '&');

/**
 * WordprocessingML -> plain text, one line per paragraph.
 *
 * The `(?:\s[^>]*)?` guards matter: without them `<w:t` also matches the
 * `<w:tabs>` element inside a paragraph's properties, and the lazy scan to the
 * next `</w:t>` swallows a screenful of raw XML into the text.
 */
export function docxXmlToText(xml: string, opts?: ExtractOptions): string {
  return paragraphsToText(liftLevelColumns(dataTablesToRows(xml)), opts);
}

// ── Data tables ──────────────────────────────────────────────────────────────
// A question can carry a table of its own - container weights, a cost matrix.
// Read paragraph by paragraph, every cell of it would become a line of its own
// ("Container", "Weight (kg)", "C1", "5", ...). Such a table is written as pipe
// rows instead, one per table row ("| Container | Weight (kg) |"), which the
// question parser turns back into a real table.
//
// Which tables are data: one nested inside another table's cell (the question
// table holds the question; this is a table IN the question), and a top-level
// table that doesn't look like a question table - one whose header names no
// question / level column and whose cells are short (one paragraph each). A
// question table is left to read as before.
const QUESTION_TABLE_HEADER = /\b(?:q\.?\s*no|question|problem|statement|options?|answer|level|difficulty|marks?)\b/i;

/** [start, end) of every <w:tbl> in the XML, with its nesting depth (0 = top level). */
function locateTables(xml: string): { start: number; end: number; depth: number }[] {
  const out: { start: number; end: number; depth: number }[] = [];
  const stack: number[] = [];
  const re = /<w:tbl(?=[\s>])|<\/w:tbl>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    if (m[0] === '</w:tbl>') {
      const start = stack.pop();
      if (start !== undefined) out.push({ start, end: m.index + m[0].length, depth: stack.length });
    } else {
      stack.push(m.index);
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

const escapeXmlText = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** One table as pipe-row paragraphs; a cell's own line breaks become spaces. */
function tableToRowParagraphs(tbl: string): string {
  return (tbl.match(TR_RE) ?? []).map(row => {
    const cells = rowCells(row).map(c =>
      paragraphsToText(c.xml).replace(/\s+/g, ' ').trim().replace(/\|/g, '/'));
    return `<w:p><w:r><w:t xml:space="preserve">${escapeXmlText(`| ${cells.join(' | ')} |`)}</w:t></w:r></w:p>`;
  }).join('');
}

function isDataTable(tbl: string, depth: number): boolean {
  if (depth > 0) return true;
  const rows: string[] = tbl.match(TR_RE) ?? [];
  if (rows.length < 2) return false;
  const header = rowCells(rows[0] ?? '').map(c => paragraphsToText(c.xml).replace(/\s+/g, ' ').trim());
  if (header.some(h => QUESTION_TABLE_HEADER.test(h))) return false;
  // Every cell short: at most one non-empty paragraph.
  return rows.every(r => rowCells(r).every(c =>
    paragraphsToText(c.xml).split('\n').filter(l => l.trim()).length <= 1));
}

function dataTablesToRows(xml: string): string {
  const tables = locateTables(xml);
  // The outermost data tables only - a table inside one is read as its text.
  const chosen: { start: number; end: number }[] = [];
  for (const t of tables) {
    if (chosen.some(c => t.start >= c.start && t.end <= c.end)) continue;
    const tbl = xml.slice(t.start, t.end);
    // A table holding a deeper table is a layout table at depth 0 (e.g. the
    // question table): it stays, and its inner tables are checked on their own.
    if (t.depth === 0 && locateTables(tbl).length > 1) continue;
    if (isDataTable(tbl, t.depth)) chosen.push(t);
  }
  let out = xml;
  for (const t of chosen.sort((a, b) => b.start - a.start)) {
    const tbl = out.slice(t.start, t.end);
    // An inner table sits inside a cell - its replacement must stay paragraphs.
    out = out.slice(0, t.start) + tableToRowParagraphs(tbl) + out.slice(t.end);
  }
  return out;
}

// A question paper laid out as a table ("Q. No. | Question Detail | Level")
// keeps each question's difficulty in its own cell. Flattened paragraph by
// paragraph that cell is just a stray "Easy" line glued to the question's
// last test case. When the header row names a Level / Difficulty column, the
// cell is re-emitted as an explicit "Difficulty: Easy" line at the END of its
// row, so every parser reads it as that row's difficulty whichever column it
// sat in. Tables without such a header column pass through byte-identical.
const LEVEL_HEADER = /^(?:level|difficulty|difficulty\s*level|complexity(?:\s*level)?)\s*:?$/i;
const LEVEL_VALUE = /^(?:easy|medium|hard|beginner|intermediate|advanced|simple|moderate|difficult|expert)$/i;
const TBL_RE = /<w:tbl(?:\s[^>]*)?>[\s\S]*?<\/w:tbl>/g;
const TR_RE = /<w:tr(?:\s[^>]*)?>[\s\S]*?<\/w:tr>/g;
const TC_RE = /<w:tc(?:\s[^>]*)?>[\s\S]*?<\/w:tc>/g;

/** Cells of a row with the grid column each starts at (honours w:gridSpan). */
function rowCells(row: string): { xml: string; col: number }[] {
  let col = 0;
  return (row.match(TC_RE) ?? []).map(xml => {
    const cell = { xml, col };
    col += Number(xml.match(/<w:gridSpan\s+w:val="(\d+)"/)?.[1] ?? 1);
    return cell;
  });
}

function liftLevelColumns(xml: string): string {
  return xml.replace(TBL_RE, tbl => {
    // A nested table defeats the lazy match above - leave it untouched.
    if (/<w:tbl[\s>]/.test(tbl.slice(6))) return tbl;
    const cellText = (c: string) => paragraphsToText(c).replace(/\s+/g, ' ').trim();
    let levelCol = -1;
    let rowNo = 0;
    return tbl.replace(TR_RE, row => {
      const cells = rowCells(row);
      if (rowNo++ === 0) {
        levelCol = cells.find(c => LEVEL_HEADER.test(cellText(c.xml)))?.col ?? -1;
        return row;
      }
      const cell = levelCol < 0 ? undefined : cells.find(c => c.col === levelCol);
      const level = cell ? cellText(cell.xml) : '';
      if (!cell || !LEVEL_VALUE.test(level)) return row;
      return row.replace(cell.xml, () => '').replace(
        /<\/w:tr>$/,
        () => `<w:p><w:r><w:t>Difficulty: ${level}</w:t></w:r></w:p></w:tr>`,
      );
    });
  });
}

// Word writes 10^5 as "10" + a superscript "5". Read as plain text that is
// "105", which turns "1 <= n <= 10^5" into "1 <= n <= 105". A superscript run
// that is a number (or one letter, as in 2^n) gets its caret back; a
// superscript ordinal ("1st", "grid[r][c]th") is left as it is.
const RUN_RE = /<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g;
const EXPONENT = /^\s*[-+\u2212]?(?:\d+|[a-z])\s*$/i;

function markExponents(xml: string): string {
  return xml.replace(RUN_RE, run => {
    if (!/<w:vertAlign\s+w:val="superscript"/.test(run)) return run;
    const text = (run.match(/<w:t(?:\s[^>]*)?>[\s\S]*?<\/w:t>/g) ?? [])
      .map(t => t.replace(/<[^>]+>/g, ''))
      .join('');
    if (!EXPONENT.test(decodeXmlEntities(text))) return run;
    return run.replace(/<w:t(?:\s[^>]*)?>/, m => `${m}^`);
  });
}

/** "\u0001L<n>\u0001 " for a Word list item (numId 0 switches numbering off), else "". */
function listLevelMark(paraXml: string): string {
  const pPr = paraXml.match(/<w:pPr(?:\s[^>]*)?>[\s\S]*?<\/w:pPr>/)?.[0] ?? '';
  const numPr = pPr.match(/<w:numPr(?:\s[^>]*)?>[\s\S]*?<\/w:numPr>/)?.[0];
  if (!numPr || /<w:numId\s+w:val="0"/.test(numPr)) return '';
  const level = Math.min(9, Number(numPr.match(/<w:ilvl\s+w:val="(\d+)"/)?.[1] ?? 0));
  return `\u0001L${level}\u0001 `;
}

function paragraphsToText(xml: string, opts?: ExtractOptions): string {
  const lines: string[] = [];
  const paraRe = /<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>|<w:p\s*\/>/g;

  let para: RegExpExecArray | null;
  while ((para = paraRe.exec(xml)) !== null) {
    // Read before the properties are dropped below - the list level lives there.
    const mark = opts?.listLevels ? listLevelMark(para[1] || '') : '';
    // Drop the properties blocks - they hold no text but do hold look-alike tags.
    // Exponents are marked first, while the run properties still say which
    // runs are superscript.
    const body = markExponents(para[1] || '').replace(
      /<w:(?:pPr|rPr|sectPr)(?:\s[^>]*)?>[\s\S]*?<\/w:(?:pPr|rPr|sectPr)>/g,
      '',
    );

    let text = '';
    const runRe = /<w:tab\s*\/>|<w:br(?:\s[^>]*)?\/?>|<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g;
    let run: RegExpExecArray | null;
    while ((run = runRe.exec(body)) !== null) {
      if (run[1] !== undefined) text += decodeXmlEntities(run[1]);
      else if (run[0].startsWith('<w:tab')) text += '\t';
      else text += '\n'; // <w:br/> - a hard line break inside the paragraph
    }

    const line = stripInvisibles(text).trimEnd();
    lines.push(mark && line.trim() ? mark + line : line);
  }

  return lines.join('\n');
}

/** True for the OOXML zip container (`PK\x03\x04`). */
const isZip = (buf: ArrayBuffer): boolean => {
  const b = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
  return b.length === 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;
};

async function extractDocxText(file: File, opts?: ExtractOptions): Promise<string> {
  const buf = await file.arrayBuffer();
  if (!isZip(buf)) {
    // Legacy binary .doc (or a mislabelled file) - no client-side reader.
    throw new Error('This looks like an old binary .doc. Re-save it as .docx (Word -> Save As -> .docx) and upload again.');
  }
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(buf);

  // document.xml is the body; headers/footers are ignored on purpose (page
  // furniture would only pollute the parsed questions).
  const entry = zip.file('word/document.xml');
  if (!entry) throw new Error('That .docx has no readable document body.');

  return docxXmlToText(await entry.async('string'), opts);
}

// ─── PDF ─────────────────────────────────────────────────────────────────────

// Only the slice of the pdf.js surface this file touches. The CDN build ships
// no types, and pulling the pdfjs-dist package in just for them would double
// the bytes for a reader that already loads from the same CDN as the viewers.
interface PdfTextItem { str?: unknown; transform?: number[]; width?: number }
interface PdfPage { getTextContent(): Promise<{ items: PdfTextItem[] }> }
interface PdfDocument { numPages: number; getPage(n: number): Promise<PdfPage> }
interface PdfJsLib {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument(src: { data: Uint8Array }): { promise: Promise<PdfDocument> };
}

const pdfjsGlobal = (): PdfJsLib | undefined =>
  typeof window === 'undefined' ? undefined : (window as unknown as { pdfjsLib?: PdfJsLib }).pdfjsLib;

let pdfjsLoader: Promise<PdfJsLib> | null = null;

/** Load pdf.js from the CDN once per page, exactly as the PDF viewers do. */
function loadPdfJs(): Promise<PdfJsLib> {
  const ready = pdfjsGlobal();
  if (ready) return Promise.resolve(ready);
  if (pdfjsLoader) return pdfjsLoader;

  pdfjsLoader = new Promise<PdfJsLib>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = `${PDFJS_CDN}/pdf.min.js`;
    s.onload = () => {
      const lib = pdfjsGlobal();
      if (!lib) { reject(new Error('pdf.js failed to initialise.')); return; }
      lib.GlobalWorkerOptions.workerSrc = `${PDFJS_CDN}/pdf.worker.min.js`;
      resolve(lib);
    };
    s.onerror = () => reject(new Error('Could not load the PDF reader (pdf.js CDN unavailable). Upload the .docx instead.'));
    document.head.appendChild(s);
  }).catch(err => { pdfjsLoader = null; throw err; });

  return pdfjsLoader;
}

interface PdfPiece { x: number; end: number; s: string }
interface PdfRow { y: number; pieces: PdfPiece[] }

/**
 * pdf.js text items -> visual lines. Items sharing a baseline are one line; a
 * space is inserted where the glyph runs leave a horizontal gap, and a blank
 * line where the vertical gap is clearly bigger than the body leading, so the
 * paper's paragraph breaks survive into the parser.
 */
function pdfRowsToLines(rows: PdfRow[]): string[] {
  rows.sort((a, b) => b.y - a.y); // PDF Y grows upward

  const gaps = rows.slice(1).map((r, i) => rows[i].y - r.y).filter(g => g > 0).sort((a, b) => a - b);
  const medianGap = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 0;

  const out: string[] = [];
  rows.forEach((row, i) => {
    if (i > 0 && medianGap > 0 && rows[i - 1].y - row.y > medianGap * 1.6) out.push('');

    row.pieces.sort((a, b) => a.x - b.x);
    let line = '';
    let prevEnd: number | null = null;
    for (const p of row.pieces) {
      if (prevEnd !== null && p.x - prevEnd > 1 && !/\s$/.test(line) && !/^\s/.test(p.s)) line += ' ';
      line += p.s;
      prevEnd = p.end;
    }
    out.push(foldPuaBullets(stripInvisibles(line)).replace(/[ \t]+/g, ' ').trim());
  });

  return out;
}

async function extractPdfText(file: File): Promise<string> {
  const lib = await loadPdfJs();
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await lib.getDocument({ data }).promise;

  const pages: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const content = await page.getTextContent();

    const rows: PdfRow[] = [];
    for (const item of content.items) {
      const s = typeof item?.str === 'string' ? item.str : '';
      if (!s.trim()) continue;
      const x = Number(item.transform?.[4]) || 0;
      const y = Number(item.transform?.[5]) || 0;
      // 2.5pt of baseline slack absorbs sub/superscripts and rounding.
      let row = rows.find(r => Math.abs(r.y - y) <= 2.5);
      if (!row) { row = { y, pieces: [] }; rows.push(row); }
      row.pieces.push({ x, end: x + (Number(item.width) || 0), s });
    }

    pages.push(pdfRowsToLines(rows).join('\n'));
  }

  const text = pages.join('\n');
  if (!text.replace(/\s/g, '')) {
    throw new Error('No text found in that PDF - it looks like a scan. Upload the .docx (or a text-based PDF) instead.');
  }
  return text;
}

// ─── Entry point ─────────────────────────────────────────────────────────────

/**
 * Read an uploaded question document as plain text with its line structure
 * intact. Supports .txt (and any text/* file), .docx and .pdf.
 */
export async function extractDocumentText(file: File, opts?: ExtractOptions): Promise<string> {
  const name = (file.name || '').toLowerCase();
  const type = (file.type || '').toLowerCase();

  if (name.endsWith('.docx') || type.includes('wordprocessingml')) return extractDocxText(file, opts);
  if (name.endsWith('.pdf') || type === 'application/pdf') return extractPdfText(file);
  if (name.endsWith('.doc') || type === 'application/msword') {
    throw new Error('Old binary .doc files are not supported. Re-save as .docx and upload again.');
  }
  if (name.endsWith('.txt') || name.endsWith('.md') || name.endsWith('.csv') || type.startsWith('text/') || !type) {
    return (await file.text()).replace(/\r\n?/g, '\n');
  }
  throw new Error(`Unsupported file type - upload a ${DOC_ACCEPT_LABEL} file.`);
}
