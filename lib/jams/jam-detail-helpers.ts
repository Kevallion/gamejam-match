import type { TeamCardData } from "@/components/team-card"
import type { AvailablePlayerListItem } from "@/lib/queries"
import { EXPERIENCE_STYLES, JAM_STYLE_STYLES, ROLE_STYLES } from "../constants"
import {
  normalizeJamId,
  resolveJamSlug,
  squadMatchesJam,
  validateHttpUrl,
  type ActiveRecruitingSquad,
  type UpcomingJamDbRow,
} from "../upcoming-jams-api"

export type JamDetailSummary = {
  id: string
  slug: string
  title: string
  url: string
  starts_at: string
  ends_at: string
  is_live: boolean
  is_ended: boolean
  host: string | null
  imageUrl: string | null
  joinedCount: number
  recruiting_squads_count: number
}

export type JamDetailData = {
  jam: JamDetailSummary
  squads: TeamCardData[]
  jammers: AvailablePlayerListItem[]
  jammersCount: number
}

export type RawSquadRow = {
  id: string
  user_id: string
  team_name: string | null
  game_name: string | null
  engine: string | null
  language: string | null
  description: string | null
  team_vibe: string | null
  looking_for: unknown
  jam_start_date?: string | null
  jam_end_date?: string | null
  cover_mode?: "engine" | "genre" | null
  game_genre?: string | null
  created_at?: string | null
  jam_id?: string | null
  external_jams?:
    | { itch_id: number | null; title: string | null; url: string | null }
    | Array<{ itch_id: number | null; title: string | null; url: string | null }>
    | null
  team_members?: Array<{ id: string; role?: string | null }> | null
}

type RawRoleEntry = { role?: string | null; level?: string | null }

function safeDecodeSlugParam(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ""
  try {
    return decodeURIComponent(trimmed).trim()
  } catch {
    return trimmed
  }
}

/**
 * Look up a jam in `upcoming_jams` rows by:
 *   1. canonical lowercase `slug` (from `/jam/<slug>` or deterministic fallback `jam-<itch_id>`),
 *   2. exact `itch_id` (numeric/string),
 *   3. optional UUID `id` column if present.
 * Returns `null` when not found (so the caller can trigger `notFound()` or HTTP 404).
 */
export function findMatchingJamRow(
  rows: ReadonlyArray<UpcomingJamDbRow>,
  slugOrId: string,
): UpcomingJamDbRow | null {
  const needle = safeDecodeSlugParam(slugOrId).toLowerCase()
  if (!needle) return null

  for (const row of rows) {
    if (resolveJamSlug(row) === needle) return row
  }

  for (const row of rows) {
    const itchId = normalizeJamId(row.itch_id)?.toLowerCase()
    if (itchId && itchId === needle) return row
  }

  for (const row of rows) {
    const uuid = typeof row.id === "string" ? row.id.trim().toLowerCase() : ""
    if (uuid && uuid === needle) return row
  }

  return null
}

/**
 * Build the validated `JamDetailSummary` from a matched `upcoming_jams` row.
 * Returns `null` if the row lacks valid id/title/dates or has a non-http(s) URL.
 */
export function toJamDetailSummary(
  row: UpcomingJamDbRow,
  recruitingSquadsCount: number,
  now: Date = new Date(),
): JamDetailSummary | null {
  const id = normalizeJamId(row.itch_id)
  const title = typeof row.title === "string" ? row.title.trim() : ""
  const url = validateHttpUrl(row.url)
  const startMs = typeof row.start_at === "string" ? Date.parse(row.start_at) : NaN
  const endMs = typeof row.end_at === "string" ? Date.parse(row.end_at) : NaN

  if (!id || !title || !url || !Number.isFinite(startMs) || !Number.isFinite(endMs)) {
    return null
  }

  const nowMs = now.getTime()
  const startsAtIso = new Date(startMs).toISOString()
  const endsAtIso = new Date(endMs).toISOString()
  const isEnded = endMs <= nowMs
  const isLive = startMs <= nowMs && nowMs < endMs
  const host = typeof row.host === "string" && row.host.trim() ? row.host.trim() : null
  const imageUrl = validateHttpUrl(row.image_url)
  const joinedCount =
    typeof row.joined_count === "number" && Number.isFinite(row.joined_count)
      ? Math.max(0, Math.floor(row.joined_count))
      : 0

  return {
    id,
    slug: resolveJamSlug({ itch_id: id, url }),
    title,
    url,
    starts_at: startsAtIso,
    ends_at: endsAtIso,
    is_live: isLive,
    is_ended: isEnded,
    host,
    imageUrl,
    joinedCount,
    recruiting_squads_count: Math.max(0, Math.floor(recruitingSquadsCount)),
  }
}

