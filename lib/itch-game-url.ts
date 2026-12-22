/**
 * Strict, SSRF-safe validation and canonicalization of itch.io game URLs (ITCH-BACK-1).
 * Pure functions — zero network or DB dependencies, testable directly in Node.
 *
 * Accepted: https://<creator>.itch.io/<game-slug> (optional trailing slash).
 * Rejected: http, credentials/userinfo, custom ports (including :443), IP literals,
 * localhost/private hostnames, apex itch.io, reserved subdomains, multi-level
 * subdomains, query strings (prevents leaking private ?secret= tokens), fragments,
 * path traversal, extra path segments, and reserved slugs.
 */

export const MAX_ITCH_GAMES_PER_PROFILE = 12
export const ITCH_GAME_URL_MAX_LENGTH = 300
export const ITCH_GAME_TITLE_MAX_LENGTH = 140
export const ITCH_GAME_SUMMARY_MAX_LENGTH = 320
export const ITCH_GAME_THUMBNAIL_MAX_LENGTH = 500
export const ITCH_GAME_ENGINE_MAX_LENGTH = 60
export const ITCH_GAME_ROLE_MAX_LENGTH = 80
export const ITCH_GAME_JAM_NAME_MAX_LENGTH = 120

export const ITCH_GAME_URL_ERROR =
  "URL must be a public itch.io game page, e.g. https://creator.itch.io/my-game"

export const ITCH_THUMBNAIL_URL_ERROR =
  "Thumbnail URL must be a valid HTTPS itch.io image link."

const CREATOR_HOST_RE = /^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)\.itch\.io$/
const SLUG_RE = /^[a-z0-9][a-z0-9._-]{0,119}$/
const CONTROL_OR_SPACE_RE = /[\s\u0000-\u001f\u007f]/
const IPV4_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/

const RESERVED_SUBDOMAINS = new Set([
  "www",
  "api",
  "cdn",
  "static",
  "img",
  "oauth",
  "auth",
  "admin",
  "mail",
  "ssl",
  "support",
  "docs",
  "blog",
  "community",
  "forums",
  "localhost",
  "assets",
  "media",
  "status",
])

const RESERVED_SLUGS = new Set([
  "data.json",
  "embed",
  "purchase",
  "download",
  "devlog",
  "community",
  "rate",
  "comments",
  "profile",
  "followers",
  "following",
  "collections",
  "robots.txt",
  "favicon.ico",
  "sitemap.xml",
])

const ALLOWED_THUMBNAIL_EXACT_HOSTS = new Set([
  "img.itch.zone",
  "cdn.itch.io",
])

export type ItchGameUrlResult =
  | {
      ok: true
      creator: string
      slug: string
      canonical: string
      dataJsonUrl: string
    }
  | {
      ok: false
      error: string
    }

