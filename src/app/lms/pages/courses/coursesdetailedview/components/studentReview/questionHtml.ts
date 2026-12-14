// A question's statement as HTML, for the student's read-only review. Same
// readers as the code editor's problem pane (multi-file-code-editor.tsx
// getQuestionHtml) so a question reads the same in the test and in the review.
// The caller sanitises before rendering.

const escAttr = (s: string) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
export const escText = (s: string) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")

const looksLikeHtml = (s: string) => /<\/?[a-z][\s\S]*>/i.test(s)

/** Plain text (or HTML) → HTML; plain text keeps its line breaks. */
export function textOrHtml(s: unknown): string {
  const v = typeof s === "string" ? s : ""
  if (!v.trim()) return ""
  return looksLikeHtml(v) ? v : `<p>${escText(v).replace(/\r?\n/g, "<br/>")}</p>`
}

/** A question picture, placed and sized the way the trainer set it. */
export function questionImageHtml(url: string, alignment?: string, sizePercent?: number): string {
  const justify = alignment === "right" ? "flex-end" : alignment === "center" ? "center" : "flex-start"
  const pct = Math.min(100, Math.max(10, Number(sizePercent) || 100))
  return `<div style="display:flex;justify-content:${justify};margin:10px 0"><img src="${escAttr(url)}" alt="Question image" style="max-width:${pct}%;height:auto;margin:0;border-radius:8px;border:1px solid #e4e4ed" /></div>`
}

/** The question form's content blocks: text (HTML), code and image. */
export function questionBlocksHtml(blocks: any[]): string {
  return (Array.isArray(blocks) ? blocks : []).map((b: any) => {
    if (!b) return ""
    if (b.type === "text") return String(b.value ?? "")
    if (b.type === "code") {
      return `<pre style="background:${escAttr(b.bgColor || "#f5f5f5")};border-radius:8px;padding:10px 14px;font-size:12.5px;overflow-x:auto;line-height:1.6;margin:6px 0"><code>${escText(String(b.value ?? ""))}</code></pre>`
    }
    if (b.type === "image" && b.url) return questionImageHtml(b.url, b.alignment, b.sizePercent)
    return ""
  }).join("")
}

/** A coding question's statement: a string, a { text, imageUrl } object or the form's blocks. */
export function programmingQuestionHtml(q: any): string {
  const d = q?.description
  if (typeof d === "string") return textOrHtml(d)
  if (Array.isArray(d)) return questionBlocksHtml(d)
  if (d && typeof d === "object") {
    if (Array.isArray(d.text) && d.text.length) return questionBlocksHtml(d.text)
    if (Array.isArray(d.contentBlocks) && d.contentBlocks.length) return questionBlocksHtml(d.contentBlocks)
    let html = textOrHtml(typeof d.text === "string" ? d.text : "")
    if (typeof d.imageUrl === "string" && d.imageUrl) html += questionImageHtml(d.imageUrl, d.imageAlignment, d.imageSizePercent)
    return html
  }
  return ""
}

/** An MCQ's title: text, HTML or the form's blocks (sometimes stored as a JSON string). */
export function mcqTitleHtml(q: any): string {
  let t = q?.mcqQuestionTitle
  if (typeof t === "string" && t.trim().startsWith("[")) {
    try { const p = JSON.parse(t); if (Array.isArray(p)) t = p } catch { /* plain text */ }
  }
  if (Array.isArray(t)) return questionBlocksHtml(t)
  return textOrHtml(t)
}

/** An MCQ's description and picture (under the title). */
export function mcqExtraHtml(q: any): string {
  let html = textOrHtml(q?.mcqQuestionDescription)
  if (typeof q?.mcqQuestionImageUrl === "string" && q.mcqQuestionImageUrl) {
    html += questionImageHtml(q.mcqQuestionImageUrl, q.mcqQuestionImageAlignment || "center", q.mcqQuestionImageSizePercent)
  }
  return html
}

/** An Others (upload / written) question's statement. */
export function othersQuestionHtml(q: any): string {
  const blocks = Array.isArray(q?.questionContent) ? q.questionContent : []
  let html = blocks.length ? questionBlocksHtml(blocks) : ""
  const od = q?.othersDescription || {}
  if (!html.trim()) html = od.html ? String(od.html) : textOrHtml(od.text)
  if (!html.trim()) html = programmingQuestionHtml(q)
  if (!blocks.length) {
    ;(Array.isArray(od.images) ? od.images : []).forEach((im: any) => {
      const url = typeof im === "string" ? im : im?.url
      if (url) html += questionImageHtml(url, (typeof im === "object" && im?.alignment) || "center", (typeof im === "object" && im?.sizePercent) || 60)
    })
  }
  if (typeof q?.descriptionImageUrl === "string" && q.descriptionImageUrl) {
    html += questionImageHtml(q.descriptionImageUrl, q.descriptionImageAlignment || "center", q.descriptionImageSizePercent || 60)
  }
  return html
}

/** HTML → one line of plain text (for the question list). */
export function plainText(html: string): string {
  return String(html || "")
    .replace(/<(br|\/p|\/div|\/li|\/h\d)[^>]*>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim()
}
