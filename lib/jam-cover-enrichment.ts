/**
 * Cover enrichment for public.upcoming_jams.
 *
 * The itch.io/jams listing only exposes covers for the ~12 cards in its
 * "Featured" strip. Every other jam page usually exposes its own cover as
 * <meta property="og:image">. This module fills missing covers with a small,
 * bounded, respectful batch of jam page fetches per cron run.
 */

export const ITCH_COVER_HOSTS = ["img.itch.zone", "cdn.itch.io"] as const
export const COVER_ENRICH_BATCH_SIZE = 25
export const COVER_ENRICH_CONCURRENCY = 3
export const COVER_FETCH_TIMEOUT_MS = 6000
export const COVER_ENRICH_BUDGET_MS = 30000
export const COVER_MAX_HTML_CHARS = 2_000_000

const ITCH_PAGE_HOSTS = new Set(["itch.io", "www.itch.io"])

/** Strict https + itch CDN host allowlist. Rejects credentials, IP literals, other hosts. */
export function normalizeItchCoverUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null
  const value = decodeHtmlAttribute(raw.trim())
  if (!value || /[\r\n]/.test(value)) return null
  let url: URL
  try {
    url = new URL(value.startsWith("//") ? `https:${value}` : value)
  } catch {
    return null
  }
  if (url.protocol !== "https:") return null
  if (url.username || url.password) return null
  const host = url.hostname.toLowerCase()
  if (!(ITCH_COVER_HOSTS as readonly string[]).includes(host)) return null
  if (url.port && url.port !== "443") return null
  return url.toString()
}

/** Only https itch.io jam pages may be fetched (no SSRF to other hosts). */
export function isSafeItchJamPageUrl(raw: unknown): raw is string {
  if (typeof raw !== "string") return false
  try {
    const url = new URL(raw)
    return (
      url.protocol === "https:" &&
      ITCH_PAGE_HOSTS.has(url.hostname.toLowerCase()) &&
      !url.username &&
      !url.password &&
      /^\/jam\/[^/]+/.test(url.pathname)
    )
  } catch {
    return false
  }
}

function decodeHtmlAttribute(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&apos;/g, "'")
}

function metaContent(tag: string): string | null {
  return tag.match(/\bcontent\s*=\s*"([^"]*)"/i)?.[1] ?? tag.match(/\bcontent\s*=\s*'([^']*)'/i)?.[1] ?? null
}

/**
 * Extract the jam's own cover from a jam page: og:image, then twitter:image,
 * then the jam header background. Submission thumbnails are never used.
 */
export function extractJamCoverFromHtml(html: string): string | null {
  if (typeof html !== "string" || !html) return null
  const metas = html.match(/<meta\b[^>]*>/gi) ?? []
  for (const key of ["og:image", "og:image:url", "twitter:image"]) {
    for (const tag of metas) {
      const prop = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase()
      if (prop !== key) continue
      const safe = normalizeItchCoverUrl(metaContent(tag))
      if (safe) return safe
    }
  }
  const header = html.match(/id=["']jam_header_widget["'][\s\S]{0,2000}?background(?:-image)?\s*:\s*url\(\s*['"]?([^'")]+)['"]?\s*\)/i)?.[1]
  return normalizeItchCoverUrl(header ?? null)
}

export type CoverCandidate = {
  itchId: number
  url: string
  imageUrl: string | null
  joinedCount: number
  startAt: string
  endAt: string
}

/**
 * Pick up to `limit` active jams without a cover, most joined first, then
 * soonest start. Only safe itch.io jam page URLs are eligible.
 */
export function selectCoverEnrichmentBatch<T extends CoverCandidate>(
  jams: readonly T[],
  now: Date = new Date(),
  limit = COVER_ENRICH_BATCH_SIZE,
): T[] {
  const nowMs = now.getTime()
  return jams
    .filter((jam) => !jam.imageUrl && isSafeItchJamPageUrl(jam.url))
    .filter((jam) => {
      const end = Date.parse(jam.endAt)
      return Number.isFinite(end) && end > nowMs
    })
    .sort((a, b) => b.joinedCount - a.joinedCount || a.startAt.localeCompare(b.startAt))
    .slice(0, Math.max(0, limit))
}

