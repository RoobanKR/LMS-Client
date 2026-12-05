// Trainers write file MCQs (PPT / PDF / Word pages, video moments) in a
// rich-text box, so a question title or explanation is stored as HTML:
//   <div><span style="font-size: 24px;"><b>X is&nbsp;<u>&nbsp; &nbsp;</u>.</b></span></div>
// The student quiz boxes show it as plain text: line breaks kept, tags
// dropped, entities decoded, and an underlined run of spaces (the usual way a
// fill-in blank is typed) shown as "______" so the blank stays visible.
// Rendered as React text, so a decoded "<p>" in a question about HTML is
// shown, never parsed.

const NAMED: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'" }

const decode = (entity: string, body: string): string => {
  if (body[0] === "#") {
    const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10)
    if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return entity
    return code === 160 ? " " : String.fromCodePoint(code)
  }
  return NAMED[body.toLowerCase()] ?? entity
}

export const mcqText = (html: unknown): string => {
  if (typeof html !== "string" || !html) return ""
  return html
    .replace(/<u[^>]*>(?:\s|&nbsp;|&#160;| )*<\/u>/gi, " ______ ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:div|p|li|h[1-6]|pre|tr|blockquote)>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, decode)
    .replace(/ /g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}
