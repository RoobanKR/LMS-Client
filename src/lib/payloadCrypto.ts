// Request-body encryption, the pure half: one JSON body in, one sealed
// envelope out. payloadEncryption.ts applies it to every API request the page
// sends; the server opens it in LMS-Server utils/payloadCrypto.js.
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
// Pure JS (@noble) rather than WebCrypto: crypto.subtle exists only on https
// pages and localhost, and the staging site is served over plain http.

import { x25519 } from "@noble/curves/ed25519.js"
import { gcm } from "@noble/ciphers/aes.js"
import { hkdf } from "@noble/hashes/hkdf.js"
import { sha256 } from "@noble/hashes/sha2.js"
import { randomBytes, utf8ToBytes } from "@noble/hashes/utils.js"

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
