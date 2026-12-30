// The kinds of poll a trainer can create ("Create Poll", PollPicker.tsx): the question
// types of an MCQ that have options (quiz/mcqTypes.ts), and two that only polls have. How
// each is answered and counted: Server utils/pollVotes.js and utils/pollTexts.js.
import { Cloud, MessagesSquare, type LucideIcon } from "lucide-react"
import { MCQ_TYPES, mcqTypeOf } from "../quiz/mcqTypes"

/** Only polls have these. They just ask: the phone types an answer, none is right */
export type AskKind = "cloud" | "qna"
export type PollKind = "multiple_choice" | "multiple_select" | "true_false" | "dropdown" | AskKind

const { multiple_choice, multiple_select, true_false, dropdown } = MCQ_TYPES
export const POLL_KINDS: Record<PollKind, { label: string; icon: LucideIcon; colour: string }> = {
  multiple_choice, multiple_select, true_false, dropdown,
  cloud: { label: "Word Cloud", icon: Cloud, colour: "#0369a1" },
  qna: { label: "Student Q&A", icon: MessagesSquare, colour: "#15803d" },
}
export const POLL_GROUPS: { group: string; types: PollKind[] }[] = [
  { group: "Choose", types: ["multiple_choice", "multiple_select", "true_false", "dropdown"] },
  { group: "Write", types: ["cloud"] },
  { group: "Discuss", types: ["qna"] },
]
export const ALL_POLLS: PollKind[] = POLL_GROUPS.flatMap(g => g.types)

/** The kinds a course offers in a type of file (Course Setup › Resource Type › Poll).
 *  Never set there: all of them, or none where MCQ is off, as before there was this choice. */
export const pollKindsOn = (type?: { mcq?: boolean; pollKinds?: string[] } | null): PollKind[] => {
  const set = type?.pollKinds
  return set ? ALL_POLLS.filter(k => set.includes(k)) : type?.mcq === false ? [] : ALL_POLLS
}
/** The groups with only these kinds in them */
export const pollGroupsOf = (kinds: PollKind[]) =>
  POLL_GROUPS.map(g => ({ ...g, types: g.types.filter(k => kinds.includes(k)) })).filter(g => g.types.length > 0)

export const isAsk = (k: string): k is AskKind => k === "cloud" || k === "qna"

/** Of a poll question as it is stored. One saved before there were kinds, or of a kind there is no more, is multiple choice. */
export const pollKindOf = (q: any): PollKind => {
  const kind = isAsk(q?.kind) ? q.kind : mcqTypeOf(q?.mcqQuestion || q)
  return kind in POLL_KINDS ? (kind as PollKind) : "multiple_choice"
}

const NOUNS: Record<AskKind, [string, string]> = { cloud: ["answer", "answers"], qna: ["question", "questions"] }
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
/** "3 votes", "1 question" */
export const counted = (k: PollKind, n: number) => plural(n, ...(isAsk(k) ? NOUNS[k] : (["vote", "votes"] as [string, string])))
/** What is open or closed: "Close voting", "Questions closed" */
export const thingOf = (k: PollKind) => (isAsk(k) ? NOUNS[k][1] : "voting")
