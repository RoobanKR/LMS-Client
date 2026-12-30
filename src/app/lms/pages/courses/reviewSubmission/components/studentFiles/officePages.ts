// PowerPoint and Word files as pages, made by the LMS server's own LibreOffice.
// Nothing goes to an outside viewer (Office Online, Google).

import type { JSZipObject } from "jszip"
import { API_BASE_URL } from "@/lib/http"
import { extOf } from "./fileKinds"
import { FileProblem, loadFile, type FileSource } from "./fileBytes"

export type OfficePages = { images: string[] } | { pdfUrl: string }

const WAIT_MS = 6 * 60_000
const CANT_CONVERT = "This file could not be turned into pages. It may be damaged or locked with a password."

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Asks until the server is done: a big file takes longer than one request may last. */
async function askUntilReady(path: string, body: object, signal: AbortSignal): Promise<any> {
  const started = Date.now()
  let hiccups = 0
  for (;;) {
    let res: Response | null = null
    try {
      res = await fetch(`${API_BASE_URL}${path}`, {
        method: "POST", signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      })
    } catch (err: any) {
      if (signal.aborted) throw err
    }
    signal.throwIfAborted()
    const waiting = res?.status === 202 || res?.status === 504
    if (waiting) {
      if (Date.now() - started > WAIT_MS) throw new FileProblem("This file is still being prepared. Try again in a minute.", true)
      await pause(1000)
      continue
    }
    if (!res || res.status === 502 || res.status === 503) {
      if (++hiccups >= 3) throw new FileProblem("Could not reach the server. Check the connection and try again.", true)
      await pause(1500)
      continue
    }
    const data = await res.json().catch(() => ({}))
    if (!res.ok || !data.success) throw new FileProblem(path.startsWith("/api/doc") && data.error ? data.error : CANT_CONVERT, true)
    return data
  }
}

// A file inside a ZIP has no link of its own, so its bytes are sent and the
// server makes new page images each time: made once per opened ZIP.
const madeFromZip = new WeakMap<JSZipObject, Promise<OfficePages>>()

async function convertZipFile(source: FileSource): Promise<OfficePages> {
  const form = new FormData()
  form.append("file", await loadFile(source, { limit: 100 * 1024 * 1024 }), `file.${extOf(source.name)}`)
  let res: Response
  try {
    res = await fetch(`${API_BASE_URL}/api/ppt/convert`, { method: "POST", body: form })
  } catch {
    throw new FileProblem("Could not reach the server. Check the connection and try again.", true)
  }
  if (res.status === 413) throw new FileProblem("This file is too big to show here.")
  if (res.status === 504) throw new FileProblem("This file took too long to prepare.", true)
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.success || !data.slideImages?.length) throw new FileProblem(CANT_CONVERT, true)
  return { images: data.slideImages }
}

export async function officePages(source: FileSource, kind: "slides" | "word", signal: AbortSignal): Promise<OfficePages> {
  if (source.entry) {
    const entry = source.entry
    let made = madeFromZip.get(entry)
    if (!made) {
      made = convertZipFile(source)
      madeFromZip.set(entry, made)
      made.catch(() => madeFromZip.delete(entry))
    }
    return made
  }
  if (!source.url) throw new FileProblem("This file has no valid link.")
  if (kind === "word") return { pdfUrl: (await askUntilReady("/api/doc/pdf", { url: source.url }, signal)).pdfUrl }
  const data = await askUntilReady("/api/ppt/convert", { pptUrl: source.url }, signal)
  if (!data.slideImages?.length) throw new FileProblem(CANT_CONVERT, true)
  return { images: data.slideImages }
}
