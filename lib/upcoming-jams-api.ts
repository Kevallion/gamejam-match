/**
 * Server-side contract & helpers for GET /api/jams/upcoming (JAM-A-BACK / JAM-B-BACK).
 *
 * Preserves all legacy UpcomingJam fields for the landing carousel
 * (`id`, `title`, `url`, `imageUrl`, `host`, `startAt`, `endAt`, `joinedCount`)
 * while exposing the clean v4 fields (`slug`, `starts_at`, `ends_at`, `is_live`,
 * `recruiting_squads_count`) with a guaranteed deterministic non-empty `slug`.
 */

export type UpcomingJamDbRow = {
  id?: string | null
  itch_id: number | string
  title: string
  url: string
  image_url: string | null
  host: string | null
  start_at: string
  end_at: string
  joined_count: number | null
}

export type ActiveRecruitingSquad = {
  id: string
  game_name: string | null
  external_jam_itch_id?: number | string | null
  external_jam_title?: string | null
  external_jam_url?: string | null
}

export type UpcomingJamApiItem = {
  // Canonical v4 / JAM-A-BACK / JAM-B-BACK fields
  id: string
  slug: string
  title: string
  url: string
  starts_at: string
  ends_at: string
  is_live: boolean
  recruiting_squads_count: number
  // Backward-compatible fields for landing carousel (UpcomingJam)
  imageUrl: string | null
  host: string | null
  startAt: string
  endAt: string
  joinedCount: number
}

export const UPCOMING_JAMS_DEFAULT_LIMIT = 50
/** Matches PostgREST's default max-rows ceiling so Explore can load every active jam. */
export const UPCOMING_JAMS_MAX_LIMIT = 1000
/** Discovery lists hide quiet jams unless a squad is already recruiting. */
export const UPCOMING_JAMS_MIN_JOINED_COUNT = 10

/** Allow only http: and https: URLs. Rejects javascript:, data:, relative paths, or invalid URLs. */
export function validateHttpUrl(value: unknown): string | null {
  if (typeof value !== "string") return null
  const trimmed = value.trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null
    return parsed.toString()
  } catch {
    return null
  }
}

/** Extract the canonical lowercase slug from an itch.io jam URL (`/jam/<slug>`). */
export function extractItchJamSlug(url: string | null | undefined): string | null {
  if (!url) return null
  const valid = validateHttpUrl(url)
  if (!valid) return null
  try {
    const parsed = new URL(valid)
    const match = /^\/jam\/([a-z0-9][a-z0-9_-]*)\/?$/i.exec(parsed.pathname)
    return match ? match[1].toLowerCase() : null
  } catch {
    return null
  }
}

export function normalizeJamId(raw: number | string | null | undefined): string | null {
  if (typeof raw === "number") {
    return Number.isInteger(raw) && raw > 0 ? String(raw) : null
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim()
    return trimmed ? trimmed : null
  }
  return null
}

/**
 * Deterministic, always-non-empty URL slug for a jam row.
 * Uses lowercase `/jam/<slug>` extracted from `url`, falling back to `jam-<itch_id>`.
 */
export function resolveJamSlug(row: {
  itch_id: number | string
  url?: string | null
}): string {
  const extracted = extractItchJamSlug(row.url)
  if (extracted) return extracted
  const id = normalizeJamId(row.itch_id) ?? "unknown"
  return `jam-${id.toLowerCase()}`
}

/** Case-insensitive, whitespace-collapsed key for matching jam titles and squad `game_name`. */
export function normalizeJamMatchKey(value: string | null | undefined): string {
  if (typeof value !== "string") return ""
  return value.trim().replace(/\s+/g, " ").toLowerCase()
}

export function parseUpcomingJamsLimit(
  raw: string | null,
  defaultLimit = UPCOMING_JAMS_DEFAULT_LIMIT,
): number {
  if (!raw) return defaultLimit
  const trimmed = raw.trim()
  if (!trimmed) return defaultLimit
  if (trimmed.toLowerCase() === "all") return UPCOMING_JAMS_MAX_LIMIT
  const parsed = Number.parseInt(trimmed, 10)
  if (!Number.isFinite(parsed) || parsed < 1) return defaultLimit
  return Math.min(UPCOMING_JAMS_MAX_LIMIT, parsed)
}

