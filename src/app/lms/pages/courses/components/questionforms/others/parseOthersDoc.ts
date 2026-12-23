// ─────────────────────────────────────────────────────────────────────────────
// Assignment document (.docx / .pdf / .txt) → questions for the Others form.
//
// Reads the papers trainers write for file-upload work:
//
//     Level – Easy
//     Problem 1: Bolt Design – Factor of Safety
//     A pneumatic cylinder end cover is fastened using six M12 bolts. …
//     Given:       • Bolt diameter = 12 mm
//     Calculate:   1. Tensile stress in each bolt.
//
// Each "Problem N" / "Question N" / "Task N" heading opens a question. Its text
// after the number is the title; everything up to the next one is the
// description, with lists and tables rebuilt as real markup. A "Level – Easy"
// line above the questions sets the level of those below it; inside a question
// it sets that question's own. Text before the first question (title, topic,
// objective) belongs to the exercise, not to a question, and is left out. Typed
// "1. Title" headings work the same way, and a paper numbered by Word itself is
// read as a plain numbered sheet.
// ─────────────────────────────────────────────────────────────────────────────
import { docxXmlToText, extractDocumentText, LIST_LEVEL_MARK } from '../docTextExtract';
import { shortTitle, sheetTitle, splitNumberedSheet, tableHtml } from '../parseQuestionsTxt';

export type OthersLevel = 'easy' | 'medium' | 'hard';

export interface ParsedOthersQuestion {
  questionType: 'others';
  title: string;
  /** HTML, as the form's content editor and the student page show it. */
  description: string;
  difficulty: OthersLevel;
  /** The document states this question's level. */
  difficultyDeclared: boolean;
  /** Marks written on the paper, when any. */
  marks?: number;
  /** The paper's own number: "Problem 3". */
  docLabel: string;
}

export interface ParsedOthersDoc {
  questions: ParsedOthersQuestion[];
  /** Pictures in the body: not imported, so the trainer has to add them. */
  pictures: number;
  /** Word equations in the body: imported as plain text. */
  equations: number;
}

const LEVELS: Record<string, OthersLevel> = {
  easy: 'easy', beginner: 'easy', basic: 'easy', simple: 'easy',
  medium: 'medium', intermediate: 'medium', moderate: 'medium',
  hard: 'hard', advanced: 'hard', difficult: 'hard', expert: 'hard',
};
const LEVEL_WORDS = Object.keys(LEVELS).join('|');

// Most specific label first: a sheet headed "Exercise 1" whose items are
// "Question 1…5" is split on the questions.
const HEAD_LABELS = ['problem', 'question|ques|q', 'case\\s*study', 'task', 'activity', 'exercise'];
const headRe = (label: string) =>
  new RegExp(`^(${label})\\s*\\.?\\s*(?:no\\.?\\s*)?#?\\s*(\\d{1,3})\\s*(?:(?:[:.)\\-–—]|\\s(?=[(\\[]))\\s*(.*))?$`, 'i');

// "Level – Easy", "Difficulty: Hard", "Section B – Medium", "Easy Level", "Hard".
const LEVEL_LINE = new RegExp(
  `^(?:(?:(?:difficulty\\s*)?level|difficulty)\\s*\\d*|(?:section|part)\\s*(?:\\d+|[A-Z]|[IVX]+))?\\s*[-–—:.]*\\s*[([]?(${LEVEL_WORDS})[)\\]]?`
  + `(?:\\s*(?:level|problems?|questions?))*\\s*[:.]?$`, 'i');
const SECTION_LINE = /^(?:part|section)\s*[-–—:]?\s*(?:[A-Z]|\d+|[IVX]+)\b.{0,70}$/i;
const LEVEL_TAG = new RegExp(`\\s*[([]\\s*(${LEVEL_WORDS})\\s*(?:level)?\\s*[)\\]]`, 'i');
const MARKS_TAG = /\s*[([]\s*(\d+(?:\.\d+)?)\s*(?:marks?|points?|pts?)\s*[)\]]/i;

const TABLE_ROW = /^\|.*\|$/;
const TYPED_BULLET = /^(?:[•●▪◦‣⁃·]\s*|[-–*]\s+)/;
/** A numbered Word list item, as markNumberedItems leaves it: \u0002<list>|<format>\u0002 */
const NUMBER_MARK = /\u0002([^|\u0002]*)\|([^\u0002]*)\u0002/;

const escapeHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

interface Line {
  text: string;
  /** List level; null when the line is not a list item. */
  level: number | null;
  /** The numbered list it belongs to (null for a bullet or plain line). */
  listId: string | null;
  format: string;
}

