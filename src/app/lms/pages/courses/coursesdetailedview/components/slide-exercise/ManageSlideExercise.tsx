"use client"

// Trainer: "Add Exercise" / "Manage Exercise" on a slide or page. The slide's
// exercise is a list of questions of ONE module, written with the same forms
// the exercises use, picked by the course's languages:
//   Core Programming → ProgrammingQuestionForm (Python / Java / C …)
//   Frontend         → FrontendQuestionForm (HTML / CSS / JavaScript …)
//   Database         → DatabaseQuestionForm (SQL / MongoDB)
// No question limit. "Preview as student" opens the exact window a student
// gets (nothing is counted from it). Students only press Run there, so what
// comes back is how many of them attended: shown for the exercise and per
// question.
import React, { useEffect, useMemo, useRef, useState } from "react"
import dynamic from "next/dynamic"
import { X, Plus, Pencil, Trash2, Eye, Code2, ClipboardList, Loader2 } from "lucide-react"
import {
  type SlideExercise, type SlideExerciseTarget, type SlideModule, type ConfiguredLanguages, type PlaceWord,
  modulesFor, asEditorExercise, saveSlideExercise, newQuestionId, plainTitle, questionTypeOf, placeName, placeWhere,
} from "./slideExercises"
import SlideExercisePopup from "./SlideExercisePopup"
import ReportDrawer from "../file-report/ReportDrawer"
import { blinkOutside } from "@/app/lms/shared/ui/useModalBlink"

const ProgrammingQuestionForm = dynamic(() => import("../../../components/questionforms/ProgrammingQuestionForm"), { ssr: false })
const FrontendQuestionForm = dynamic(() => import("../../../components/questionforms/FrontendQuestionForm"), { ssr: false })
const DatabaseQuestionForm = dynamic(() => import("../../../components/questionforms/DatabaseQuestionForm"), { ssr: false })

const MODULE_LABEL: Record<SlideModule, string> = {
  "Core Programming": "Programming",
  Frontend: "Web (Frontend)",
  Database: "Database",
}

