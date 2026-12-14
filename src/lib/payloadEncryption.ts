// Every JSON request body bound for the LMS API leaves the browser sealed
// (payloadCrypto.ts): login, and every request after it. The Network tab's
// Payload shows only { v, kid, epk, iv, ct }.
//
// Installed once, from app/providers.tsx, by wrapping the two ways the page
// sends requests, so a new call site is covered without anyone remembering to:
//   • XMLHttpRequest — what axios uses in the browser (every apiServices file
//     and every axios.create instance);
//   • window.fetch — the direct fetch() calls.
//
// Sealed: a non-empty string body with a JSON Content-Type, sent to
// API_ORIGIN. Left as it is: file uploads (FormData / Blob), requests with no
// body (GET), other hosts, and this app's own routes (the page's own origin).
//
// Never in the way: when the server has no key to give (a server from before
// this, or the key request failed) the body goes exactly as it used to, and
// the key is asked for again a minute later. The server reads both, so either
// side can be deployed first.

import { API_ORIGIN } from "./apiBase"
import { ENCRYPTED_CONTENT_TYPE, encryptPayload, fromBase64, type PayloadKey } from "./payloadCrypto"

const KEY_PATH = "/api/payload-key"
const KEY_RETRY_MS = 60_000
const KEY_TIMEOUT_MS = 5_000
/** Set by the server on a body sealed with a key it no longer holds. */
const KEY_ERROR_HEADER = "X-Payload-Error"

const JSON_TYPE = /application\/json/i

let apiBase: URL | null = null
let apiPath = ""
let plainFetch: typeof fetch = (...args) => fetch(...args)

/** True for a URL on the LMS API, other than the key endpoint itself. */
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
  return u.pathname !== `${apiPath}${KEY_PATH}`
}

// ── The server's public key — asked for once per page load ──────────────────
let keyPromise: Promise<PayloadKey | null> | null = null
let keyFailedAt = 0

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
function wrapFetch(orig: typeof fetch): typeof fetch {
  return async function payloadFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    // A Request object carries its own body stream; it is sent as it is.
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : null
    const body = init?.body
    if (url == null || !init || typeof body !== "string" || !body || !isApiUrl(url)) return orig(input, init)
    if (!JSON_TYPE.test(new Headers(init.headers).get("content-type") || "")) return orig(input, init)

    const send = (key: PayloadKey | null): Promise<Response> => {
      const sealed = seal(body, key)
      if (!sealed) return orig(input, init)
      const headers = new Headers(init.headers)
      headers.set("content-type", ENCRYPTED_CONTENT_TYPE)
      return orig(input, { ...init, headers, body: sealed })
    }
    const res = await send(await getKey())
    if (res.headers.get(KEY_ERROR_HEADER) === "key-changed") {
      // Refused unread, so sending it again with the new key is safe.
      dropKey()
      return send(await getKey())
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
}
const xhrState = new WeakMap<XMLHttpRequest, XhrState>()

function patchXhr() {
  const proto = XMLHttpRequest.prototype
  const open = proto.open
  const setRequestHeader = proto.setRequestHeader
  const send = proto.send
  const abort = proto.abort

  proto.open = function (this: XMLHttpRequest, ...args: unknown[]) {
    xhrState.set(this, { url: String(args[1]), async: args[2] !== false, contentType: null, aborted: false })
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
    const sendPlain = () => {
      if (st.contentType != null) setRequestHeader.call(this, "Content-Type", st.contentType)
      return send.call(this, body)
    }
    if (!st.async || typeof body !== "string" || !body || !st.contentType
      || !JSON_TYPE.test(st.contentType) || !isApiUrl(st.url)) {
      return sendPlain()
    }
    void getKey().then((key) => {
      // Aborted while the key was on its way, or re-opened for another
      // request: nothing is sent.
      if (st.aborted || xhrState.get(this) !== st || this.readyState !== XMLHttpRequest.OPENED) return
      try {
        const sealed = seal(body, key)
        if (!sealed) {
          sendPlain()
          return
        }
        setRequestHeader.call(this, "Content-Type", ENCRYPTED_CONTENT_TYPE)
        this.addEventListener("load", () => {
          if (this.getResponseHeader(KEY_ERROR_HEADER) === "key-changed") dropKey()
        }, { once: true })
        send.call(this, sealed)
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
}
