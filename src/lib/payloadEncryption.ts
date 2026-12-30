// Every request to the LMS API is encrypted both ways (payloadCrypto.ts):
//   • its JSON body leaves the browser sealed — the Network tab's Payload
//     shows only { v, kid, epk, iv, ct };
//   • it asks for its JSON reply sealed (X-Payload-Key), and the reply is
//     opened here before axios or the caller reads it — Preview and Response
//     show only { v, z, iv, ct }.
//
// Installed once, before any app code runs (src/instrumentation-client.ts), by
// wrapping the two ways the page sends requests, so a new call site is covered
// without anyone remembering to:
//   • XMLHttpRequest — what axios uses in the browser (every apiServices file
//     and every axios.create instance);
//   • window.fetch — the direct fetch() calls.
//
// Left as they are: requests to other hosts and to this app's own routes, the
// socket connection, and sync XHR. A file upload's body (FormData / Blob)
// goes as it is, but its JSON reply comes back sealed. A reply the caller
// reads as a blob or array buffer (a download) is not asked for sealed.
//
// Never in the way: when the server has no key to give (a server from before
// this, or the key request failed) requests and replies go exactly as they
// used to, and the key is asked for again a minute later. The server takes
// both, so either side can be deployed first.

import { API_ORIGIN } from "./apiBase"
import {
  ENCRYPTED_CONTENT_TYPE,
  encryptPayload,
  fromBase64,
  isSealedType,
  newResponseChannel,
  openResponse,
  type PayloadKey,
  type ResponseChannel,
} from "./payloadCrypto"
import { isPreviewingAsStudent } from "./session"

const KEY_PATH = "/api/payload-key"
const KEY_RETRY_MS = 60_000
const KEY_TIMEOUT_MS = 5_000
/** Set by the server when a request used a key it no longer holds. */
const KEY_ERROR_HEADER = "X-Payload-Error"
/** Asks the server to seal the reply for this page load. */
const REPLY_KEY_HEADER = "X-Payload-Key"
/** Marks a request from Student View (studentView.ts): the server stores nothing for it. */
const STUDENT_VIEW_HEADER = "X-Student-View"
/** What an opened reply says it is. */
const OPENED_TYPE = "application/json; charset=utf-8"

const JSON_TYPE = /application\/json/i

let apiBase: URL | null = null
let apiPath = ""
let plainFetch: typeof fetch = (...args) => fetch(...args)

/** True for a URL on the LMS API, other than the key endpoint and the socket. */
function isApiUrl(url: string): boolean {
  if (!apiBase) return false
  let u: URL
  try {
    u = new URL(url, window.location.href)
  } catch {
    return false
  }
  if (u.origin !== apiBase.origin) return false
  // An API at the page's own origin would have to sit under a path prefix;
  // without one, a same-origin URL is this Next app's own route.
  if (!apiPath && u.origin === window.location.origin) return false
  if (apiPath && u.pathname !== apiPath && !u.pathname.startsWith(`${apiPath}/`)) return false
  const path = u.pathname.slice(apiPath.length)
  // socket.io's long-polling runs outside Express: an extra header there
  // would only fail its CORS check. Stored files (PDF, Word, slides…) are plain
  // files, never sealed: the header made the browser ask the file server first,
  // which refused, so no PDF could be read on a page.
  return path !== KEY_PATH && !path.startsWith("/socket.io") && !path.startsWith("/uploads/")
}

/** This request must carry the Student View mark. Files are read without it. */
const marksStudentView = (url: string): boolean =>
  isPreviewingAsStudent() && isApiUrl(url)
  && !new URL(url, window.location.href).pathname.slice(apiPath.length).startsWith("/uploads/")

// ── The server's public key — asked for once per page load ──────────────────
let keyPromise: Promise<PayloadKey | null> | null = null
let keyFailedAt = 0
let channel: ResponseChannel | null = null

function getKey(): Promise<PayloadKey | null> {
  if (keyPromise) return keyPromise
  if (keyFailedAt && Date.now() - keyFailedAt < KEY_RETRY_MS) return Promise.resolve(null)
  const pending = (async (): Promise<PayloadKey | null> => {
    const ctl = new AbortController()
    const timer = setTimeout(() => ctl.abort(), KEY_TIMEOUT_MS)
    try {
      const res = await plainFetch(`${API_ORIGIN}${KEY_PATH}`, { signal: ctl.signal, credentials: "omit", cache: "no-store" })
      if (!res.ok) return null
      const data = await res.json()
      const publicKey = fromBase64(String(data?.publicKey || ""))
      if (!data?.kid || publicKey.length !== 32) return null
      return { kid: String(data.kid), publicKey }
    } catch {
      return null
    } finally {
      clearTimeout(timer)
    }
  })()
  keyPromise = pending
  void pending.then((key) => {
    if (!key && keyPromise === pending) {
      keyPromise = null
      keyFailedAt = Date.now()
    }
  })
  return pending
}