/**
 * Keep covers already stored in the DB when the listing gives none, so a jam
 * leaving the featured strip (or a failed page fetch) never resets a valid
 * cover to null. A new valid listing cover still wins.
 */
export function preserveExistingCovers<T extends { itchId: number; imageUrl: string | null }>(
  jams: readonly T[],
  existing: ReadonlyMap<number, string | null>,
): T[] {
  return jams.map((jam) => {
    const fresh = normalizeItchCoverUrl(jam.imageUrl)
    if (fresh) return { ...jam, imageUrl: fresh }
    const kept = normalizeItchCoverUrl(existing.get(jam.itchId) ?? null)
    return { ...jam, imageUrl: kept }
  })
}

export type CoverFetchResult = { ok: true; html: string } | { ok: false; status?: number }

export type CoverEnrichmentStats = {
  attempted: number
  found: number
  missing: number
  failed: number
  stoppedEarly: boolean
}

async function fetchJamPageHtml(url: string, fetchImpl: typeof fetch, userAgent: string): Promise<CoverFetchResult> {
  if (!isSafeItchJamPageUrl(url)) return { ok: false }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), COVER_FETCH_TIMEOUT_MS)
  try {
    const res = await fetchImpl(url, {
      headers: { "User-Agent": userAgent, Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8" },
      cache: "no-store",
      redirect: "follow",
      signal: controller.signal,
    })
    if (!res.ok) return { ok: false, status: res.status }
    if (res.url && !isSafeItchJamPageUrl(res.url)) return { ok: false, status: res.status }
    const html = (await res.text()).slice(0, COVER_MAX_HTML_CHARS)
    return { ok: true, html }
  } catch {
    return { ok: false }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Fetch jam pages for the selected batch with small concurrency and a time
 * budget. Returns a map itchId -> cover URL for pages that expose one.
 * Stops starting new requests on HTTP 429 or when the budget is exhausted.
 */
export async function enrichJamCovers<T extends CoverCandidate>(
  batch: readonly T[],
  options: {
    fetchImpl?: typeof fetch
    userAgent?: string
    concurrency?: number
    budgetMs?: number
    now?: () => number
  } = {},
): Promise<{ covers: Map<number, string>; stats: CoverEnrichmentStats }> {
  const fetchImpl = options.fetchImpl ?? fetch
  const userAgent = options.userAgent ?? "GameJamCrew/1.0 (+https://gamejamcrew.com)"
  const concurrency = Math.max(1, Math.min(options.concurrency ?? COVER_ENRICH_CONCURRENCY, 4))
  const budgetMs = options.budgetMs ?? COVER_ENRICH_BUDGET_MS
  const clock = options.now ?? (() => Date.now())
  const started = clock()

  const covers = new Map<number, string>()
  const stats: CoverEnrichmentStats = { attempted: 0, found: 0, missing: 0, failed: 0, stoppedEarly: false }
  let index = 0
  let stop = false

  async function worker() {
    while (!stop && index < batch.length) {
      if (clock() - started > budgetMs) {
        stop = true
        stats.stoppedEarly = true
        return
      }
      const jam = batch[index++]
      stats.attempted++
      const res = await fetchJamPageHtml(jam.url, fetchImpl, userAgent)
      if (!res.ok) {
        stats.failed++
        if (res.status === 429) {
          stop = true
          stats.stoppedEarly = true
        }
        continue
      }
      const cover = extractJamCoverFromHtml(res.html)
      if (cover) {
        covers.set(jam.itchId, cover)
        stats.found++
      } else {
        stats.missing++
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, batch.length) }, worker))
  return { covers, stats }
}

export function applyEnrichedCovers<T extends { itchId: number; imageUrl: string | null }>(
  jams: readonly T[],
  covers: ReadonlyMap<number, string>,
): T[] {
  return jams.map((jam) => {
    if (jam.imageUrl) return jam
    const cover = normalizeItchCoverUrl(covers.get(jam.itchId) ?? null)
    return cover ? { ...jam, imageUrl: cover } : jam
  })
}
