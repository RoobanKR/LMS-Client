"use client"

import React, { useState, useEffect, useRef } from "react"
import { FileText } from "lucide-react"
import ViewerBar from "@/app/lms/pages/courses/coursesdetailedview/components/ViewerBar"
import { TeacherModeBadge } from "@/app/lms/pages/courses/coursesdetailedview/components/TeacherSlideTools"

// ─── KEYFRAME STYLES ─────────────────────────────────────────────────────────
const GLOBAL_STYLES = `
  @keyframes fadeIn  { from { opacity: 0 } to { opacity: 1 } }
  @keyframes slideUp {
    from { opacity: 0; transform: translateY(14px) scale(0.97); }
    to   { opacity: 1; transform: translateY(0)    scale(1);    }
  }
  @keyframes spin { to { transform: rotate(360deg) } }
  @keyframes pulse { 
    0%, 100% { opacity: 0.6; transform: scale(0.95); } 
    50% { opacity: 1; transform: scale(1.2); } 
  }

  .txt-teacher-scroll::-webkit-scrollbar { width: 6px; }
  .txt-teacher-scroll::-webkit-scrollbar-track { background: transparent; }
  .txt-teacher-scroll::-webkit-scrollbar-thumb { background: #D1D5DB; border-radius: 6px; }
  .txt-teacher-scroll::-webkit-scrollbar-thumb:hover { background: #9CA3AF; }
`

// ─── PROPS ───────────────────────────────────────────────────────────────────
interface TxtViewerProps {
  fileUrl: string
  fileName?: string
  isOpen?: boolean
  onClose: () => void
  /** Where the file is: Course › Module › Topic › … */
  trail?: string[]
  /** Raise hand, or the trainer's list of raised hands, while Private help is on (privateHelp.tsx) */
  privateHelp?: React.ReactNode
}

// ─── COMPONENT ───────────────────────────────────────────────────────────────
export default function TxtViewerTeacher({
  fileUrl,
  fileName = "document.txt",
  isOpen = true,
  onClose,
  trail,
  privateHelp,
}: TxtViewerProps) {
  const [content, setContent]           = useState<string | null>(null)
  const [loading, setLoading]           = useState(true)
  const [fetchError, setFetchError]     = useState<string | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  // ── Fetch text content ────────────────────────────────────────────────────
  useEffect(() => {
    if (!fileUrl || !isOpen) return
    setLoading(true)
    setFetchError(null)
    setContent(null)

    fetch(fileUrl)
      .then(res => {
        if (!res.ok) throw new Error(`Failed to load file (${res.status})`)
        return res.text()
      })
      .then(text => { setContent(text); setLoading(false) })
      .catch(err => { setFetchError(err.message || "Failed to load file"); setLoading(false) })
  }, [fileUrl, isOpen])

  if (!isOpen) return null

  return (
    <>
      <style>{GLOBAL_STYLES}</style>
      <div
        ref={containerRef}
        style={{
          position: "fixed", inset: 0,
          background: "#E2E5EA",
          display: "flex", flexDirection: "column",
          zIndex: 1000,
          fontFamily: "'Poppins','Google Sans','Segoe UI',system-ui,sans-serif",
          animation: "fadeIn 0.18s ease",
        }}
      >
        {/* The same bar as over a PPT, PDF or Word file */}
        <ViewerBar trail={trail} title={fileName} onClose={onClose}
          actions={<><TeacherModeBadge />{privateHelp}</>} />

        {/* ── CONTENT AREA ───────────────────────────────────────────────── */}
        <div style={{ flex: 1, display: "flex", padding: "10px 10px 10px 10px", minHeight: 0 }}>
          <div style={{
            flex: 1, background: "white", borderRadius: 14, overflow: "hidden",
            display: "flex", flexDirection: "column",
            boxShadow: "0 2px 16px rgba(0,0,0,0.06), 0 0 0 1px rgba(0,0,0,0.05)",
          }}>
            {/* Panel header */}
            <div style={{
              display: "flex", alignItems: "center", gap: 8,
              padding: "10px 14px", flexShrink: 0,
              background: "linear-gradient(135deg,#FAFBFC 0%,#F3F4F6 100%)",
              borderBottom: "1px solid rgba(0,0,0,0.06)",
              borderRadius: "14px 14px 0 0",
            }}>
              <div style={{
                width: 22, height: 22, borderRadius: 6,
                background: "#F3F4F6",
                display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
              }}>
                <FileText size={11} style={{ color: "#9CA3AF" }} />
              </div>
              <span style={{ fontSize: 12, fontWeight: 600, color: "#6B7280", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {fileName}
              </span>
            </div>

            {/* Text content */}
            <div
              className="txt-teacher-scroll"
              style={{ flex: 1, overflow: "auto", padding: "24px 28px" }}
            >
              {loading && (
                <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", gap: 10 }}>
                  <div style={{
                    width: 20, height: 20, borderRadius: "50%",
                    border: "2.5px solid #E5E7EB", borderTopColor: "#64748B",
                    animation: "spin 0.75s linear infinite",
                  }} />
                  <span style={{ fontSize: 13, color: "#9CA3AF", fontWeight: 500 }}>Loading…</span>
                </div>
              )}

              {fetchError && !loading && (
                <div style={{
                  display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
                  height: "100%", gap: 12, textAlign: "center",
                }}>
                  <div style={{
                    width: 44, height: 44, borderRadius: 14,
                    background: "#FEF2F2", display: "flex", alignItems: "center", justifyContent: "center",
                  }}>
                    <span style={{ fontSize: 20 }}>⚠️</span>
                  </div>
                  <p style={{ fontSize: 13, color: "#EF4444", fontWeight: 600, margin: 0 }}>Failed to load file</p>
                  <p style={{ fontSize: 12, color: "#9CA3AF", margin: 0 }}>{fetchError}</p>
                </div>
              )}

              {content !== null && !loading && !fetchError && (
                <pre style={{
                  margin: 0, padding: 0,
                  fontFamily: "'JetBrains Mono','Fira Code','Cascadia Code','Consolas','Courier New',monospace",
                  fontSize: 13, lineHeight: 1.75, color: "#1F2937",
                  whiteSpace: "pre-wrap", wordBreak: "break-word",
                  tabSize: 4,
                }}>
                  {content}
                </pre>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  )
}