function toLines(raw: string): Line[] {
  return raw.replace(/\r\n?/g, '\n').split('\n').map(line => {
    const mark = line.match(LIST_LEVEL_MARK);
    let text = mark ? line.slice(mark[0].length) : line;
    const num = text.match(NUMBER_MARK);
    text = text.replace(new RegExp(NUMBER_MARK.source, 'g'), '').trim();
    let level = mark ? Number(mark[1]) : null;
    if (level === null && TYPED_BULLET.test(text)) level = 0;
    if (level !== null) text = text.replace(TYPED_BULLET, '');
    return { text, level, listId: mark && num ? num[1] : null, format: num ? num[2] : '' };
  });
}

/** A PDF breaks a paragraph at every visual line: re-join the ones that clearly continue. */
function joinWrapped(lines: Line[]): Line[] {
  const out: Line[] = [];
  for (const l of lines) {
    const prev = out[out.length - 1];
    if (prev?.text && l.text && l.level === null && /^[a-z(]/.test(l.text)
      && !/[.!?:;]$/.test(prev.text) && !TABLE_ROW.test(prev.text)) {
      prev.text += ` ${l.text}`;
    } else out.push({ ...l });
  }
  return out;
}

// ─── Description HTML ────────────────────────────────────────────────────────

// Inline, because the app's base CSS strips list markers wherever this is shown.
const LIST_CSS = 'margin:4px 0 8px;padding-left:24px;list-style:';
const MARKERS: Record<string, string> = {
  lowerLetter: 'lower-alpha', upperLetter: 'upper-alpha', lowerRoman: 'lower-roman', upperRoman: 'upper-roman',
};

/** `counters` runs over the whole document: a Word list can go on after a paragraph. */
function linesToHtml(lines: Line[], counters: Map<string, number>): string {
  let html = '';
  let rows: string[] = [];
  // Open lists, outermost first; each has its last <li> still open.
  const open: { tag: 'ul' | 'ol'; level: number; key: string }[] = [];
  const closeLists = (downTo = 0) => {
    while (open.length > downTo) html += `</li></${open.pop()?.tag}>`;
  };
  const flushRows = () => { if (rows.length) html += tableHtml(rows); rows = []; };

  for (const l of lines) {
    if (!l.text) continue;
    if (TABLE_ROW.test(l.text)) { closeLists(); rows.push(l.text); continue; }
    flushRows();
    if (l.level === null) {
      closeLists();
      const label = l.text.length <= 60 && /:$/.test(l.text);
      html += label ? `<p><b>${escapeHtml(l.text)}</b></p>` : `<p>${escapeHtml(l.text)}</p>`;
      continue;
    }

    const level = l.level;
    const key = l.listId === null ? `bullet:${level}` : `${l.listId}:${level}`;
    while (open.length && open[open.length - 1].level > level) closeLists(open.length - 1);
    const top = open[open.length - 1];
    if (top && top.level === level && top.key !== key) closeLists(open.length - 1);
    const same = open.length > 0 && open[open.length - 1].key === key;

    const n = (counters.get(key) || 0) + 1;
    if (l.listId !== null) {
      counters.set(key, n);
      // A new item restarts the numbering of the levels under it.
      counters.forEach((_, k) => {
        const at = k.lastIndexOf(':');
        if (k.slice(0, at) === l.listId && Number(k.slice(at + 1)) > level) counters.delete(k);
      });
    }
    if (same) html += '</li>';
    else {
      const tag = l.listId === null ? 'ul' as const : 'ol' as const;
      html += tag === 'ul'
        ? `<ul style="${LIST_CSS}${level ? 'circle' : 'disc'};">`
        : `<ol${n > 1 ? ` start="${n}"` : ''} style="${LIST_CSS}${MARKERS[l.format] || 'decimal'};">`;
      open.push({ tag, level, key });
    }
    html += `<li>${escapeHtml(l.text)}`;
  }
  closeLists();
  flushRows();
  return html;
}

// ─── Splitting ───────────────────────────────────────────────────────────────

/** Level and marks written on a heading ("… (Easy) (5 Marks)"), taken off it. */
function readTags(text: string): { text: string; level?: OthersLevel; marks?: number } {
  const lv = text.match(LEVEL_TAG);
  let rest = lv ? text.replace(lv[0], ' ') : text;
  const mk = rest.match(MARKS_TAG);
  if (mk) rest = rest.replace(mk[0], ' ');
  return {
    text: rest.replace(/\s+/g, ' ').replace(/^[\s:.\-–—]+/, '').trim(),
    level: lv ? LEVELS[lv[1].toLowerCase()] : undefined,
    marks: mk ? Number(mk[1]) : undefined,
  };
}

function findHeads(lines: Line[]): Map<number, { label: string; text: string }> {
  let single: Map<number, { label: string; text: string }> | null = null;
  for (const label of HEAD_LABELS) {
    const re = headRe(label);
    const heads = new Map<number, { label: string; text: string }>();
    lines.forEach((l, i) => {
      const m = l.text.match(re);
      if (m) heads.set(i, { label: `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} ${Number(m[2])}`, text: (m[3] || '').trim() });
    });
    if (heads.size >= 2) return heads;
    if (heads.size === 1 && !single) single = heads;
  }
  if (single) return single;

  // "1. Bolt Design", "2. Spring Rate": one running count, written one way
  // ("1." or "1)"), so a question's own numbered steps are not taken for more.
  const numbered = new Map<number, { label: string; text: string }>();
  let style = '';
  lines.forEach((l, i) => {
    const m = l.level === null ? l.text.match(/^(\d{1,3})\s*([.)])\s*(?=\D)(\S.*)$/) : null;
    if (!m || Number(m[1]) !== numbered.size + 1 || (style && m[2] !== style)) return;
    style = m[2];
    numbered.set(i, { label: `Question ${m[1]}`, text: m[3].trim() });
  });
  return numbered.size >= 2 ? numbered : new Map();
}

