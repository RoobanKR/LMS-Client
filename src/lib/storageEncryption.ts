// Every value this app keeps in localStorage and sessionStorage is stored
// sealed, so DevTools → Application → Local / Session Storage shows the keys
// but not what is in them. Installed before any app code runs
// (src/instrumentation-client.ts) by wrapping Storage itself: the app's own
// getItem / setItem calls — and the query cache persister's — read and write
// plain text exactly as before.
//
// A sealed value reads "ENC2:" + base64 — plain English letters and digits.
// Inside: a random 192-bit nonce and the value sealed with XChaCha20-Poly1305.
// The key comes from a random secret kept in this browser (SECRET_KEY, the
// one value left as it is) mixed with a constant in this code (HKDF-SHA256).
// base64 needs a third more room than the text, so a value of 2 KB or more is
// deflated before it is sealed: the big ones (the query cache) end up smaller
// than they were in plain text.
//
// What this is and isn't: it keeps the values unreadable in the Application
// tab, in a copied browser profile without this code, and to anything that
// reads storage without going through this page. The page has to read its own
// storage, so the key is on this computer: someone who studies this code and
// runs it in the console of a signed-in tab can still open the values.
//
// Values written before this was installed — plain, or sealed in the first
// format ("⧉1", 15 bits per character) — are sealed again as "ENC2:" when the
// page loads. A value that can't be opened (its browser secret is gone) reads
// as missing.

import { xchacha20poly1305 } from "@noble/ciphers/chacha.js"
import { hkdf } from "@noble/hashes/hkdf.js"
import { sha256 } from "@noble/hashes/sha2.js"
import { randomBytes, utf8ToBytes } from "@noble/hashes/utils.js"
import { deflateSync, inflateSync } from "fflate"
import { fromBase64, toBase64 } from "./payloadCrypto"

/** Starts every sealed value; the rest is base64. */
const MARK = "ENC2:"
/** The first format (15 bits per character): still read, and sealed again as MARK on load. */
const OLD_MARK = "⧉1"
/** This browser's random secret. Not sealed — it is what the key is made from. */
export const SECRET_KEY = "lms:sk"
const APP_SALT = utf8ToBytes("lms-storage-v1")
const INFO = utf8ToBytes("lms-storage-key")
const NONCE_BYTES = 24
const TAG_BYTES = 16
/** Values this big (UTF-8 bytes) are deflated before sealing. */
const COMPRESS_FROM = 2048
// First byte of the sealed message: how the rest is stored.
const AS_IS = 0
const DEFLATED = 1

// ── The key ─────────────────────────────────────────────────────────────────
let nativeGet: Storage["getItem"] | null = null
let nativeSet: Storage["setItem"] | null = null
let derived: { secret: string; key: Uint8Array } | null = null

/** The storage key, from this browser's secret — made on first need when `create`. */
function storageKey(create: boolean): Uint8Array | null {
  if (!nativeGet || !nativeSet) return null
  let secret = nativeGet.call(window.localStorage, SECRET_KEY)
  if (!secret) {
    if (!create) return null
    secret = toBase64(randomBytes(32))
    nativeSet.call(window.localStorage, SECRET_KEY, secret)
  }
  // Read every time: another tab may have made it, or it may have been cleared.
  if (derived?.secret !== secret) {
    derived = { secret, key: hkdf(sha256, fromBase64(secret), APP_SALT, INFO, 32) }
  }
  return derived.key
}

/** Seal one value. Returns the plain value when sealing isn't possible. */
export function sealText(plain: string): string {
  const key = storageKey(true)
  if (!key) return plain
  const bytes = utf8ToBytes(plain)
  const deflate = bytes.length >= COMPRESS_FROM
  const body = deflate ? deflateSync(bytes, { level: 1 }) : bytes
  const msg = new Uint8Array(1 + body.length)
  msg[0] = deflate ? DEFLATED : AS_IS
  msg.set(body, 1)
  const nonce = randomBytes(NONCE_BYTES)
  const ct = xchacha20poly1305(key, nonce).encrypt(msg)
  const all = new Uint8Array(NONCE_BYTES + ct.length)
  all.set(nonce, 0)
  all.set(ct, NONCE_BYTES)
  return MARK + toBase64(all)
}

export const isSealed = (raw: string) => raw.startsWith(MARK) || raw.startsWith(OLD_MARK)

/** Open one stored value: a plain one comes back as it is; one that can't be opened, null. */
export function openText(raw: string): string | null {
  if (raw.startsWith(MARK)) return openCurrent(raw.slice(MARK.length))
  if (raw.startsWith(OLD_MARK)) return openOld(raw.slice(OLD_MARK.length))
  return raw
}

function openCurrent(b64: string): string | null {
  const key = storageKey(false)
  if (!key) return null
  try {
    const all = fromBase64(b64)
    if (all.length < NONCE_BYTES + TAG_BYTES + 1) return null
    const msg = xchacha20poly1305(key, all.subarray(0, NONCE_BYTES)).decrypt(all.subarray(NONCE_BYTES))
    const body = msg.subarray(1)
    if (msg[0] === DEFLATED) return new TextDecoder().decode(inflateSync(body))
    if (msg[0] === AS_IS) return new TextDecoder().decode(body)
    return null
  } catch {
    return null
  }
}

