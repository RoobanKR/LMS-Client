// Photos and files on the whiteboard ("Add photo", "Attach file" in WhiteboardBar.tsx).
// Each is uploaded first (server boardFileController.js); the drawing then holds only
// where it is, so it reaches the class, a teacher note and the copy for today like a line does.
import { API_ORIGIN } from "@/lib/apiBase"
import { getToken } from "@/lib/session"

interface FileRef { courseId: string; fileId: string; kind: "ppt" | "pdf" }
/** `u`: its place in the server's storage. */
interface Stored { u: string; name: string }

/** Its address for the browser. */
export const fileUrl = (u = "") => `${API_ORIGIN}/uploads/storage/${u.split("/").map(encodeURIComponent).join("/")}`

/** A long name loses its middle, never its ending. */
export const shortName = (name: string) => (name.length <= 34 ? name : `${name.slice(0, 22).trimEnd()}…${name.slice(-11)}`)

// The server takes no more (utils/shareableFiles.js)
const MOST_MB = 25

async function send({ courseId, fileId, kind }: FileRef, as: "photo" | "file", file: Blob, name: string): Promise<Stored> {
  if (file.size > MOST_MB * 1024 * 1024) throw new Error(`"${shortName(name)}" is too big: up to ${MOST_MB} MB`)
  const body = new FormData()
  body.append("file", file, name)
  const res = await fetch(`${API_ORIGIN}/board-files/${encodeURIComponent(fileId)}?${new URLSearchParams({ courseId, kind, as })}`, {
    method: "POST", headers: { Authorization: `Bearer ${getToken() || ""}` }, body,
  }).catch(() => { throw new Error("No connection. Try again") })
  const json = await res.json().catch(() => null)
  if (!res.ok || !json?.data?.u) throw new Error(json?.message?.[0]?.value || `Could not add "${shortName(name)}". Try again`)
  return json.data
}

export const attachFile = (at: FileRef, file: File) => send(at, "file", file, file.name)

const LONGEST = 1600 // px
const ENDINGS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" }

/** The photo, made small enough that a class can load it in the middle of a lesson, and its size in px. */
export async function addPhoto(at: FileRef, file: File): Promise<Stored & { width: number; height: number }> {
  const pic = await createImageBitmap(file).catch(() => null)
  if (!pic) throw new Error("This photo can't be opened. Use a JPG, PNG, GIF or WebP")
  const { width, height } = pic, small = Math.min(1, LONGEST / Math.max(width, height))
  let blob: Blob | null = file
  // A GIF would stop moving. A JPG may lie on its side until it is drawn anew
  if (file.type !== "image/gif" && (small < 1 || file.size > 1.2e6 || !["image/png", "image/webp"].includes(file.type))) {
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, Math.round(width * small))
    canvas.height = Math.max(1, Math.round(height * small))
    canvas.getContext("2d")!.drawImage(pic, 0, 0, canvas.width, canvas.height)
    // Only a JPG has no see-through places to keep
    blob = await new Promise<Blob | null>(done => canvas.toBlob(done, file.type === "image/jpeg" ? "image/jpeg" : "image/webp", 0.87))
  }
  pic.close()
  const ending = ENDINGS[blob?.type || ""]
  if (!blob || !ending) throw new Error("This photo can't be used. Try a JPG or PNG")
  const name = file.name.replace(/\.[^.]*$/, "") || "Photo"
  return { ...(await send(at, "photo", blob, `${name}.${ending}`)), width, height }
}
