import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"
import {
  buildUpcomingJamsApiResponse,
  parseUpcomingJamsLimit,
  type ActiveRecruitingSquad,
  type UpcomingJamDbRow,
} from "@/lib/upcoming-jams-api"

export const dynamic = "force-dynamic"

const CACHE_CONTROL = "public, s-maxage=300, stale-while-revalidate=86400"

type TeamSquadRow = {
  id: string
  game_name: string | null
  external_jams:
    | { itch_id: number | null; title: string | null; url: string | null }
    | Array<{ itch_id: number | null; title: string | null; url: string | null }>
    | null
}

function firstExternalJam(
  raw: TeamSquadRow["external_jams"],
): { itch_id: number | null; title: string | null; url: string | null } | null {
  if (!raw) return null
  return Array.isArray(raw) ? (raw[0] ?? null) : raw
}

/**
 * Public active & upcoming jams from `public.upcoming_jams` (`end_at > now()`).
 * Discovery lists keep jams with `joined_count >= 10`, or any jam that already has a recruiting squad.
 * Sorted with `is_live` ("Live now") first, then `starts_at` ascending.
 * Enriched with `recruiting_squads_count` from active `public.teams` (`expires_at > now()`).
 */
export async function GET(request: Request) {
  const headers = { "Cache-Control": CACHE_CONTROL }
  const now = new Date()
  const nowIso = now.toISOString()

  let limit = 50
  // Callers that omit `limit` keep the default cap. Explore requests `limit=all`.
  try {
    const url = new URL(request.url)
    limit = parseUpcomingJamsLimit(url.searchParams.get("limit"))
  } catch {
    // Keep default limit if request.url cannot be parsed
  }

  try {
    const admin = createAdminClient()

    const [jamsRes, squadsRes] = await Promise.all([
      admin
        .from("upcoming_jams")
        .select("itch_id, title, url, image_url, host, start_at, end_at, joined_count")
        .gt("end_at", nowIso),
      admin
        .from("teams")
        .select("id, game_name, external_jams(itch_id, title, url)")
        .gt("expires_at", nowIso),
    ])

    if (jamsRes.error) {
      return NextResponse.json({ error: jamsRes.error.message }, { status: 500, headers })
    }

    const activeSquads: ActiveRecruitingSquad[] = squadsRes.error
      ? []
      : ((squadsRes.data ?? []) as unknown as TeamSquadRow[]).map((row) => {
          const ext = firstExternalJam(row.external_jams)
          return {
            id: row.id,
            game_name: row.game_name ?? null,
            external_jam_itch_id: ext?.itch_id ?? null,
            external_jam_title: ext?.title ?? null,
            external_jam_url: ext?.url ?? null,
          }
        })

    const payload = buildUpcomingJamsApiResponse(
      (jamsRes.data ?? []) as UpcomingJamDbRow[],
      activeSquads,
      now,
      limit,
    )

    return NextResponse.json(payload, { headers })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to read upcoming jams" },
      { status: 500, headers },
    )
  }
}
