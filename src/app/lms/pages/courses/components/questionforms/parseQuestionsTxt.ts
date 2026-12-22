// ─────────────────────────────────────────────────────────────────────────────
// Shared question-document parser — used by the "Add Question via → Document"
// flow in BOTH question-form folders (component/questionforms and
// student/YouDo/assessment/questionforms) so the parsing logic isn't duplicated.
//
// Input is plain text with its line structure intact; `docTextExtract.ts` turns
// an uploaded .txt / .docx / .pdf into that.
//
// MCQ documents come in two layouts; parseQuestionsTxt reads both and keeps
// whichever finds more questions.
//
// 1. Blocks, one blank line between questions:
//
//   Q: What is 2 + 2?
//   A) 3
//   B) 4
//   C) 5
//   D) 6
//   Answer: B
//   Difficulty: Easy
//
//    Tolerant of: "Question:" instead of "Q:", "A." / "1)" option markers,
//    multi-answer ("Answer: B, C"), and a missing Difficulty (defaults to medium).
//
// 2. A numbered question paper with an answer key at the end (see
//    parseNumberedPaper below):
//
//   PART A: MCQ (50 x 1: 50 Marks)
//   1. Which process pours molten metal into a mould cavity?
//   A) Forging
//   B) Casting
//   …
//   Answer Key
//   Q.No. | Answer | Q.No. | Answer
//   1     | B      | 26    | B
//
// The output shape matches the `GeneratedQuestion` objects the forms already
// consume via `handleAIGeneratedQuestions`, so parsed questions drop straight
// into the editor by difficulty.
// ─────────────────────────────────────────────────────────────────────────────

import { extractDocumentText, LIST_LEVEL_MARK } from './docTextExtract';
import { flattenArrayLines, normalizeStdinInputWithFormat, normalizeStdinOutput } from './testCaseStdin';

export interface ParsedQuestionOption {
  id: string;
  text: string;
  isCorrect: boolean;
}

export interface ParsedQuestion {
  /** 'multiple-select' only from a numbered paper whose answer names two or more options. */
  type: 'multiple-choice' | 'multiple-select';
  title: string;
  description: string;          // the question text (plain)
  options: ParsedQuestionOption[];
  difficulty: 'easy' | 'medium' | 'hard';
  /** True when the document itself states the level ("Difficulty: Easy"). */
  difficultyDeclared?: boolean;
  /** Marks the document gives the question ("(50 x 1: 50 Marks)", "Marks: 2", "(2 Marks)"). */
  points?: number;
  explanation?: string;
}

const DIFF_MAP: Record<string, 'easy' | 'medium' | 'hard'> = {
  easy: 'easy', beginner: 'easy', simple: 'easy',
  medium: 'medium', intermediate: 'medium', moderate: 'medium',
  hard: 'hard', advanced: 'hard', difficult: 'hard', expert: 'hard',
};

const normalizeDifficulty = (raw?: string): 'easy' | 'medium' | 'hard' => {
  if (!raw) return 'medium';
  const k = raw.trim().toLowerCase();
  return DIFF_MAP[k] || 'medium';
};

// Turn an option marker letter (A/B/C/D…) or number (1/2/3…) into a 0-based index.
const markerToIndex = (marker: string): number => {
  const m = marker.trim().toUpperCase();
  if (/^[A-Z]$/.test(m)) return m.charCodeAt(0) - 65;
  const n = parseInt(m, 10);
  return Number.isNaN(n) ? -1 : n - 1;
};

let uid = 0;
const nid = (p: string) => `${p}-${Date.now()}-${uid++}`;

/**
 * Parse raw .txt content into questions. Returns [] when nothing parseable is
 * found (caller should surface a friendly message).
 */
export function parseQuestionsTxt(raw: string): ParsedQuestion[] {
  if (!raw || !raw.trim()) return [];
  const numbered = parseNumberedPaper(raw);
  const blocks = parseBlankLineBlocks(raw);
  return numbered.length && numbered.length >= blocks.length ? numbered : blocks;
}

/** Layout 1: one question per blank-line-separated block. */
function parseBlankLineBlocks(raw: string): ParsedQuestion[] {
  // Split into blocks on one-or-more blank lines.
  const blocks = raw
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n+/)
    .map(b => b.trim())
    .filter(Boolean);

  const out: ParsedQuestion[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
    if (lines.length === 0) continue;

    let questionText = '';
    const optionLines: { marker: string; text: string }[] = [];
    let answerRaw = '';
    let difficultyRaw = '';
    let explanation = '';

    for (const line of lines) {
      // Question — "Q:" or "Question:" (also a bare first line fallback below).
      const qm = line.match(/^(?:q|question)\s*[:.)-]\s*(.+)$/i);
      if (qm) { questionText = qm[1].trim(); continue; }

      // Answer — "Answer: B" / "Ans: B, C" / "Correct: B".
      const am = line.match(/^(?:answer|ans|correct)\s*[:.)-]\s*(.+)$/i);
      if (am) { answerRaw = am[1].trim(); continue; }

      // Difficulty — "Difficulty: Easy" / "Level: Hard".
      const dm = line.match(/^(?:difficulty|level)\s*[:.)-]\s*(.+)$/i);
      if (dm) { difficultyRaw = dm[1].trim(); continue; }

      // Explanation — optional.
      const em = line.match(/^(?:explanation|explain|reason)\s*[:.)-]\s*(.+)$/i);
      if (em) { explanation = em[1].trim(); continue; }

      // Option — "A) text" / "A. text" / "1) text" / "(A) text".
      const om = line.match(/^\(?\s*([A-Za-z]|\d{1,2})\s*[).:\-]\s*(.+)$/);
      if (om) { optionLines.push({ marker: om[1], text: om[2].trim() }); continue; }

      // First non-tagged line with no question yet → treat as the question text.
      if (!questionText) { questionText = line; continue; }
    }

    if (!questionText || optionLines.length < 2) continue; // not a usable MCQ

    // Resolve correct answer indices (supports "B" or "B, C" or "2").
    const correctIdx = new Set<number>();
    answerRaw
      .split(/[,\s/]+/)
      .map(s => s.trim())
      .filter(Boolean)
      .forEach(tok => { const i = markerToIndex(tok); if (i >= 0) correctIdx.add(i); });

    const options: ParsedQuestionOption[] = optionLines.map((o, i) => ({
      id: nid('opt'),
      text: o.text,
      isCorrect: correctIdx.has(i) || correctIdx.has(markerToIndex(o.marker)),
    }));

    out.push({
      type: 'multiple-choice',
      title: questionText.slice(0, 80),
      description: questionText,
      options,
      difficulty: normalizeDifficulty(difficultyRaw),
      difficultyDeclared: !!DIFF_MAP[difficultyRaw.trim().toLowerCase()],
      ...(explanation ? { explanation } : {}),
    });
  }

  return out;
}

// ─── Layout 2: numbered question papers ──────────────────────────────────────
// The layout trainers write their papers in (e.g. the Janatics "Technical
// Assessment" series):
//
//   PART A: MCQ (50 x 1: 50 Marks)
//   1. Which process pours molten metal into a mould cavity?
//   A) Forging
//   B) Casting
//   C) Extrusion
//   D) Rolling
//   2. Which type of casting …
//   …
//   Answer Key
//   Q.No. | Answer | Q.No. | Answer          (a Word table: one cell per line)
//   1     | B      | 26    | B
//
// No blank line between questions and no "Answer:" line. A question starts at
// its number; its options are the A) … lines under it (several may share one
// line: "A) 3   B) 4   C) 5   D) 6"); its answer comes from the key at the end,
// and its marks from the part heading ("50 x 1" → 1 each). "Answer:",
// "Difficulty:", "Explanation:" and "Marks:" lines under a question still win,
// and so does an option the paper marks itself: "(correct)", ✓ or a leading *.

/** "1. Which…" / "Q1) Which…" / "Question 1: Which…" → number + the question's first line. */
const NUM_Q_RE = /^(?:q(?:uestion)?\s*\.?\s*(?:no\.?\s*)?)?(\d{1,3})\s*[.):](?:\s+|(?=[A-Za-z"'“‘(]))(\S.*)$/i;
/** "A) Forging" / "(a) Forging" / "A. Forging" / "A: Forging" → letter + text (the text may be on the next line). */
const OPT_RE = /^\(?([A-Ha-h])(?:\s*\)\s*|\s*[.:](?:\s+|$))(.*)$/;
/** The heading the answer key sits under ("Answer Key", "ANSWERS", "Key to answers – Part A"). */
const KEY_HEADING_RE = /^(?:answer\s*keys?|answers?\s*key|key\s*(?:to\s*)?(?:the\s*)?answers?|keys?|answers|answer\s*sheet|correct\s*answers)\b[\s:.\-–—()]*(?:(?:for\s+)?(?:part|section)\s*[A-Z0-9]+[\s:.\-–—()]*)?$/i;
/** One number → answer pair of the key: "1 B", "1. B", "1-B", "Q1: B, C", "1) (b)". */
const KEY_PAIR_RE = /(?:^|[^\w.])(?:q\.?\s*)?(\d{1,3})\s*[).:\-–—=]?\s*\(?\s*([A-H](?:\s*(?:,|&|\/|and)\s*[A-H])*)\s*\)?(?!\w)/gi;
/** Marks per question in a part / paper heading: "(50 x 1: 50 Marks)", "20 × 2 = 40". */
const MARKS_EACH_RE = /(\d+)\s*[x×*]\s*(\d+(?:\.\d+)?)(?=\s*(?:[:=)\]]|marks?\b|$))/i;
/** "… ? (2 Marks)" / "[1 mark]" at the end of a question. */
const TRAIL_MARKS_RE = /\s*[([]\s*(\d+(?:\.\d+)?)\s*(?:marks?|pts?|points?)\s*[)\]]\s*$/i;
/** "PART A …" / "Section B …" / "SECTION – II": a heading between questions. */
const SECTION_RE = /^(?:part|section)\s*[-–—:]?\s*(?:[A-Z]|[IVX]+|\d+)\b/i;
/** An option the paper itself marks as the answer. */
const CORRECT_MARK_RE = /\s*(?:\(\s*(?:correct|right|answer|ans)\s*\)|\[\s*(?:correct|right|answer|ans)\s*\]|[✓✔☑])\s*$/i;
const ANSWER_TAG_RE = /^(?:answer|ans|correct(?:\s*answer)?)\s*[:.)\-]\s*(.+)$/i;
const DIFF_TAG_RE = /^(?:difficulty|level)\s*[:.)\-]\s*(.+)$/i;
const EXPL_TAG_RE = /^(?:explanation|explain|reason)\s*[:.)\-]\s*(.+)$/i;
const MARKS_TAG_RE = /^(?:marks?|score|points?)\s*[:.)\-]\s*(\d+(?:\.\d+)?)\b/i;