/**
 * Canonical single-source-of-truth predicate for matching an active squad
 * (`teams` with `expires_at > now()`) to an `upcoming_jams` entry:
 *   1. linked `external_jams.itch_id === jam.id`, OR
 *   2. linked `external_jams.url` slug === `jam.slug`, OR
 *   3. normalized `teams.game_name` or `external_jams.title` === normalized `jam.title`.
 */
export function squadMatchesJam(
  jam: { id: string; slug: string; title: string },
  squad: ActiveRecruitingSquad,
): boolean {
  const itchKey = normalizeJamId(squad.external_jam_itch_id)
  if (itchKey && itchKey === jam.id) return true

  const slugKey = extractItchJamSlug(squad.external_jam_url)
  if (slugKey && jam.slug && slugKey === jam.slug) return true

  const jamTitleKey = normalizeJamMatchKey(jam.title)
  if (!jamTitleKey) return false

  for (const candidate of [squad.game_name, squad.external_jam_title]) {
    if (normalizeJamMatchKey(candidate) === jamTitleKey) return true
  }
  return false
}

/**
 * Count active recruiting squads (`teams` with `expires_at > now()`) per jam.
 * Uses the exact same matching rule as `squadMatchesJam`, counting each squad at most once per jam.
 */
export function countRecruitingSquadsByJam(
  jams: ReadonlyArray<{ id: string; slug: string; title: string }>,
  activeSquads: ReadonlyArray<ActiveRecruitingSquad>,
): Map<string, number> {
  const counts = new Map<string, number>()
  const byItchId = new Map<string, Set<string>>()
  const bySlug = new Map<string, Set<string>>()
  const byTitleKey = new Map<string, Set<string>>()

  for (const jam of jams) {
    counts.set(jam.id, 0)
  }

  for (const squad of activeSquads) {
    const squadId = squad.id?.trim()
    if (!squadId) continue

    const itchKey = normalizeJamId(squad.external_jam_itch_id)
    if (itchKey) {
      let set = byItchId.get(itchKey)
      if (!set) {
        set = new Set<string>()
        byItchId.set(itchKey, set)
      }
      set.add(squadId)
    }

    const slugKey = extractItchJamSlug(squad.external_jam_url)
    if (slugKey) {
      let set = bySlug.get(slugKey)
      if (!set) {
        set = new Set<string>()
        bySlug.set(slugKey, set)
      }
      set.add(squadId)
    }

    for (const candidate of [squad.game_name, squad.external_jam_title]) {
      const titleKey = normalizeJamMatchKey(candidate)
      if (!titleKey) continue
      let set = byTitleKey.get(titleKey)
      if (!set) {
        set = new Set<string>()
        byTitleKey.set(titleKey, set)
      }
      set.add(squadId)
    }
  }

  for (const jam of jams) {
    const matched = new Set<string>()
    const itchMatches = byItchId.get(jam.id)
    if (itchMatches) for (const id of itchMatches) matched.add(id)

    if (jam.slug) {
      const slugMatches = bySlug.get(jam.slug)
      if (slugMatches) for (const id of slugMatches) matched.add(id)
    }

    const titleKey = normalizeJamMatchKey(jam.title)
    if (titleKey) {
      const titleMatches = byTitleKey.get(titleKey)
      if (titleMatches) for (const id of titleMatches) matched.add(id)
    }

    counts.set(jam.id, matched.size)
  }

  return counts
}

export function jamPassesDiscoveryParticipantFilter(
  joinedCount: number,
  recruitingSquadsCount: number,
): boolean {
  return joinedCount >= UPCOMING_JAMS_MIN_JOINED_COUNT || recruitingSquadsCount > 0
}

/**
 * Filter, enrich, and sort `upcoming_jams` rows for the public API:
 *   - Drops ended jams (`end_at <= now`) and any row with an invalid/non-http(s) URL.
 *   - Drops jams with `joined_count < 10` unless `recruiting_squads_count > 0`.
 *   - Sorts `is_live` (`starts_at <= now < ends_at`) FIRST, then `starts_at` ascending,
 *     with deterministic tie-breakers (`joinedCount` desc, `id` asc).
 */
