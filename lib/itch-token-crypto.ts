import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto"

/**
 * Authenticated encryption (AES-256-GCM) for persistent itch.io OAuth access tokens.
 *
 * Format: v1:<iv_b64>:<tag_b64>:<ciphertext_b64>
 * - Key: 32-byte key from ITCH_TOKEN_ENCRYPTION_KEY (base64 or 64-char hex)
 * - IV: 12 random bytes per encryption
 * - Auth tag: 16 bytes (verified on decrypt)
 *
 * Never logs or exposes plaintext tokens or encryption keys in error messages.
 */

const VERSION_PREFIX = "v1"
const KEY_BYTES = 32
const IV_BYTES = 12
const TAG_BYTES = 16
const HEX_64_RE = /^[0-9a-fA-F]{64}$/
const BASE64_RE = /^[A-Za-z0-9+/=]+$/

export function parseItchTokenEncryptionKey(rawKey: string | undefined): Buffer {
  const trimmed = rawKey?.trim() ?? ""
  if (!trimmed) {
    throw new Error("ITCH_TOKEN_ENCRYPTION_KEY is not configured.")
  }

  const key = HEX_64_RE.test(trimmed)
    ? Buffer.from(trimmed, "hex")
    : Buffer.from(trimmed, "base64")

  if (key.length !== KEY_BYTES) {
    throw new Error(
      "ITCH_TOKEN_ENCRYPTION_KEY must decode to exactly 32 bytes (base64 or 64-char hex).",
    )
  }

  return key
}

export function getItchTokenEncryptionKey(): Buffer {
  return parseItchTokenEncryptionKey(process.env.ITCH_TOKEN_ENCRYPTION_KEY)
}

/**
 * Derives a domain-separated 32-byte HMAC key from the master encryption key
 * for signing short-lived OAuth state cookies.
 */
export function deriveOAuthCookieSigningKey(masterKey?: Buffer): Buffer {
  const key = masterKey ?? getItchTokenEncryptionKey()
  return createHash("sha256")
    .update("gjc-itch-oauth-state-cookie-v1:")
    .update(key)
    .digest()
}

export function encryptItchToken(plaintext: string, keyOverride?: Buffer): string {
  if (typeof plaintext !== "string" || !plaintext.trim()) {
    throw new Error("Cannot encrypt an empty itch.io token.")
  }
  const key = keyOverride ?? getItchTokenEncryptionKey()
  if (key.length !== KEY_BYTES) {
    throw new Error("Invalid encryption key length.")
  }

  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv("aes-256-gcm", key, iv, {
    authTagLength: TAG_BYTES,
  })
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ])
  const tag = cipher.getAuthTag()

  return [
    VERSION_PREFIX,
    iv.toString("base64"),
    tag.toString("base64"),
    ciphertext.toString("base64"),
  ].join(":")
}

export function decryptItchToken(encryptedPayload: string, keyOverride?: Buffer): string {
  if (typeof encryptedPayload !== "string") {
    throw new Error("Failed to decrypt itch.io token.")
  }

  const parts = encryptedPayload.split(":")
  if (parts.length !== 4 || parts[0] !== VERSION_PREFIX) {
    throw new Error("Failed to decrypt itch.io token.")
  }

  const [, ivB64, tagB64, ctB64] = parts
  if (
    !ivB64 ||
    !tagB64 ||
    !ctB64 ||
    !BASE64_RE.test(ivB64) ||
    !BASE64_RE.test(tagB64) ||
    !BASE64_RE.test(ctB64)
  ) {
    throw new Error("Failed to decrypt itch.io token.")
  }

  const key = keyOverride ?? getItchTokenEncryptionKey()
  if (key.length !== KEY_BYTES) {
    throw new Error("Failed to decrypt itch.io token.")
  }

  const iv = Buffer.from(ivB64, "base64")
  const tag = Buffer.from(tagB64, "base64")
  const ciphertext = Buffer.from(ctB64, "base64")

  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES || ciphertext.length === 0) {
    throw new Error("Failed to decrypt itch.io token.")
  }

  try {
    const decipher = createDecipheriv("aes-256-gcm", key, iv, {
      authTagLength: TAG_BYTES,
    })
    decipher.setAuthTag(tag)
    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ])
    return decrypted.toString("utf8")
  } catch {
    throw new Error("Failed to decrypt itch.io token.")
  }
}