interface PaperOption { letter: string; text: string; correct: boolean }

/** "A) 3   B) 4   C) 5" → its options (one line may hold several); null when it is no option line. */
function splitOptionLine(line: string): PaperOption[] | null {
  const starred = /^\*\s*/.test(line);
  const m = line.replace(/^\*\s*/, '').match(OPT_RE);
  if (!m) return null;
  const out: PaperOption[] = [{ letter: m[1], text: m[2], correct: starred }];
  // Later options on the same line: the next letters in order, after a tab or
  // two spaces (any marker) or after one space when the marker has a ")".
  for (;;) {
    const last = out[out.length - 1];
    const next = String.fromCharCode(last.letter.charCodeAt(0) + 1);
    const hit = new RegExp(`(?:\\t|\\s{2,})\\*?\\(?${next}\\s*[).:]\\s*|\\s\\*?\\(?${next}\\)\\s*`).exec(last.text);
    if (!hit) break;
    out.push({ letter: next, text: last.text.slice(hit.index + hit[0].length), correct: hit[0].includes('*') });
    last.text = last.text.slice(0, hit.index);
  }
  return out.map(o => ({
    letter: o.letter.toUpperCase(),
    text: o.text.replace(CORRECT_MARK_RE, '').trim(),
    correct: o.correct || CORRECT_MARK_RE.test(o.text),
  }));
}

/** The answer key's lines → question number → its answer ("B", "B, C"). The first entry for a number wins. */
function parseAnswerKey(lines: string[]): Map<number, string> {
  const key = new Map<number, string>();
  const text = lines.join(' ').replace(/\|/g, ' ');
  for (const m of text.matchAll(KEY_PAIR_RE)) {
    const n = Number(m[1]);
    if (!key.has(n)) key.set(n, m[2]);
  }
  return key;
}

/** "B", "B, C", "2", "B) Casting" or the option's own text → 0-based option indexes. */
function answerIndexes(answer: string, options: PaperOption[]): number[] {
  const out = new Set<number>();
  for (const tok of answer.split(/\s*(?:,|&|\/|\band\b|\s)\s*/i)) {
    const t = tok.replace(/[^A-Za-z0-9]/g, '');
    if (/^[A-Ha-h]$/.test(t)) out.add(t.toUpperCase().charCodeAt(0) - 65);
    else if (/^\d{1,2}$/.test(t)) out.add(Number(t) - 1);
  }
  const found = [...out].filter(i => i >= 0 && i < options.length);
  if (found.length) return found;
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').replace(/[.\s]+$/, '').trim();
  const wanted = norm(answer.replace(OPT_RE, '$2'));
  const byText = options.findIndex(o => norm(o.text) === wanted);
  return byText >= 0 ? [byText] : [];
}

/**
 * Layout 2 (see above). Returns [] when the text holds no numbered questions
 * with options. Which numbered lines start a question is decided over the
 * whole paper: the longest run of rising numbers (a gap of up to two missing
 * questions is allowed) where every question has at least two options before
 * the next. So an instructions list ("1. Answer all questions") or a list
 * inside a question ("Consider: 1. … 2. …") is read as text, not as questions.
 */
function parseNumberedPaper(raw: string): ParsedQuestion[] {
  const lines = raw.replace(/\r\n?/g, '\n').split('\n').map(l => l.replace(LIST_LEVEL_MARK, '').trim());
  const optCount = lines.map(l => splitOptionLine(l)?.length ?? 0);

  // The answer key: the first key heading after the first option line with no
  // option line after it, when it gives at least two answers.
  let end = lines.length;
  let key = new Map<number, string>();
  const firstOpt = optCount.findIndex(c => c > 0);
  if (firstOpt < 0) return [];
  for (let i = firstOpt + 1; i < lines.length; i++) {
    if (!KEY_HEADING_RE.test(lines[i])) continue;
    if (optCount.slice(i + 1).some(c => c > 0)) continue; // questions follow: not the key
    const k = parseAnswerKey(lines.slice(i + 1));
    if (k.size >= 2) { key = k; end = i; }
    break;
  }

  // pre[i] = options on lines 0 … i-1. A part heading ends what a numbered
  // line can own, so "2. Each question carries 2 marks." above "PART A" never
  // takes the options of the first question below it.
  const pre = [0];
  for (let i = 0; i < end; i++) pre.push(pre[i] + optCount[i]);
  const nextSection: number[] = new Array(end + 1).fill(end);
  for (let i = end - 1; i >= 0; i--) nextSection[i] = SECTION_RE.test(lines[i]) ? i : nextSection[i + 1];
  const optsBetween = (a: number, b: number) => pre[Math.min(b, nextSection[a + 1])] - pre[a + 1]; // lines a+1 … b-1

  const cands: { i: number; n: number }[] = [];
  for (let i = 0; i < end; i++) {
    const m = lines[i].match(NUM_Q_RE);
    if (m) cands.push({ i, n: Number(m[1]) });
  }
  const score = cands.map(() => 1);
  const prev = cands.map(() => -1);
  for (let j = 0; j < cands.length; j++) {
    for (let k = 0; k < j; k++) {
      const gap = cands[j].n - cands[k].n;
      if (gap < 1 || gap > 3 || optsBetween(cands[k].i, cands[j].i) < 2) continue;
      const s = score[k] + 1 - (gap - 1) * 0.5;
      if (s > score[j]) { score[j] = s; prev[j] = k; }
    }
  }
  let last = -1;
  cands.forEach((c, j) => {
    if (optsBetween(c.i, end) >= 2 && (last < 0 || score[j] > score[last])) last = j;
  });
  if (last < 0) return [];
  const chain: { i: number; n: number }[] = [];
  for (let j = last; j >= 0; j = prev[j]) chain.unshift(cands[j]);

  // Marks per question: the latest "N x M" in the header or a part heading.
  const marksAt: { i: number; v: number }[] = [];
  for (let i = 0; i < end; i++) {
    if (i >= chain[0].i && !SECTION_RE.test(lines[i])) continue;
    const me = lines[i].match(MARKS_EACH_RE);
    if (me) marksAt.push({ i, v: Number(me[2]) });
  }
  const marksBefore = (i: number) => marksAt.filter(m => m.i < i).pop()?.v;

  const out: ParsedQuestion[] = [];
  chain.forEach((c, ci) => {
    const stop = ci + 1 < chain.length ? chain[ci + 1].i : end;
    const text = [lines[c.i].match(NUM_Q_RE)![2]];
    let options: PaperOption[] = [];
    let optionSrc: string[] = [];
    let answer = '';
    let difficulty = '';
    let explanation = '';
    let points: number | undefined;

    for (let li = c.i + 1; li < stop; li++) {
      const line = lines[li];
      if (!line) continue;
      if (SECTION_RE.test(line)) break; // a new part: the rest is its heading
      let t: RegExpMatchArray | null;
      if ((t = line.match(ANSWER_TAG_RE))) { answer = t[1].trim(); continue; }
      if ((t = line.match(DIFF_TAG_RE))) { difficulty = t[1].trim(); continue; }
      if ((t = line.match(EXPL_TAG_RE))) { explanation = t[1].trim(); continue; }
      if ((t = line.match(MARKS_TAG_RE))) { points = Number(t[1]); continue; }
      const opts = splitOptionLine(line);
      if (opts) {
        const at = opts[0].letter.charCodeAt(0) - 65;
        if (at === options.length) { options.push(...opts); optionSrc.push(line); continue; }
        if (at === 0) {
          // The letters start again: what looked like options was a list in the question.
          text.push(...optionSrc);
          options = [...opts];
          optionSrc = [line];
          continue;
        }
      }
      if (options.length) options[options.length - 1].text += ` ${line}`;
      else text.push(line);
    }
    if (options.length < 2) return;

    let question = text.join('\n').trim();
    const tm = question.match(TRAIL_MARKS_RE);
    if (tm) {
      points ??= Number(tm[1]);
      question = question.replace(TRAIL_MARKS_RE, '').trim();
    }
    points ??= marksBefore(c.i);

    let correct = options.flatMap((o, i) => (o.correct ? [i] : []));
    if (answer || !correct.length) {
      const src = answer || key.get(c.n) || '';
      if (src) correct = answerIndexes(src, options);
    }

    out.push({
      type: correct.length > 1 ? 'multiple-select' : 'multiple-choice',
      title: question.replace(/\s+/g, ' ').slice(0, 80),
      description: question,
      options: options.map((o, i) => ({ id: nid('opt'), text: o.text.trim(), isCorrect: correct.includes(i) })),
      difficulty: normalizeDifficulty(difficulty),
      difficultyDeclared: !!DIFF_MAP[difficulty.toLowerCase()],
      ...(points !== undefined && points > 0 ? { points } : {}),
      ...(explanation ? { explanation } : {}),
    });
  });
  return out;
}

/** Read an uploaded document (.txt / .docx / .pdf) and parse it. */
export async function parseQuestionsFile(file: File): Promise<ParsedQuestion[]> {
  return parseQuestionsTxt(await extractDocumentText(file));
}

