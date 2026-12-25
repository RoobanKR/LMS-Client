"use client"

// Teacher notes: whiteboard drawings the trainer saved under a name ("Save as",
// "Teacher Note 1"). One note is one drawing over any number of slides / pages
// and blank boards. The batch's students see it on those slides from then on
// (Whiteboard.tsx draws it), and this list in the viewer's bar takes them to
// each. Server: boardNoteController.js.
import React, { useCallback, useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { Check, NotebookPen } from "lucide-react"
import { syncSocketAuth } from "@/apiServices/socketClient"
import { API_ORIGIN } from "@/lib/apiBase"
import { getToken } from "@/lib/session"
import { overAll, useBarMenu } from "../barMenu"
import { BarButton } from "../ViewerBar"
import type { BoardItem } from "./boardStore"

export interface TeacherNote {
  id: string
  name: string
  by: string
  at: string
  boards: number
  /** Saved by the person looking at it */
  mine: boolean
  pages: Record<string, BoardItem[]>
}
export interface Drawing { boards: number; pages: Record<string, BoardItem[]> }

export interface TeacherNotes {
  list: TeacherNote[]
  /** Stores the drawing as a new note, or over note `id`. Throws what went wrong. */
  save: (drawing: Drawing, o: { id?: string; name?: string }) => Promise<TeacherNote>
  remove: (id: string) => Promise<void>
  /** The note picked to look at; null = none of them, undefined = the newest on each slide */
  picked: string | null | undefined
  pick: (id: string | null | undefined) => void
  /** A note's blank board being read */
  reading: { note: TeacherNote; board: number } | null
  read: (r: { note: TeacherNote; board: number } | null) => void
}

export function useTeacherNotes({ enabled, courseId = "", fileId = "", kind }: { enabled: boolean; courseId?: string; fileId?: string; kind: "ppt" | "pdf" }): TeacherNotes {
  const [list, setList] = useState<TeacherNote[]>([])
  const [picked, pick] = useState<string | null | undefined>(undefined)
  const [reading, read] = useState<TeacherNotes["reading"]>(null)
  const call = useCallback(async (method: string, id = "", body?: object) => {
    const res = await fetch(`${API_ORIGIN}/board-notes/${encodeURIComponent(fileId)}${id && `/${id}`}?${new URLSearchParams({ courseId, kind })}`, {
      method, cache: "no-store",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken() || ""}` },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }).catch(() => { throw new Error("No connection. Try again") })
    const json = await res.json().catch(() => null)
    if (!res.ok || !json?.data) throw new Error(json?.message?.[0]?.value || "Could not save the note. Try again")
    return json.data
  }, [courseId, fileId, kind])

  const turn = useRef(0)
  const load = useCallback(async () => {
    const mine = ++turn.current
    try {
      const { notes } = await call("GET")
      if (mine === turn.current) setList(notes || [])
    } catch { /* read again when the connection is back */ }
  }, [call])
  useEffect(() => {
    setList([]); pick(undefined); read(null)
    if (!enabled) return
    load()
    const socket = syncSocketAuth()
    const onNotes = (d: { fileId: string }) => { if (String(d?.fileId) === fileId) load() }
    socket?.on("board:notes", onNotes)
    socket?.on("connect", load)
    return () => { turn.current++; socket?.off("board:notes", onNotes); socket?.off("connect", load) }
  }, [enabled, fileId, load])

  return {
    list, picked, pick, reading, read,
    save: async (drawing, { id, name }) => {
      const { note } = await call(id ? "PUT" : "POST", id, { ...drawing, ...(name ? { name } : {}) })
      const saved: TeacherNote = { ...note, pages: note.pages || drawing.pages }
      turn.current++
      setList(l => (l.some(n => n.id === saved.id) ? l.map(n => (n.id === saved.id ? saved : n)) : [...l, saved]))
      return saved
    },
    remove: async id => {
      await call("DELETE", id)
      turn.current++
      setList(l => l.filter(n => n.id !== id))
    },
  }
}

/** The first free "Teacher Note 1", "Teacher Note 2"… */
export const nextNoteName = (list: TeacherNote[]) => {
  const names = new Set(list.map(n => n.name.toLowerCase()))
  let n = 1
  while (names.has(`teacher note ${n}`)) n++
  return `Teacher Note ${n}`
}

/** Slide / page numbers and blank boards a note has something on. */
export const placesOf = (note: TeacherNote) => {
  const numbers = (letter: string) => Object.keys(note.pages).filter(k => k[0] === letter).map(k => Number(k.slice(1))).sort((a, b) => a - b)
  return { pages: numbers("p"), boards: numbers("w") }
}
/** "Slides 3, 5 · 1 board" */
export const placesText = (note: TeacherNote, word: "slide" | "page") => {
  const { pages, boards } = placesOf(note)
  const W = word === "slide" ? "Slide" : "Page"
  return [
    pages.length && `${W}${pages.length > 1 ? "s" : ""} ${pages.slice(0, 5).join(", ")}${pages.length > 5 ? ` +${pages.length - 5}` : ""}`,
    boards.length && `${boards.length} board${boards.length > 1 ? "s" : ""}`,
  ].filter(Boolean).join(" · ")
}

/** The notes on this slide, and the one to draw on it. */
export function noteOn(notes: TeacherNotes, page: string): { all: TeacherNote[]; shown: TeacherNote | null } {
  const all = notes.list.filter(n => n.pages[page]?.length)
  return { all, shown: notes.picked === null ? null : all.find(n => n.id === notes.picked) || all[all.length - 1] || null }
}

const CSS = `
  .tn-menu { position: fixed; z-index: 2600; width: min(320px, calc(100vw - 16px)); max-height: min(420px, 70vh); overflow-y: auto; padding: 6px; border-radius: 12px; background: #fff;
    border: 1px solid #e2e0db; box-shadow: 0 16px 40px rgba(23,24,27,.2); font-family: 'Poppins','Segoe UI',system-ui,sans-serif; color: #17181b; }
  .tn-row { padding: 9px 10px; border-radius: 9px; }
  .tn-row + .tn-row { border-top: 1px solid #f1f0ec; }
  .tn-row b { display: block; font-size: 13.5px; font-weight: 600; overflow-wrap: anywhere; }
  .tn-row small { display: block; margin: 1px 0 7px; font-size: 12px; color: #5f636a; }
  .tn-go { display: inline-flex; align-items: center; height: 27px; padding: 0 9px; margin: 0 5px 5px 0; border-radius: 7px; border: 1px solid #cfe3df; background: #f0f8f6; color: #0f5f58; font: inherit; font-size: 12px; font-weight: 600; cursor: pointer; }
  .tn-go:hover { background: #dff0ec; }
  .tn-show { display: flex; align-items: center; gap: 8px; width: 100%; padding: 9px 10px; border: none; border-bottom: 1px solid #f1f0ec; background: none; font: inherit; font-size: 13px; font-weight: 500; color: inherit; cursor: pointer; text-align: left; }
  .tn-box { display: inline-flex; align-items: center; justify-content: center; width: 17px; height: 17px; border-radius: 5px; border: 1.5px solid #0f766e; color: #fff; }
  .tn-box.on { background: #0f766e; }
`

/** "Teacher Notes (2)" in the viewer's bar: the list, and the way to each slide. */
export function TeacherNotesButton({ notes, teacher, word, onGo }: { notes: TeacherNotes | null | undefined; teacher: boolean; word: "slide" | "page"; onGo: (place: number) => void }) {
  const { at, menu, spot, toggle, close } = useBarMenu(320)
  if (!notes?.list.length) return null
  const { list } = notes
  const go = (note: TeacherNote, page: number) => { notes.pick(note.id); notes.read(null); onGo(page); close() }
  return (
    <span ref={at} style={{ display: "inline-flex" }}>
      <BarButton icon={<NotebookPen size={14} />} label="Teacher Notes" count={list.length} extra={teacher ? "roomy" : true} on={!!spot} title={teacher ? "The notes your students see on this file" : "What your trainer wrote on this file"}
        onClick={toggle} />
      {spot && createPortal(
        <div ref={menu} className="tn-menu" style={spot} role="dialog" aria-label="Teacher Notes" onClick={e => e.stopPropagation()}>
          <style>{CSS}</style>
          <button type="button" role="checkbox" aria-checked={notes.picked !== null} className="tn-show" onClick={() => notes.pick(notes.picked === null ? undefined : null)}>
            <span className={`tn-box${notes.picked !== null ? " on" : ""}`}>{notes.picked !== null && <Check size={12} strokeWidth={3} />}</span> Show notes on the {word}s
          </button>
          {[...list].reverse().map(n => {
            const { pages, boards } = placesOf(n)
            return (
              <div key={n.id} className="tn-row">
                <b>{n.name}</b>
                <small>{[n.by, new Date(n.at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })].filter(Boolean).join(" · ")}</small>
                {pages.map(p => <button key={p} type="button" className="tn-go" onClick={() => go(n, p)}>{word === "slide" ? "Slide" : "Page"} {p}</button>)}
                {boards.map(b => <button key={`w${b}`} type="button" className="tn-go" onClick={() => { notes.read({ note: n, board: b }); close() }}>Board {b}</button>)}
              </div>
            )
          })}
        </div>,
        overAll(),
      )}
    </span>
  )
}
