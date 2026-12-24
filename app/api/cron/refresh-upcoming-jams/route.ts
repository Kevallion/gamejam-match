import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { isValidCronAuthHeader } from "@/lib/cron-auth"
import {
  fetchItchJamsListingHtml,
  parseItchJamsListing,
  persistUpcomingJams,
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

  // Covers: the listing only carries covers for its featured strip. Keep covers
  // already stored, then fetch a small batch of jam pages (og:image) for jams
  // that still have none.
  let jams = parsed.jams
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
    async deleteEnded(nowIso: string) {
      const { data, error } = await admin
        .from("upcoming_jams")
        .delete()
        .lte("end_at", nowIso)
        .select("itch_id")
      if (error) throw new Error(error.message)
      return (data ?? []).length
    },
  }

  try {
    const result = await persistUpcomingJams(writer, { ok: true, jams })
    return NextResponse.json({
      ok: true,
      ...result,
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