export function buildUpcomingJamsApiResponse(
  rows: ReadonlyArray<UpcomingJamDbRow>,
  activeSquads: ReadonlyArray<ActiveRecruitingSquad> = [],
  now: Date = new Date(),
  limit = UPCOMING_JAMS_DEFAULT_LIMIT,
): UpcomingJamApiItem[] {
  const nowMs = now.getTime()
  const safeLimit = Math.max(0, Math.min(UPCOMING_JAMS_MAX_LIMIT, Math.floor(limit)))
  const seen = new Set<string>()

  type Prepared = {
    item: Omit<UpcomingJamApiItem, "recruiting_squads_count">
    startMs: number
  }

  const prepared: Prepared[] = []

  for (const row of rows) {
    const id = normalizeJamId(row.itch_id)
    const title = typeof row.title === "string" ? row.title.trim() : ""
    const url = validateHttpUrl(row.url)
    const startMs = typeof row.start_at === "string" ? Date.parse(row.start_at) : NaN
    const endMs = typeof row.end_at === "string" ? Date.parse(row.end_at) : NaN

    if (!id || !title || !url || !Number.isFinite(startMs) || !Number.isFinite(endMs)) {
      continue
    }
    if (endMs <= nowMs) continue
    if (seen.has(id)) continue
    seen.add(id)

    const startsAtIso = new Date(startMs).toISOString()
    const endsAtIso = new Date(endMs).toISOString()
    const isLive = startMs <= nowMs && nowMs < endMs
    const imageUrl = validateHttpUrl(row.image_url)
    const host = typeof row.host === "string" && row.host.trim() ? row.host.trim() : null
    const joinedCount =
      typeof row.joined_count === "number" && Number.isFinite(row.joined_count)
        ? Math.max(0, Math.floor(row.joined_count))
        : 0

    prepared.push({
      startMs,
      item: {
        id,
        slug: resolveJamSlug({ itch_id: id, url }),
        title,
        url,
        starts_at: startsAtIso,
        ends_at: endsAtIso,
        is_live: isLive,
        imageUrl,
        host,
        startAt: startsAtIso,
        endAt: endsAtIso,
        joinedCount,
      },
    })
  }

  const squadCounts = countRecruitingSquadsByJam(
    prepared.map((entry) => ({
      id: entry.item.id,
      slug: entry.item.slug,
      title: entry.item.title,
    })),
    activeSquads,
  )

  const eligible = prepared.filter((entry) =>
    jamPassesDiscoveryParticipantFilter(
      entry.item.joinedCount,
      squadCounts.get(entry.item.id) ?? 0,
    ),
  )

  eligible.sort((a, b) => {
    if (a.item.is_live !== b.item.is_live) return a.item.is_live ? -1 : 1
    if (a.startMs !== b.startMs) return a.startMs - b.startMs
    if (b.item.joinedCount !== a.item.joinedCount) return b.item.joinedCount - a.item.joinedCount
    return a.item.id.localeCompare(b.item.id)
  })

  return eligible.slice(0, safeLimit).map((entry) => ({
    ...entry.item,
    recruiting_squads_count: squadCounts.get(entry.item.id) ?? 0,
  }))
}

/** Internal detail page href for a jam card (`/jams/<slug>`). */
export function buildJamDetailHref(slug: string): string {
  const trimmed = slug.trim()
  if (!trimmed) return "/teams?tab=jams"
  return `/jams/${encodeURIComponent(trimmed)}`
}

/** Internal CTA target for "See squads" on a jam card. */
export function buildSeeSquadsHref(jamTitle: string): string {
  const trimmed = jamTitle.trim()
  if (!trimmed) return "/teams"
  return `/teams?q=${encodeURIComponent(trimmed)}`
}

/** Internal CTA target for "Create a squad" on a jam card. */
export function buildCreateSquadHref(jamTitle: string): string {
  const trimmed = jamTitle.trim()
  if (!trimmed) return "/create-team"
  return `/create-team?jam=${encodeURIComponent(trimmed)}`
}

/**
 * Server-side query normalization for `/teams`: if `?jam=...` is passed without
 * `?q=` or `?search=`, redirect to `/teams?q=<jam>` while preserving other params.
 */
export function resolveTeamsJamRedirect(
  searchParams: Record<string, string | string[] | undefined>,
): string | null {
  const first = (key: string): string => {
    const val = searchParams[key]
    if (Array.isArray(val)) return (val[0] ?? "").trim()
    return typeof val === "string" ? val.trim() : ""
  }

  const jam = first("jam")
  if (!jam) return null
  if (first("q") || first("search")) return null

  const next = new URLSearchParams()
  for (const [key, raw] of Object.entries(searchParams)) {
    if (key === "jam") continue
    if (Array.isArray(raw)) {
      for (const item of raw) {
        if (item) next.append(key, item)
      }
    } else if (typeof raw === "string" && raw) {
      next.set(key, raw)
    }
  }
  next.set("q", jam)
  return `/teams?${next.toString()}`
}
