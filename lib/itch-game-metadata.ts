import * as cheerio from "cheerio"
import {
  ITCH_GAME_SUMMARY_MAX_LENGTH,
  ITCH_GAME_TITLE_MAX_LENGTH,
  isRedirectStatus,
  parseItchGameUrl,
  resolveSafeItchRedirectTarget,
  slugToFallbackTitle,
  validateItchThumbnailUrl,
} from "./itch-game-url"

export type ItchGameMetadata = {
  title: string
  summary: string | null
  thumbnailUrl: string | null
  itchGameId: number | null
}

export type FetchItchGameMetadataResult =
  | {
      ok: true
      status: "ok" | "rate_limited" | "unavailable"
      canonicalUrl: string
      creator: string
      slug: string
      metadata: ItchGameMetadata
      warning?: string
    }
  | {
      ok: false
      code: "INVALID_URL" | "NOT_FOUND" | "SSRF_BLOCKED"
      error: string
    }

const DEFAULT_TIMEOUT_MS = 6000
const MAX_JSON_BYTES = 256 * 1024 // 256 KB
const MAX_HTML_BYTES = 512 * 1024 // 512 KB
const MAX_SAFE_REDIRECTS = 1

const FETCH_HEADERS: Record<string, string> = {
  "User-Agent": "GameJamCrewBot/1.0 (+https://gamejamcrew.com)",
  Accept: "application/json, text/html;q=0.9",
  "Accept-Language": "en-US,en;q=0.9",
}

function sanitizeText(raw: unknown, maxLen: number): string | null {
  if (typeof raw !== "string") return null
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
  if (!cleaned) return null
  return cleaned.slice(0, maxLen)
}

/**
 * Strips the trailing " by <Creator>" suffix that itch.io appends to og:title
 * and <title> tags when it matches or looks like an itch.io title suffix.
 */
function cleanItchTitle(rawTitle: string | null, creator?: string): string | null {
  if (!rawTitle) return null
  let title = rawTitle.trim()
  // Strip trailing " - itch.io" if present.
  title = title.replace(/\s*[-|]\s*itch\.io$/i, "").trim()
  if (creator) {
    const escapedCreator = creator.replace(/[.*+?^$()|[\]\\]/g, "\\$&")
    title = title.replace(new RegExp("\\s+by\\s+" + escapedCreator + "$", "i"), "").trim()
  }
  return title || rawTitle.trim()
}

/**
 * Parses itch.io's public https://<creator>.itch.io/<slug>/data.json payload.
 */
export function parseItchDataJson(
  payload: unknown,
  creator?: string,
): Partial<ItchGameMetadata> | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return null
  }
  const obj = payload as Record<string, unknown>
  const rawTitle = sanitizeText(obj.title, ITCH_GAME_TITLE_MAX_LENGTH)
  const title = cleanItchTitle(rawTitle, creator)

  const summary =
    sanitizeText(obj.short_text, ITCH_GAME_SUMMARY_MAX_LENGTH) ??
    sanitizeText(obj.description, ITCH_GAME_SUMMARY_MAX_LENGTH)

  const rawThumb =
    typeof obj.cover_image === "string"
      ? obj.cover_image
      : typeof obj.still_cover_url === "string"
        ? obj.still_cover_url
        : null
  const thumbCheck = validateItchThumbnailUrl(rawThumb)
  const thumbnailUrl = thumbCheck.ok ? thumbCheck.value : null

  let itchGameId: number | null = null
  if (
    typeof obj.id === "number" &&
    Number.isSafeInteger(obj.id) &&
    obj.id > 0
  ) {
    itchGameId = obj.id
  }

  if (!title && !thumbnailUrl && !itchGameId && !summary) {
    return null
  }

  return {
    ...(title ? { title } : {}),
    summary,
    thumbnailUrl,
    itchGameId,
  }
}

/**
 * Extracts OpenGraph and basic metadata from an itch.io game HTML page.
 */
