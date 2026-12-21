/**
 * SEC-BACK-1: Strict http(s) portfolio link normalisation and validation.
 * No imports on purpose so server actions, schemas, pages and node tests can all load it directly.
 *
 * - Empty / whitespace-only -> null (allowed).
 * - Explicit schemes other than http:// or https:// (javascript:, data:, vbscript:, file:, mailto:,
 *   ftp:, etc.), control characters, internal whitespace, protocol-relative //host, or relative
 *   paths are REJECTED (never prefixed with https://).
 * - Benign schemeless hostnames (e.g. "itch.io/me", "github.com/user") are normalised to
 *   "https://..." and verified with `new URL(...)`.
 */

export const PORTFOLIO_URL_MAX_LENGTH = 500
export const PORTFOLIO_URL_ERROR = "Portfolio link must be a valid http(s) URL."

const CONTROL_OR_SPACE_RE = /[\u0000-\u001F\u007F\s]/
const EXPLICIT_SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/
const HTTP_OR_HTTPS_PREFIX_RE = /^https?:\/\//i

export function normalizePortfolioUrl(url: string | null | undefined): string | null {
  const raw = typeof url === "string" ? url.trim() : ""
  if (!raw) return null
  if (raw.length > PORTFOLIO_URL_MAX_LENGTH) return null
  if (CONTROL_OR_SPACE_RE.test(raw)) return null
  if (raw.startsWith("/") || raw.startsWith("\\")) return null

  const hasScheme = EXPLICIT_SCHEME_RE.test(raw)
  if (hasScheme && !HTTP_OR_HTTPS_PREFIX_RE.test(raw)) {
    return null
  }

  const candidate = hasScheme ? raw : `https://${raw}`
  let parsed: URL
  try {
    parsed = new URL(candidate)
  } catch {
    return null
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null
  if (!parsed.hostname || !parsed.hostname.includes(".")) return null

  return parsed.toString()
}

export type PortfolioUrlCheck =
  | { ok: true; value: string | null }
  | { ok: false; error: string }

/** Validates an optional portfolio URL for server actions (empty -> ok with null). */
export function validatePortfolioUrl(input: unknown): PortfolioUrlCheck {
  if (input === null || input === undefined) return { ok: true, value: null }
  if (typeof input !== "string") return { ok: false, error: PORTFOLIO_URL_ERROR }
  const trimmed = input.trim()
  if (!trimmed) return { ok: true, value: null }
  if (trimmed.length > PORTFOLIO_URL_MAX_LENGTH) {
    return { ok: false, error: `Portfolio link must be ${PORTFOLIO_URL_MAX_LENGTH} characters or fewer.` }
  }
  const normalized = normalizePortfolioUrl(trimmed)
  if (!normalized) return { ok: false, error: PORTFOLIO_URL_ERROR }
  return { ok: true, value: normalized }
}