// ─────────────────────────────────────────────────────────────────────────────
// PROGRAMMING parser — fields differ from MCQ (test cases instead of options).
//
//   Title: Reverse a String
//   Description: Return the reverse of the input string.
//   Difficulty: Easy
//   Constraint: 1 <= length <= 1000
//   Input: abc
//   Output: cba
//   Input: hello
//   Output: olleh
//   Hidden Test Cases:
//   Input: world
//   Output: dlrow
//   ... (e.g. 5 hidden cases)
//
// Each consecutive Input/Output pair → one test case. Hidden cases (used for
// grading, not shown to students) can be declared two ways:
//   • a "Hidden Test Cases:" (or "Hidden:") section header — every Input/Output
//     pair after it is hidden, until a "Sample/Visible/Public Test Cases:" header;
//   • inline per pair via "Hidden Input:" / "Hidden Output:".
// Visible cases are emitted first (the first one is the sample), hidden after.
// Output shape matches the objects the programming form's
// `handleIncomingProgQuestions` maps (questionType + title + description +
// constraints[] + testCases[] with isSample/isHidden flags).
// ─────────────────────────────────────────────────────────────────────────────

export interface ParsedTestCase {
  input: string;
  expectedOutput: string;
  isSample: boolean;
  isHidden: boolean;
  points: number;
  explanation: string;
  sequence: number;
}

export interface ParsedProgrammingQuestion {
  questionType: 'programming';
  title: string;
  description: string;
  difficulty: 'easy' | 'medium' | 'hard';
  constraints: string[];
  testCases: ParsedTestCase[];
  /** Marks declared on the paper's header line, when it carries one. */
  marks?: number;
  /** True when the document itself stated the difficulty (vs the 'medium' default). */
  difficultyDeclared?: boolean;
  /** The paper's "Sample Input:" / "Sample Output:" — the worked example
   *  shown with the question, and also run as the first of `testCases`. A
   *  paper without one gets its first visible test case here instead. */
  sampleInput?: string;
  sampleOutput?: string;
  /** A numbered sheet's own number for the question - "Q3", or "3". */
  docLabel?: string;
}

/**
 * Sample Input / Output for a question whose paper wrote none: its first
 * visible test case (the one flagged as the sample), as the program reads and
 * prints it. A paper's own sample is kept as written.
 */
function withSample(q: ParsedProgrammingQuestion): ParsedProgrammingQuestion {
  if (q.sampleInput || q.sampleOutput) return q;
  const tc = q.testCases.find(t => !t.isHidden) ?? q.testCases[0];
  return tc ? { ...q, sampleInput: tc.input, sampleOutput: tc.expectedOutput } : q;
}

/**
 * Visible cases first (so the form's "Test Case 1 · Sample" is a real,
 * student-visible sample), hidden cases after for grading; then renumber and
 * label. Only the first visible case is flagged as the sample. A label the
 * document supplied of its own is kept.
 */
function orderTestCases(testCases: ParsedTestCase[]): ParsedTestCase[] {
  return [
    ...testCases.filter(tc => !tc.isHidden),
    ...testCases.filter(tc => tc.isHidden),
  ].map((tc, i) => ({
    ...tc,
    sequence: i,
    isSample: i === 0 && !tc.isHidden,
    explanation: tc.explanation?.trim() || (tc.isHidden ? `Hidden Test Case ${i + 1}` : `Test Case ${i + 1}`),
  }));
}

function parseProgrammingBlocks(raw: string): ParsedProgrammingQuestion[] {
  if (!raw || !raw.trim()) return [];

  const blocks = raw
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n+/)
    .map(b => b.trim())
    .filter(Boolean);

  const out: ParsedProgrammingQuestion[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
    if (lines.length === 0) continue;

    let title = '';
    let description = '';
    let difficultyRaw = '';
    const constraints: string[] = [];
    const testCases: ParsedTestCase[] = [];
    let hiddenSection = false;   // toggled on by a "Hidden Test Cases:" section header

    // A test case is assembled across lines so multi-line stdin/stdout works:
    // continuation lines after an "Input:"/"Output:" are appended until the next
    // marker, then flushed into one test case. A case is emitted only once it
    // has an Output (matches the original "push on Output" behaviour).
    let curInput: string[] | null = null;
    let curOutput: string[] | null = null;
    let curHidden = false;
    let mode: 'input' | 'output' | null = null;

    const flush = () => {
      if (curOutput !== null) {
        testCases.push({
          input: (curInput ?? []).join('\n'),
          expectedOutput: curOutput.join('\n'),
          isSample: false,
          isHidden: curHidden,
          points: 1,
          explanation: '',
          sequence: 0,
        });
      }
      curInput = null; curOutput = null; curHidden = false; mode = null;
    };

    for (const line of lines) {
      const tm = line.match(/^(?:title|name)\s*[:.)-]\s*(.+)$/i);
      if (tm) { flush(); title = tm[1].trim(); continue; }

      const dm = line.match(/^(?:description|desc|problem)\s*[:.)-]\s*(.+)$/i);
      if (dm) { flush(); description = dm[1].trim(); continue; }

      const lm = line.match(/^(?:difficulty|level)\s*[:.)-]\s*(.+)$/i);
      if (lm) { flush(); difficultyRaw = lm[1].trim(); continue; }

      const cm = line.match(/^(?:constraint|constraints)\s*[:.)-]\s*(.+)$/i);
      if (cm) { flush(); constraints.push(cm[1].trim()); continue; }

      // ── Section headers (whole line, no value) switch which bucket the
      //    following Input/Output pairs land in. ──
      //    "Hidden Test Cases:" / "Hidden Tests:" / "Hidden:"      → hidden
      //    "Sample/Visible/Public Test Cases:" (or "…Tests:")      → visible
      if (/^hidden(?:\s*(?:test\s*cases?|tests?))?\s*:?\s*$/i.test(line)) { flush(); hiddenSection = true; continue; }
      if (/^(?:sample|visible|public)(?:\s*(?:test\s*cases?|tests?))?\s*:?\s*$/i.test(line)) { flush(); hiddenSection = false; continue; }

      // ── Inline hidden markers: "Hidden Input:" / "Hidden Output:" force a
      //    single pair hidden regardless of the current section. ──
      const him = line.match(/^(?:hidden\s*input|h\s*input|hinput)\s*[:.)-]\s*(.*)$/i);
      if (him) { flush(); curInput = [him[1]]; curHidden = true; mode = 'input'; continue; }

      const hom = line.match(/^(?:hidden\s*(?:output|expected)|h\s*output|houtput)\s*[:.)-]\s*(.*)$/i);
      if (hom) { curOutput = [hom[1]]; curHidden = true; mode = 'output'; continue; }

      // A new "Input:" starts a fresh test case (flush the previous one first);
      // "Output:" belongs to the input currently being assembled.
      const im = line.match(/^(?:input|in)\s*[:.)-]\s*(.*)$/i);
      if (im) { flush(); curInput = [im[1]]; curHidden = hiddenSection; mode = 'input'; continue; }

      const om = line.match(/^(?:output|out|expected)\s*[:.)-]\s*(.*)$/i);
      if (om) { curOutput = [om[1]]; if (!curHidden) curHidden = hiddenSection; mode = 'output'; continue; }

      // Untagged line → continuation of the current Input/Output (multi-line
      // stdin/stdout), else the title (if none yet), else the description.
      if (mode === 'input' && curInput) { curInput.push(line); continue; }
      if (mode === 'output' && curOutput) { curOutput.push(line); continue; }
      if (!title) { title = line; continue; }
      description = description ? `${description} ${line}` : line;
    }
    flush(); // emit the trailing test case

    if (!title && !description) continue;

    out.push(withSample({
      questionType: 'programming',
      title: title || 'Untitled Programming Question',
      description,
      difficulty: normalizeDifficulty(difficultyRaw),
      difficultyDeclared: isDeclaredDifficulty(difficultyRaw),
      constraints,
      testCases: orderTestCases(testCases),
    }));
  }

  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// ASSESSMENT-PAPER parser — the shape trainers actually hand us as .docx / .pdf:
//
//   Minimum Difference Between Highest and Lowest of K Scores | Easy | 10 Marks
//   Problem Statement: You are given an integer array nums, ...
//   Input Format
//   An integer array nums.
//   An integer k.
//   Output Format
//   A single integer: the minimum possible difference ...
//   Constraints
//   1 <= k <= nums.length <= 1000
//   Test Cases
//   Test Case 1
//   Input:
//   nums = [90,80,70,60,50], k = 2
//   Output:
//   10
//   Expected Complexity: O (n log n) time and O (1) extra space
//
// Questions are split on the "Title | Difficulty | Marks" header line — or, for
// a paper without those, on each "Problem Statement" with the line above it as
// the title — so the exam preamble (Topic / Date / Total Marks) is dropped.
//
// The test-case literal is rewritten into real stdin by testCaseStdin.ts, since
// that is what every runner feeds the program:
//   "nums = [90,80,70,60,50], k = 2"  →  "90 80 70 60 50\n2"
// ─────────────────────────────────────────────────────────────────────────────

type DocSection = 'statement' | 'explanation' | 'inputFormat' | 'outputFormat' | 'constraints' | 'complexity' | 'notes' | 'cases';

interface DocHeader {
  title: string; difficulty?: string; marks?: number;
  /** Reference links written under the title (e.g. the LeetCode problem URL). */
  links?: string[];
}

/**
 * A line that is nothing but a link - bare, or wrapped the way papers write it
 * under the title: "[ https://leetcode.com/... ]", "(https://...)", "<https://...>",
 * optionally labelled ("Link: https://..."). The URL is the first capture that
 * matched; use `linkOf`.
 */