export function extractItchGameMetadataFromHtml(
  html: string,
  creator?: string,
): Partial<ItchGameMetadata> {
  const $ = cheerio.load(html)

  const ogTitle = $('meta[property="og:title"]').first().attr("content")
  const twitterTitle = $('meta[name="twitter:title"]').first().attr("content")
  const pageTitle = $("title").first().text()

  const rawTitle =
    sanitizeText(ogTitle, ITCH_GAME_TITLE_MAX_LENGTH) ??
    sanitizeText(twitterTitle, ITCH_GAME_TITLE_MAX_LENGTH) ??
    sanitizeText(pageTitle, ITCH_GAME_TITLE_MAX_LENGTH)

  const title = cleanItchTitle(rawTitle, creator)

  const ogDesc = $('meta[property="og:description"]').first().attr("content")
  const metaDesc = $('meta[name="description"]').first().attr("content")
  const summary =
    sanitizeText(ogDesc, ITCH_GAME_SUMMARY_MAX_LENGTH) ??
    sanitizeText(metaDesc, ITCH_GAME_SUMMARY_MAX_LENGTH)

  const ogImage = $('meta[property="og:image"]').first().attr("content")
  const twitterImage = $('meta[name="twitter:image"]').first().attr("content")
  const thumbCheck = validateItchThumbnailUrl(ogImage ?? twitterImage ?? null)
  const thumbnailUrl = thumbCheck.ok ? thumbCheck.value : null

  return {
    ...(title ? { title } : {}),
    summary,
    thumbnailUrl,
    itchGameId: null,
  }
}

/**
 * Reads a fetch Response body up to maxBytes to prevent memory exhaustion
 * from oversized upstream responses.
 */
export async function readResponseTextWithLimit(
  response: Response,
  maxBytes: number,
): Promise<{ text: string; truncated: boolean }> {
  const contentLengthHeader = response.headers?.get?.("content-length")
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader)
    if (Number.isFinite(declared) && declared > maxBytes * 4) {
      try {
        await response.body?.cancel?.()
      } catch {
        // ignore cancel errors
      }
      return { text: "", truncated: true }
    }
  }

  const body = response.body
  if (!body || typeof body.getReader !== "function") {
    const full = await response.text()
    if (full.length > maxBytes) {
      return { text: full.slice(0, maxBytes), truncated: true }
    }
    return { text: full, truncated: false }
  }

  const reader = body.getReader()
  const decoder = new TextDecoder("utf-8", { fatal: false })
  let bytesRead = 0
  let truncated = false
  let text = ""

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value) continue

      const remaining = maxBytes - bytesRead
      if (value.byteLength > remaining) {
        text += decoder.decode(value.subarray(0, remaining), { stream: false })
        bytesRead += remaining
        truncated = true
        await reader.cancel().catch(() => {})
        break
      }

      text += decoder.decode(value, { stream: true })
      bytesRead += value.byteLength
    }
    if (!truncated) {
      text += decoder.decode()
    }
  } finally {
    reader.releaseLock()
  }

  return { text, truncated }
}

type SafeFetchOutcome =
  | { kind: "ok"; response: Response; finalUrl: string }
  | { kind: "ssrf_blocked"; error: string }
  | { kind: "network_error"; error: string }

