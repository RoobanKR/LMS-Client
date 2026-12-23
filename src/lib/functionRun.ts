// Run of a Function-based question (Execution Setup → Function) whose code
// has no main — today Java, where the student writes only class Solution.
// A console run has nothing to start, so Run calls the method on the server
// judge (POST /api/run/judge, the hidden driver Run tests and Submit use;
// nothing is stored): once with the Input box — one argument per line — and
// once per visible test case. The result is a list of terminal lines each
// editor prints with its own log function.

import { judgeOnServer } from "./pistonClient"

export type FnRunLine = { kind: "info" | "stdout" | "error" | "success" | "system"; text: string }

interface FnCase { input: string; expectedOutput: string; label: string; custom: boolean }

export interface FnRunPlan {
  fnName: string
  paramNames: string[]
  cases: FnCase[]
  /** Shown when there is nothing to run (no Input, no visible test case). */
  emptyHint: string
}

const norm = (s: string) => String(s ?? "").replace(/\r\n?/g, "\n").replace(/\s+$/, "")

export function functionRunPlan(question: any, customInput: string): FnRunPlan {
  const fnName = String(question?.functionContract?.functionName || question?.solutions?.functionName || "").trim() || "the method"
  const paramNames: string[] = Array.isArray(question?.functionContract?.params)
    ? question.functionContract.params.map((p: any) => String(p?.name ?? "").trim())
    : []
  const visible: FnCase[] = (Array.isArray(question?.testCases) ? question.testCases : [])
    .filter((t: any) => t && t.isHidden !== true)
    .map((t: any) => ({ input: norm(t.input ?? ""), expectedOutput: String(t.expectedOutput ?? ""), custom: false }))
    .filter((t: any) => t.input || t.expectedOutput)
    .map((t: any, i: number) => ({ ...t, label: `Test case ${i + 1}` }))
  const own = norm(customInput)
  // The Input box often starts as the first example — no need to run it twice.
  const ownCase: FnCase[] = own.trim() && !visible.some((v) => v.input === own)
    ? [{ input: own, expectedOutput: "", label: "Your input", custom: true }]
    : []
  return {
    fnName,
    paramNames,
    cases: [...ownCase, ...visible],
    emptyHint: `Type the arguments of ${fnName}(…) in the Input box, one value per line, then Run.`,
  }
}

export async function runFunctionPlan(
  plan: FnRunPlan,
  opts: {
    question: any
    language: string
    files: { path: string; content: string; isEntryPoint?: boolean }[]
    version?: string
    signal?: AbortSignal
    /** false: only what each call printed and returned — no expected value,
     *  no pass / fail (the slide exercises' Run-only window). */
    showVerdicts?: boolean
  },
): Promise<FnRunLine[]> {
  const showVerdicts = opts.showVerdicts !== false
  const { question: q, cases } = { question: opts.question, cases: plan.cases }
  const judged = await judgeOnServer({
    language: opts.language,
    files: opts.files,
    testCases: cases.map((c) => ({ input: c.input, expectedOutput: c.expectedOutput })),
    functionName: q?.solutions?.functionName || q?.functionContract?.functionName || null,
    executionType: "function",
    functionContract: q?.functionContract || null,
    maxMarks: 10,
    version: opts.version,
    // Run shows every case, the student's own input too — no mark is stored.
    all_cases: true,
  }, opts.signal)

  const out: FnRunLine[] = []
  const say = (kind: FnRunLine["kind"], text: string) => out.push({ kind, text })
  const indent = (s: string) => s.replace(/\n+$/, "").split("\n").map((l) => `    ${l}`).join("\n")
  // One argument per input line; named after the question's parameters when
  // the counts agree.
  const argsText = (input: string) => {
    const lines = input.split("\n")
    const named = plan.paramNames.length === lines.length && plan.paramNames.every(Boolean)
    return lines.map((v, j) => `    ${named ? `${plan.paramNames[j]} = ` : ""}${v}`).join("\n")
  }

  let passedVisible = 0
  let stoppedEarly = false
  for (let k = 0; k < cases.length; k++) {
    const meta = cases[k]
    const c = judged.perCase.find((p) => p.index === k)
    if (!c) continue
    say("info", meta.label)
    say("stdout", `  Input\n${argsText(meta.input)}`)
    if (c.printed) say("stdout", `  Printed by your code\n${indent(c.printed)}`)
    const v = c.verdict
    if (v === "CE" || v === "RE" || v === "TLE" || v === "JE") {
      const what = v === "CE" ? "Compilation error" : v === "TLE" ? "Time limit exceeded" : v === "JE" ? "Could not run" : "Runtime error"
      say("error", `  ${what}: ${c.actualOutput || ""}`.trimEnd())
      // A compile error, or a method that is not there, is the same for every case.
      if (v === "CE" || judged.mode === "error") { stoppedEarly = true; break }
      continue
    }
    say("stdout", `  Returned\n    ${c.actualOutput}`)
    if (meta.custom || !showVerdicts) continue
    say("stdout", `  Expected\n    ${meta.expectedOutput}`)
    if (c.passed) { passedVisible++; say("success", "  ✓ Passed") } else say("error", "  ✗ Failed")
  }
  const visibleCount = cases.filter((c) => !c.custom).length
  if (showVerdicts && !stoppedEarly && visibleCount) {
    say(passedVisible === visibleCount ? "success" : "error",
      `Passed ${passedVisible} of ${visibleCount} visible test case${visibleCount === 1 ? "" : "s"}. Run tests also checks the hidden ones.`)
  }
  return out
}