const URL_LINE = /^(?:(?:link|url|reference|ref|source|leetcode|problem\s*link)\s*[:\-\u2013]\s*)?(?:\[\s*(https?:\/\/[^\s<>]+?)\s*\]|\(\s*(https?:\/\/[^\s<>]+?)\s*\)|<\s*(https?:\/\/[^\s<>]+?)\s*>|(https?:\/\/[^\s<>]+?))[.,;]?$/i;

/** The URL of a link-only line, else null. */
const linkOf = (line: string): string | null => {
  const m = line.match(URL_LINE);
  return m ? (m[1] || m[2] || m[3] || m[4]) : null;
};

const HEADER_DIFF = /^(easy|medium|hard|beginner|intermediate|advanced|simple|moderate|difficult|expert)$/i;
const HEADER_MARKS = /^(\d+(?:\.\d+)?)\s*(?:marks?|points?|pts?)$/i;

// "Difficulty: Easy" / "Level - Hard" / "Difficulty Level: Medium" on a line of
// its own. The value must be a known difficulty word, so "Level order
// traversal" or "Level: 3" are never read as one.
const DIFF_LABEL_LINE =
  /^(?:difficulty(?:\s*level)?|level|complexity\s*level)\s*[:.\-–—]?\s*(easy|medium|hard|beginner|intermediate|advanced|simple|moderate|difficult|expert)\s*\.?$/i;

/** A row of a data table, as docTextExtract writes it: "| C1 | 5 |". */
const TABLE_ROW = /^\|.*\|$/;
const isTableRow = (s: string): boolean => TABLE_ROW.test(s.trim());

/** "Find Pivot Index | Easy | 10 Marks" → title + difficulty + marks, order-insensitive. */
function parseDocHeader(line: string): DocHeader | null {
  if (!line.includes('|')) return null;
  // A table row ("| Item | Easy |") is data, never a question header.
  if (isTableRow(line)) return null;
  const parts = line.split('|').map(p => p.trim()).filter(Boolean);
  if (parts.length < 2) return null;

  let difficulty: string | undefined;
  let marks: number | undefined;
  const rest: string[] = [];
  for (const p of parts) {
    if (difficulty === undefined && HEADER_DIFF.test(p)) { difficulty = p.toLowerCase(); continue; }
    const m = marks === undefined ? p.match(HEADER_MARKS) : null;
    if (m) { marks = parseFloat(m[1]); continue; }
    rest.push(p);
  }
  // A pipe inside prose (or a table row) is not a question header.
  if (difficulty === undefined && marks === undefined) return null;
  const title = rest.join(' | ').trim();
  return title ? { title, difficulty, marks } : null;
}

const SECTION_RES: Array<[RegExp, DocSection]> = [
  [/^problem\s*statement\b/i,                         'statement'],
  [/^(?:problem|description|question)(?=\s*[:.\-])/i, 'statement'],
  [/^input\s*format\b/i,                              'inputFormat'],
  [/^output\s*format\b/i,                             'outputFormat'],
  [/^constraints?\b/i,                                'constraints'],
  [/^expected\s*(?:time\s*|space\s*)?complexity\b/i,  'complexity'],
  [/^explanation(?=\s*[:.\-]|\s*$)/i,                 'explanation'],
  [/^notes?(?=\s*[:.\-]|\s*$)/i,                      'notes'],
];