async function safeItchFetch(
  initialUrl: string,
  allowDataJson: boolean,
  fetchFn: typeof fetch,
  timeoutMs: number,
): Promise<SafeFetchOutcome> {
  let currentUrl = initialUrl

  for (let hop = 0; hop <= MAX_SAFE_REDIRECTS; hop++) {
    let response: Response
    try {
      response = await fetchFn(currentUrl, {
        method: "GET",
        headers: FETCH_HEADERS,
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : "Network error"
      return { kind: "network_error", error: message }
    }

    if (!isRedirectStatus(response.status)) {
      return { kind: "ok", response, finalUrl: currentUrl }
    }

    if (hop >= MAX_SAFE_REDIRECTS) {
      return {
        kind: "ssrf_blocked",
        error: "Too many redirects while fetching itch.io game metadata.",
      }
    }

    const location = response.headers?.get?.("location")
    const safeNext = resolveSafeItchRedirectTarget(location, currentUrl, allowDataJson)
    if (!safeNext) {
      return {
        kind: "ssrf_blocked",
        error: "Blocked redirect to a non-itch.io or unsafe target.",
      }
    }
    currentUrl = safeNext
  }

  return {
    kind: "ssrf_blocked",
    error: "Redirect limit exceeded.",
  }
}

/**
 * Fetches public metadata for a validated itch.io game URL with strict SSRF
 * protections, response size limits, and graceful HTTP 429 / outage fallback.
 */
export async function fetchItchGameMetadata(
  rawUrl: string,
  options?: {
    fetchFn?: typeof fetch
    timeoutMs?: number
  },
): Promise<FetchItchGameMetadataResult> {
  const parsed = parseItchGameUrl(rawUrl)
  if (!parsed.ok) {
    return { ok: false, code: "INVALID_URL", error: parsed.error }
  }

  const fetchFn = options?.fetchFn ?? fetch
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const fallbackTitle = slugToFallbackTitle(parsed.slug)

  // 1) Try lightweight public JSON endpoint first: https://<creator>.itch.io/<slug>/data.json
  const jsonAttempt = await safeItchFetch(parsed.dataJsonUrl, true, fetchFn, timeoutMs)
  if (jsonAttempt.kind === "ssrf_blocked") {
    return { ok: false, code: "SSRF_BLOCKED", error: jsonAttempt.error }
  }

  if (jsonAttempt.kind === "ok") {
    const { response } = jsonAttempt
    if (response.status === 429) {
      return {
        ok: true,
        status: "rate_limited",
        canonicalUrl: parsed.canonical,
        creator: parsed.creator,
        slug: parsed.slug,
        metadata: {
          title: fallbackTitle,
          summary: null,
          thumbnailUrl: null,
          itchGameId: null,
        },
        warning:
          "itch.io temporarily rate-limited metadata lookup (HTTP 429). You can save this game with manual details.",
      }
    }

    if (response.ok) {
      const { text } = await readResponseTextWithLimit(response, MAX_JSON_BYTES)
      if (text) {
        try {
          const parsedJson = JSON.parse(text) as unknown
          const meta = parseItchDataJson(parsedJson, parsed.creator)
          if (meta?.title) {
            return {
              ok: true,
              status: "ok",
              canonicalUrl: parsed.canonical,
              creator: parsed.creator,
              slug: parsed.slug,
              metadata: {
                title: meta.title,
                summary: meta.summary ?? null,
                thumbnailUrl: meta.thumbnailUrl ?? null,
                itchGameId: meta.itchGameId ?? null,
              },
            }
          }
        } catch {
          // Non-JSON payload: fall through to HTML OpenGraph fetch.
        }
      }
    }
  }

  // 2) Fallback: fetch canonical HTML page for OpenGraph metadata.
  const htmlAttempt = await safeItchFetch(parsed.canonical, false, fetchFn, timeoutMs)
  if (htmlAttempt.kind === "ssrf_blocked") {
    return { ok: false, code: "SSRF_BLOCKED", error: htmlAttempt.error }
  }

  if (htmlAttempt.kind === "network_error") {
    return {
      ok: true,
      status: "unavailable",
      canonicalUrl: parsed.canonical,
      creator: parsed.creator,
      slug: parsed.slug,
      metadata: {
        title: fallbackTitle,
        summary: null,
        thumbnailUrl: null,
        itchGameId: null,
      },
      warning:
        "Could not reach itch.io to fetch metadata right now. You can still save the game with manual details.",
    }
  }

  const { response: htmlRes } = htmlAttempt
  if (htmlRes.status === 404) {
    return {
      ok: false,
      code: "NOT_FOUND",
      error: "This itch.io game page could not be found (HTTP 404).",
    }
  }

  if (htmlRes.status === 429) {
    return {
      ok: true,
      status: "rate_limited",
      canonicalUrl: parsed.canonical,
      creator: parsed.creator,
      slug: parsed.slug,
      metadata: {
        title: fallbackTitle,
        summary: null,
        thumbnailUrl: null,
        itchGameId: null,
      },
      warning:
        "itch.io temporarily rate-limited metadata lookup (HTTP 429). You can save this game with manual details.",
    }
  }

  if (!htmlRes.ok) {
    return {
      ok: true,
      status: "unavailable",
      canonicalUrl: parsed.canonical,
      creator: parsed.creator,
      slug: parsed.slug,
      metadata: {
        title: fallbackTitle,
        summary: null,
        thumbnailUrl: null,
        itchGameId: null,
      },
      warning: "itch.io returned HTTP " + htmlRes.status + ". You can still save this game with manual details.",
    }
  }

  const { text: html } = await readResponseTextWithLimit(htmlRes, MAX_HTML_BYTES)
  const extracted = html
    ? extractItchGameMetadataFromHtml(html, parsed.creator)
    : {}

  return {
    ok: true,
    status: "ok",
    canonicalUrl: parsed.canonical,
    creator: parsed.creator,
    slug: parsed.slug,
    metadata: {
      title: extracted.title || fallbackTitle,
      summary: extracted.summary ?? null,
      thumbnailUrl: extracted.thumbnailUrl ?? null,
      itchGameId: extracted.itchGameId ?? null,
    },
  }
}