function hasRawAuthorityIssues(input: string): boolean {
  const schemeIdx = input.indexOf("://")
  if (schemeIdx === -1) return true
  const afterScheme = input.slice(schemeIdx + 3)
  const authority = afterScheme.split(/[/?#]/)[0] ?? ""
  if (!authority) return true
  // Reject userinfo (@), IPv6 brackets ([]), or any explicit port (:443, :8080, :).
  if (authority.includes("@") || authority.includes("[") || authority.includes("]")) {
    return true
  }
  if (/:\d*$/.test(authority) || authority.includes(":")) {
    return true
  }
  return false
}

function isDisallowedHostLiteral(hostname: string): boolean {
  const host = hostname.toLowerCase()
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    IPV4_RE.test(host) ||
    host.includes(":")
  ) {
    return true
  }
  return false
}

/**
 * Strictly parses and normalizes a public itch.io game URL.
 */
export function parseItchGameUrl(raw: unknown): ItchGameUrlResult {
  if (typeof raw !== "string") {
    return { ok: false, error: ITCH_GAME_URL_ERROR }
  }
  const input = raw.trim()
  if (
    !input ||
    input.length > ITCH_GAME_URL_MAX_LENGTH ||
    CONTROL_OR_SPACE_RE.test(input) ||
    input.includes("\\")
  ) {
    return { ok: false, error: ITCH_GAME_URL_ERROR }
  }

  // Reject path traversal or encoded separators before URL normalization hides them.
  const lowerInput = input.toLowerCase()
  if (
    lowerInput.includes("..") ||
    lowerInput.includes("%2e") ||
    lowerInput.includes("%2f") ||
    lowerInput.includes("%5c")
  ) {
    return { ok: false, error: ITCH_GAME_URL_ERROR }
  }

  if (hasRawAuthorityIssues(input)) {
    return { ok: false, error: ITCH_GAME_URL_ERROR }
  }

  let parsed: URL
  try {
    parsed = new URL(input)
  } catch {
    return { ok: false, error: ITCH_GAME_URL_ERROR }
  }

  if (parsed.protocol !== "https:") {
    return { ok: false, error: ITCH_GAME_URL_ERROR }
  }
  if (parsed.username || parsed.password || parsed.port) {
    return { ok: false, error: ITCH_GAME_URL_ERROR }
  }
  if (parsed.search || parsed.hash) {
    return { ok: false, error: ITCH_GAME_URL_ERROR }
  }

  const host = parsed.hostname.toLowerCase()
  if (isDisallowedHostLiteral(host)) {
    return { ok: false, error: ITCH_GAME_URL_ERROR }
  }

  const hostMatch = host.match(CREATOR_HOST_RE)
  if (!hostMatch) {
    return { ok: false, error: ITCH_GAME_URL_ERROR }
  }

  const creator = hostMatch[1]
  if (RESERVED_SUBDOMAINS.has(creator)) {
    return { ok: false, error: ITCH_GAME_URL_ERROR }
  }

  // Reject double slashes in path.
  if (parsed.pathname.includes("//")) {
    return { ok: false, error: ITCH_GAME_URL_ERROR }
  }

  const pathMatch = parsed.pathname.match(/^\/([^/]+)\/?$/)
  if (!pathMatch) {
    return { ok: false, error: ITCH_GAME_URL_ERROR }
  }

  const slug = pathMatch[1].toLowerCase()
  if (!SLUG_RE.test(slug) || RESERVED_SLUGS.has(slug)) {
    return { ok: false, error: ITCH_GAME_URL_ERROR }
  }

  const canonical = "https://" + creator + ".itch.io/" + slug
  return {
    ok: true,
    creator,
    slug,
    canonical,
    dataJsonUrl: canonical + "/data.json",
  }
}

export type ThumbnailUrlCheck =
  | { ok: true; value: string | null }
  | { ok: false; error: string }

/**
 * Validates an optional thumbnail image URL against itch.io's CDN allowlist.
 */
export function validateItchThumbnailUrl(raw: unknown): ThumbnailUrlCheck {
  if (raw === null || raw === undefined) {
    return { ok: true, value: null }
  }
  if (typeof raw !== "string") {
    return { ok: false, error: ITCH_THUMBNAIL_URL_ERROR }
  }
  const input = raw.trim()
  if (!input) {
    return { ok: true, value: null }
  }
  if (
    input.length > ITCH_GAME_THUMBNAIL_MAX_LENGTH ||
    CONTROL_OR_SPACE_RE.test(input) ||
    input.includes("\\") ||
    hasRawAuthorityIssues(input)
  ) {
    return { ok: false, error: ITCH_THUMBNAIL_URL_ERROR }
  }

  let parsed: URL
  try {
    parsed = new URL(input)
  } catch {
    return { ok: false, error: ITCH_THUMBNAIL_URL_ERROR }
  }

  if (parsed.protocol !== "https:") {
    return { ok: false, error: ITCH_THUMBNAIL_URL_ERROR }
  }
  if (parsed.username || parsed.password || parsed.port) {
    return { ok: false, error: ITCH_THUMBNAIL_URL_ERROR }
  }

  const host = parsed.hostname.toLowerCase()
  if (isDisallowedHostLiteral(host)) {
    return { ok: false, error: ITCH_THUMBNAIL_URL_ERROR }
  }

  const isAllowedExact = ALLOWED_THUMBNAIL_EXACT_HOSTS.has(host)
  const creatorMatch = host.match(CREATOR_HOST_RE)
  const isAllowedCreatorSubdomain =
    Boolean(creatorMatch) && !RESERVED_SUBDOMAINS.has(creatorMatch![1])

  if (!isAllowedExact && !isAllowedCreatorSubdomain) {
    return { ok: false, error: ITCH_THUMBNAIL_URL_ERROR }
  }

  if (!parsed.pathname || parsed.pathname === "/") {
    return { ok: false, error: ITCH_THUMBNAIL_URL_ERROR }
  }

  return { ok: true, value: parsed.toString() }
}

export function isRedirectStatus(status: number): boolean {
  return status >= 300 && status < 400
}

/**
 * Validates a 3xx redirect Location header so server-side fetches can never
 * be pivoted to an internal IP, localhost, http://, or non-itch.io host.
 */
export function resolveSafeItchRedirectTarget(
  location: string | null | undefined,
  baseUrl: string,
  allowDataJson = false,
): string | null {
  if (!location || typeof location !== "string") return null
  const trimmed = location.trim()
  if (!trimmed || CONTROL_OR_SPACE_RE.test(trimmed)) return null

  let resolved: URL
  try {
    resolved = new URL(trimmed, baseUrl)
  } catch {
    return null
  }

  const resolvedStr = resolved.toString()
  if (allowDataJson && resolved.pathname.toLowerCase().endsWith("/data.json")) {
    const withoutDataJson = resolvedStr.slice(0, resolvedStr.length - "/data.json".length)
    const parsed = parseItchGameUrl(withoutDataJson)
    return parsed.ok ? parsed.dataJsonUrl : null
  }

  const parsed = parseItchGameUrl(resolvedStr)
  return parsed.ok ? parsed.canonical : null
}

/**
 * Converts a URL slug into a readable fallback title when itch.io is unreachable
 * or rate-limiting (HTTP 429) and the user has not supplied a manual title.
 */
export function slugToFallbackTitle(slug: string): string {
  const words = slug
    .replace(/[_.-]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
  const joined = words.join(" ").trim()
  return (joined || "Untitled itch.io Game").slice(0, ITCH_GAME_TITLE_MAX_LENGTH)
}
