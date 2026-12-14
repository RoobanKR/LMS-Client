// Request and reply encryption, the pure half. payloadEncryption.ts applies it
// to every API request the page sends and every JSON reply it gets; the server
// half is LMS-Server utils/payloadCrypto.js.
//
// Scheme (v1), ECIES over X25519:
//   • the server holds one long-lived X25519 key pair and hands out its public
//     key at GET /api/payload-key;
//   • every request makes a fresh X25519 key pair; its shared secret with the
//     server's key goes through HKDF-SHA256 to a 256-bit AES key;
//   • the body is sealed with AES-256-GCM under a random 96-bit nonce.
// Only the server's private key opens it, so the body is unreadable in the
// browser's Network tab and to anyone on the wire. The copy of this code the
// page carries can seal, not open.
//
// Replies: once per page load the page makes an X25519 key pair and sends its
// public half with every request (X-Payload-Key). The server derives the same
// reply key from it (HKDF-SHA256, info "lms-response-v1"), deflates each JSON
// reply and seals it with ChaCha20-Poly1305: { v: 1, z?: 1, iv, ct }. Only
// this page load holds the private half, so only it can open them.
//
// Pure JS (@noble) rather than WebCrypto: crypto.subtle exists only on https
// pages and localhost, and the staging site is served over plain http.

import { x25519 } from "@noble/curves/ed25519.js"
import { gcm } from "@noble/ciphers/aes.js"
import { chacha20poly1305 } from "@noble/ciphers/chacha.js"
import { hkdf } from "@noble/hashes/hkdf.js"
import { sha256 } from "@noble/hashes/sha2.js"
import { randomBytes, utf8ToBytes } from "@noble/hashes/utils.js"
import { inflateSync } from "fflate"

/** Content-Type of a sealed body. The server's json() parsers pass it by; its decrypt step reads it. */
export const ENCRYPTED_CONTENT_TYPE = "application/vnd.lms.enc+json"

/** HKDF info: names the scheme, so a key derived here is good for nothing else. */
const INFO = utf8ToBytes("lms-payload-v1")

export interface PayloadKey {
  /** The server's key id, sent back so the server can tell a key it no longer holds. */
  kid: string
  /** The server's X25519 public key, 32 bytes. */
  publicKey: Uint8Array
}

export function toBase64(bytes: Uint8Array): string {
  let s = ""
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(s)
}

export function fromBase64(b64: string): Uint8Array {
  const s = atob(b64)
  const out = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i)
  return out
}

/** Seal one request body (the JSON text axios / fetch would have sent). Returns the envelope as JSON text. */
export function encryptPayload(body: string, key: PayloadKey): string {
  const secret = x25519.utils.randomSecretKey()
  const epk = x25519.getPublicKey(secret)
  const shared = x25519.getSharedSecret(secret, key.publicKey)
  // The salt ties the AES key to both public keys.
  const salt = new Uint8Array(64)
  salt.set(epk, 0)
  salt.set(key.publicKey, 32)
  const aesKey = hkdf(sha256, shared, salt, INFO, 32)
  const iv = randomBytes(12)
  const ct = gcm(aesKey, iv).encrypt(utf8ToBytes(body))
  return JSON.stringify({ v: 1, kid: key.kid, epk: toBase64(epk), iv: toBase64(iv), ct: toBase64(ct) })
}

// ── Replies ─────────────────────────────────────────────────────────────────
const RESPONSE_INFO = utf8ToBytes("lms-response-v1")

/** One page load's reply channel: the header that asks for sealed replies, and the key that opens them. */
export interface ResponseChannel {
  kid: string
  /** X-Payload-Key: "<server kid>.<this page's public key>". */
  header: string
  key: Uint8Array
}

export function newResponseChannel(server: PayloadKey): ResponseChannel {
  const secret = x25519.utils.randomSecretKey()
  const pub = x25519.getPublicKey(secret)
  const shared = x25519.getSharedSecret(secret, server.publicKey)
  const salt = new Uint8Array(64)
  salt.set(pub, 0)
  salt.set(server.publicKey, 32)
  return { kid: server.kid, header: `${server.kid}.${toBase64(pub)}`, key: hkdf(sha256, shared, salt, RESPONSE_INFO, 32) }
}

/** True for the Content-Type of a sealed reply (or body). */
export function isSealedType(contentType: string | null | undefined): boolean {
  return !!contentType && contentType.toLowerCase().startsWith(ENCRYPTED_CONTENT_TYPE)
}

/** Open one sealed reply back into the JSON text the server sent. Throws when it can't. */
export function openResponse(text: string, key: Uint8Array): string {
  const env = JSON.parse(text)
  if (!env || env.v !== 1 || typeof env.iv !== "string" || typeof env.ct !== "string") {
    throw new Error("not a sealed reply")
  }
  let bytes = chacha20poly1305(key, fromBase64(env.iv)).decrypt(fromBase64(env.ct))
  if (env.z === 1) bytes = inflateSync(bytes)
  return new TextDecoder().decode(bytes)
}