// A title longer than this is the question itself, written on the heading line.
const MAX_TITLE = 140;

export function parseOthersText(raw: string, wrapped = false): ParsedOthersQuestion[] {
  const all = toLines(raw);
  const lines = wrapped ? joinWrapped(all) : all;
  const heads = findHeads(lines);
  if (!heads.size) return parseSheet(lines);

  const firstHead = Math.min(...Array.from(heads.keys()));
  // A level line above the first question means the paper is grouped by level.
  const grouped = lines.some((l, i) => i < firstHead && LEVEL_LINE.test(l.text));
  const nextText = (i: number) => {
    for (let j = i + 1; j < lines.length; j++) if (lines[j].text) return j;
    return -1;
  };

  const out: ParsedOthersQuestion[] = [];
  const counters = new Map<string, number>();
  let cur: { label: string; head: string; level?: OthersLevel; body: Line[] } | null = null;
  let groupLevel: OthersLevel | undefined;

  const finish = () => {
    if (!cur) return;
    const tags = readTags(cur.head);
    const body = [...cur.body];
    let title = tags.text;
    if (!title) {
      // "Question 1" on a line of its own: the next line names it, or is it.
      const at = body.findIndex(l => l.text);
      if (at >= 0) {
        const first = body[at];
        title = shortTitle(first.text);
        if (title === first.text && !/[.?!:]$/.test(first.text) && body.some((l, i) => i > at && l.text)) body.splice(at, 1);
      }
    } else if (title.length > MAX_TITLE) {
      body.unshift({ text: title, level: null, listId: null, format: '' });
      title = shortTitle(title);
    }
    const level = tags.level ?? cur.level;
    out.push({
      questionType: 'others',
      title: title || cur.label,
      description: linesToHtml(body, counters),
      difficulty: level ?? 'medium',
      difficultyDeclared: !!level,
      ...(tags.marks !== undefined ? { marks: tags.marks } : {}),
      docLabel: cur.label,
    });
    cur = null;
  };

  lines.forEach((l, i) => {
    const head = heads.get(i);
    if (head) {
      finish();
      cur = { label: head.label, head: head.text, level: groupLevel, body: [] };
      return;
    }
    const lv = l.level === null ? l.text.match(LEVEL_LINE) : null;
    if (lv) {
      const level = LEVELS[lv[1].toLowerCase()];
      if (grouped) { finish(); groupLevel = level; }
      else if (cur) cur.level = level;
      return;
    }
    if (!cur) return;
    // "Section B: Numerical Problems" right above a question is not part of the one before it.
    if (SECTION_LINE.test(l.text) && heads.has(nextText(i))) { finish(); return; }
    cur.body.push(l);
  });
  finish();
  return out;
}

