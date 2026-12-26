import { createHash } from "node:crypto"

/**
 * Identity helpers for external_jams.
 *
 * Legacy URL imports stored a 32-bit hash of the slug in itch_id. That hash
 * can collide, so new writes treat the jam slug (and canonical URL) as the
 * stable key. Existing rows keep their stored itch_id.
 */

const SLUG_RE = /^[a-z0-9](?:[a-z0-9_-]*[a-z0-9])?$/
const MAX_SAFE_ITCH_ID = Number.MAX_SAFE_INTEGER
const INT32_MAX = 2147483647

export function normalizeJamSlug(slug: string): string {
  return slug.trim().toLowerCase().replace(/_/g, "-")
}

export function isJamSlug(slug: string): boolean {
  return SLUG_RE.test(slug)
}

export function slugFromJamUrl(url: string | null | undefined): string | null {
  if (!url) return null
  try {
    const parsed = new URL(url)
    const match = /^\/jam\/([a-z0-9][a-z0-9_-]*)\/?$/i.exec(parsed.pathname)
    if (!match) return null
    const slug = normalizeJamSlug(match[1])
    return isJamSlug(slug) ? slug : null
  } catch {
    return null
  }
}

/** Same 32-bit hash historically used by URL imports. Kept only to find old rows. */
export function legacyHashSlug(slug: string): number {
  const normalized = normalizeJamSlug(slug)
  let h = 0
  for (let i = 0; i < normalized.length; i++) {
    h = ((h << 5) - h + normalized.charCodeAt(i)) | 0
  }
  const n = Math.abs(h)
  return n > 0 ? n : 1
}

/**
 * 52-bit id derived from SHA-256 of the slug. Fits in bigint and in a JS safe integer.
 * Used only when the legacy 32-bit hash is already taken by a different jam.
 */
export function wideSlugItchId(slug: string, salt = 0): number {
  const normalized = normalizeJamSlug(slug)
  const input = salt > 0 ? `${normalized}#${salt}` : normalized
  const hex = createHash("sha256").update(input).digest("hex").slice(0, 13)
  const n = Number.parseInt(hex, 16)
  if (!Number.isSafeInteger(n) || n <= 0) return 1
  return n
}

export function isSafeItchId(value: number): boolean {
  return Number.isInteger(value) && value > 0 && value <= MAX_SAFE_ITCH_ID
}

export function isInt32ItchId(value: number): boolean {
  return Number.isInteger(value) && value > 0 && value <= INT32_MAX
}

export function jamUrlsMatch(storedUrl: string | null | undefined, slug: string): boolean {
  const storedSlug = slugFromJamUrl(storedUrl)
  return storedSlug !== null && storedSlug === normalizeJamSlug(slug)
}

export function nextProbeItchId(current: number, salt: number): number {
  const wide = wideSlugItchId(`probe-${current}`, salt)
  return isSafeItchId(wide) ? wide : ((current + salt) % INT32_MAX) + 1
}