/** The server's key changed (it answered "key-changed"): ask for it again. */
function dropKey() {
  keyPromise = null
  keyFailedAt = 0
  channel = null
}

/** This page load's reply channel for the server's current key. */
function channelFor(key: PayloadKey | null): ResponseChannel | null {
  if (!key) return null
  if (channel?.kid === key.kid) return channel
  try {
    channel = newResponseChannel(key)
  } catch {
    channel = null
  }
  return channel
}

function seal(body: string, key: PayloadKey | null): string | null {
  if (!key) return null
  try {
    return encryptPayload(body, key)
  } catch {
    return null
  }
}

// ── fetch ───────────────────────────────────────────────────────────────────
const NULL_BODY_STATUS = new Set([101, 103, 204, 205, 304])

/** The reply as the caller expects it: opened, typed as JSON. Rejects when it can't be opened. */
async function openFetchReply(res: Response, ch: ResponseChannel | null): Promise<Response> {
  if (!ch || NULL_BODY_STATUS.has(res.status) || !isSealedType(res.headers.get("content-type"))) return res
  let text: string
  try {
    text = openResponse(await res.text(), ch.key)
  } catch (err) {
    console.error("[payloadEncryption] reply could not be opened:", err)
    // What fetch itself rejects with when a reply never arrives.
    throw new TypeError("The server's reply could not be read")
  }
  const headers = new Headers(res.headers)
  headers.set("content-type", OPENED_TYPE)
  headers.delete("content-length")
  const out = new Response(text, { status: res.status, statusText: res.statusText, headers })
  Object.defineProperties(out, { url: { value: res.url }, redirected: { value: res.redirected } })
  return out
}

function wrapFetch(orig: typeof fetch): typeof fetch {
  return async function payloadFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    // A Request object carries its own headers and body stream; it is sent as it is.
    if (input instanceof Request && marksStudentView(input.url)) {
      const headers = new Headers(init?.headers ?? input.headers)
      headers.set(STUDENT_VIEW_HEADER, "1")
      return orig(input, { ...init, headers })
    }
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : null
    if (url == null || !isApiUrl(url)) return orig(input, init)
    const body = init?.body
    const sealBody = typeof body === "string" && body !== ""
      && JSON_TYPE.test(new Headers(init?.headers).get("content-type") || "")

    const inStudentView = marksStudentView(url)
    const send = async (key: PayloadKey | null): Promise<Response> => {
      const headers = new Headers(init?.headers)
      if (inStudentView) headers.set(STUDENT_VIEW_HEADER, "1")
      const ch = channelFor(key)
      if (ch) headers.set(REPLY_KEY_HEADER, ch.header)
      let out = body
      const sealed = sealBody ? seal(body as string, key) : null
      if (sealed) {
        headers.set("content-type", ENCRYPTED_CONTENT_TYPE)
        out = sealed
      }
      if (!ch && !sealed) return orig(input, inStudentView ? { ...init, headers } : init)
      return openFetchReply(await orig(input, { ...init, headers, body: out }), ch)
    }

    const res = await send(await getKey())
    if (res.headers.get(KEY_ERROR_HEADER) === "key-changed") {
      dropKey()
      // A sealed body was refused unread (409), so sending it again with the
      // new key is safe. A reply that merely came back unsealed needs nothing.
      if (sealBody && res.status === 409) return send(await getKey())
    }
    return res
  }
}

// ── XMLHttpRequest (axios) ──────────────────────────────────────────────────
interface XhrState {
  url: string
  async: boolean
  /** Held back until send: a sealed body goes with its own type. */
  contentType: string | null
  aborted: boolean
  /** The key this request's reply was asked to be sealed with. */
  replyKey: Uint8Array | null
  /** The opened reply, once read: null when it was not sealed (or could not be opened). */
  opened?: string | null
}
const xhrState = new WeakMap<XMLHttpRequest, XhrState>()

