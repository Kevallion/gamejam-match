/**
 * Strict validation of itch.io jam page URLs (SEC-5).
 * Pure functions, testable without a network or database.
 *
 * Accepted: https://itch.io/jam/<slug> or https://www.itch.io/jam/<slug>
 * (optional trailing slash). Refused: http, credentials, ports, other hosts,
 * other paths, query strings and fragments.
 */

export const ITCH_JAM_URL_ERROR =
  "URL must be an itch.io jam page, e.g. https://itch.io/jam/ludum-dare-55"

const SLUG_RE = /^[a-z0-9](?:[a-z0-9_-]*[a-z0-9])?$/
const PATH_RE = /^\/jam\/([^/]+)\/?$/

export type ItchJamUrlResult =
  | { ok: true; slug: string; canonical: string }
  | { ok: false; error: string }

function hostAllowed(hostname: string): boolean {
  const host = hostname.toLowerCase()
  return host === "itch.io" || host === "www.itch.io"
}

export function parseItchJamUrl(raw: unknown): ItchJamUrlResult {
  if (typeof raw !== "string") return { ok: false, error: ITCH_JAM_URL_ERROR }
  const input = raw.trim()
  if (!input || input.length > 300 || /\s/.test(input)) {
    return { ok: false, error: ITCH_JAM_URL_ERROR }
  }
  let parsed: URL
  try {
    parsed = new URL(input)
  } catch {
    return { ok: false, error: ITCH_JAM_URL_ERROR }
  }
  if (parsed.protocol !== "https:") return { ok: false, error: ITCH_JAM_URL_ERROR }
  if (parsed.username || parsed.password) return { ok: false, error: ITCH_JAM_URL_ERROR }
  // parsed.port is empty for the default 443, so also look at the raw authority.
  const authority = input.slice(input.indexOf("://") + 3).split(/[/?#]/)[0]
  if (parsed.port || /:\d*$/.test(authority)) return { ok: false, error: ITCH_JAM_URL_ERROR }
  if (!hostAllowed(parsed.hostname)) return { ok: false, error: ITCH_JAM_URL_ERROR }
  if (parsed.search || parsed.hash) return { ok: false, error: ITCH_JAM_URL_ERROR }
  const match = parsed.pathname.match(PATH_RE)
  if (!match) return { ok: false, error: ITCH_JAM_URL_ERROR }
  const slug = match[1].toLowerCase().replace(/_/g, "-")
  if (!SLUG_RE.test(slug)) return { ok: false, error: ITCH_JAM_URL_ERROR }
  return { ok: true, slug, canonical: `https://itch.io/jam/${slug}` }
}

/**
 * The itch.io page is fetched without following redirects. A redirect response
 * (3xx) is rejected unless it points back to an itch.io jam page on the same
 * allowed hosts; even then it is not followed, so the server never requests
 * another host on the caller's behalf.
 */
export function isRedirectStatus(status: number): boolean {
  return status >= 300 && status < 400
}

export function redirectTargetIsItchJam(location: string | null | undefined, base: string): boolean {
  if (!location) return false
  try {
    const target = new URL(location, base)
    return parseItchJamUrl(target.toString()).ok
  } catch {
    return false
  }
}