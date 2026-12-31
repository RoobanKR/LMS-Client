"use client"

// The students in the Live MCQ window (LiveMcq.tsx), as the report of its slide / page /
// moment: how many of its questions each one has attended, how many are correct, and
// that as a percentage. The other questions of the file are not counted here. The
// select leaves only those who have, or have not, attended.
import React, { useMemo, useState } from "react"
import { Users } from "lucide-react"
import { TrialBadge } from "@/components/TrialBadge"
import { toneOfPct, type FileReportView } from "./reportModel"

const CSS = `
  .slr { container-type: inline-size; flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; }
  .slr-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding: 14px 16px 14px 18px; }
  .slr-head b { font-size: 16px; }
  .slr-head p { margin: 2px 0 0; font-size: 13px; color: #4B5563; }
  .slr-list { flex: 1; min-height: 0; overflow-y: auto; border-top: 1px solid #E5E7EB; }
  .slr table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 14px; font-variant-numeric: tabular-nums; }
  .slr th { position: sticky; top: 0; z-index: 1; height: 38px; padding: 0 9px; border-bottom: 1px solid #E5E7EB; background: #F9FAFB; font-size: 13px; font-weight: 600; color: #4B5563; text-align: right; white-space: nowrap; }
  .slr td { height: 42px; padding: 6px 9px; border-bottom: 1px solid #F3F4F6; text-align: right; white-space: nowrap; color: #6B7280; }
  .slr td b { font-weight: 700; color: #111827; }
  .slr :is(th, td):first-child { width: 100%; padding-left: 18px; text-align: left; }
  .slr :is(th, td):last-child { padding-right: 18px; }
  .slr td:first-child { white-space: normal; overflow-wrap: anywhere; line-height: 1.3; font-weight: 600; color: #111827; }
  .slr td:first-child div { display: flex; align-items: center; gap: 7px; }
  .slr tbody tr:hover td { background: #FAFAFA; }
  .slr tr.idle td:first-child { font-weight: 400; color: #4B5563; }
  .slr tr.idle b { font-weight: 400; color: inherit; }
  .slr td.good, .slr td.warn, .slr td.bad { font-weight: 700; }
  .slr td.good { color: #15803D; } .slr td.warn { color: #B45309; } .slr td.bad { color: #B91C1C; }
  .slr-none { margin: 0; padding: 36px 18px; text-align: center; font-size: 14px; color: #4B5563; }
  .slr .short { display: none; }
  @container (max-width: 379px) { .slr .long { display: none; } .slr .short { display: inline; } .slr :is(th, td) { padding-left: 7px; padding-right: 7px; } }
`

const NOBODY = { all: "No students in this batch", yes: "Nobody has attended yet", no: "Everyone has attended" }

export default function SlideReport({ view }: { view: FileReportView }) {
  const [who, setWho] = useState<keyof typeof NOBODY>("all")
  const { mcqs, marked, attended, answers, correct } = view
  // Who has attended, the newest on top; then the others by name
  const rows = useMemo(() => [...view.students, ...view.trials]
    .filter(l => who === "all" || (who === "yes") === l.mcqDone > 0)
    .sort((a, b) => Number(b.mcqDone > 0) - Number(a.mcqDone > 0) || (b.last || "").localeCompare(a.last || "") || a.student.name.localeCompare(b.student.name)),
  [view, who])

  return (
    <section className="slr" aria-label="Report">
      <style>{CSS}</style>
      <div className="slr-head">
        <div aria-live="polite">
          <b><Users size={16} style={{ display: "inline", verticalAlign: "-2px" }} /> {attended} / {view.students.length} attended</b>
          <p>{marked ? `${correct} correct · ${answers - correct} wrong` : "For you to read: no expected answer is set"}</p>
        </div>
        <select aria-label="Which students" className="lpw-btn" value={who} onChange={e => setWho(e.target.value as typeof who)}>
          <option value="all">All students</option>
          <option value="yes">Attended</option>
          <option value="no">Not attended</option>
        </select>
      </div>
      <div className="slr-list">
        <table>
          <thead>
            <tr>
              <th scope="col">Student</th>
              <th scope="col">Attended</th>
              {marked > 0 && <><th scope="col">Correct</th><th scope="col" aria-label="Percentage"><span className="long">Percentage</span><span className="short">%</span></th></>}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ student, mcqDone, mcqCorrect, scorePct }) => (
              <tr key={student.id} className={mcqDone ? undefined : "idle"}>
                <td title={student.regNo || undefined}><div>{student.name}{student.isTrial && <TrialBadge />}</div></td>
                <td><b>{mcqDone}</b> / {mcqs}</td>
                {marked > 0 && (mcqDone
                  ? <><td><b>{mcqCorrect}</b> / {marked}</td><td className={toneOfPct(scorePct)}>{scorePct}%</td></>
                  : <><td>–</td><td>–</td></>)}
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="slr-none">{view.students.length ? NOBODY[who] : NOBODY.all}</p>}
      </div>
    </section>
  )
}
