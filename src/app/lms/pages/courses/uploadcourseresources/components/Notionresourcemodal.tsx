"use client"

// The "Add a new resource" window of the resource page: one card for each kind of
// resource, with the pictures of the "Create folders" window.
//
//   Add a new resource                                                       ✕
//   ISSD TRACK › Web Fundamentals › Project › I Do › Learning Resources
//   ┌────────────┐ ┌────────────┐ ┌────────────┐ ┌────────────┐ ┌────────────┐
//   │  [folder]  │ │  [sheets]  │ │   [page]   │ │   [link]   │ │   [book]   │
//   │ Folder     │ │ File       │ │ Page       │ │ URL        │ │ Reference  │
//   │ Keep files…│ │ PPT, PDF…  │ │ Write with…│ │ Link to a …│ │ Extra …    │
//   └────────────┘ └────────────┘ └────────────┘ └────────────┘ └────────────┘
//
// On a phone the cards are rows, in a sheet that comes up from the bottom, and the
// path shows its last three steps.
import React, { useEffect, useRef, useState } from "react"
import { ChevronRight, X } from "lucide-react"
import type { FileTypeConfig } from "./Types"
import { PageCreationModal, type HierarchyInfo } from "./Pagecreationmodal"
import { BookGlyph, FileGlyph, FolderGlyph, LinkGlyph, PencilGlyph } from "./ResourcePictures"
import { blinkOutside } from "@/app/lms/shared/ui/useModalBlink"

interface NotionResourceModalProps {
  isOpen: boolean
  onClose: () => void
  /** What the course may add: already narrowed to the types its Course Setup has on. */
  fileTypes: FileTypeConfig[]
  /** Course › module › … › group › folder: where the resource is saved. */
  pathCrumbs: { label: string }[]
  /** URL and Reference. */
  onSelectType: (typeKey: string) => void
  onCreateFolder: () => void
  onOpenFileUploadModal: () => void
  hierarchyInfo?: HierarchyInfo
  onPageCreated?: () => Promise<void>
}

