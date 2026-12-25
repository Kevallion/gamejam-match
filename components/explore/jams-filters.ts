import type { JamRow } from "@/components/explore/jams-list"

export type JamStatusFilter = "all" | "live" | "upcoming"
export type JamWhenFilter = "any" | "week" | "month" | "later"
export type JamLengthFilter = "any" | "weekend" | "week" | "extended"
export type JamSortOption = "soonest" | "squads" | "popular" | "az"

export type JamFilterState = {
  query: string
  status: JamStatusFilter
  recruitingOnly: boolean
  when: JamWhenFilter
  length: JamLengthFilter
  sort: JamSortOption
}

export const DEFAULT_JAM_FILTERS: JamFilterState = {
  query: "",
  status: "all",
  recruitingOnly: false,
  when: "any",
  length: "any",
  sort: "soonest",
}

export type JamFacetCounts = {
  status: Record<JamStatusFilter, number>
  recruitingOnly: number
  when: Record<JamWhenFilter, number>
  length: Record<JamLengthFilter, number>
}

const HOUR_MS = 3_600_000
const DAY_MS = 86_400_000

const SHORT_DATE_FMT = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" })
const SHORT_DATE_YEAR_FMT = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  year: "numeric",
})
const YEAR_FMT = new Intl.DateTimeFormat("en", { year: "numeric" })

function jamYearsDiffer(startMs: number, endMs: number): boolean {
  return YEAR_FMT.format(new Date(startMs)) !== YEAR_FMT.format(new Date(endMs))
}

function formatJamMonthDay(ms: number, includeYear: boolean): string {
  return (includeYear ? SHORT_DATE_YEAR_FMT : SHORT_DATE_FMT).format(new Date(ms))
}

function joinJamDateRange(startLabel: string, endLabel: string): string {
  return `${startLabel} - ${endLabel}`
}

function parseMs(iso: string | null | undefined): number {
  if (!iso) return NaN
  return Date.parse(iso)
}

export function isJamLive(jam: JamRow, nowMs: number): boolean {
  if (jam.is_live) return true
  const startMs = parseMs(jam.starts_at)
  const endMs = parseMs(jam.ends_at)
  return Number.isFinite(startMs) && startMs <= nowMs && (!Number.isFinite(endMs) || endMs > nowMs)
}

export function getJamDurationMs(jam: Pick<JamRow, "starts_at" | "ends_at">): number | null {
  const startMs = parseMs(jam.starts_at)
  const endMs = parseMs(jam.ends_at)
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return null
  return endMs - startMs
}

export function getJamLengthBucket(jam: Pick<JamRow, "starts_at" | "ends_at">): Exclude<JamLengthFilter, "any"> | null {
  const durationMs = getJamDurationMs(jam)
  if (durationMs == null) return null
  const days = durationMs / DAY_MS
  if (days <= 3.5) return "weekend"
  if (days <= 9.5) return "week"
  return "extended"
}

export function matchesJamQuery(jam: JamRow, query: string): boolean {
  const needle = query.trim().toLowerCase()
  if (!needle) return true
  const title = jam.title.toLowerCase()
  const host = (jam.host ?? "").toLowerCase()
  return title.includes(needle) || host.includes(needle)
}

export function matchesJamStatus(jam: JamRow, status: JamStatusFilter, nowMs: number): boolean {
  if (status === "all") return true
  const live = isJamLive(jam, nowMs)
  return status === "live" ? live : !live
}

export function matchesJamRecruiting(jam: JamRow, recruitingOnly: boolean): boolean {
  if (!recruitingOnly) return true
  return jam.recruiting_squads_count > 0
}

export function matchesJamWhen(jam: JamRow, when: JamWhenFilter, nowMs: number): boolean {
  if (when === "any") return true
  const live = isJamLive(jam, nowMs)
  const startMs = parseMs(jam.starts_at)
  if (when === "week") {
    return live || (Number.isFinite(startMs) && startMs <= nowMs + 7 * DAY_MS)
  }
  if (when === "month") {
    return live || (Number.isFinite(startMs) && startMs <= nowMs + 30 * DAY_MS)
  }
  // "later": starts strictly more than 30 days from now
  return !live && Number.isFinite(startMs) && startMs > nowMs + 30 * DAY_MS
}

export function matchesJamLength(jam: JamRow, length: JamLengthFilter): boolean {
  if (length === "any") return true
  return getJamLengthBucket(jam) === length
}

export function filterJams(jams: readonly JamRow[], state: JamFilterState, nowMs: number): JamRow[] {
  return jams.filter(
    (jam) =>
      matchesJamQuery(jam, state.query) &&
      matchesJamStatus(jam, state.status, nowMs) &&
      matchesJamRecruiting(jam, state.recruitingOnly) &&
      matchesJamWhen(jam, state.when, nowMs) &&
      matchesJamLength(jam, state.length),
  )
}

function compareStartAsc(a: JamRow, b: JamRow): number {
  const aMs = parseMs(a.starts_at)
  const bMs = parseMs(b.starts_at)
  const aValid = Number.isFinite(aMs)
  const bValid = Number.isFinite(bMs)
  if (aValid && bValid && aMs !== bMs) return aMs - bMs
  if (aValid !== bValid) return aValid ? -1 : 1
  return a.title.localeCompare(b.title, "en", { sensitivity: "base" })
}