/** No typed headings: a sheet numbered by Word. */
function parseSheet(lines: Line[]): ParsedOthersQuestion[] {
  const raw = lines.map(l => (l.level !== null && l.text ? `\u0001L${l.level}\u0001 ${l.text}` : l.text)).join('\n');
  return splitNumberedSheet(raw, /^(difficulty|level)\s*:\s*(.*)$/i).map(q => {
    const tags = readTags(q.first);
    const declared = LEVELS[q.difficulty.trim().toLowerCase()] ?? tags.level;
    const plain = (text: string): Line => ({ text, level: null, listId: null, format: '' });
    const title = readTags(sheetTitle({ ...q, first: tags.text || q.first })).text;
    // The question's line is not repeated under a title that already says all of it.
    const first = title === tags.text ? [] : [plain(tags.text)];
    return {
      questionType: 'others' as const,
      title,
      description: linesToHtml(
        [...q.intro.map(plain), ...first, ...q.points.map(p => ({ ...plain(p.text), level: p.sub ? 0 : null }))],
        new Map(),
      ),
      difficulty: declared ?? 'medium',
      difficultyDeclared: !!declared,
      ...(tags.marks !== undefined ? { marks: tags.marks } : {}),
      docLabel: q.label,
    };
  });
}

// ─── DOCX ────────────────────────────────────────────────────────────────────

/**
 * Word keeps "bullet or 1. 2. 3." in numbering.xml, not in the text. Put a mark
 * on the items of numbered lists so they come back as numbered ones.
 */
function markNumberedItems(xml: string, numbering: string): string {
  const formats = new Map<string, string>(); // "<abstractNumId>:<level>" → format
  for (const a of numbering.match(/<w:abstractNum\s[\s\S]*?<\/w:abstractNum>/g) ?? []) {
    const id = a.match(/w:abstractNumId="(\d+)"/)?.[1];
    for (const lvl of a.match(/<w:lvl\s[\s\S]*?<\/w:lvl>/g) ?? []) {
      formats.set(`${id}:${lvl.match(/w:ilvl="(\d+)"/)?.[1]}`, lvl.match(/<w:numFmt\s+w:val="(\w+)"/)?.[1] ?? '');
    }
  }
  const lists = new Map<string, string>(); // numId → abstractNumId
  for (const n of numbering.match(/<w:num\s[\s\S]*?<\/w:num>/g) ?? []) {
    lists.set(n.match(/w:numId="(\d+)"/)?.[1] ?? '', n.match(/<w:abstractNumId\s+w:val="(\d+)"/)?.[1] ?? '');
  }
  return xml.replace(/<w:pPr(?:\s[^>]*)?>[\s\S]*?<\/w:pPr>/g, pPr => {
    const numPr = pPr.match(/<w:numPr(?:\s[^>]*)?>[\s\S]*?<\/w:numPr>/)?.[0];
    const numId = numPr?.match(/<w:numId\s+w:val="(\d+)"/)?.[1];
    if (!numPr || !numId || numId === '0') return pPr;
    const format = formats.get(`${lists.get(numId)}:${numPr.match(/<w:ilvl\s+w:val="(\d+)"/)?.[1] ?? 0}`);
    if (!format || format === 'bullet' || format === 'none') return pPr;
    return `${pPr}<w:r><w:t>\u0002${numId}|${format}\u0002</w:t></w:r>`;
  });
}

/** Word equations hold their text in m:t; write them out on one line (a/b as (a)/(b), powers with ^). */
function equationsToText(xml: string): string {
  const lit = (s: string) => `<w:r><w:t>${s}</w:t></w:r>`;
  return xml
    .replace(/<m:num>/g, m => m + lit('('))
    .replace(/<\/m:num>/g, m => lit(')/(') + m)
    .replace(/<\/m:den>/g, m => lit(')') + m)
    .replace(/<m:sup>/g, m => m + lit('^'))
    .replace(/<m:sub>/g, m => m + lit('_'))
    .replace(/<m:rad>/g, m => m + lit('√('))
    .replace(/<\/m:rad>/g, m => lit(')') + m)
    .replace(/<m:t(\s[^>]*)?>/g, '<w:t>')
    .replace(/<\/m:t>/g, '</w:t>');
}

export async function parseOthersFile(file: File): Promise<ParsedOthersDoc> {
  const name = (file.name || '').toLowerCase();
  if (!name.endsWith('.docx')) {
    const text = await extractDocumentText(file);
    return { questions: parseOthersText(text, name.endsWith('.pdf')), pictures: 0, equations: 0 };
  }

  // Also turns away an old .doc or a damaged file, with its own message.
  await extractDocumentText(file);
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  // Word writes a drawing twice (modern + fallback): count and read the first.
  const xml = (await zip.file('word/document.xml')?.async('string') ?? '')
    .replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, '');
  const numbering = await zip.file('word/numbering.xml')?.async('string') ?? '';
  return {
    questions: parseOthersText(docxXmlToText(markNumberedItems(equationsToText(xml), numbering), { listLevels: true })),
    pictures: (xml.match(/<a:blip\s[^>]*r:embed=|<v:imagedata\s/g) ?? []).length,
    equations: (xml.match(/<m:oMath(?=[\s>])/g) ?? []).length,
  };
}