const CASES_HEADER  = /^(?:test\s*cases?|sample\s*test\s*cases?|examples?)\s*[:.]?\s*$/i;
const HIDDEN_HEADER = /^hidden\s*(?:test\s*cases?|tests?)\s*[:.]?\s*$/i;
// "Test Case 1", "Example 2", and "Sample 3:" — a NUMBERED sample is one more
// test case. Only "Sample Input:" / "Sample Output:" (TC_INPUT / TC_OUTPUT
// below) is the info-only sample shown with the question.
const TC_HEADER     = /^(hidden\s+)?(?:(?:test\s*case|example|case)\s*#?\s*\d*|sample\s*#?\s*\d+)\s*[:.]?\s*$/i;

/**
 * "Sample 1: Input: nums = [1], target = 1 Output: true Explanation: …" — a
 * whole case on one line. Split it into the header, Input, Output and
 * Explanation lines the case reader expects; any other line is returned as is.
 */
function splitInlineCase(line: string): string[] {
  if (!/\binputs?\s*\d*\s*:/i.test(line) || !/\b(?:expected\s*)?outputs?\s*\d*\s*:/i.test(line)) return [line];
  const head = line.match(/^((?:hidden\s+)?(?:test\s*case|example|case|sample)\s*#?\s*\d+\s*[:.)-]?)\s*(?=(?:sample\s*)?inputs?\b)/i);
  if (!head && !/^(?:sample\s*|hidden\s*)?inputs?\s*\d*\s*:/i.test(line)) return [line];
  const rest = head ? line.slice(head[0].length) : line;
  const parts = rest
    .split(/\s+(?=(?:sample\s*|hidden\s*)?(?:expected\s*)?outputs?\s*\d*\s*:|explanation\s*:)/i)
    .map(s => s.trim())
    .filter(Boolean);
  return [...(head ? [head[1]] : []), ...parts];
}
const TC_INPUT      = /^(?:sample\s*|hidden\s*)?inputs?\s*\d*\s*:\s*(.*)$/i;
const TC_OUTPUT     = /^(?:sample\s*|hidden\s*)?(?:expected\s*)?outputs?\s*\d*\s*:\s*(.*)$/i;
const TC_EXPL       = /^(?:explanation|note)s?\s*:\s*(.*)$/i;

/** Leading bullet / numbering a paper (or a PDF text layer) puts on list items. */
const BULLET_RE = /^\s*(?:[•·▪◦●‣⁃*+]|-\s|\(?\d+[.)]\s|\(?[a-z][.)]\s)/i;
const isBulleted = (s: string): boolean => BULLET_RE.test(s);
const stripBullet = (s: string): string => s.replace(BULLET_RE, '').trim();

// ── Word wrap repair ─────────────────────────────────────────────────────────
// A .docx gives us one line per paragraph, but a PDF gives one line per RENDERED
// line, so a paragraph or a bullet arrives pre-chopped. These re-join it. Both
// are no-ops on .docx/.txt input, where the lines are already whole.

/** A bulleted item runs until the next bullet. A table row is never joined. */
function joinBulletWrapped(lines: string[]): string[] {
  return lines.reduce<string[]>((out, l) => {
    if (out.length && isBulleted(out[out.length - 1]) && !isBulleted(l)
      && !isTableRow(l) && !isTableRow(out[out.length - 1])) out[out.length - 1] += ` ${l}`;
    else out.push(l);
    return out;
  }, []);
}

/** A prose line that doesn't finish a sentence continues on the next one. A table row is never joined. */
function joinProseWrapped(lines: string[]): string[] {
  return lines.reduce<string[]>((out, l) => {
    if (out.length && !/[.!?:;]$/.test(out[out.length - 1])
      && !isTableRow(l) && !isTableRow(out[out.length - 1])) out[out.length - 1] += ` ${l}`;
    else out.push(l);
    return out;
  }, []);
}

interface DocSectionHit { section: DocSection; hidden: boolean; rest: string }

function matchDocSection(line: string): DocSectionHit | null {
  if (HIDDEN_HEADER.test(line)) return { section: 'cases', hidden: true, rest: '' };
  if (CASES_HEADER.test(line)) return { section: 'cases', hidden: false, rest: '' };
  for (const [re, section] of SECTION_RES) {
    const m = line.match(re);
    if (!m) continue;
    // Keep whatever followed the header on the same line ("Problem Statement: You are…").
    const rest = line.slice(m[0].length).replace(/^\s*[:.–—-]?\s*/, '').trim();
    return { section, hidden: false, rest };
  }
  return null;
}

const escapeHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Inline styles, so the table has its borders wherever the description is
// shown (the question form's editor, the student editors) - the app's base CSS
// strips table borders.
const TH = 'border:1px solid #d0d5dd;padding:6px 12px;background:#f2f4f7;font-weight:600;text-align:left;';
const TD = 'border:1px solid #d0d5dd;padding:6px 12px;text-align:left;';

/** "Required Tasks" / "Cost Matrix": up to four capitalised words, no closing punctuation. */
const isSubHeading = (line: string): boolean => {
  const t = line.trim();
  const words = t.split(/\s+/);
  return t.length > 0 && t.length <= 40 && words.length <= 4 && !/[.!?:;,]$/.test(t)
    && words.every(w => /^[A-Z0-9(]/.test(w)) && !isTableRow(t);
};

/** "| a | b |" rows → an HTML table, the first row as its header. */
export function tableHtml(rows: string[]): string {
  const cells = (row: string) => row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => escapeHtml(c.trim()));
  const [head, ...body] = rows.map(cells);
  const width = Math.max(...[head, ...body].map(r => r.length));
  const pad = (r: string[]) => [...r, ...Array(Math.max(0, width - r.length)).fill('')];
  return `<table style="border-collapse:collapse;margin:8px 0;font-size:13px;">`
    + `<thead><tr>${pad(head).map(c => `<th style="${TH}">${c}</th>`).join('')}</tr></thead>`
    + `<tbody>${body.map(r => `<tr>${pad(r).map(c => `<td style="${TD}">${c}</td>`).join('')}</tr>`).join('')}</tbody>`
    + `</table>`;
}

/**
 * The Problem Description is stored as an HTML content block (the editor is a
 * contentEditable and the student view renders it with dangerouslySetInnerHTML),
 * so the paper's sections are rebuilt as real markup rather than a run-on line.
 */
const SECTION_LABEL: Partial<Record<DocSection, string>> = {
  statement: 'Problem Statement',
  explanation: 'Explanation',
  inputFormat: 'Input Format',
  outputFormat: 'Output Format',
  notes: 'Notes',
};

function buildDescriptionHtml(d: {
  statement: string[]; explanation?: string[]; inputFormat: string[]; outputFormat: string[]; complexity: string[]; notes: string[];
  sampleExplanation?: string[];
  /** Sections in the order the paper wrote them (first appearance). */
  order?: DocSection[];
  /** The statement carried a "Problem Statement:" label in the paper. */
  statementLabeled?: boolean;
  links?: string[];
}): string {
  const out: string[] = [];
  // Paragraphs, with each run of table rows rebuilt as a real table.
  const para = (lines: string[]) => {
    const html: string[] = [];
    let text: string[] = [];
    let rows: string[] = [];
    const flushText = () => { html.push(...joinProseWrapped(text).map(l => `<p>${escapeHtml(l)}</p>`)); text = []; };
    const flushRows = () => { if (rows.length) html.push(tableHtml(rows)); rows = []; };
    for (const l of lines) {
      if (isTableRow(l)) { flushText(); rows.push(l); continue; }
      flushRows();
      // A short Title Case line ("Required Tasks", "Cost Matrix") is a heading
      // of its own, not the start of the sentence below it.
      if (isSubHeading(l)) { flushText(); html.push(`<p><b>${escapeHtml(l.trim())}</b></p>`); continue; }
      text.push(l);
    }
    flushText(); flushRows();
    return html.join('');
  };
  const list = (lines: string[]) =>
    `<ul>${joinBulletWrapped(lines).map(l => `<li>${escapeHtml(stripBullet(l))}</li>`).join('')}</ul>`;
  const lines: Partial<Record<DocSection, string[]>> = {
    statement: d.statement, explanation: d.explanation ?? [], inputFormat: d.inputFormat,
    outputFormat: d.outputFormat, notes: d.notes,
  };

  // Each section as the paper wrote it, in the paper's order. A one-paragraph
  // section reads "<b>Label:</b> text"; a longer one gets a heading, with the
  // formats as a list (a PDF's wrapped lines are re-joined first).
  const order = (d.order ?? []).filter(s => s in lines);
  for (const s of ['statement', 'explanation', 'inputFormat', 'outputFormat', 'notes'] as DocSection[]) {
    if (!order.includes(s)) order.push(s);
  }
  for (const s of order) {
    const body = lines[s] ?? [];
    if (!body.length) continue;
    const label = SECTION_LABEL[s] ?? '';
    // The description IS the problem statement, so it carries no
    // "Problem Statement" heading even when the paper wrote one.
    if (s === 'statement') { out.push(para(body)); continue; }
    const hasTable = body.some(isTableRow);
    const isFormat = (s === 'inputFormat' || s === 'outputFormat') && !hasTable;
    const joined = isFormat ? joinBulletWrapped(body) : joinProseWrapped(body);
    if (joined.length === 1 && !hasTable) {
      out.push(`<p><b>${label}:</b> ${escapeHtml(isFormat ? stripBullet(joined[0]) : joined[0])}</p>`);
    } else {
      out.push(`<p><b>${label}</b></p>`, isFormat ? list(body) : para(body));
    }
  }
  if (d.sampleExplanation?.length) out.push('<p><b>Sample Explanation</b></p>', para(d.sampleExplanation));
  if (d.complexity.length) out.push(`<p><b>Expected Complexity:</b> ${escapeHtml(d.complexity.join(' '))}</p>`);
  // Reference links (the LeetCode problem page) close the description.
  for (const url of d.links ?? []) {
    const safe = escapeHtml(url).replace(/"/g, '&quot;');
    const label = /(^|\.)leetcode\.com$/i.test((() => { try { return new URL(url).hostname; } catch { return ''; } })())
      ? 'LeetCode' : 'Reference';
    out.push(`<p><b>${label}:</b> <a href="${safe}" target="_blank" rel="noopener noreferrer">${safe}</a></p>`);
  }
  return out.join('');
}

interface RawDocCase { input: string[]; output: string[]; explanation: string[]; hidden: boolean; sample?: boolean }

function parseDocChunk(header: DocHeader, rawBody: string[]): ParsedProgrammingQuestion | null {
  const statement: string[] = [];
  const explanation: string[] = [];
  const inputFormat: string[] = [];
  const outputFormat: string[] = [];
  const constraints: string[] = [];
  const complexity: string[] = [];
  const notes: string[] = [];
  const cases: RawDocCase[] = [];
  const links: string[] = [...(header.links ?? [])];
  const order: DocSection[] = [];
  let statementLabeled = false;

  // A whole "Sample 1: Input: … Output: … Explanation: …" on one line is
  // spread over the lines the case reader expects.
  const body = rawBody.flatMap(l => splitInlineCase(l.trim()));

  let section: DocSection = 'statement';
  let hiddenDefault = false;
  let cur: RawDocCase | null = null;
  let capture: 'input' | 'output' | 'explanation' | null = null;

  const bucket = (): string[] => {
    if (!order.includes(section)) order.push(section);
    return section === 'inputFormat' ? inputFormat
      : section === 'outputFormat' ? outputFormat
      : section === 'constraints' ? constraints
      : section === 'complexity' ? complexity
      : section === 'notes' ? notes
      : section === 'explanation' ? explanation
      : statement;
  };

  const openCase = (hidden: boolean): RawDocCase => {
    cur = { input: [], output: [], explanation: [], hidden };
    cases.push(cur);
    capture = null;
    return cur;
  };

  // Test-case markers are matched before the section headers so a per-case
  // "Explanation:" stays with its case instead of ending the Test Cases block.
  const takeCaseMarker = (line: string): boolean => {
    const head = line.match(TC_HEADER);
    if (head) { openCase(hiddenDefault || !!head[1]); return true; }

    const inp = line.match(TC_INPUT);
    if (inp) {
      // A second "Input:" after the current case already has its output starts
      // the NEXT case (papers that list bare Input:/Output: pairs).
      const c = cur && cur.output.length === 0 ? cur : openCase(hiddenDefault || /^hidden/i.test(line));
      if (/^sample/i.test(line)) c.sample = true;
      capture = 'input';
      if (inp[1].trim()) c.input.push(inp[1].trim());
      return true;
    }
    const outp = line.match(TC_OUTPUT);
    if (outp) {
      const c = cur ?? openCase(hiddenDefault);
      if (/^sample/i.test(line)) c.sample = true;
      capture = 'output';
      if (outp[1].trim()) c.output.push(outp[1].trim());
      return true;
    }
    const expl = line.match(TC_EXPL);
    if (expl && cur) {
      capture = 'explanation';
      if (expl[1].trim()) cur.explanation.push(expl[1].trim());
      return true;
    }
    return false;
  };

  // An untagged line inside the Test Cases block continues the value currently
  // being collected — that's how a multi-line stdin survives. Lives in its own
  // closure so `cur` reads at its declared type (flow analysis can't see the
  // assignments `openCase` makes from inside a nested function).
  const takeCaseContinuation = (line: string): boolean => {
    if (!cur || !capture) return false;
    cur[capture].push(line);
    return true;
  };
  // "Output:" with its value on the next line — that next line IS the value,
  // even when it reads "Easy".
  const awaitingValue = (): boolean => !!cur && !!capture && cur[capture].length === 0;

  // A bare "Easy" / "Medium" / "Hard" counts only as the chunk's LAST non-blank
  // line — where a table's Level cell lands after the question text. Anywhere
  // else it may be a genuine test-case value, so it is left alone.
  const lastLine = body.reduce((last, l, i) => (l.trim() ? i : last), -1);
  let bodyDifficulty: string | undefined;

  for (let i = 0; i < body.length; i++) {
    const line = body[i].trim();
    // A blank line closes the value being collected but not the question.
    if (!line) { capture = null; continue; }

    // Checked before the test-case logic: otherwise the Level line is read as
    // one more line of the last case's expected output (or a constraint).
    const lbl = line.match(DIFF_LABEL_LINE);
    if (lbl || (i === lastLine && HEADER_DIFF.test(line) && !awaitingValue())) {
      bodyDifficulty ??= (lbl ? lbl[1] : line).toLowerCase();
      capture = null;
      continue;
    }

    // A bare link (the LeetCode page) is a reference, not prose.
    const url = linkOf(line);
    if (url) { if (!links.includes(url)) links.push(url); continue; }

    if (section === 'cases' && takeCaseMarker(line)) continue;

    const hit = matchDocSection(line);
    if (hit) {
      section = hit.section;
      if (hit.section === 'cases') { hiddenDefault = hit.hidden; cur = null; }
      if (hit.section === 'statement' && /^problem\s*statement\b/i.test(line)) statementLabeled = true;
      capture = null;
      if (hit.rest && hit.section !== 'cases') bucket().push(hit.rest);
      continue;
    }

    // A paper that jumps straight to "Test Case 1" without a "Test Cases" header.
    if (section !== 'cases' && (TC_HEADER.test(line) || TC_INPUT.test(line))) {
      section = 'cases';
      hiddenDefault = false;
      cur = null;
      if (takeCaseMarker(line)) continue;
    }

    if (section === 'cases') {
      if (takeCaseContinuation(line)) continue;
      // Stray prose between cases — keep it rather than drop it silently.
      statement.push(line);
      continue;
    }

    bucket().push(line);
  }

  // The paper's "Sample Input:" / "Sample Output:" is the worked example shown
  // with the question, and it is ALSO run as a test case - the first, visible
  // one, so it is the form's "Test Case 1 · Sample". (A second sample block is
  // just one more test case.) A paper without a sample shows its first test
  // case as the sample instead (withSample).
  const sampleCase = cases.find(c => c.sample);
  if (sampleCase) sampleCase.hidden = false;
  // The Input Format says what the program reads, size lines included, so the
  // sample's "nums = [1,3,5,6], target = 5" is laid out by it ("4\n1 3 5 6\n5").
  const formatText = inputFormat.join(' ');
  // "The next 'N' lines each contain A[i]" - an array sample is one value per line.
  const valuePerLine = /\b(?:next|following)\s+\S+\s+lines?\s+each\b|\beach\s+of\s+the\s+next\b/i.test(formatText);
  const testCases: ParsedTestCase[] = (sampleCase ? [sampleCase, ...cases.filter(c => c !== sampleCase)] : cases)
    .map(c => ({
      // A sample written as "5" / "[2,3,1,1,4]" is fed as "5" / "2 3 1 1 4".
      input: flattenArrayLines(normalizeStdinInputWithFormat(c.input.join('\n'), formatText), valuePerLine),
      expectedOutput: normalizeStdinOutput(c.output.join('\n')),
      isSample: false,
      isHidden: c.hidden,
      points: 1,
      explanation: c.explanation.join(' ').trim(),
      sequence: 0,
    }))
    .filter(tc => tc.input !== '' || tc.expectedOutput !== '');

  // ...kept exactly as written, with its explanation in the description.
  const sampleInput = sampleCase ? sampleCase.input.join('\n').trim() : '';
  const sampleOutput = sampleCase ? sampleCase.output.join('\n').trim() : '';
  const sampleExplanation = sampleCase ? sampleCase.explanation.filter(l => l.trim()) : [];

  const description = buildDescriptionHtml({
    statement, explanation, inputFormat, outputFormat, complexity, notes, sampleExplanation,
    order, statementLabeled, links,
  });
  if (!header.title && !description) return null;

  // "1 <= n <= 10^4; -10^4 <= nums[i] <= 10^4; …" on one line is several
  // constraints — one per row in the form.
  const constraintRows = joinBulletWrapped(constraints).map(stripBullet).filter(Boolean)
    .flatMap(c => (constraints.length === 1 && c.includes(';') ? c.split(/\s*;\s*/) : [c]))
    .map(c => c.trim())
    .filter(Boolean);

  return withSample({
    questionType: 'programming',
    // A PDF renders Word's auto-numbering as literal text ("1. Find Pivot Index").
    title: stripBullet(header.title) || 'Untitled Programming Question',
    description,
    difficulty: normalizeDifficulty(header.difficulty ?? bodyDifficulty),
    difficultyDeclared: (header.difficulty ?? bodyDifficulty) !== undefined,
    constraints: constraintRows,
    testCases: orderTestCases(testCases),
    ...(header.marks !== undefined ? { marks: header.marks } : {}),
    ...(sampleInput || sampleOutput ? { sampleInput, sampleOutput } : {}),
  });
}

/**
 * Split a paper into one chunk per question. Returns [] when the text carries
 * none of the assessment-paper landmarks, which is the caller's signal to fall
 * back to the simpler `Title:/Input:/Output:` block format.
 */
function splitDocChunks(lines: string[]): { header: DocHeader; body: string[] }[] {
  const found: { at: number; header: DocHeader; bodyStart: number }[] = [];

  lines.forEach((raw, i) => {
    const line = raw.trim();
    const single = parseDocHeader(line);
    // A PDF wraps a long header, stranding the tail ("… | Easy | 10" / "Marks")
    // on the next line. Re-join when doing so recovers the marks.
    const next = (lines[i + 1] ?? '').trim();
    const canJoin = !!next && next.split(/\s+/).length <= 3 && !/[|:]/.test(next);
    const joined = canJoin ? parseDocHeader(`${line} ${next}`) : null;

    if (joined && (!single || (single.marks === undefined && joined.marks !== undefined))) {
      found.push({ at: i, header: joined, bodyStart: i + 2 });
    } else if (single) {
      found.push({ at: i, header: single, bodyStart: i + 1 });
    }
  });

  if (found.length) {
    return found.map((f, n) => ({
      header: f.header,
      body: lines.slice(f.bodyStart, n + 1 < found.length ? found[n + 1].at : lines.length),
    }));
  }

  // A table paper ("Q. No. | Question Details | Level"): every row is one
  // question, whether or not it writes "Problem Statement".
  const rows = splitNumberedRows(lines);
  if (rows.length) return rows;

  // No "Title | Difficulty | Marks" line — anchor on "Problem Statement" and
  // take the nearest non-blank line above it as the title.
  const stmtIdx: number[] = [];
  lines.forEach((l, i) => { if (/^\s*problem\s*statement\b/i.test(l)) stmtIdx.push(i); });
  if (!stmtIdx.length) return [];

  const labelDiff: (string | undefined)[] = [];
  const headerLinks: string[][] = stmtIdx.map(() => []);
  // Where each question's header block begins (its number line, title, links)
  // — the previous question's body ends just above it.
  const blockStart: number[] = [];
  const titleIdx = stmtIdx.map((s, n) => {
    let t = s - 1;
    // "Title / Level: Easy / Problem Statement: …" — step over the label (it is
    // this question's difficulty) and over a reference link ("https://leetcode
    // …") to reach the real title above them.
    for (; t >= 0; t--) {
      const l = lines[t].trim();
      if (!l) continue;
      const u = linkOf(l);
      if (u) { headerLinks[n].unshift(u); continue; }
      const d = l.match(DIFF_LABEL_LINE);
      if (!d) break;
      labelDiff[n] ??= d[1].toLowerCase();
    }
    // Don't reach back into the previous question for a title.
    const floor = n === 0 ? -1 : stmtIdx[n - 1];
    const title = t > floor ? t : -1;
    // A table's "Question No." cell sits right above the title as a bare
    // number — the question's own number (n + 1), so a stray value from the
    // previous question's last test case is never mistaken for it.
    let start = title >= 0 ? title : s;
    for (let q = start - 1; q > floor; q--) {
      const l = lines[q].trim();
      if (!l) continue;
      if (/^\d+\s*[.)]?$/.test(l) && parseInt(l, 10) === n + 1) start = q;
      break;
    }
    blockStart[n] = start;
    return title;
  });

  return stmtIdx.map((s, n) => ({
    header: {
      title: titleIdx[n] >= 0 ? lines[titleIdx[n]].trim() : '',
      difficulty: labelDiff[n],
      links: headerLinks[n],
    },
    body: lines.slice(s, n + 1 < stmtIdx.length ? blockStart[n + 1] : lines.length),
  }));
}

/**
 * The rows of a question table ("Q. No. | Question Details | Level"), one
 * question each. docTextExtract ends every row with its "Difficulty: X" line
 * (lifted from the Level column) and each row opens with its question number,
 * so a row runs from number n to the n-th Difficulty line. The title is the
 * row's first line that isn't a link; the rest, links included, is the body.
 *
 * Returns [] unless the paper has exactly that shape - numbers 1, 2, 3 ... each
 * opening the row right after the previous row's Difficulty line, and every row
 * holding more than its title - so a paper that writes "Level: Easy" under each
 * title (not at the row's end) still goes to the Problem Statement splitter.
 */
const QNO_LINE = /^(\d+)\s*[.)]?$/;

function splitNumberedRows(lines: string[]): { header: DocHeader; body: string[] }[] {
  const ends: number[] = [];
  lines.forEach((l, i) => { if (DIFF_LABEL_LINE.test(l.trim())) ends.push(i); });
  if (!ends.length) return [];

  const isNumber = (i: number, n: number): boolean => {
    const m = (lines[i] ?? '').trim().match(QNO_LINE);
    return !!m && parseInt(m[1], 10) === n;
  };
  const nextFilled = (i: number): number => {
    while (i < lines.length && !lines[i].trim()) i++;
    return i;
  };
  const isContent = (l: string): boolean => {
    const t = l.trim();
    return !!t && !DIFF_LABEL_LINE.test(t) && !linkOf(t);
  };

  const out: { header: DocHeader; body: string[] }[] = [];
  let prevEnd = -1;
  for (let k = 0; k < ends.length; k++) {
    // Row 1 starts at the paper's first "1" line (after its preamble); every
    // later row right after the previous row's Difficulty line.
    const start = k === 0
      ? lines.findIndex((_, i) => i < ends[0] && isNumber(i, 1))
      : nextFilled(prevEnd + 1);
    if (start < 0 || start >= ends[k] || !isNumber(start, k + 1)) return [];

    const row = lines.slice(start + 1, ends[k] + 1);
    const t = row.findIndex(isContent);
    if (t < 0) return [];
    const first = row[t].trim();
    // A row that opens straight with "Problem Statement: ..." has no title line.
    const titled = !matchDocSection(first);
    const body = titled ? [...row.slice(0, t), ...row.slice(t + 1)] : row;
    if (!body.some(isContent)) return [];
    out.push({ header: { title: titled ? first : '' }, body });
    prevEnd = ends[k];
  }
  return out;
}

/** Parse an assessment paper. Returns [] when the text isn't in that shape. */
export function parseProgrammingDoc(raw: string): ParsedProgrammingQuestion[] {
  if (!raw || !raw.trim()) return [];
  const lines = raw.replace(/\r\n?/g, '\n').split('\n');
  return splitDocChunks(lines)
    .map(c => parseDocChunk(c.header, c.body))
    .filter((q): q is ParsedProgrammingQuestion => !!q);
}

/**
 * Parse programming questions out of a document. Assessment papers
 * ("Problem Statement" / "Test Cases" sections) are tried first; then a
 * hands-on sheet numbered Q1, Q2 ... (one question per number, see
 * splitNumberedSheet); anything else falls back to the simpler
 * `Title:/Description:/Input:/Output:` block format.
 */
export function parseProgrammingTxt(raw: string): ParsedProgrammingQuestion[] {
  // List-level marks (ExtractOptions.listLevels) are read by the numbered-sheet
  // splitter only; the paper and block parsers get the text as they always did.
  const plain = raw.replace(LIST_LEVEL_MARKS, '');
  const fromDoc = parseProgrammingDoc(plain);
  if (fromDoc.length) return fromDoc;
  // Q1, Q2 labels mark the questions whatever else the sheet holds. Plain
  // 1, 2 numbering does only on a sheet with no Title: / Input: / Output:
  // labels - in a block-format paper it is a question's own step list.
  const qLabels = plain.split('\n').filter(l => SHEET_Q_MARKER.test(l.trim())).length;
  const blockLabels = /^\s*(?:title|input|output|expected(?:\s*output)?)\s*:/im.test(plain);
  if (qLabels >= 2 || !blockLabels) {
    const fromSheet = parseNumberedProgrammingQuestions(raw);
    if (fromSheet.length) return fromSheet;
  }
  return parseProgrammingBlocks(plain);
}

/** Read an uploaded document (.txt / .docx / .pdf) and parse it. */
export async function parseProgrammingFile(file: File): Promise<ParsedProgrammingQuestion[]> {
  return parseProgrammingTxt(await extractDocumentText(file, { listLevels: true }));
}

// ─────────────────────────────────────────────────────────────────────────────
// DATABASE parser — one question per numbered item of a hands-on / lab sheet,
// or per labelled block.
//
// Numbered sheet (the common case):
//   Regions Table                                  <- section heading
//   Q2: Create a table named regions with:         <- question ("Q1", "Q2" ...)
//     region_id as primary key (INT, not null).    <- its points
//     region_name with a maximum of 25 characters.
// With no "Q1"-style labels the sheet's own 1, 2, 3 numbering marks the
// questions - typed ("1.", "2)") or Word's automatic list numbering, which
// the .docx reader passes on as list levels (ExtractOptions.listLevels).
// Inside a question, Difficulty: / Query: / Result: / Solution: /
// Constraint: lines fill those fields.
//
// Labelled blocks (one blank line between questions):
//   Title: Top customers
//   Description: Find the top 5 customers by revenue.
//   Difficulty: Medium
//   Query: SELECT name FROM customers ORDER BY revenue DESC LIMIT 5;
//   Result: Alice | Bob | Carol
//   Constraint: read-only
// ─────────────────────────────────────────────────────────────────────────────

export interface ParsedDatabaseQuestion {
  questionType: 'database';
  title: string;
  description: string;
  difficulty: 'easy' | 'medium' | 'hard';
  /** True when the document states the level; otherwise the form's level applies. */
  difficultyDeclared: boolean;
  sampleQuery: string;
  sampleResult: string;
  constraints: string[];
  /** Reference solution, when the document carries one ("Solution:" / "Answer:"). */
  solutionCode: string;
  /** The document's own number for the question - "Q3", or "3". */
  docLabel: string;
}

const isDeclaredDifficulty = (raw?: string): boolean => !!raw && !!DIFF_MAP[raw.trim().toLowerCase()];

/** Title: / Description: / Query: / Result: blocks, one blank line apart. */
function parseLabeledDatabaseBlocks(raw: string): ParsedDatabaseQuestion[] {
  const blocks = raw
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n+/)
    .map(b => b.trim())
    .filter(Boolean);

  const out: ParsedDatabaseQuestion[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
    if (lines.length === 0) continue;

    let title = '';
    let description = '';
    let difficultyRaw = '';
    let sampleQuery = '';
    let sampleResult = '';
    const constraints: string[] = [];

    for (const line of lines) {
      const tm = line.match(/^(?:title|name)\s*[:.)-]\s*(.+)$/i);
      if (tm) { title = tm[1].trim(); continue; }
      const dm = line.match(/^(?:description|desc|problem)\s*[:.)-]\s*(.+)$/i);
      if (dm) { description = dm[1].trim(); continue; }
      const lm = line.match(/^(?:difficulty|level)\s*[:.)-]\s*(.+)$/i);
      if (lm) { difficultyRaw = lm[1].trim(); continue; }
      const qm = line.match(/^(?:query|sql|sample\s*query)\s*[:.)-]\s*(.+)$/i);
      if (qm) { sampleQuery = qm[1].trim(); continue; }
      const rm = line.match(/^(?:result|output|expected|sample\s*result)\s*[:.)-]\s*(.+)$/i);
      if (rm) { sampleResult = rm[1].trim(); continue; }
      const cm = line.match(/^(?:constraint|constraints)\s*[:.)-]\s*(.+)$/i);
      if (cm) { constraints.push(cm[1].trim()); continue; }
      if (!title) { title = line; continue; }
      description = description ? `${description} ${line}` : line;
    }

    if (!title && !description) continue;

    out.push({
      questionType: 'database',
      title: title || 'Untitled Database Question',
      description,
      difficulty: normalizeDifficulty(difficultyRaw),
      difficultyDeclared: isDeclaredDifficulty(difficultyRaw),
      sampleQuery,
      sampleResult,
      constraints,
      solutionCode: '',
      docLabel: '',
    });
  }

  return out;
}

