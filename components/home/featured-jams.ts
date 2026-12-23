import type { JamRow } from "@/components/explore/jams-list"

/** Max jams rotated in the home featured carousel. */
export const FEATURED_JAMS_LIMIT = 6

type FeaturedJamInput = Pick<JamRow, "id" | "slug" | "starts_at" | "ends_at" | "is_live" | "recruiting_squads_count">

function parseMs(iso: string | null | undefined): number {
  if (!iso) return NaN
  return Date.parse(iso)
}

/**
 * HOME-CAROUSEL-1: pick the jams rotated on the signed-in home.
 * Keeps unfinished jams only, dedupes by id and slug, then orders
 * live jams first, then jams with recruiting squads (most squads first),
 * then upcoming jams by start date (no start date last). Capped at `limit`.
 */
export function selectFeaturedJams<T extends FeaturedJamInput>(jams: readonly T[], now: number, limit = FEATURED_JAMS_LIMIT): T[] {
  const seenIds = new Set<string>()
  const seenSlugs = new Set<string>()
  const ranked: { jam: T; tier: number; start: number; squads: number; index: number }[] = []
  jams.forEach((jam, index) => {
    if (!jam || !jam.id) return
    const end = parseMs(jam.ends_at)
    if (Number.isFinite(end) && end <= now) return
    if (seenIds.has(jam.id)) return
    const slug = jam.slug ? jam.slug.trim().toLowerCase() : ""
    if (slug && seenSlugs.has(slug)) return
    seenIds.add(jam.id)
    if (slug) seenSlugs.add(slug)
    const start = parseMs(jam.starts_at)
    const squads = Number.isFinite(jam.recruiting_squads_count) ? Math.max(0, jam.recruiting_squads_count) : 0
    const live = jam.is_live || (Number.isFinite(start) && start <= now)
    const tier = live ? 0 : squads > 0 ? 1 : 2
    ranked.push({ jam, tier, start, squads, index })
  })
  ranked.sort((x, y) => {
    if (x.tier !== y.tier) return x.tier - y.tier
    if (x.tier === 1 && x.squads !== y.squads) return y.squads - x.squads
    const xs = Number.isFinite(x.start) ? x.start : Infinity
    const ys = Number.isFinite(y.start) ? y.start : Infinity
    if (xs !== ys) return xs - ys
    return x.index - y.index
  })
  return ranked.slice(0, Math.max(0, limit)).map((r) => r.jam)
}
