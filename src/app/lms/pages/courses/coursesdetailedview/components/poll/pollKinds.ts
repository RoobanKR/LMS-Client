// The kinds of poll a trainer can create ("Create Poll", PollPicker.tsx): the question
// types of an MCQ (quiz/mcqTypes.ts), and three that only polls have. How each is
// answered and counted: Server utils/pollVotes.js and utils/pollTexts.js.
import { Cloud, Lightbulb, ListOrdered, MessagesSquare, type LucideIcon } from "lucide-react"
import { isChoice, isText, MCQ_TYPES, mcqTypeOf, type McqType } from "../quiz/mcqTypes"

/** Only polls have these. They just ask: nothing to choose from, no right answer */
export type AskKind = "cloud" | "ideas" | "qna"
export type PollKind = McqType | AskKind

export const POLL_KINDS: Record<PollKind, { label: string; icon: LucideIcon; colour: string }> = {
  ...MCQ_TYPES,
  ordering: { label: "Ranking", icon: ListOrdered, colour: MCQ_TYPES.ordering.colour },
  cloud: { label: "Word Cloud", icon: Cloud, colour: "#0369a1" },
  ideas: { label: "Ideas", icon: Lightbulb, colour: "#a16207" },
  qna: { label: "Student Q&A", icon: MessagesSquare, colour: "#15803d" },
}
export const POLL_GROUPS: { group: string; types: PollKind[] }[] = [
  { group: "Choose", types: ["multiple_choice", "multiple_select", "true_false", "dropdown"] },
  { group: "Write", types: ["cloud", "short_answer", "essay", "numeric"] },
  { group: "Arrange", types: ["ordering", "matching"] },
  { group: "Discuss", types: ["ideas", "qna"] },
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

export const isAsk = (k: PollKind): k is AskKind => k === "cloud" || k === "ideas" || k === "qna"
/** The phone types its answer; else it picks, or puts in order */
export const isTyped = (k: PollKind) => isAsk(k) || isText(k) || k === "numeric"
/** The phones see each other's answers and like them */
export const isShared = (k: PollKind) => k === "ideas" || k === "qna"
/** Written answers: read one by one, not counted */
export const isRead = (k: PollKind) => isText(k) || isShared(k)
/** Every option gets its place, or its partner */
export const isRows = (k: PollKind) => k === "ordering" || k === "matching"

/** Of a poll question as it is stored. One saved before there were kinds is multiple choice. */
export const pollKindOf = (q: any): PollKind => (isAsk(q?.kind) ? q.kind : mcqTypeOf(q?.mcqQuestion || q))

const NOUNS: Partial<Record<PollKind, [string, string]>> = {
  multiple_choice: ["vote", "votes"], multiple_select: ["vote", "votes"], true_false: ["vote", "votes"], dropdown: ["vote", "votes"],
  ideas: ["idea", "ideas"], qna: ["question", "questions"],
}
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
/** "3 votes", "1 idea" */
export const counted = (k: PollKind, n: number) => plural(n, ...(NOUNS[k] || (["answer", "answers"] as [string, string])))
/** What is open or closed: "Close voting", "Questions closed" */
export const thingOf = (k: PollKind) => (isChoice(k) ? "voting" : k === "ideas" || k === "qna" ? NOUNS[k]![1] : "answers")