// ─── Look ──────────────────────────────────────────────────────────────────────
// The quiet neutrals of the "Create folders" window; the colour is in the pictures
// and in the light ground each of them stands on.
const CSS = `
  .arw-root { position: fixed; inset: 0; z-index: 60; display: flex; align-items: center; justify-content: center; padding: 24px; color: #1b1c1f; font-family: inherit; }
  .arw-back { position: absolute; inset: 0; background: rgba(20,21,24,.42); animation: arw-fade .16s ease-out; }
  .arw-panel { position: relative; width: 100%; max-width: calc(var(--n) * 168px + 28px); max-height: calc(100dvh * var(--ui-scale-inv, 1) - 48px); padding: 16px 20px 20px; overflow: hidden auto; background: #fff; border-radius: 16px; box-shadow: 0 24px 64px rgba(20,21,24,.28), 0 0 0 1px rgba(20,21,24,.05); animation: arw-pop .18s cubic-bezier(.2,.8,.2,1); }
  @keyframes arw-fade { from { opacity: 0; } }
  @keyframes arw-pop { from { opacity: 0; transform: translateY(8px) scale(.98); } }

  .arw-head { display: flex; align-items: center; gap: 12px; }
  .arw-head h2 { flex: 1; margin: 0; font-size: 16px; line-height: 24px; font-weight: 600; color: #1b1c1f; }
  .arw-x { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; flex-shrink: 0; margin: -4px -6px -4px 0; padding: 0; border: none; border-radius: 8px; background: transparent; color: #6b6f76; cursor: pointer; transition: background .12s, color .12s; }
  .arw-x:hover { background: #f2f1ee; color: #1b1c1f; }
  .arw-path { display: flex; flex-wrap: wrap; gap: 0 3px; margin-top: 3px; font-size: 12.5px; line-height: 20px; color: #6b6f76; }
  .arw-path > span { display: flex; align-items: center; gap: 3px; min-width: 0; max-width: 100%; }
  .arw-path svg { flex-shrink: 0; color: #a3a6ac; }
  .arw-path i, .arw-path b { max-width: 300px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-style: normal; }
  .arw-path b { font-weight: 600; color: #1b1c1f; }

  .arw-cards { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); gap: 12px; margin: 16px 0 0; padding: 0; list-style: none; }
  .arw-card { display: flex; flex-direction: column; width: 100%; height: 100%; padding: 0; overflow: hidden; border: 1px solid #e9e7e2; border-radius: 12px; background: #fff; font: inherit; color: inherit; text-align: left; cursor: pointer; transition: transform .18s ease-out, border-color .18s, box-shadow .18s; }
  .arw-card:hover { border-color: #d9d5cb; box-shadow: 0 10px 24px rgba(20,21,24,.1); transform: translateY(-2px); }
  .arw-card:active { box-shadow: none; transform: none; }
  .arw-card:focus-visible, .arw-x:focus-visible { outline: 2px solid #e8640c; outline-offset: 2px; }
  .arw-art { --ground: #fff5dc; display: flex; align-items: center; justify-content: center; width: 100%; height: 108px; flex-shrink: 0; background: var(--ground); }
  .arw-art[data-kind="file"] { --ground: #fdece6; }
  .arw-art[data-kind="page_creation"] { --ground: #e6effb; }
  .arw-art[data-kind="url"] { --ground: #e5f5ec; }
  .arw-art[data-kind="reference"] { --ground: #f1edfc; }
  .arw-text { padding: 11px 14px 14px; }
  .arw-text b { display: block; font-size: 14px; line-height: 20px; font-weight: 600; }
  .arw-text small { display: block; margin-top: 2px; font-size: 12.5px; line-height: 18px; color: #6b6f76; }

  /* The pictures come to life a little under the pointer. */
  .arw-art svg, .arw-art svg * { transition: transform .22s cubic-bezier(.2,.8,.2,1); }
  .arw-art .rp-flap { transform-box: fill-box; transform-origin: 50% 100%; }
  .arw-card:hover .rp-flap { transform: skewX(-13deg) scaleY(.82); }
  .arw-card:hover .rp-sheet { transform: translateY(-2.5px); }
  .arw-fan { display: flex; align-items: center; }
  .arw-fan svg { margin: 0 -.5px; }
  .arw-fan .rp-paper { stroke: var(--ground); stroke-width: 1.6; }
  .arw-fan svg:first-child:not(:last-child) { transform: rotate(-11deg) translateY(2px); }
  .arw-fan svg:last-child:not(:first-child) { transform: rotate(11deg) translateY(2px); }
  .arw-fan svg:nth-child(2):nth-last-child(2) { position: relative; z-index: 1; }
  .arw-card:hover .arw-fan svg:first-child:not(:last-child) { transform: rotate(-17deg) translate(-5px, 2px); }
  .arw-card:hover .arw-fan svg:last-child:not(:first-child) { transform: rotate(17deg) translate(5px, 2px); }
  .arw-card:hover .arw-fan svg:nth-child(2):nth-last-child(2), .arw-card:hover .arw-fan svg:only-child { transform: translateY(-3px); }
  .arw-sheet { position: relative; }
  .arw-sheet .rp-pencil { position: absolute; right: -11px; bottom: 3px; }
  .arw-card:hover .rp-pencil { transform: translate(-7px, 1px) rotate(-7deg); }
  .arw-card:hover .rp-link-a { transform: translateX(2px); }
  .arw-card:hover .rp-link-b { transform: translateX(-2px); }
  .arw-art .rp-ribbon { transform-box: fill-box; transform-origin: 50% 0; }
  .arw-card:hover .rp-ribbon { transform: scaleY(1.28); }

  @media (max-width: 640px) {
    .arw-root { align-items: flex-end; padding: 0; }
    .arw-panel { max-width: none; max-height: 88dvh; padding: 14px 14px 20px; border-radius: 18px 18px 0 0; animation-name: arw-up; }
    .arw-path .arw-far { display: none; }
    .arw-cards { grid-template-columns: minmax(0, 1fr); gap: 8px; }
    .arw-card { flex-direction: row; align-items: center; }
    .arw-art { align-self: stretch; width: 88px; height: auto; min-height: 72px; }
    .arw-art > * { zoom: .62; }
    .arw-text { padding: 10px 14px; }
  }
  @keyframes arw-up { from { transform: translateY(40px); opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .arw-root * { animation-duration: .01ms !important; transition-duration: .01ms !important; } }
`

// ─── The cards ─────────────────────────────────────────────────────────────────
/**
 * What the "File" card stands for, in the order it names them. It opens the upload
 * window, which takes only what the course has on, so with none of these on there
 * is no such card. Notes and AI are not in here on purpose: they are Course Setup's
 * "Student Used Feature" switches, not something added from this window.
 */
