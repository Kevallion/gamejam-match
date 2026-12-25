import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { isValidCronAuthHeader } from "@/lib/cron-auth"
import {
  fetchItchJamsListingHtml,
  filterJamsForImportHorizon,
  importHorizonIso,
  isJamProtectedForImport,
  parseItchJamsListing,
  persistUpcomingJams,
  type ImportProtectionRef,
  type UpcomingJamRow,
  type UpcomingJamsWriter,
  ITCH_JAMS_USER_AGENT,
} from "@/lib/upcoming-jams"
import {
  applyEnrichedCovers,
  enrichJamCovers,
  preserveExistingCovers,
  selectCoverEnrichmentBatch,
} from "@/lib/jam-cover-enrichment"

export const dynamic = "force-dynamic"
export const maxDuration = 60

type TeamSquadRow = {
  id: string
  game_name: string | null
  external_jams:
    | { itch_id: number | null; title: string | null; url: string | null }
    | Array<{ itch_id: number | null; title: string | null; url: string | null }>
    | null
}

type BookmarkProtectionRow = {
  jam_slug: string | null
  jam_title: string | null
  jam_url: string | null
}

function firstExternalJam(
  raw: TeamSquadRow["external_jams"],
): { itch_id: number | null; title: string | null; url: string | null } | null {
  if (!raw) return null
  return Array.isArray(raw) ? (raw[0] ?? null) : raw
}

