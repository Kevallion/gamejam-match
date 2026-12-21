import "server-only"

import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"
import { fetchPublicProfileDisplays } from "@/lib/public-profile-displays"
import { TEAMS_READABLE_COLUMNS } from "@/lib/team-discord"
import {
  getAvailablePlayers,
  type AvailablePlayerListItem,
  type GamejamSupabaseClient,
} from "@/lib/queries"
import { resolveJamSlug, type UpcomingJamDbRow } from "@/lib/upcoming-jams-api"
import {
  filterSquadRowsForJam,
  findMatchingJamRow,
  formatSquadToTeamCardData,
  toJamDetailSummary,
  type JamDetailData,
  type JamDetailSummary,
  type RawSquadRow,
} from "@/lib/jams/jam-detail-helpers"

export type { JamDetailData, JamDetailSummary }

export type GetJamDetailOptions = {
  now?: Date
  /** Maximum number of available jammers to load from the canonical Explore › Jammers source (default 192). */
  maxJammers?: number
}

const JAMMERS_PAGE_SIZE = 48
const DEFAULT_MAX_JAMMERS = 192

async function loadAvailableJammersServer(maxJammers: number): Promise<AvailablePlayerListItem[]> {
  const cap = Math.max(0, Math.min(240, Math.floor(maxJammers)))
  if (cap === 0) return []

  const supabase = (await createClient()) as unknown as GamejamSupabaseClient
  const all: AvailablePlayerListItem[] = []
  let offset = 0

  while (all.length < cap) {
    const step = Math.min(JAMMERS_PAGE_SIZE, cap - all.length)
    const res = await getAvailablePlayers({ offset, limit: step }, supabase)
    if (res.error) break
    all.push(...res.players)
    if (!res.hasMore || res.players.length === 0) break
    offset = res.nextOffset
  }

  return all
}

/**
 * Load the complete read-only dataset for the internal jam detail page `/jams/[slug]`:
 *   - `jam`: validated jam summary from `public.upcoming_jams` (returns `null` if not found -> call `notFound()`).
 *   - `squads`: active recruiting squads (`teams` with `expires_at > now()`) matching this jam
 *     with the exact same rule as `GET /api/jams/upcoming`, shaped as `TeamCardData` for Squad v4 cards.
 *   - `jammers` & `jammersCount`: available jammers from the canonical Explore › Jammers source (`getAvailablePlayers`).
 */
export async function getJamDetail(
  slugOrId: string,
  options: GetJamDetailOptions = {},
): Promise<JamDetailData | null> {
  const needle = typeof slugOrId === "string" ? slugOrId.trim() : ""
  if (!needle) return null

  const now = options.now ?? new Date()
  const nowIso = now.toISOString()
  const maxJammers = options.maxJammers ?? DEFAULT_MAX_JAMMERS

  const admin = createAdminClient()

  // 1. Lookup jam in public.upcoming_jams (small table: ~15-100 rows)
  const { data: jamRows, error: jamsError } = await admin
    .from("upcoming_jams")
    .select("itch_id, title, url, image_url, host, start_at, end_at, joined_count")

  if (jamsError || !jamRows || jamRows.length === 0) {
    return null
  }

  const matchedRow = findMatchingJamRow(jamRows as UpcomingJamDbRow[], needle)
  if (!matchedRow) return null

  const jamKey = {
    id: String(matchedRow.itch_id),
    slug: resolveJamSlug(matchedRow),
    title: matchedRow.title,
  }

  // 2. Fetch active recruiting squads and canonical available jammers in parallel
  const [squadsRes, jammers] = await Promise.all([
    admin
      .from("teams")
      .select(`${TEAMS_READABLE_COLUMNS}, team_members(id, role), external_jams(itch_id, title, url)`)
      .gt("expires_at", nowIso)
      .order("created_at", { ascending: false }),
    loadAvailableJammersServer(maxJammers),
  ])

  const allActiveSquadRows = squadsRes.error
    ? []
    : ((squadsRes.data ?? []) as unknown as RawSquadRow[])

  const matchedSquadRows = filterSquadRowsForJam(jamKey, allActiveSquadRows)

  // 3. Attach public owner display fields (username + avatar_url only, zero private PII)
  const ownerIds = matchedSquadRows
    .map((row) => row.user_id)
    .filter((id): id is string => Boolean(id))

  const ownerProfiles =
    ownerIds.length > 0 ? await fetchPublicProfileDisplays(admin, ownerIds) : {}

  const squads = matchedSquadRows.map((row) =>
    formatSquadToTeamCardData(row, row.user_id ? ownerProfiles[row.user_id] : undefined),
  )

  const jam = toJamDetailSummary(matchedRow, squads.length, now)
  if (!jam) return null

  return {
    jam,
    squads,
    jammers,
    jammersCount: jammers.length,
  }
}
