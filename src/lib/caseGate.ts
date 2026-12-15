// Test cases are checked one by one — the same rule as the server judge
// (LMS-Server services/codeJudge.js, step 5): the visible cases first, then
// the hidden ones, each in their own order. The first case that fails ends
// the run; every case after it is not run and scores nothing. So a hidden
// case runs only once every case before it passed, and code that fails the
// example can't collect marks from a hidden case it happens to match.

/** Run order: the indexes of the visible cases, then of the hidden ones. */
export function caseRunOrder(hidden: boolean[]): number[] {
  const idx = hidden.map((_, i) => i)
  return [...idx.filter((i) => !hidden[i]), ...idx.filter((i) => hidden[i])]
}

/**
 * Checks the cases one by one in caseRunOrder and stops at the first one that
 * fails. Returns each case's result by index, or null for a case not run.
 */
export async function runCasesOneByOne<R>(
  hidden: boolean[],
  run: (index: number, step: number) => Promise<R>,
  passed: (result: R) => boolean,
): Promise<(R | null)[]> {
  const results: (R | null)[] = hidden.map(() => null)
  let step = 0
  for (const i of caseRunOrder(hidden)) {
    const result = await run(i, step++)
    results[i] = result
    if (!passed(result)) break
  }
  return results
}

/** The terminal line for a case that was not run. */
export const notRunLine = (label: string) => `○ ${label} not run — an earlier test case failed`