/**
 * Daily job on Vercel Hobby (hourly requires Pro): refresh public.upcoming_jams from a single itch.io/jams request.
 * Auth header required: Authorization: Bearer <CRON_SECRET>
 *
 * Vercel Cron runs on production only. On Preview, call this route once
 * manually with the same header after CRON_SECRET is set.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    return NextResponse.json({ error: "CRON_SECRET is not configured." }, { status: 500 })
  }

  const auth = request.headers.get("authorization")
  if (!isValidCronAuthHeader(auth, secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const fetched = await fetchItchJamsListingHtml()
  if (!fetched.ok) {
    return NextResponse.json(
      { ok: false, wrote: false, reason: "fetch_failed", error: fetched.error },
      { status: 502 },
    )
  }

  const parsed = parseItchJamsListing(fetched.html)
  if (!parsed.ok) {
    return NextResponse.json(
      { ok: false, wrote: false, reason: "parse_failed", error: parsed.error },
      { status: 502 },
    )
  }
  if (parsed.jams.length === 0) {
    return NextResponse.json({
      ok: true,
      wrote: false,
      reason: "empty",
      message: "No jams parsed; existing rows left unchanged.",
    })
  }

  const admin = createAdminClient()
  const now = new Date()
  const nowIso = now.toISOString()
  const horizonIso = importHorizonIso(now)

  const [squadsRes, bookmarksRes] = await Promise.all([
    admin
      .from("teams")
      .select("id, game_name, jam_id, external_jams(itch_id, title, url)")
      .gt("expires_at", nowIso),
    admin.from("jam_bookmarks").select("jam_slug, jam_title, jam_url"),
  ])

  if (squadsRes.error) {
    return NextResponse.json(
      { ok: false, wrote: false, reason: "squad_protection_read_failed", error: squadsRes.error.message },
      { status: 500 },
    )
  }
  if (bookmarksRes.error) {
    return NextResponse.json(
      {
        ok: false,
        wrote: false,
        reason: "bookmark_protection_read_failed",
        error: bookmarksRes.error.message,
      },
      { status: 500 },
    )
  }

  const squadRefs: ImportProtectionRef[] = ((squadsRes.data ?? []) as unknown as TeamSquadRow[]).flatMap(
    (row) => {
      const ext = firstExternalJam(row.external_jams)
      return [
        {
          itchId: ext?.itch_id != null ? String(ext.itch_id) : null,
          title: row.game_name,
          url: ext?.url ?? null,
        },
        {
          itchId: ext?.itch_id != null ? String(ext.itch_id) : null,
          title: ext?.title ?? null,
          url: ext?.url ?? null,
        },
      ]
    },
  )
  const bookmarkRefs: ImportProtectionRef[] = ((bookmarksRes.data ?? []) as BookmarkProtectionRow[]).map(
    (row) => ({
      slug: row.jam_slug,
      title: row.jam_title,
      url: row.jam_url,
    }),
  )
  const protectedRefs = [...squadRefs, ...bookmarkRefs]

  // Horizon first so cover enrichment does not spend the daily budget on far-future jams.
  let jams = filterJamsForImportHorizon(parsed.jams, protectedRefs, now)
  let coversPreserved = 0
  let coverStats: Record<string, unknown> = { skipped: true }
  const { data: existingRows, error: existingError } = await admin
    .from("upcoming_jams")
    .select("itch_id, image_url")
    .not("image_url", "is", null)
  if (existingError) {
    // Without the stored covers, the upsert would reset enriched covers to null.
    return NextResponse.json(
      { ok: false, wrote: false, reason: "existing_covers_read_failed", error: existingError.message },
      { status: 500 },
    )
  }
  {
    const existing = new Map<number, string | null>(
      (existingRows ?? []).map((row) => [Number(row.itch_id), (row.image_url as string | null) ?? null]),
    )
    const merged = preserveExistingCovers(jams, existing)
    coversPreserved = merged.filter((jam, i) => jam.imageUrl && !jams[i].imageUrl).length
    jams = merged
    const batch = selectCoverEnrichmentBatch(jams)
    const enriched = await enrichJamCovers(batch, { userAgent: ITCH_JAMS_USER_AGENT })
    jams = applyEnrichedCovers(jams, enriched.covers)
    coverStats = { batch: batch.length, ...enriched.stats }
  }

  const writer: UpcomingJamsWriter = {
    async upsert(rows: UpcomingJamRow[]) {
      const { error } = await admin
        .from("upcoming_jams")
        .upsert(rows, { onConflict: "itch_id" })
      if (error) throw new Error(error.message)
    },
    async deleteEnded(endedNowIso: string) {
      const { data, error } = await admin
        .from("upcoming_jams")
        .delete()
        .lte("end_at", endedNowIso)
        .select("itch_id")
      if (error) throw new Error(error.message)
      return (data ?? []).length
    },
  }

  try {
    let result
    if (jams.length > 0) {
      result = await persistUpcomingJams(writer, { ok: true, jams }, now)
    } else {
      const purged = await writer.deleteEnded(nowIso)
      result = { wrote: true as const, upserted: 0, purged }
    }

    const { data: farRows, error: farError } = await admin
      .from("upcoming_jams")
      .select("itch_id, title, url, start_at")
      .gt("start_at", horizonIso)
    if (farError) {
      return NextResponse.json(
        { ok: false, wrote: false, reason: "horizon_cleanup_read_failed", error: farError.message },
        { status: 500 },
      )
    }

    const unprotectedFarIds = (farRows ?? [])
      .filter((row) => {
        const itchId = Number(row.itch_id)
        if (!Number.isInteger(itchId) || itchId <= 0) return false
        return !isJamProtectedForImport(
          {
            itchId,
            title: typeof row.title === "string" ? row.title : "",
            url: typeof row.url === "string" ? row.url : "",
          },
          protectedRefs,
        )
      })
      .map((row) => Number(row.itch_id))

    let horizonPurged = 0
    if (unprotectedFarIds.length > 0) {
      const { data: deletedFar, error: deleteFarError } = await admin
        .from("upcoming_jams")
        .delete()
        .in("itch_id", unprotectedFarIds)
        .select("itch_id")
      if (deleteFarError) throw new Error(deleteFarError.message)
      horizonPurged = (deletedFar ?? []).length
    }

    return NextResponse.json({
      ok: true,
      ...result,
      horizon: {
        cutoff: horizonIso,
        imported: jams.length,
        purgedUnprotected: horizonPurged,
      },
      covers: { preserved: coversPreserved, withCover: jams.filter((jam) => jam.imageUrl).length, ...coverStats },
    })
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        wrote: false,
        reason: "persist_failed",
        error: err instanceof Error ? err.message : "Persist failed",
      },
      { status: 500 },
    )
  }
}