export default function ManageSlideExercise({
  target, position, word, existing, configuredLanguages, hierarchy = [], onClose, onChanged,
}: {
  target: SlideExerciseTarget
  position: number
  word: PlaceWord
  existing?: SlideExercise
  configuredLanguages?: ConfiguredLanguages | null
  hierarchy?: string[]
  onClose: () => void
  onChanged: () => void
}) {
  const options = useMemo(() => modulesFor(configuredLanguages), [configuredLanguages])
  const [exerciseId, setExerciseId] = useState<string | undefined>(existing?._id)
  const place = placeName(word, position)
  const [title, setTitle] = useState(existing?.title || `Exercise · ${place}`)
  const [module, setModule] = useState<SlideModule>(() => {
    if (existing?.module) return existing.module
    return options[0]?.module || "Core Programming"
  })
  const languagesFor = (m: SlideModule) =>
    options.find(o => o.module === m)?.languages || (existing?.module === m ? existing.languages : []) || []
  const languages = existing?.module === module && existing.languages?.length ? existing.languages : languagesFor(module)
  const [questions, setQuestionsState] = useState<any[]>(existing?.questions || [])
  // The form may keep the onSave it was first given: read the list from a ref
  // so a second Save & Next never drops the first question.
  const questionsRef = useRef<any[]>(existing?.questions || [])
  const setQuestions = (qs: any[]) => { questionsRef.current = qs; setQuestionsState(qs) }
  const [form, setForm] = useState<{ initial?: any } | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState(false)
  const [report, setReport] = useState(false)
  const [titleDraft, setTitleDraft] = useState<string | null>(null)

  // The viewer read its exercises when the file opened; students may have
  // attended since.
  const attended = existing?.attended
  useEffect(() => {
    if (existing) onChanged()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const persist = async (next: any[], nextTitle = title) => {
    setSaving(true)
    setError(null)
    const r = await saveSlideExercise(target, position, { title: nextTitle, module, languages, questions: next })
    setSaving(false)
    if (!r.ok) { setError(r.error || "Could not save"); return false }
    setQuestions(r.exercise?.questions || [])
    setExerciseId(r.exercise?._id)
    onChanged()
    return true
  }

  // The form hands each question here (Save / Save & Next); it is stored in
  // the slide's exercise straight away.
  const onFormSave = async (data: any) => {
    const { __saveAndNext, __isUpdate, __questionId, __editLocalId, __preventClose, ...q } = data || {}
    const id = String(__questionId || q._id || newQuestionId())
    const question = { ...q, _id: id, questionType: q.questionType || questionTypeOf(module), isActive: q.isActive !== false }
    const current = questionsRef.current
    const at = current.findIndex(x => String(x._id) === id)
    const next = at >= 0 ? current.map((x, i) => (i === at ? { ...x, ...question } : x)) : [...current, question]
    const ok = await persist(next)
    if (!ok) throw new Error("Could not save the question")
    return { _id: id, data: { _id: id } }
  }
  const onFormDelete = async (questionId: string) => {
    const next = questionsRef.current.filter(x => String(x._id) !== String(questionId))
    await persist(next)
    return { success: true }
  }

  const exerciseData = useMemo(() => {
    const full = asEditorExercise({ _id: exerciseId, title, module, languages, questions })
    return {
      exerciseId: exerciseId || "slide-exercise",
      exerciseName: title,
      exerciseLevel: "beginner",
      selectedLanguages: languages,
      nodeId: target.entityId,
      nodeName: hierarchy[hierarchy.length - 1] || "",
      nodeType: target.entityType,
      subcategory: target.subcategory,
      exerciseType: "Programming",
      programmingSettings: full.programmingSettings,
      fullExerciseData: { ...full, hierarchyData: {} },
    }
  }, [exerciseId, title, module, languages, questions, target.entityId, target.entityType, target.subcategory, hierarchy])

  const formProps = {
    exerciseData,
    tabType: target.tabType || "I_Do",
    initialData: form?.initial,
    isEditing: !!form?.initial,
    onClose: () => setForm(null),
    onSave: onFormSave,
    onDeleteQuestion: onFormDelete,
    isSaving: saving,
    saveProgress: saving ? 50 : 0,
    saveMessage: saving ? "Saving question…" : "",
  }

  const removeAll = async () => {
    if (!questions.length) { onClose(); return }
    const what = word === "Video" ? `the exercise at ${place}` : `this ${word.toLowerCase()}'s exercise`
    if (!window.confirm(`Remove ${what} and its ${questions.length} question(s)?`)) return
    if (await persist([])) onClose()
  }

  const saveTitle = async () => {
    const t = (titleDraft ?? title).trim() || `Exercise · ${place}`
    setTitleDraft(null)
    if (t === title) return
    setTitle(t)
    if (questions.length) await persist(questions, t)
  }

  const studentExercise: SlideExercise | null = exerciseId && questions.length
    ? { _id: exerciseId, position, title, fileType: target.fileType, module, languages, questions }
    : null

  return (
    <>
      {report && <ReportDrawer target={target} onClose={() => setReport(false)} />}
      {/* Out of the way while the question form or the student preview is up */}
      {!form && !preview && (
      <div
        role="dialog" aria-modal="true" aria-label={`${place} exercise`}
        style={{ position: "fixed", inset: 0, zIndex: 9000, background: "rgba(23,24,27,0.45)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
        onMouseDown={blinkOutside}
      >
        <div style={{ width: "min(720px, 100%)", maxHeight: "90vh", display: "flex", flexDirection: "column", background: "#fff", borderRadius: 14, boxShadow: "0 24px 64px rgba(0,0,0,0.25)", overflow: "hidden", fontFamily: "inherit" }}>
          {/* Head */}
          <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 18px", borderBottom: "1px solid #eae9e5" }}>
            <div style={{ width: 34, height: 34, borderRadius: 9, background: "#EFF6FF", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Code2 size={17} color="#1D4ED8" />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: "#17181b" }}>{questions.length ? "Manage Exercise" : "Add Exercise"} · {place}</div>
              <div style={{ fontSize: 12, color: "#6b6f76" }}>Students get it in a small window {placeWhere(word, position)}: they write code and press Run. No submit, no marks — only who attended is counted.</div>
            </div>
            {questions.length > 0 && (
              <button type="button" onClick={() => setReport(true)} disabled={saving} title="Which students attended"
                style={{ display: "inline-flex", alignItems: "center", gap: 6, height: 30, padding: "0 11px", borderRadius: 8, border: "1px solid #e2e0db", background: "#fff", fontSize: 12.5, fontWeight: 600, color: "#17181b", cursor: "pointer" }}>
                <ClipboardList size={14} /> Report
              </button>
            )}
            <button data-modal-close type="button" onClick={onClose} disabled={saving} aria-label="Close"
              style={{ width: 30, height: 30, borderRadius: 8, border: "none", background: "#f5f5f4", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <X size={16} />
            </button>
          </div>

          <div style={{ padding: "14px 18px", display: "flex", flexDirection: "column", gap: 14, overflowY: "auto" }}>
            {/* Title */}
            <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: "#45484f" }}>Exercise title</span>
              <input
                value={titleDraft ?? title}
                onChange={e => setTitleDraft(e.target.value)}
                onBlur={saveTitle}
                onKeyDown={e => { if (e.key === "Enter") (e.target as HTMLInputElement).blur() }}
                style={{ height: 36, borderRadius: 8, border: "1px solid #e2e0db", padding: "0 10px", fontSize: 13, outline: "none" }}
              />
            </label>

            {/* Module + languages (from the course's skills) */}
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: "#45484f" }}>
                Question type {questions.length > 0 && <span style={{ fontWeight: 400, color: "#8a8e95" }}>— fixed once questions are added</span>}
              </span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {options.map(o => {
                  const on = o.module === module
                  const locked = questions.length > 0 && !on
                  return (
                    <button key={o.module} type="button" disabled={locked} onClick={() => setModule(o.module)}
                      style={{
                        padding: "7px 12px", borderRadius: 9, fontSize: 12, fontWeight: 600, cursor: locked ? "not-allowed" : "pointer",
                        border: on ? "1.5px solid #1D4ED8" : "1px solid #e2e0db", background: on ? "#EFF6FF" : "#fff",
                        color: on ? "#1D4ED8" : locked ? "#b5b7bb" : "#17181b", textAlign: "left",
                      }}>
                      {MODULE_LABEL[o.module]}
                      <span style={{ display: "block", fontSize: 11, fontWeight: 500, color: on ? "#3B5BDB" : "#8a8e95", marginTop: 2 }}>
                        {o.languages.join(", ")}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Questions */}
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: "#45484f" }}>
                  Questions ({questions.length})
                  {attended && questions.length > 0 && (
                    <span style={{ fontWeight: 500, color: attended.students ? "#166534" : "#6b6f76" }}>
                      {" "}· {attended.students ? `${attended.students} student${attended.students === 1 ? "" : "s"} attended` : "no student has attended yet"}
                    </span>
                  )}
                </span>
                {saving && <span style={{ fontSize: 12, color: "#6b6f76", display: "inline-flex", alignItems: "center", gap: 6 }}><Loader2 size={13} className="animate-spin" /> Saving…</span>}
              </div>
              {questions.length === 0 ? (
                <div style={{ padding: "22px 14px", borderRadius: 10, border: "1px dashed #d3d1cb", textAlign: "center", fontSize: 13, color: "#6b6f76" }}>
                  No questions yet. Add as many as you like.
                </div>
              ) : (
                <div style={{ border: "1px solid #eae9e5", borderRadius: 10, overflow: "hidden" }}>
                  {questions.map((q, i) => {
                    // Test cases are optional; the form keeps an empty first one
                    const tcs = (Array.isArray(q.testCases) ? q.testCases : []).filter((t: any) => String(t?.input || t?.expectedOutput || "").trim()).length
                    const came = attended?.byQuestion?.[String(q._id)] || 0
                    return (
                      <div key={String(q._id || i)} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderTop: i ? "1px solid #f1f0ec" : "none" }}>
                        <span style={{ width: 24, height: 24, borderRadius: 6, background: "#f5f5f4", fontSize: 12, fontWeight: 700, color: "#45484f", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{i + 1}</span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 600, color: "#17181b", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{plainTitle(q) || "Untitled question"}</div>
                          <div style={{ fontSize: 11, color: "#8a8e95" }}>
                            {[q.difficulty && String(q.difficulty).replace(/^./, (c: string) => c.toUpperCase()), tcs ? `${tcs} test case${tcs === 1 ? "" : "s"}` : null, came ? `${came} attended` : null].filter(Boolean).join(" · ") || MODULE_LABEL[module]}
                          </div>
                        </div>
                        <button type="button" title="Edit" onClick={() => setForm({ initial: q })} disabled={saving}
                          style={{ width: 30, height: 30, borderRadius: 7, border: "1px solid #e2e0db", background: "#fff", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
                          <Pencil size={14} />
                        </button>
                        <button type="button" title="Delete" disabled={saving}
                          onClick={async () => { if (window.confirm(`Delete question ${i + 1}?`)) await onFormDelete(String(q._id)) }}
                          style={{ width: 30, height: 30, borderRadius: 7, border: "1px solid #fde2dd", background: "#fff", color: "#b42318", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
                          <Trash2 size={14} />
                        </button>
                      </div>
                    )
                  })}
                </div>
              )}
              {error && <div style={{ fontSize: 12, color: "#b42318" }}>{error}</div>}
            </div>
          </div>

          {/* Foot */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 18px", borderTop: "1px solid #eae9e5", background: "#fafaf9" }}>
            {questions.length > 0 && (
              <button type="button" onClick={removeAll} disabled={saving}
                style={{ height: 34, padding: "0 12px", borderRadius: 8, border: "1px solid #fde2dd", background: "#fff", color: "#b42318", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
                Remove exercise
              </button>
            )}
            <span style={{ flex: 1 }} />
            {studentExercise && (
              <button type="button" onClick={() => setPreview(true)} disabled={saving}
                style={{ height: 34, padding: "0 12px", borderRadius: 8, border: "1px solid #e2e0db", background: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 }}>
                <Eye size={14} /> Preview as student
              </button>
            )}
            <button type="button" onClick={() => setForm({})} disabled={saving}
              style={{ height: 34, padding: "0 14px", borderRadius: 8, border: "none", background: "linear-gradient(135deg,#2563EB,#1D4ED8)", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Plus size={15} /> Add question
            </button>
          </div>
        </div>
      </div>
      )}

      {/* The question form of the exercise's module, full screen on top */}
      {form && (
        module === "Frontend" ? <FrontendQuestionForm key={String(form.initial?._id || "new")} {...formProps} />
          : module === "Database" ? <DatabaseQuestionForm key={String(form.initial?._id || "new")} {...formProps} />
          : <ProgrammingQuestionForm key={String(form.initial?._id || "new")} {...formProps} />
      )}

      {preview && studentExercise && (
        <SlideExercisePopup
          exercise={studentExercise}
          word={word}
          apiBaseUrl={target.apiBaseUrl}
          trainerPreview
          onClose={() => setPreview(false)}
        />
      )}
    </>
  )
}