function patchXhr() {
  const proto = XMLHttpRequest.prototype
  const open = proto.open
  const setRequestHeader = proto.setRequestHeader
  const send = proto.send
  const abort = proto.abort
  const getResponseHeader = proto.getResponseHeader
  const getAllResponseHeaders = proto.getAllResponseHeaders
  const responseTextGet = Object.getOwnPropertyDescriptor(proto, "responseText")?.get
  const responseGet = Object.getOwnPropertyDescriptor(proto, "response")?.get
  if (!responseTextGet || !responseGet) return

  const textType = (xhr: XMLHttpRequest) => xhr.responseType === "" || xhr.responseType === "text"

  /** The opened reply of a finished request whose reply came back sealed; otherwise null. */
  const openedText = (xhr: XMLHttpRequest): string | null => {
    const st = xhrState.get(xhr)
    if (!st?.replyKey || xhr.readyState !== XMLHttpRequest.DONE || !textType(xhr)) return null
    if (st.opened !== undefined) return st.opened
    st.opened = null
    if (isSealedType(getResponseHeader.call(xhr, "content-type"))) {
      try {
        st.opened = openResponse(responseTextGet.call(xhr), st.replyKey)
      } catch (err) {
        console.error("[payloadEncryption] reply could not be opened:", err)
      }
    }
    return st.opened
  }

  // What axios reads once the request is done: responseText (or response),
  // and the headers. Each answers from the opened reply when there is one.
  Object.defineProperty(proto, "responseText", {
    configurable: true,
    enumerable: true,
    get(this: XMLHttpRequest) {
      return openedText(this) ?? responseTextGet.call(this)
    },
  })
  Object.defineProperty(proto, "response", {
    configurable: true,
    enumerable: true,
    get(this: XMLHttpRequest) {
      return openedText(this) ?? responseGet.call(this)
    },
  })
  proto.getResponseHeader = function (this: XMLHttpRequest, name: string) {
    if (/^content-type$/i.test(name) && openedText(this) != null) return OPENED_TYPE
    return getResponseHeader.call(this, name)
  }
  proto.getAllResponseHeaders = function (this: XMLHttpRequest) {
    const all = getAllResponseHeaders.call(this)
    return openedText(this) != null ? all.replace(/^content-type:[^\r\n]*/im, `content-type: ${OPENED_TYPE}`) : all
  }

  proto.open = function (this: XMLHttpRequest, ...args: unknown[]) {
    xhrState.set(this, { url: String(args[1]), async: args[2] !== false, contentType: null, aborted: false, replyKey: null })
    // Passed on with the same number of arguments: an explicit undefined
    // third argument would make the request synchronous.
    return (open as (...a: unknown[]) => void).apply(this, args)
  } as typeof proto.open

  proto.setRequestHeader = function (this: XMLHttpRequest, name: string, value: string) {
    const st = xhrState.get(this)
    if (st && name.toLowerCase() === "content-type") {
      st.contentType = st.contentType ? `${st.contentType}, ${value}` : value
      return
    }
    return setRequestHeader.call(this, name, value)
  }

  proto.abort = function (this: XMLHttpRequest) {
    const st = xhrState.get(this)
    if (st) st.aborted = true
    return abort.call(this)
  }

  proto.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
    const st = xhrState.get(this)
    if (!st) return send.call(this, body)
    // Arrow functions from here on: `this` stays this request.
    const restoreType = () => {
      if (st.contentType != null) setRequestHeader.call(this, "Content-Type", st.contentType)
    }
    const sealBody = typeof body === "string" && body !== "" && !!st.contentType && JSON_TYPE.test(st.contentType)
    const wantsReply = textType(this)
    if (marksStudentView(st.url)) setRequestHeader.call(this, STUDENT_VIEW_HEADER, "1")
    if (!st.async || !isApiUrl(st.url) || (!sealBody && !wantsReply)) {
      restoreType()
      return send.call(this, body)
    }
    void getKey().then((key) => {
      // Aborted while the key was on its way, or re-opened for another
      // request: nothing is sent.
      if (st.aborted || xhrState.get(this) !== st || this.readyState !== XMLHttpRequest.OPENED) return
      try {
        let out = body
        const sealed = sealBody ? seal(body as string, key) : null
        if (sealed) {
          setRequestHeader.call(this, "Content-Type", ENCRYPTED_CONTENT_TYPE)
          out = sealed
        } else {
          restoreType()
        }
        const ch = wantsReply ? channelFor(key) : null
        if (ch) {
          setRequestHeader.call(this, REPLY_KEY_HEADER, ch.header)
          st.replyKey = ch.key
        }
        if (key) {
          this.addEventListener("load", () => {
            if (getResponseHeader.call(this, KEY_ERROR_HEADER) === "key-changed") dropKey()
          }, { once: true })
        }
        send.call(this, out)
      } catch (err) {
        console.warn("[payloadEncryption] request not sent:", err)
      }
    })
  }
}

/** Wrap fetch and XMLHttpRequest. Safe to call more than once; does nothing on the server. */
export function installPayloadEncryption(): void {
  if (typeof window === "undefined") return
  const w = window as Window & { __lmsPayloadEncryption?: boolean }
  if (w.__lmsPayloadEncryption) return
  try {
    apiBase = new URL(API_ORIGIN)
  } catch {
    return
  }
  w.__lmsPayloadEncryption = true
  apiPath = apiBase.pathname.replace(/\/+$/, "")
  plainFetch = window.fetch.bind(window)
  window.fetch = wrapFetch(plainFetch)
  patchXhr()
  // Ask for the key now, so the first request doesn't wait for it.
  void getKey()
}