// The first format: nonce + ciphertext packed 15 bits to a character
// (U+1000–U+8FFF), after one character giving the padding bits.
const OLD_BASE = 0x1000
const OLD_PAD_BASE = 0x41

export function unpack15(s: string): Uint8Array | null {
  const pad = s.charCodeAt(0) - OLD_PAD_BASE
  const chars = s.length - 1
  const totalBits = 15 * chars - pad
  if (!(pad >= 0 && pad <= 14) || totalBits < 0 || totalBits % 8 !== 0) return null
  const out = new Uint8Array(totalBits / 8)
  let acc = 0
  let bits = 0
  let o = 0
  for (let i = 1; i <= chars; i++) {
    const v = s.charCodeAt(i) - OLD_BASE
    if (v < 0 || v > 0x7fff) return null
    acc = (acc << 15) | v
    bits += 15
    while (bits >= 8 && o < out.length) {
      bits -= 8
      out[o++] = (acc >>> bits) & 0xff
    }
    acc &= (1 << bits) - 1
  }
  return out
}

function openOld(packed: string): string | null {
  const key = storageKey(false)
  const all = key ? unpack15(packed) : null
  if (!key || !all || all.length < NONCE_BYTES + TAG_BYTES) return null
  try {
    const plain = xchacha20poly1305(key, all.subarray(0, NONCE_BYTES)).decrypt(all.subarray(NONCE_BYTES))
    return new TextDecoder().decode(plain)
  } catch {
    return null
  }
}

// ── Storage ─────────────────────────────────────────────────────────────────
// Recently read small values, so a value read on every render isn't opened
// every time. Large ones (the query cache) are read rarely.
const CACHE_MAX_CHARS = 16_384
const openedCache = new WeakMap<Storage, Map<string, { raw: string; plain: string | null }>>()

function cacheOf(store: Storage) {
  let m = openedCache.get(store)
  if (!m) openedCache.set(store, (m = new Map()))
  return m
}

/** Wrap Storage (localStorage and sessionStorage). Safe to call more than once; does nothing on the server. */
export function installStorageEncryption(): void {
  if (typeof window === "undefined") return
  const w = window as Window & { __lmsStorageEncryption?: boolean }
  if (w.__lmsStorageEncryption) return
  try {
    // Throws where storage is blocked (some private modes): leave it alone.
    void window.localStorage.length
  } catch {
    return
  }
  w.__lmsStorageEncryption = true

  const proto = Storage.prototype
  const get = (nativeGet = proto.getItem)
  const set = (nativeSet = proto.setItem)
  const clear = proto.clear

  proto.getItem = function (this: Storage, name: string) {
    const raw = get.call(this, name)
    if (raw == null || name === SECRET_KEY || !isSealed(raw)) return raw
    const cache = cacheOf(this)
    const hit = cache.get(name)
    if (hit && hit.raw === raw) return hit.plain
    const plain = openText(raw)
    if (raw.length <= CACHE_MAX_CHARS) cache.set(name, { raw, plain })
    else cache.delete(name)
    return plain
  }

  proto.setItem = function (this: Storage, name: string, value: string) {
    name = String(name)
    if (name === SECRET_KEY) return set.call(this, name, value)
    const plain = String(value)
    const sealed = sealText(plain)
    // Throws QuotaExceededError like the plain write would.
    set.call(this, name, sealed)
    if (sealed.length <= CACHE_MAX_CHARS) cacheOf(this).set(name, { raw: sealed, plain })
    else cacheOf(this).delete(name)
  }

  // Keep this browser's secret through a clear(): another open tab still
  // writes with it.
  proto.clear = function (this: Storage) {
    const secret = this === window.localStorage ? get.call(this, SECRET_KEY) : null
    clear.call(this)
    cacheOf(this).clear()
    if (secret) set.call(this, SECRET_KEY, secret)
  }

  // Another tab's write, as the "storage" event reports it.
  for (const prop of ["newValue", "oldValue"] as const) {
    const desc = Object.getOwnPropertyDescriptor(StorageEvent.prototype, prop)
    const read = desc?.get
    if (!desc || !read) continue
    Object.defineProperty(StorageEvent.prototype, prop, {
      ...desc,
      get(this: StorageEvent) {
        const raw = read.call(this) as string | null
        return raw == null || this.key === SECRET_KEY ? raw : openText(raw)
      },
    })
  }

  // Seal what was stored before this: plain values, and values in the first
  // format. One that can't be opened is left as it is (it reads as missing).
  for (const store of [window.localStorage, window.sessionStorage]) {
    try {
      const names: string[] = []
      for (let i = 0; i < store.length; i++) {
        const name = store.key(i)
        if (name != null && name !== SECRET_KEY) names.push(name)
      }
      for (const name of names) {
        const raw = get.call(store, name)
        if (raw == null || raw.startsWith(MARK)) continue
        const plain = raw.startsWith(OLD_MARK) ? openOld(raw.slice(OLD_MARK.length)) : raw
        if (plain != null) set.call(store, name, sealText(plain))
      }
    } catch (err) {
      console.warn("[storageEncryption] could not seal existing values:", err)
    }
  }
}