// "Q1:", "Q.2)", "Q 3 -", "Question 4:", "Ques 5." - the question's own label.
const SHEET_Q_MARKER = /^(?:q|ques|question)\s*\.?\s*(?:no\.?\s*)?(\d{1,3})(?:\s*[:.)\]\-–—]+\s*|\s+|$)(.*)$/i;
// "1.", "2)" - a typed question number, used when no line carries a Q label.
const SHEET_N_MARKER = /^(\d{1,3})\s*[.)]\s+(\S.*)$/;
// Field labels inside a numbered question.
const DB_FIELD = /^(difficulty|level|sample\s*query|query|sql|sample\s*(?:result|output)|expected\s*(?:result|output)?|result|output|solution|answer|constraints?)\s*:\s*(.*)$/i;
const SHEET_BULLET = /^[•●▪◦*-]\s+/;
const SHEET_SMALL_WORD = /^(?:a|an|and|as|at|by|for|in|of|on|or|the|to|with|&|-|–)$/i;
// Section names too vague to title a question with.
const SHEET_GENERIC_HEADING = /^(?:part|section|unit|exercise|task|set|module|lab|hands[\s-]?on)\b/i;
const SHEET_MARKS = /\(\s*\d+(?:\.\d+)?\s*marks?\s*\)|\[\s*\d+(?:\.\d+)?\s*marks?\s*\]/gi;
const LIST_LEVEL_MARKS = new RegExp(LIST_LEVEL_MARK.source, 'gm');

