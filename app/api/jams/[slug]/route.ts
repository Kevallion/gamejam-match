import { NextResponse } from "next/server"
import { getJamDetail } from "@/lib/jams/get-jam-detail"

export const dynamic = "force-dynamic"

const CACHE_CONTROL = "public, s-maxage=60, stale-while-revalidate=300"

/**
 * Public read-only detail endpoint for a single jam (`/api/jams/[slug]`).
 * Returns 404 when the jam is not found in `public.upcoming_jams`.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const headers = { "Cache-Control": CACHE_CONTROL }

  let slug = ""
  try {
    const resolved = await context.params
    slug = typeof resolved?.slug === "string" ? resolved.slug.trim() : ""
  } catch {
    return NextResponse.json({ error: "Invalid jam slug" }, { status: 400, headers })
  }

  if (!slug) {
    return NextResponse.json({ error: "Jam not found" }, { status: 404, headers })
  }

  try {
    const detail = await getJamDetail(slug)
    if (!detail) {
      return NextResponse.json({ error: "Jam not found" }, { status: 404, headers })
    }
    return NextResponse.json(detail, { status: 200, headers })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load jam detail" },
      { status: 500, headers },
    )
  }
}
