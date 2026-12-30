// The bytes of a student's file: from storage, or out of a ZIP that is open.
// Student files are untrusted, so everything read here has an upper limit; the
// size a ZIP claims for a file is not believed, it is counted while unpacking.

import type { JSZipObject, JSZipStreamHelper } from "jszip"

const MB = 1024 * 1024
/** Uploads go up to 100 MB. */
export const MAX_FILE_BYTES = 150 * MB
const MAX_ZIP_FILES = 20000

/** An error whose message is meant for the person at the screen. */
export class FileProblem extends Error {
  constructor(message: string, readonly canRetry = false) { super(message) }
}

const tooBig = (limit: number) =>
  new FileProblem(`This file is too big to show here (more than ${Math.round(limit / MB)} MB).`)

export type ZipItem = {
  name: string
  /** Full path inside the ZIP; also the key of a folder's own list. */
  path: string
  size: number | null
  entry: JSZipObject | null // null = folder
}
/** Folder path ("" = the top) → what is in it. */
export type ZipFolders = Map<string, ZipItem[]>

export type FileSource = {
  name: string
  mime: string
  url: string | null         // a stored upload…
  entry: JSZipObject | null  // …or a file inside an opened ZIP
}

/** JSZip keeps the size only in a private field, and none for an empty file. */
const claimedSize = (entry: JSZipObject): number => Number((entry as any)._data?.uncompressedSize) || 0

function unpack(entry: JSZipObject, limit: number, signal?: AbortSignal): Promise<Blob> {
  if (claimedSize(entry) > limit) return Promise.reject(tooBig(limit))
  return new Promise((resolve, reject) => {
    const parts: BlobPart[] = []
    let total = 0
    let stopped = false
    // In JSZip's documentation, but missing from its types
    const stream: JSZipStreamHelper<Uint8Array> = (entry as any).internalStream("uint8array")
    const stop = (err: Error) => {
      if (stopped) return
      stopped = true
      stream.pause()
      reject(err)
    }
    signal?.addEventListener("abort", () => stop(new DOMException("Closed", "AbortError") as unknown as Error))
    stream
      .on("data", (chunk) => {
        if (stopped) return
        total += chunk.length
        if (total > limit) return stop(tooBig(limit))
        parts.push(chunk as unknown as BlobPart)
      })
      .on("error", () => stop(new FileProblem("This file is damaged inside the ZIP and could not be opened.")))
      .on("end", () => { if (!stopped) { stopped = true; resolve(new Blob(parts)) } })
      .resume()
  })
}

async function download(url: string, limit: number, signal?: AbortSignal, onProgress?: (part: number) => void): Promise<Blob> {
  let res: Response
  try {
    // As a Request object: the page's fetch wrapper (lib/payloadEncryption) adds
    // a header to plain API calls, and the storage folder refuses the CORS
    // check that header causes.
    res = await fetch(new Request(url, { signal }))
  } catch (err: any) {
    if (err?.name === "AbortError") throw err
    throw new FileProblem("The file could not be loaded. Check the connection and try again.", true)
  }
  if (!res.ok) {
    throw res.status === 404
      ? new FileProblem("This file is no longer in storage.")
      : new FileProblem(`The file could not be loaded (HTTP ${res.status}).`, true)
  }
  const length = Number(res.headers.get("content-length")) || 0
  if (length > limit) { res.body?.cancel().catch(() => {}); throw tooBig(limit) }
  if (!res.body) return res.blob()

  const reader = res.body.getReader()
  const parts: BlobPart[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.length
    if (total > limit) { reader.cancel().catch(() => {}); throw tooBig(limit) }
    parts.push(value as unknown as BlobPart)
    if (length) onProgress?.(Math.min(1, total / length))
  }
  return new Blob(parts)
}

export function loadFile(source: FileSource, opts: { limit?: number; signal?: AbortSignal; onProgress?: (part: number) => void } = {}): Promise<Blob> {
  const limit = opts.limit ?? MAX_FILE_BYTES
  if (source.entry) return unpack(source.entry, limit, opts.signal)
  if (source.url) return download(source.url, limit, opts.signal, opts.onProgress)
  return Promise.reject(new FileProblem("This file has no valid link."))
}

/** How many files the ZIP's own end record names; null = no end record. */
function countInZip(bytes: Uint8Array): number | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
    if (view.getUint32(i, true) === 0x06054b50) return view.getUint16(i + 10, true)
  }
  return null
}

export async function openZip(blob: Blob): Promise<ZipFolders> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const count = countInZip(bytes)
  if (count === null) throw new FileProblem("This ZIP is damaged or not complete, so it can't be opened.")
  if (count > MAX_ZIP_FILES) throw new FileProblem("This ZIP has too many files to open here.")

  const JSZip = (await import("jszip")).default
  let zip
  try {
    zip = await JSZip.loadAsync(bytes)
  } catch (err: any) {
    throw new FileProblem(/encrypted/i.test(err?.message || "")
      ? "This ZIP is locked with a password, so it can't be opened here."
      : "This ZIP is damaged, so it can't be opened.")
  }

  const folders: ZipFolders = new Map([["", []]])
  const addFolder = (parts: string[]): string => {
    const path = parts.join("/")
    if (!folders.has(path)) {
      const parent = addFolder(parts.slice(0, -1))
      folders.set(path, [])
      folders.get(parent)!.push({ name: parts[parts.length - 1], path, size: null, entry: null })
    }
    return path
  }
  zip.forEach((rawPath, entry) => {
    const parts = rawPath.split(/[\\/]/).filter(Boolean)
    // What macOS and Windows add by themselves is not the student's work
    if (!parts.length || parts.length > 60 || parts[0] === "__MACOSX") return
    const name = parts[parts.length - 1]
    if (entry.dir) { addFolder(parts); return }
    if (name === ".DS_Store" || name === "Thumbs.db" || name === "desktop.ini") return
    folders.get(addFolder(parts.slice(0, -1)))!.push({ name, path: parts.join("/"), size: claimedSize(entry), entry })
  })
  const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" })
  for (const items of folders.values()) {
    items.sort((a, b) => Number(!!a.entry) - Number(!!b.entry) || byName.compare(a.name, b.name))
  }
  return folders
}

/** An .xlsx is a ZIP too: refuse one that unpacks to far more than a real workbook. */
export async function checkWorkbook(blob: Blob): Promise<void> {
  const head = new Uint8Array(await blob.slice(0, 4).arrayBuffer())
  if (head[0] !== 0x50 || head[1] !== 0x4b) return
  let total = 0
  for (const items of (await openZip(blob)).values()) for (const it of items) total += it.size ?? 0
  if (total > 200 * MB) throw new FileProblem("This workbook is too big to show here.")
}

/** Text of the first part of a file; null when it isn't text. */
export async function readText(blob: Blob, max: number): Promise<{ text: string; cut: boolean } | null> {
  const bytes = new Uint8Array(await blob.slice(0, max).arrayBuffer())
  const cut = blob.size > max
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return { text: new TextDecoder("utf-16le").decode(bytes), cut }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return { text: new TextDecoder("utf-16be").decode(bytes), cut }
  if (bytes.subarray(0, 8192).includes(0)) return null
  try {
    // stream: the cut may fall in the middle of a letter
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(bytes, { stream: true }), cut }
  } catch {
    return { text: new TextDecoder("windows-1252").decode(bytes), cut }
  }
}

export function saveBlob(blob: Blob, name: string) {
  // Plain bytes: the browser saves it and never opens it as a page of this site
  const url = URL.createObjectURL(new Blob([blob], { type: "application/octet-stream" }))
  const a = document.createElement("a")
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
