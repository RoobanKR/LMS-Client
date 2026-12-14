// Course Report ▸ "With question & answer details".
//
// Each student in turn: their details, then every question of the exercise
// with the answer they gave, the right answer, the marks and how it went.
// Both the PDF / print sheet (as appendix tables, one per student) and the
// Excel workbook (an Answers sheet) are built from `answerSections`.
//
// What a stored answer holds (answers in UserModel's questionAnswerSchema):
//   · MCQ — `codeAnswer` is the chosen option's text; several choices are
//     joined with " || " (older rows: a JSON list); True / False is "true" /
//     "false"; matching and ordering are JSON lists.
//   · Programming — `codeAnswer` is the code; a multi-file project keeps its
//     code in `files` (codeAnswer then only says "Multi-file project…"); an
//     HTML / CSS / JS answer is a JSON {html, css, js}.
//   · Others — uploads in `othersFiles`, a Notion answer in `notionPages`.

import type { ReportAppendix } from "@/app/lms/pages/servicemapping/components/serviceReport";
import {
  formatMarks, formatPercent, round1, STATUS_LABEL,
  type QuestionRow, type ReportExercise, type ReportStudent, type StudentResult,
} from "./reportData";

// Stored questions and answers come in many shapes; they are read defensively.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = Record<string, any>;

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

const parseJson = (s: string): unknown => {
  try { return JSON.parse(s); } catch { return null; }
};

const asText = (v: unknown): string => {
  if (v == null) return "";
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return v.map(asText).filter(Boolean).join(" ");
  if (typeof v === "object") return asText((v as Loose).value ?? (v as Loose).text ?? "");
  return String(v);
};

// Only the editor's own tags are taken out, so a question or an option about
// code keeps its "List<String>" or "a < b".
const HTML_TAG = /<\/?(?:p|br|div|span|strong|b|i|em|u|s|strike|mark|ul|ol|li|h[1-6]|code|pre|sub|sup|a|img|table|thead|tbody|tr|td|th|font|blockquote|hr)\b[^>]*>/gi;
const BLOCK_END = /<\/(?:p|div|li|h[1-6]|tr|pre|blockquote)>|<br\s*\/?>/gi;

/** A question's or an option's text as plain words: the editor's HTML out,
 *  its line breaks kept. */