interface SheetLine { text: string; level: number | null; bulleted: boolean }
interface SheetStart { label: string; text: string }

/**
 * A short Title-Case line with no closing punctuation: "Regions Table", "Job
 * History Data". Never a "Label: value" line ("Output: 30", "Topic: SQL").
 */
function isHeadingLike(s: string): boolean {
  const t = s.trim();
  if (!t || t.length > 60 || t.includes(':') || /[.;,?!]$/.test(t)) return false;
  const words = t.split(/\s+/);
  if (words.length > 7) return false;
  return words.every((w, i) => !/[a-z]/i.test(w) || /^[A-Z0-9("']/.test(w) || (i > 0 && SHEET_SMALL_WORD.test(w)));
}

export function shortTitle(s: string, max = 90): string {
  const t = s.replace(/\s+/g, ' ').replace(/\s*:\s*$/, '').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.-]+$/, '')}…`;
}

function toSheetLines(raw: string): SheetLine[] {
  return raw.replace(/\r\n?/g, '\n').split('\n').map(line => {
    const mark = line.match(LIST_LEVEL_MARK);
    let text = (mark ? line.slice(mark[0].length) : line).trim();
    const bulleted = SHEET_BULLET.test(text);
    if (bulleted) text = text.replace(SHEET_BULLET, '').trim();
    return { text, level: mark ? Number(mark[1]) : null, bulleted };
  });
}

/** The list level most of these lines sit at (null when they are not list items). */
function commonLevel(lines: SheetLine[], idxs: number[]): number | null {
  const counts = new Map<number, number>();
  for (const i of idxs) {
    const level = lines[i].level;
    if (level !== null) counts.set(level, (counts.get(level) || 0) + 1);
  }
  let best: number | null = null;
  counts.forEach((n, level) => {
    if (best === null || n > (counts.get(best) || 0) || (n === counts.get(best) && level < best)) best = level;
  });
  return best;
}

/** Which lines open a question: Q labels, else typed 1, 2 ..., else Word's list numbering. */
function findSheetQuestionStarts(lines: SheetLine[]): { starts: Map<number, SheetStart>; qLevel: number | null } {
  const starts = new Map<number, SheetStart>();

  // 1. "Q1:", "Q2:" - the author's own question labels win.
  lines.forEach((l, i) => {
    const m = l.text.match(SHEET_Q_MARKER);
    if (m) starts.set(i, { label: `Q${Number(m[1])}`, text: m[2].trim() });
  });
  if (starts.size) return { starts, qLevel: commonLevel(lines, Array.from(starts.keys())) };

  // 2. Typed "1.", "2)" - one running sequence from the first "1.", so a
  //    question's own numbered sub-list is not taken for more questions.
  const firstOne = lines.findIndex(l => Number(l.text.match(SHEET_N_MARKER)?.[1]) === 1);
  let expect: number | null = null;
  lines.forEach((l, i) => {
    if (firstOne >= 0 && i < firstOne) return;
    const m = l.text.match(SHEET_N_MARKER);
    if (!m || (expect !== null && Number(m[1]) !== expect)) return;
    starts.set(i, { label: m[1], text: m[2].trim() });
    expect = Number(m[1]) + 1;
  });
  if (starts.size >= 2) return { starts, qLevel: commonLevel(lines, Array.from(starts.keys())) };
  starts.clear();

  // 3. Word's automatic numbering: the outermost list level whose items read
  //    like questions; a shallower level of short titles holds section headings.
  const byLevel = new Map<number, number[]>();
  lines.forEach((l, i) => {
    if (l.level !== null && l.text) byLevel.set(l.level, [...(byLevel.get(l.level) || []), i]);
  });
  const levels = Array.from(byLevel.keys()).sort((a, b) => a - b);
  for (const level of levels) {
    const idxs = byLevel.get(level) || [];
    if (idxs.filter(i => isHeadingLike(lines[i].text)).length / idxs.length >= 0.5) continue;
    if (idxs.length < 2) break;
    idxs.forEach((i, k) => starts.set(i, { label: String(k + 1), text: lines[i].text }));
    return { starts, qLevel: level };
  }
  return { starts, qLevel: null };
}

/** One question of a numbered sheet, before it becomes a database or programming question. */
interface SheetQuestion {
  /** The sheet's own number for it: "Q3", or "3". */
  label: string;
  /** The section heading right above it ('' when none, or too vague to title with). */
  heading: string;
  /** Section text between that heading and the question. */
  intro: string[];
  /** The question line, its "Q3:" / "3." number removed. */
  first: string;
  /** Its following lines; `sub` marks a sub-point (deeper list level, or a bullet). */
  points: { text: string; sub: boolean }[];
  /** Labelled fields ("Query:", "Input:" ...) in sheet order, labels lower-cased. */
  fields: { key: string; lines: string[] }[];
  /** The level the sheet states for it, as written ('' when none). */
  difficulty: string;
}

/**
 * Split a hands-on / lab sheet into its numbered questions (Q labels, else
 * 1, 2 numbering - see findSheetQuestionStarts). Shared by the database and
 * programming parsers. `fieldRe` names the labelled lines that fill fields
 * instead of the description: group 1 is the label, group 2 the value written
 * on the same line; "Difficulty:" / "Level:" set the question's level.
 */
export function splitNumberedSheet(raw: string, fieldRe: RegExp): SheetQuestion[] {
  const lines = toSheetLines(raw);
  const { starts, qLevel } = findSheetQuestionStarts(lines);
  if (!starts.size) return [];

  const nextNonEmpty = (i: number): number => {
    for (let j = i + 1; j < lines.length; j++) if (lines[j].text) return j;
    return -1;
  };
  // The sheet's first line is its own title ("SQL Practice"), not a section.
  const firstLine = nextNonEmpty(-1);
  const isHeading = (i: number): boolean => {
    const l = lines[i];
    if (qLevel !== null && l.level !== null && l.level < qLevel) return true;
    if (i === firstLine) return false;
    const next = nextNonEmpty(i);
    return next >= 0 && starts.has(next) && isHeadingLike(l.text);
  };

  const out: SheetQuestion[] = [];
  const finish = (q: SheetQuestion | null) => {
    if (!q || (!q.first && !q.points.length)) return;
    if (!q.first) q.first = q.points.shift()?.text || '';
    out.push({ ...q, heading: SHEET_GENERIC_HEADING.test(q.heading) ? '' : q.heading });
  };

  let cur: SheetQuestion | null = null;
  // The field lines are going into; null while they belong to the description.
  let field: { key: string; lines: string[] } | null = null;
  let heading = '';
  let afterHeading = false;
  let intro: string[] = [];
  // A section with text but no numbered question in it: that text is the
  // question - never dropped.
  const flushSection = () => {
    if (!afterHeading || !intro.length) return;
    finish({
      label: String(out.length + 1), heading, intro: [], first: intro[0],
      points: intro.slice(1).map(text => ({ text, sub: false })), fields: [], difficulty: '',
    });
    intro = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const start = starts.get(i);
    if (start) {
      finish(cur);
      let text = start.text;
      let difficulty = '';
      // "(Easy)" / "[Hard]" on the question line states its level too.
      const tag = text.match(/[[(]\s*(easy|medium|hard)\s*[\])]/i);
      if (tag) { difficulty = tag[1]; text = text.replace(tag[0], '').replace(/\s{2,}/g, ' ').trim(); }
      cur = { label: start.label, heading, intro, first: text, points: [], fields: [], difficulty };
      field = null;
      heading = ''; intro = []; afterHeading = false;
      continue;
    }
    if (!l.text) continue;
    if (isHeading(i)) {
      finish(cur);
      cur = null; field = null;
      flushSection();
      heading = l.text; intro = []; afterHeading = true;
      continue;
    }
    if (!cur) {
      // Text between a section heading and its first question introduces
      // that question; anything before the first heading is the sheet's
      // header (hands-on no., topic, date) and is left out.
      if (afterHeading) intro.push(l.text);
      continue;
    }
    const f = l.text.match(fieldRe);
    const key = f ? f[1].toLowerCase().replace(/\s+/g, ' ') : '';
    if (f && !(key === 'level' && !isDeclaredDifficulty(f[2]))) {
      const value = f[2].trim();
      if (key === 'difficulty' || key === 'level') { cur.difficulty = value; field = null; continue; }
      field = { key, lines: value ? [value] : [] };
      cur.fields.push(field);
      continue;
    }
    if (field) { field.lines.push(l.text); continue; }
    if (!cur.first) { cur.first = l.text; continue; }
    cur.points.push({ text: l.text, sub: l.bulleted || (qLevel !== null && l.level !== null && l.level > qLevel) });
  }
  finish(cur);
  flushSection();
  return out;
}

/** A sheet question's title: its section heading, else its own first line. */
export const sheetTitle = (q: SheetQuestion): string =>
  q.heading || shortTitle(q.first.replace(SHEET_MARKS, '')) || `Question ${q.label}`;

/** The text of every field whose label matches `keys`, in sheet order. */
const sheetField = (q: SheetQuestion, keys: RegExp): string =>
  q.fields.filter(f => keys.test(f.key)).map(f => f.lines.join('\n')).join('\n').trim();

function parseNumberedDatabaseQuestions(raw: string): ParsedDatabaseQuestion[] {
  return splitNumberedSheet(raw, DB_FIELD).map(q => {
    // A line ending in ":" ("... with the following:") introduces a list.
    const listy = /:\s*$/.test(q.first);
    return {
      questionType: 'database' as const,
      title: sheetTitle(q),
      // Plain lines: the form turns each into a text block of its own.
      description: [...q.intro, q.first, ...q.points.map(p => (p.sub || listy ? `• ${p.text}` : p.text))]
        .filter(Boolean).join('\n'),
      difficulty: normalizeDifficulty(q.difficulty),
      difficultyDeclared: isDeclaredDifficulty(q.difficulty),
      sampleQuery: sheetField(q, /^(?:sample query|query|sql)$/),
      sampleResult: sheetField(q, /^(?:sample (?:result|output)|expected(?: (?:result|output))?|result|output)$/),
      constraints: q.fields.filter(f => /^constraints?$/.test(f.key)).flatMap(f => f.lines),
      solutionCode: sheetField(q, /^(?:solution|answer)$/),
      docLabel: q.label,
    };
  });
}

// Field labels inside a numbered programming question.
const PROG_FIELD = /^(difficulty|level|sample\s*input|sample\s*output|hidden\s*input|hidden\s*output|input|output|expected\s*output|expected|constraints?)\s*:\s*(.*)$/i;

function parseNumberedProgrammingQuestions(raw: string): ParsedProgrammingQuestion[] {
  return splitNumberedSheet(raw, PROG_FIELD).map(q => {
    // Input: / Output: pairs are test cases; a "Sample" pair is also the
    // worked example shown with the question.
    const testCases: ParsedTestCase[] = [];
    let sample: { input: string; output: string } | null = null;
    let pending: { input: string; hidden: boolean; sample: boolean } | null = null;
    for (const f of q.fields) {
      const text = f.lines.join('\n').trim();
      if (/input$/.test(f.key)) {
        pending = { input: text, hidden: f.key.startsWith('hidden'), sample: f.key.startsWith('sample') };
      } else if (/output$|^expected$/.test(f.key)) {
        const input = pending?.input ?? '';
        if (!sample && (f.key.startsWith('sample') || pending?.sample)) sample = { input, output: text };
        testCases.push({
          input, expectedOutput: text, isSample: false,
          isHidden: f.key.startsWith('hidden') || !!pending?.hidden,
          points: 1, explanation: '', sequence: 0,
        });
        pending = null;
      }
    }

    // The description is an HTML block: the question, its points as a list.
    const listy = /:\s*$/.test(q.first);
    const html = [...q.intro, q.first].map(l => `<p>${escapeHtml(l)}</p>`);
    let items: string[] = [];
    const flushList = () => {
      if (items.length) html.push(`<ul>${items.map(t => `<li>${escapeHtml(t)}</li>`).join('')}</ul>`);
      items = [];
    };
    for (const p of q.points) {
      if (p.sub || listy) { items.push(p.text); continue; }
      flushList();
      html.push(`<p>${escapeHtml(p.text)}</p>`);
    }
    flushList();

    const marks = q.first.match(/[([]\s*(\d+(?:\.\d+)?)\s*marks?\s*[)\]]/i);
    return withSample({
      questionType: 'programming',
      title: sheetTitle(q),
      description: html.join(''),
      difficulty: normalizeDifficulty(q.difficulty),
      difficultyDeclared: isDeclaredDifficulty(q.difficulty),
      constraints: q.fields.filter(f => /^constraints?$/.test(f.key)).flatMap(f => f.lines),
      testCases: orderTestCases(testCases),
      docLabel: q.label,
      ...(marks ? { marks: Number(marks[1]) } : {}),
      ...(sample ? { sampleInput: sample.input, sampleOutput: sample.output } : {}),
    });
  });
}

export function parseDatabaseTxt(raw: string): ParsedDatabaseQuestion[] {
  if (!raw || !raw.trim()) return [];
  const plain = raw.replace(LIST_LEVEL_MARKS, '');
  // A sheet of "Q1:", "Q2:" questions - even when it also has a Title: line.
  const qLabels = plain.split('\n').filter(l => SHEET_Q_MARKER.test(l.trim())).length;
  if (qLabels >= 2) return parseNumberedDatabaseQuestions(raw);
  // The labelled layout: Title: / Description: / Query: / Result: blocks.
  if (/^\s*title\s*:/im.test(plain)) return parseLabeledDatabaseBlocks(plain);
  const numbered = parseNumberedDatabaseQuestions(raw);
  return numbered.length ? numbered : parseLabeledDatabaseBlocks(plain);
}

/** Read an uploaded document (.txt / .docx / .pdf) and parse it. */
export async function parseDatabaseFile(file: File): Promise<ParsedDatabaseQuestion[]> {
  return parseDatabaseTxt(await extractDocumentText(file, { listLevels: true }));
}
