import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { getPublicSiteUrl } from "@/lib/site-url"
import { buildJamIcs } from "@/lib/jam-ics"
import { findMatchingJamRow } from "@/lib/jams/jam-detail-helpers"
import { resolveJamSlug, type UpcomingJamDbRow } from "@/lib/upcoming-jams-api"

export const dynamic = "force-dynamic"

/**
 * Public RFC 5545 `.ics` calendar export for a single jam (`/api/jams/[slug]/ics`).
 * Returns 404 when the jam is not found or has no valid start date.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  let slug = ""
  try {
    const resolved = await context.params
    slug = typeof resolved?.slug === "string" ? resolved.slug.trim() : ""
  } catch {
    return NextResponse.json({ error: "Invalid jam slug." }, { status: 400 })
  }

  if (!slug || /[\r\n]/.test(slug)) {
    return NextResponse.json({ error: "Jam not found." }, { status: 404 })
  }

  const admin = createAdminClient()
  const { data: jamRows, error } = await admin
    .from("upcoming_jams")
    .select("itch_id, title, url, image_url, host, start_at, end_at, joined_count")

  if (error || !jamRows || jamRows.length === 0) {
    return NextResponse.json({ error: "Jam not found." }, { status: 404 })
  }

  const matched = findMatchingJamRow(jamRows as UpcomingJamDbRow[], slug)
  if (!matched || !matched.start_at || Number.isNaN(Date.parse(matched.start_at))) {
    return NextResponse.json({ error: "Jam not found." }, { status: 404 })
  }

  const canonicalSlug = resolveJamSlug(matched)
  const siteUrl = getPublicSiteUrl()
  const jamPageUrl = `${siteUrl}/jams/${canonicalSlug}`
  const hostLine = matched.host?.trim() ? `Hosted by ${matched.host.trim()}. ` : ""
  const description = `${hostLine}Find teammates on GameJamCrew: ${jamPageUrl}`

  const { filename, content } = buildJamIcs({
    slug: canonicalSlug,
    title: matched.title,
    startsAt: matched.start_at,
    endAt: matched.end_at,
    url: matched.url ?? jamPageUrl,
    description,
  })

  return new Response(content, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
    },
  })
}
