// The pictures of the resource page's windows ("Add a new resource", "Create
// folders"): flat shapes in two tones, so a folder or a PDF looks the same where
// it is chosen and where it ends up. The rp-… classes are there for the windows'
// own hover effects.
import React from "react"

const SVG = { "aria-hidden": true, style: { display: "block", flexShrink: 0, overflow: "visible" } } as const

/** The file kinds: what the Type column says, the sheet's colour and what is on it. */
const KINDS: { exts: string[]; type: string; color: string; text?: string; art?: "play" | "photo" | "note" }[] = [
  { exts: ["pdf"], type: "PDF", color: "#e0312d", text: "PDF" },
  { exts: ["ppt", "pptx"], type: "PowerPoint", color: "#d9572b", text: "PPT" },
  { exts: ["doc", "docx", "odt", "rtf", "txt"], type: "Word", color: "#2a68c8", text: "DOC" },
  { exts: ["xls", "xlsx", "csv"], type: "Excel", color: "#1d8a53", text: "XLS" },
  { exts: ["mp4", "mov", "avi", "mkv", "webm"], type: "Video", color: "#6b54d3", art: "play" },
  { exts: ["png", "jpg", "jpeg", "gif", "webp", "svg"], type: "Image", color: "#0f9090", art: "photo" },
  { exts: ["mp3", "wav", "aac", "m4a", "ogg"], type: "Audio", color: "#c2418b", art: "note" },
  { exts: ["zip", "rar", "7z", "tar", "gz"], type: "ZIP", color: "#8d6b2e", text: "ZIP" },
]
export const kindOf = (ext = "") => KINDS.find(k => k.exts.includes(ext))

/** `full`: something is in it, so a sheet looks out of the top. */
export function FolderGlyph({ width = 28, group, full }: { width?: number; group?: boolean; full?: boolean }) {
  return (
    <svg {...SVG} className="rp-glyph" viewBox="0 0 32 26" width={width} height={(width * 26) / 32}>
      <path d="M1.5 4.5a3 3 0 0 1 3-3h6.4c.9 0 1.7.4 2.3 1.1l1.6 1.9h12.7a3 3 0 0 1 3 3v12h-29z" fill={group ? "#5f7fb8" : "#eda21b"} />
      {full && <path className="rp-sheet" d="M5.5 5.4h21a1 1 0 0 1 1 1V20h-23V6.4a1 1 0 0 1 1-1z" fill="#fff" />}
      <path className="rp-flap" d="M1.5 8h29v13.5a3 3 0 0 1-3 3h-23a3 3 0 0 1-3-3z" fill={group ? "#93b0e0" : "#ffc94d"} />
    </svg>
  )
}

export function FileGlyph({ ext, page, width = 23 }: { ext?: string; page?: boolean; width?: number }) {
  const k = kindOf(ext)
  return (
    <svg {...SVG} className="rp-glyph" viewBox="0 0 28 34" width={width} height={(width * 34) / 28}>
      <path className="rp-paper" d="M4 0h13.5L28 10.5V30a4 4 0 0 1-4 4H4a4 4 0 0 1-4-4V4a4 4 0 0 1 4-4z" fill={page ? "#56657c" : k?.color ?? "#7d828b"} />
      <path d="M17.5 0 28 10.5h-7.5a3 3 0 0 1-3-3z" fill="#fff" fillOpacity=".42" />
      {k?.art === "play" ? <path d="M10.5 15.6v10.8a.8.8 0 0 0 1.2.7l8.6-5.4a.8.8 0 0 0 0-1.4l-8.6-5.4a.8.8 0 0 0-1.2.7z" fill="#fff" />
        : k?.art === "photo" ? <path d="M5 27.5l5.6-8 4 5.2 2.4-3 6 5.8zM19.4 15.2a2.1 2.1 0 1 0 0 4.2 2.1 2.1 0 0 0 0-4.2z" fill="#fff" />
          : k?.art === "note" ? <path d="M11.2 26.2a2.5 2.5 0 1 1-1.6-2.3v-8.6l9.4-1.9v10.7a2.5 2.5 0 1 1-1.6-2.3v-5.4l-6.2 1.3z" fill="#fff" />
            : page ? <path d="M6 15.5h16M6 20.5h16M6 25.5h10" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
              : <text x="14" y="25.5" textAnchor="middle" fontSize="10" fontWeight="700" letterSpacing="-.2" fill="#fff">{k?.text ?? (ext || "FILE").slice(0, 4).toUpperCase()}</text>}
    </svg>
  )
}

/** Lies on a page that is being written. */
export function PencilGlyph({ width = 24 }: { width?: number }) {
  return (
    <svg {...SVG} className="rp-glyph rp-pencil" viewBox="0 0 24 24" width={width} height={width}>
      <path d="M2 22l1.6-6.1 4.5 4.5z" fill="#f8dcb2" />
      <path d="M2 22l.7-2.6 1.9 1.9z" fill="#3b4250" />
      <path d="M3.6 15.9 14.4 5.1l4.5 4.5L8.1 20.4z" fill="#ffc94d" />
      <path d="M3.6 15.9 14.4 5.1l1.6 1.6L5.2 17.5z" fill="#eda21b" />
      <path d="M14.4 5.1l2.4-2.4a2 2 0 0 1 2.8 0l1.7 1.7a2 2 0 0 1 0 2.8l-2.4 2.4z" fill="#ef7d6b" />
    </svg>
  )
}

/** Two links of a chain, one through the other. */
export function LinkGlyph({ width = 56 }: { width?: number }) {
  const ring = { fill: "none", strokeWidth: 6 } as const
  return (
    <svg {...SVG} className="rp-glyph" viewBox="0 0 48 48" width={width} height={width}>
      <g transform="rotate(-45 24 24)">
        <rect className="rp-link-a" {...ring} x="1" y="15.5" width="27" height="17" rx="8.5" stroke="#1f9d63" />
        <rect className="rp-link-b" {...ring} x="20" y="15.5" width="27" height="17" rx="8.5" stroke="#86d4ac" />
        <path className="rp-link-a" {...ring} d="M18 15.5h1.5a8.5 8.5 0 0 1 8.2 6.3" stroke="#1f9d63" />
      </g>
    </svg>
  )
}

export function BookGlyph({ width = 46 }: { width?: number }) {
  return (
    <svg {...SVG} className="rp-glyph" viewBox="0 0 40 46" width={width} height={(width * 46) / 40}>
      <path d="M7 0h29a4 4 0 0 1 4 4v38a4 4 0 0 1-4 4H7a7 7 0 0 1-7-7V7a7 7 0 0 1 7-7z" fill="#5f48b0" />
      <path d="M7 36h30v7H7a3.5 3.5 0 0 1 0-7z" fill="#fff" />
      <path d="M7 0h29a4 4 0 0 1 4 4v32H7a7 7 0 0 0-7 4V7a7 7 0 0 1 7-7z" fill="#8f76e0" />
      <path d="M7 0h2.6v36H7a7 7 0 0 0-2.6.5V.5A7 7 0 0 1 7 0z" fill="#fff" fillOpacity=".28" />
      <path className="rp-ribbon" d="M25 0h8v17l-4-3.4-4 3.4z" fill="#ffc94d" />
    </svg>
  )
}