export function extractExternalJamMeta(
  raw: RawSquadRow["external_jams"],
): { itch_id: number | null; title: string | null; url: string | null } | null {
  if (!raw) return null
  return Array.isArray(raw) ? (raw[0] ?? null) : raw
}

/**
 * Filter active squad rows for a given jam using the exact same single-source-of-truth
 * matching predicate as `GET /api/jams/upcoming` (`squadMatchesJam`), deduplicated by squad id.
 */
export function filterSquadRowsForJam(
  jam: { id: string; slug: string; title: string },
  squadRows: ReadonlyArray<RawSquadRow>,
): RawSquadRow[] {
  const seen = new Set<string>()
  const matched: RawSquadRow[] = []

  for (const row of squadRows) {
    const squadId = row.id?.trim()
    if (!squadId || seen.has(squadId)) continue
    const ext = extractExternalJamMeta(row.external_jams)
    const candidate: ActiveRecruitingSquad = {
      id: squadId,
      game_name: row.game_name ?? null,
      external_jam_itch_id: ext?.itch_id ?? null,
      external_jam_title: ext?.title ?? null,
      external_jam_url: ext?.url ?? null,
    }
    if (squadMatchesJam(jam, candidate)) {
      seen.add(squadId)
      matched.push(row)
    }
  }

  return matched
}

/**
 * Shape a `teams` row into the exact `TeamCardData` contract expected by
 * Squad v4 cards (`components/team-card.tsx`), mirroring `components/team-grid.tsx`.
 */
export function formatSquadToTeamCardData(
  row: RawSquadRow,
  owner?: { username?: string | null; avatar_url?: string | null },
): TeamCardData {
  const parsedRoles: RawRoleEntry[] = Array.isArray(row.looking_for)
    ? (row.looking_for as RawRoleEntry[])
    : []
  const roleBadges = parsedRoles.map((r) => {
    const roleKey = (r.role ?? "").trim().toLowerCase()
    const known = ROLE_STYLES[roleKey]
    if (known) return { ...known, key: roleKey }
    return {
      ...ROLE_STYLES.other,
      label: r.role || ROLE_STYLES.other.label,
      key: roleKey || "other",
    }
  })

  const mainLevel = (parsedRoles.length > 0 ? parsedRoles[0].level : "beginner") ?? "beginner"
  const levelKey = EXPERIENCE_STYLES[mainLevel] ? mainLevel : "beginner"
  const levelBadge = { ...EXPERIENCE_STYLES[levelKey], key: levelKey }

  const membersList = row.team_members ?? []
  const filledRoleKeys = membersList
    .map((m) => m.role ?? null)
    .filter((r): r is string => Boolean(r))

  const vibeStyle = row.team_vibe ? JAM_STYLE_STYLES[row.team_vibe] : undefined
  const teamVibe = vibeStyle && row.team_vibe ? { ...vibeStyle, key: row.team_vibe } : undefined

  const ownerUsername = owner?.username?.trim() || ""
  const ext = extractExternalJamMeta(row.external_jams)
  const safeExtUrl = validateHttpUrl(ext?.url)

  return {
    id: row.id,
    user_id: row.user_id,
    ownerProfileExists: ownerUsername.length > 0,
    ownerUsername: ownerUsername || "Squad owner",
    ownerAvatarUrl: owner?.avatar_url ?? null,
    name: row.team_name || "Unknown squad",
    jam: row.game_name || "",
    engine: row.engine || "",
    language: row.language || "",
    description: row.description || "",
    members: 1 + membersList.length,
    maxMembers: 1 + parsedRoles.length,
    roles: roleBadges,
    level: levelBadge,
    teamVibe,
    filledRoleKeys,
    jamStartDate: row.jam_start_date ?? null,
    jamEndDate: row.jam_end_date ?? null,
    createdAt: row.created_at ?? null,
    itchJam: ext ? { title: ext.title ?? null, url: safeExtUrl } : null,
    cover_mode: row.cover_mode === "genre" ? "genre" : "engine",
    game_genre: row.game_genre ?? null,
  }
}