export function sortJams(jams: readonly JamRow[], sort: JamSortOption, nowMs: number): JamRow[] {
  const copy = [...jams]
  copy.sort((a, b) => {
    if (sort === "az") {
      return a.title.localeCompare(b.title, "en", { sensitivity: "base" })
    }
    if (sort === "squads") {
      if (b.recruiting_squads_count !== a.recruiting_squads_count) {
        return b.recruiting_squads_count - a.recruiting_squads_count
      }
      const aLive = isJamLive(a, nowMs)
      const bLive = isJamLive(b, nowMs)
      if (aLive !== bLive) return aLive ? -1 : 1
      return compareStartAsc(a, b)
    }
    if (sort === "popular") {
      const aJoined = a.joined_count ?? 0
      const bJoined = b.joined_count ?? 0
      if (bJoined !== aJoined) return bJoined - aJoined
      if (b.recruiting_squads_count !== a.recruiting_squads_count) {
        return b.recruiting_squads_count - a.recruiting_squads_count
      }
      return compareStartAsc(a, b)
    }
    // "soonest": live first, then soonest start date
    const aLive = isJamLive(a, nowMs)
    const bLive = isJamLive(b, nowMs)
    if (aLive !== bLive) return aLive ? -1 : 1
    return compareStartAsc(a, b)
  })
  return copy
}

export function computeJamFacetCounts(
  jams: readonly JamRow[],
  state: JamFilterState,
  nowMs: number,
): JamFacetCounts {
  const counts: JamFacetCounts = {
    status: { all: 0, live: 0, upcoming: 0 },
    recruitingOnly: 0,
    when: { any: 0, week: 0, month: 0, later: 0 },
    length: { any: 0, weekend: 0, week: 0, extended: 0 },
  }

  for (const jam of jams) {
    if (!matchesJamQuery(jam, state.query)) continue

    const okStatus = matchesJamStatus(jam, state.status, nowMs)
    const okRecruiting = matchesJamRecruiting(jam, state.recruitingOnly)
    const okWhen = matchesJamWhen(jam, state.when, nowMs)
    const okLength = matchesJamLength(jam, state.length)

    // Status facet: apply all other filters
    if (okRecruiting && okWhen && okLength) {
      counts.status.all += 1
      if (isJamLive(jam, nowMs)) counts.status.live += 1
      else counts.status.upcoming += 1
    }

    // Recruiting facet: apply all other filters
    if (okStatus && okWhen && okLength && jam.recruiting_squads_count > 0) {
      counts.recruitingOnly += 1
    }

    // When facet: apply all other filters
    if (okStatus && okRecruiting && okLength) {
      counts.when.any += 1
      if (matchesJamWhen(jam, "week", nowMs)) counts.when.week += 1
      if (matchesJamWhen(jam, "month", nowMs)) counts.when.month += 1
      if (matchesJamWhen(jam, "later", nowMs)) counts.when.later += 1
    }

    // Length facet: apply all other filters
    if (okStatus && okRecruiting && okWhen) {
      counts.length.any += 1
      const bucket = getJamLengthBucket(jam)
      if (bucket) counts.length[bucket] += 1
    }
  }

  return counts
}

export function countActiveRailFilters(state: JamFilterState): number {
  let n = 0
  if (state.status !== "all") n += 1
  if (state.recruitingOnly) n += 1
  if (state.when !== "any") n += 1
  if (state.length !== "any") n += 1
  return n
}

export function hasAnyJamFilter(state: JamFilterState): boolean {
  return state.query.trim().length > 0 || countActiveRailFilters(state) > 0
}

/** Clean date range for jam cards (e.g. "Dec 20 - Dec 27"). Never shows redundant countdowns. */
export function formatJamDateRange(jam: Pick<JamRow, "starts_at" | "ends_at">): string {
  const startMs = parseMs(jam.starts_at)
  const endMs = parseMs(jam.ends_at)
  const hasStart = Number.isFinite(startMs)
  const hasEnd = Number.isFinite(endMs)

  if (hasStart && hasEnd) {
    const includeYear = jamYearsDiffer(startMs, endMs)
    const startLabel = formatJamMonthDay(startMs, includeYear)
    const endLabel = formatJamMonthDay(endMs, includeYear)
    return startLabel === endLabel ? startLabel : joinJamDateRange(startLabel, endLabel)
  }
  if (hasStart) {
    return SHORT_DATE_FMT.format(new Date(startMs))
  }
  if (hasEnd) {
    return `Ends ${SHORT_DATE_FMT.format(new Date(endMs))}`
  }
  return "Dates TBA"
}

/** Jam detail date range. Same-year stays concise; cross-year includes both years. */
export function formatJamDetailDateRange(startsAt: string, endsAt: string): string | null {
  const start = new Date(startsAt)
  const end = new Date(endsAt)
  const startMs = start.getTime()
  const endMs = end.getTime()
  const validStart = Number.isFinite(startMs)
  const validEnd = Number.isFinite(endMs)
  if (validStart && validEnd) {
    const includeYear = jamYearsDiffer(startMs, endMs)
    return joinJamDateRange(formatJamMonthDay(startMs, includeYear), formatJamMonthDay(endMs, includeYear))
  }
  if (validStart) return `Starts ${SHORT_DATE_FMT.format(start)}`
  if (validEnd) return `Ends ${SHORT_DATE_FMT.format(end)}`
  return null
}

export function formatJamDuration(jam: Pick<JamRow, "starts_at" | "ends_at">): string | null {
  const durationMs = getJamDurationMs(jam)
  if (durationMs == null) return null
  const hours = Math.round(durationMs / HOUR_MS)
  if (hours < 48) {
    return `${Math.max(1, hours)}h`
  }
  const days = Math.round(durationMs / DAY_MS)
  return `${Math.max(2, days)}d`
}