const FILE_KINDS = [
  { key: "ppt", word: "PPT", ext: "ppt" },
  { key: "pdf", word: "PDF", ext: "pdf" },
  { key: "video", word: "Video", ext: "mp4" },
  { key: "word", word: "Word", ext: "doc" },
  { key: "image", word: "Image", ext: "png" },
  { key: "zip", word: "ZIP", ext: "zip" },
]

const orList = (words: string[]) => (words.length > 1 ? `${words.slice(0, -1).join(", ")} or ${words[words.length - 1]}` : words[0])

type Card = { key: string; name: string; text: string; picture: React.ReactNode }

/** Folder, Page and Reference have no switch in Course Setup: they are always there. */
function cardsFor(fileTypes: FileTypeConfig[]): Card[] {
  const on = new Set(fileTypes.map(t => t.key))
  const files = FILE_KINDS.filter(k => on.has(k.key))
  return [
    { key: "folder", name: "Folder", text: "Keep files and pages together", picture: <FolderGlyph width={72} full /> },
    ...(files.length ? [{
      key: "file", name: "File", text: orList(files.map(k => k.word)),
      picture: <span className="arw-fan">{files.slice(0, 3).map(k => <FileGlyph key={k.key} ext={k.ext} width={37} />)}</span>,
    }] : []),
    { key: "page_creation", name: "Page", text: "Write it here, with images and code", picture: <span className="arw-sheet"><FileGlyph page width={46} /><PencilGlyph width={30} /></span> },
    ...(on.has("url") ? [{ key: "url", name: "URL", text: "Link to a website or an article", picture: <LinkGlyph width={62} /> }] : []),
    { key: "reference", name: "Reference", text: "Extra material for further reading", picture: <BookGlyph width={48} /> },
  ]
}

// ─── The window ────────────────────────────────────────────────────────────────
export const NotionResourceModal: React.FC<NotionResourceModalProps> = ({
  isOpen, onClose, fileTypes, pathCrumbs, onSelectType, onCreateFolder, onOpenFileUploadModal, hierarchyInfo, onPageCreated,
}) => {
  const [writingPage, setWritingPage] = useState(false)
  const listRef = useRef<HTMLUListElement>(null)

  useEffect(() => { if (isOpen) listRef.current?.querySelector("button")?.focus({ preventScroll: true }) }, [isOpen])

  // Esc in the page editor is not for this window: it would take the page along.
  useEffect(() => {
    if (!isOpen || writingPage) return
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose() }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [isOpen, writingPage, onClose])

  if (!isOpen) return null

  const choose = (key: string) => {
    if (key === "page_creation") { setWritingPage(true); return }
    onClose()
    if (key === "folder") onCreateFolder()
    else if (key === "file") onOpenFileUploadModal()
    else onSelectType(key)
  }

  const cards = cardsFor(fileTypes)

  return (
    <>
      <style>{CSS}</style>
      <div className="arw-root" role="dialog" aria-modal="true" aria-labelledby="arw-title">
        {/* Closes only from its X: a click outside blinks the window. */}
        <div className="arw-back" aria-hidden="true" onClick={blinkOutside} />
        <div className="arw-panel" style={{ "--n": cards.length } as React.CSSProperties}>
          <div className="arw-head">
            <h2 id="arw-title">Add a new resource</h2>
            <button data-modal-close type="button" className="arw-x" aria-label="Close" title="Close" onClick={onClose}><X size={18} /></button>
          </div>
          {pathCrumbs.length > 0 && (
            <nav className="arw-path" aria-label="Where it is saved">
              {pathCrumbs.map(({ label }, i, all) => (
                <span key={i} className={i < all.length - 3 ? "arw-far" : undefined}>
                  {i < all.length - 1
                    ? <><i title={label}>{label}</i><ChevronRight size={13} aria-hidden="true" /></>
                    : <b title={label} aria-current="location">{label}</b>}
                </span>
              ))}
            </nav>
          )}

          <ul ref={listRef} className="arw-cards">
            {cards.map(c => (
              <li key={c.key}>
                <button type="button" className="arw-card" onClick={() => choose(c.key)}>
                  <span className="arw-art" data-kind={c.key} aria-hidden="true">{c.picture}</span>
                  <span className="arw-text"><b>{c.name}</b><small>{c.text}</small></span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {writingPage && (
        <PageCreationModal
          onBack={() => setWritingPage(false)}
          onConfirm={async () => {
            setWritingPage(false)
            onClose()
            await onPageCreated?.()
          }}
          hierarchyInfo={hierarchyInfo}
          pathCrumbs={pathCrumbs}
        />
      )}
    </>
  )
}

export default NotionResourceModal