export function plainText(v: unknown): string {
  return asText(v)
    .replace(BLOCK_END, "\n")
    .replace(HTML_TAG, "")
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Code as it was written: only line endings and tabs evened out. */
const codeText = (v: unknown): string =>
  String(v ?? "").replace(/\r\n?/g, "\n").replace(/\t/g, "    ").replace(/\s+$/, "");

export const isMcqQuestion = (q: Loose | null | undefined): boolean =>
  !!q && (String(q.questionType || "").toLowerCase() === "mcq" || !!q.mcqQuestionType || (!q.title && !!q.mcqQuestionTitle));

const mcqKind = (q: Loose) => String(q.mcqQuestionType || "").toLowerCase();

const optionsOf = (q: Loose): Loose[] => (Array.isArray(q.mcqQuestionOptions) ? q.mcqQuestionOptions : []);

/** "B. Paris" for an option's text; the text alone when it is not an option. */
const optionLabel = (q: Loose, text: string): string => {
  const options = optionsOf(q);
  const at = options.findIndex((o) => String(o?.text ?? "").trim() === text.trim());
  return at >= 0 ? `${LETTERS[at] ?? at + 1}. ${plainText(options[at].text)}` : plainText(text);
};

const listOf = (raw: string): string[] => {
  const parsed = parseJson(raw);
  if (Array.isArray(parsed)) return parsed.map((x) => String(x));
  return raw.split(" || ").filter((x) => x.trim() !== "");
};

const trueFalse = (v: unknown): string =>
  v === true || v === "true" ? "True" : v === false || v === "false" ? "False" : "";

const orderingText = (q: Loose, given: { itemId?: string; order?: number }[]): string => {
  const items: Loose[] = Array.isArray(q.orderingItems) ? q.orderingItems : [];
  return [...given]
    .sort((a, b) => Number(a.order) - Number(b.order))
    .map((g, i) => `${i + 1}. ${plainText(items.find((it) => String(it?._id) === String(g.itemId))?.text ?? g.itemId ?? "")}`)
    .join("\n");
};

function mcqAnswer(q: Loose, raw: string): string {
  switch (mcqKind(q)) {
    case "true_false":
      return trueFalse(raw) || raw;
    case "matching": {
      const pairs = parseJson(raw);
      return Array.isArray(pairs)
        ? pairs.map((p: Loose) => `${plainText(p?.left)} → ${plainText(p?.right)}`).join("\n")
        : raw;
    }
    case "ordering": {
      const given = parseJson(raw);
      return Array.isArray(given) ? orderingText(q, given as Loose[]) : raw;
    }
    case "multiple_select":
    case "checkboxes":
      return listOf(raw).map((t) => optionLabel(q, t)).join("\n");
    case "short_answer":
    case "essay":
    case "numeric":
      return raw;
    default: {
      if (!optionsOf(q).length) return raw;
      // An older multiple-choice row may hold a JSON list of one.
      const parsed = parseJson(raw);
      return Array.isArray(parsed) ? parsed.map((t) => optionLabel(q, String(t))).join("\n") : optionLabel(q, raw);
    }
  }
}

function codeAnswer(a: Loose, raw: string): string {
  const files: Loose[] = Array.isArray(a.files) ? a.files.filter((f: Loose) => f && (f.content || f.filename || f.name)) : [];
  if (files.length && (a.isMultiFile || files.length > 1 || /^Multi-file project/i.test(raw) || !raw.trim())) {
    return files
      .map((f, i) => `// ${f.filename || f.name || f.path || `File ${i + 1}`}\n${codeText(f.content)}`)
      .join("\n\n");
  }
  if (raw.trim().startsWith("{") && String(a.language || "").toLowerCase().includes("html")) {
    const parts = parseJson(raw) as Loose | null;
    if (parts && typeof parts === "object") {
      const out = (["html", "css", "js"] as const)
        .filter((k) => parts[k])
        .map((k) => `${k.toUpperCase()}:\n${codeText(parts[k])}`);
      if (out.length) return out.join("\n\n");
    }
  }
  return codeText(raw);
}

/** The answer the student gave, as text ("" when there is none). */
export function studentAnswerText(q: Loose | undefined, a: Loose | null | undefined): string {
  if (!a) return "";
  const raw = String(a.codeAnswer ?? "");
  const parts: string[] = [];
  if (q && isMcqQuestion(q)) parts.push(mcqAnswer(q, raw));
  else parts.push(codeAnswer(a, raw));
  for (const f of Array.isArray(a.othersFiles) ? a.othersFiles : []) {
    if (f) parts.push(`File: ${f.name || "upload"}${f.url ? ` (${f.url})` : ""}`);
  }
  if (Array.isArray(a.notionPages) && a.notionPages.length) {
    parts.push(`Notion answer: ${a.notionPages.length} page${a.notionPages.length === 1 ? "" : "s"}`);
  }
  return parts.filter((p) => p.trim() !== "").join("\n");
}

/** The right answer, from the question's answer key ("" for code, which the
 *  test cases judge). */
export function correctAnswerText(q: Loose | undefined): string {
  if (!q || !isMcqQuestion(q)) return "";
  switch (mcqKind(q)) {
    case "true_false":
      return trueFalse(q.trueFalseAnswer);
    case "short_answer":
      return plainText(q.shortAnswer);
    case "essay":
      return plainText(q.essayAnswer || q.shortAnswer);
    case "numeric": {
      if (q.numericAnswer == null) return "";
      const tol = Number(q.numericTolerance) || 0;
      return tol ? `${q.numericAnswer} (± ${tol})` : String(q.numericAnswer);
    }
    case "matching":
      return (Array.isArray(q.matchingPairs) ? q.matchingPairs : [])
        .map((p: Loose) => `${plainText(p?.left)} → ${plainText(p?.right)}`)
        .join("\n");
    case "ordering":
      return [...(Array.isArray(q.orderingItems) ? q.orderingItems : [])]
        .sort((a: Loose, b: Loose) => Number(a?.order) - Number(b?.order))
        .map((it: Loose, i: number) => `${i + 1}. ${plainText(it?.text)}`)
        .join("\n");
    default: {
      const options = optionsOf(q);
      const right = options
        .map((o, i) => (o?.isCorrect ? `${LETTERS[i] ?? i + 1}. ${plainText(o.text)}` : ""))
        .filter(Boolean);
      if (right.length) return right.join("\n");
      return (Array.isArray(q.mcqQuestionCorrectAnswers) ? q.mcqQuestionCorrectAnswers : [])
        .map((t: unknown) => optionLabel(q, String(t)))
        .join("\n");
    }
  }
}

const NOT_ANSWERED = "Not answered";

/** How the answer went: right or wrong, test cases passed, or not answered. */
export function answerResult(r: QuestionRow): string {
  if (r.status === "not_answered" || r.status === "pending") return NOT_ANSWERED;
  if (r.testsTotal != null && r.testsTotal > 0) return `${r.testsPassed ?? 0} / ${r.testsTotal} test cases passed`;
  if (isMcqQuestion(r.question)) return r.correct ? "Correct" : "Wrong";
  if (r.correct) return "Correct";
  return r.status === "evaluated" ? "Evaluated" : "Submitted";
}

const typeLabel = (r: QuestionRow): string => {
  if (isMcqQuestion(r.question)) return "MCQ";
  const t = String(r.type || "").trim();
  if (!t || t === "—") return "—";
  return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
};

// A long answer is cut into pieces, one table row each, so no row grows
// taller than a page: at most this many lines, or characters, a piece.
const PIECE_LINES = 18;
const PIECE_CHARS = 900;

/** `text` in pieces of at most PIECE_LINES lines / PIECE_CHARS characters
 *  (a longer line is split too); [""] for no text. */
export function pieces(text: string): string[] {
  if (!text) return [""];
  const out: string[] = [];
  let lines: string[] = [];
  let size = 0;
  const flush = () => {
    if (lines.length) out.push(lines.join("\n"));
    lines = [];
    size = 0;
  };
  for (const full of text.split("\n")) {
    for (let i = 0; i === 0 || i < full.length; i += PIECE_CHARS) {
      const piece = full.slice(i, i + PIECE_CHARS);
      if (lines.length && (lines.length >= PIECE_LINES || size + piece.length > PIECE_CHARS)) flush();
      lines.push(piece);
      size += piece.length + 1;
    }
  }
  flush();
  return out.length ? out : [""];
}

/** One printed row of a student's answers. A long answer takes several rows:
 *  the first carries the question; the rest (`continued`) only its number
 *  ("4 (contd.)") and the answer. */
export interface AnswerRow {
  no: string;
  question: string;
  type: string;
  answer: string;
  correct: string;
  marks: string;
  result: string;
  continued: boolean;
  /** The answer is code: the Excel sets it in a fixed-width font. */
  code: boolean;
}

/** One question's rows: one, or for the PDF / print sheet (`split`) more
 *  for a long answer, so no row is taller than a page. The Excel keeps each
 *  answer whole in one cell. */
export function answerRowsFor(r: QuestionRow, graded: boolean, split = true): AnswerRow[] {
  const given = studentAnswerText(r.question, r.answer);
  const answered = r.status !== "not_answered" && r.status !== "pending";
  const cut = (text: string) => (split ? pieces(text) : [text]);
  const answerPieces = cut(given || (answered ? "(No answer saved)" : NOT_ANSWERED));
  const correctPieces = cut(correctAnswerText(r.question));
  const code = !isMcqQuestion(r.question) && given !== "";
  const count = Math.max(answerPieces.length, correctPieces.length);
  return Array.from({ length: count }, (_, i) => ({
    no: i === 0 ? String(r.no) : `${r.no} (contd.)`,
    question: i === 0 ? plainText(r.title) : "",
    type: i === 0 ? typeLabel(r) : "",
    answer: answerPieces[i] ?? "",
    correct: i === 0 ? correctPieces[0] || "—" : correctPieces[i] ?? "",
    marks: i === 0 ? (graded ? `${round1(answered ? r.scored : 0)} / ${round1(r.max)}` : "—") : "",
    result: i === 0 ? answerResult(r) : "",
    continued: i > 0,
    code,
  }));
}

/** One student under the exercise: who they are, how they did, and each
 *  question with their answer. */
export interface AnswerSection {
  student: ReportStudent;
  /** "3. AKSHAYA R S (611224205002)" */
  title: string;
  /** "Batch : … | Status : Completed | Marks : 25 / 30 | …" */
  note: string;
  rows: AnswerRow[];
}

export interface AnswerEntry {
  student: ReportStudent;
  phase: string;
  batch: string;
}

export function answerSections(
  exercise: ReportExercise,
  entries: AnswerEntry[],
  resultOf: (exerciseId: string, studentId: string) => StudentResult,
  questionsOf: (exercise: ReportExercise, student: ReportStudent) => QuestionRow[],
  /** `split: false` — each answer in one row, however long (the Excel). */
  opts: { showPhase: boolean; split?: boolean },
): AnswerSection[] {
  return entries.map((e, i) => {
    const r = resultOf(exercise.id, e.student.id);
    const started = r.status !== "not-started";
    const note = [
      opts.showPhase && e.phase ? `Phase : ${e.phase}` : "",
      e.batch ? `Batch : ${e.batch}` : "",
      e.student.email ? `Email : ${e.student.email}` : "",
      `Status : ${STATUS_LABEL[r.status]}`,
      `Attempted : ${r.attempted} / ${r.totalQuestions}`,
      exercise.graded ? `Marks : ${formatMarks(r.scored, r.total, started)}` : "",
      exercise.graded ? `Marks (100) : ${formatPercent(r.percent)}` : "",
      exercise.graded && r.scale ? `Performance Level : ${r.scale}` : "",
    ].filter(Boolean).join("   |   ");
    const questions = started ? questionsOf(exercise, e.student) : [];
    const rows: AnswerRow[] = !started
      ? [{ no: "—", question: "Did not start this exercise", type: "", answer: "", correct: "", marks: "", result: "", continued: false, code: false }]
      : questions.length
        ? questions.flatMap((q) => answerRowsFor(q, exercise.graded, opts.split !== false))
        : [{ no: "—", question: "No questions in this exercise", type: "", answer: "", correct: "", marks: "", result: "", continued: false, code: false }];
    return {
      student: e.student,
      title: `${i + 1}. ${e.student.name}${e.student.regNo ? ` (${e.student.regNo})` : ""}`,
      note,
      rows,
    };
  });
}

/** The answer table's headers, in the order the cells are written. */
export const answerHeaders = (graded: boolean): string[] =>
  graded
    ? ["Q. No.", "Question", "Type", "Student's Answer", "Correct Answer", "Marks", "Result"]
    : ["Q. No.", "Question", "Type", "Student's Answer", "Correct Answer", "Result"];

export const answerCells = (row: AnswerRow, graded: boolean): string[] =>
  graded
    ? [row.no, row.question, row.type, row.answer, row.correct, row.marks, row.result]
    : [row.no, row.question, row.type, row.answer, row.correct, row.result];

/** The sections as the PDF / print sheet's appendix tables, one per student:
 *  their name as the band, their details under it, then the answers. */
export function answerAppendix(sections: AnswerSection[], graded: boolean): ReportAppendix[] {
  // Type is wide enough for "Programming" on one line.
  const widths = graded ? [6, 20, 11, 31, 14, 7, 11] : [6, 21, 11, 35, 15, 12];
  return sections.map((s) => ({
    title: s.title,
    note: s.note,
    headers: answerHeaders(graded),
    headFill: "#C0EBF0",
    headColor: "#000000",
    widths,
    // Question, the student's answer and the right answer read left-aligned.
    leftAligned: [1, 3, 4],
    rows: s.rows.map((row) => ({ cells: answerCells(row, graded) })),
  }));
}
