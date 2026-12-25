"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { Bookmark, CalendarDays, ExternalLink, List, UsersRound } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { PagerA } from "@/components/ui/pager-a"
import { usePaged } from "@/components/explore/use-paged"
import { useJamBookmarks } from "@/components/explore/use-jam-bookmarks"
import { JamCalendarView } from "@/components/explore/jam-calendar-view"
import { cn } from "@/lib/utils"
import { toSafeExternalUrl } from "@/lib/safe-url"
import {
  buildJamDetailHref,
  UPCOMING_JAMS_DEFAULT_LIMIT,
  UPCOMING_JAMS_MAX_LIMIT,
} from "@/lib/upcoming-jams-api"

export type JamRow = {
  id: string
  slug: string | null
  title: string
  url: string | null
  starts_at: string | null
  ends_at: string | null
  is_live: boolean
  recruiting_squads_count: number
  host?: string | null
  joined_count?: number
  /** Safe absolute http(s) cover URL from itch.io, or null (fall back to local art). */
  image_url?: string | null
}

type LoadState = "loading" | "ready" | "error"

const SHORT_DATE_FMT = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" })

const BTN_BASE =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-4 text-base font-extrabold transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
const BTN_PRIMARY = cn(BTN_BASE, "border-teal bg-teal text-teal-foreground hover:bg-teal/90 active:opacity-90")
const BTN_SECONDARY = cn(BTN_BASE, "border-control-border bg-card text-foreground hover:border-teal active:opacity-90")
const LINK_ITCH =
  "inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-base font-bold text-muted-foreground transition-colors hover:text-foreground motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"

const CACHE_TTL_MS = 30_000
const jamsCache = new Map<number, { data: JamRow[]; fetchedAt: number }>()
const jamsInFlight = new Map<number, Promise<JamRow[]>>()

/** Home and other compact widgets keep the default API cap. Explore requests every active jam. */
export type JamsFetchLimit = number | "all"
export const EXPLORE_JAMS_FETCH_LIMIT: JamsFetchLimit = "all"

function resolveJamsFetchLimit(limit: JamsFetchLimit): { cacheKey: number; queryValue: string } {
  if (limit === "all") {
    return { cacheKey: UPCOMING_JAMS_MAX_LIMIT, queryValue: "all" }
  }
  const cacheKey = Math.max(1, Math.min(UPCOMING_JAMS_MAX_LIMIT, Math.floor(limit)))
  return { cacheKey, queryValue: String(cacheKey) }
}

export function jamDetailHref(jam: Pick<JamRow, "slug" | "id" | "title">): string {
  const key = jam.slug?.trim() || jam.id.trim()
  if (key) return buildJamDetailHref(key)
  return jamSeeSquadsHref(jam.title)
}

export function jamSeeSquadsHref(title: string): string {
  return `/teams?q=${encodeURIComponent(title)}`
}

export function jamCreateSquadHref(title: string): string {
  return `/create-team?jam=${encodeURIComponent(title)}`
}

export function formatRecruitingSquads(count: number): string {
  if (count === 1) return "1 squad recruiting"
  if (count > 1) return `${count} squads recruiting`
  return "No squads recruiting yet"
}

function normalizeUpcomingJams(raw: unknown, nowMs: number): JamRow[] {
  if (!Array.isArray(raw)) return []
  const items: JamRow[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue
    const row = entry as Record<string, unknown>
    const id = typeof row.id === "string" || typeof row.id === "number" ? String(row.id) : ""
    const title = typeof row.title === "string" ? row.title.trim() : ""
    if (!id || !title) continue

    const startsAt =
      typeof row.starts_at === "string"
        ? row.starts_at
        : typeof row.startAt === "string"
          ? row.startAt
          : null
    const endsAt =
      typeof row.ends_at === "string"
        ? row.ends_at
        : typeof row.endAt === "string"
          ? row.endAt
          : null

    const endMs = endsAt ? Date.parse(endsAt) : NaN
    if (Number.isFinite(endMs) && endMs <= nowMs) continue

    const startMs = startsAt ? Date.parse(startsAt) : NaN
    const isLive =
      typeof row.is_live === "boolean"
        ? row.is_live
        : Number.isFinite(startMs) && startMs <= nowMs && (!Number.isFinite(endMs) || endMs > nowMs)

    const countRaw = typeof row.recruiting_squads_count === "number" ? row.recruiting_squads_count : 0
    const recruitingSquadsCount = Number.isFinite(countRaw) && countRaw > 0 ? Math.floor(countRaw) : 0

    const hostRaw = typeof row.host === "string" ? row.host.trim() : ""
    const joinedRaw =
      typeof row.joinedCount === "number"
        ? row.joinedCount
        : typeof row.joined_count === "number"
          ? row.joined_count
          : 0
    const joinedCount = Number.isFinite(joinedRaw) && joinedRaw > 0 ? Math.floor(joinedRaw) : 0

    const imageRaw =
      typeof row.imageUrl === "string" ? row.imageUrl : typeof row.image_url === "string" ? row.image_url : null

    items.push({
      id,
      slug: typeof row.slug === "string" ? row.slug : null,
      title,
      url: toSafeExternalUrl(typeof row.url === "string" ? row.url : null),
      starts_at: startsAt,
      ends_at: endsAt,
      is_live: isLive,
      recruiting_squads_count: recruitingSquadsCount,
      host: hostRaw || null,
      joined_count: joinedCount,
      image_url: toSafeExternalUrl(imageRaw),
    })
  }
  return items
}

async function fetchUpcomingJams(limit: JamsFetchLimit, bypassCache: boolean): Promise<JamRow[]> {
  const { cacheKey, queryValue } = resolveJamsFetchLimit(limit)
  const nowMs = Date.now()
  if (!bypassCache) {
    const cached = jamsCache.get(cacheKey)
    if (cached && nowMs - cached.fetchedAt < CACHE_TTL_MS) {
      return cached.data
    }
    const pending = jamsInFlight.get(cacheKey)
    if (pending) return pending
  }

  const request = (async () => {
    const res = await fetch(`/api/jams/upcoming?limit=${queryValue}`, {
      headers: { Accept: "application/json" },
    })
    if (!res.ok) {
      throw new Error(`Failed to load upcoming jams (${res.status})`)
    }
    const json: unknown = await res.json()
    const normalized = normalizeUpcomingJams(json, Date.now())
    jamsCache.set(cacheKey, { data: normalized, fetchedAt: Date.now() })
    return normalized
  })()

  jamsInFlight.set(cacheKey, request)
  try {
    return await request
  } finally {
    if (jamsInFlight.get(cacheKey) === request) {
      jamsInFlight.delete(cacheKey)
    }
  }
}

function jamStatus(jam: JamRow, nowMs: number): { label: string; live: boolean } {
  if (jam.is_live) return { label: "Live now", live: true }
  const startMs = jam.starts_at ? Date.parse(jam.starts_at) : NaN
  const endMs = jam.ends_at ? Date.parse(jam.ends_at) : NaN
  if (Number.isFinite(startMs) && startMs <= nowMs && (!Number.isFinite(endMs) || endMs > nowMs)) {
    return { label: "Live now", live: true }
  }
  if (Number.isFinite(startMs) && startMs > nowMs) {
    const days = Math.max(1, Math.ceil((startMs - nowMs) / 86_400_000))
    if (days <= 30) {
      return { label: days === 1 ? "Starts in 1 day" : `Starts in ${days} days`, live: false }
    }
    return { label: `Starts ${SHORT_DATE_FMT.format(new Date(startMs))}`, live: false }
  }
  return { label: "Upcoming", live: false }
}

/** Public read of GET /api/jams/upcoming: active & upcoming jams only (live first, then soonest). */
export function useJams(limit: JamsFetchLimit = UPCOMING_JAMS_DEFAULT_LIMIT) {
  const [jams, setJams] = useState<JamRow[]>([])
  const [state, setState] = useState<LoadState>("loading")
  const [reloadTick, setReloadTick] = useState(0)

  useEffect(() => {
    let cancelled = false
    fetchUpcomingJams(limit, reloadTick > 0)
      .then((items) => {
        if (cancelled) return
        setJams(items)
        setState("ready")
      })
      .catch(() => {
        if (cancelled) return
        setState("error")
      })
    return () => {
      cancelled = true
    }
  }, [limit, reloadTick])

  const reload = useCallback(() => {
    setState("loading")
    setReloadTick((n) => n + 1)
  }, [])

  return { jams, state, reload }
}

export function JamRows({
  jams,
  now,
  savedSlugs,
  pendingSlugs,
  onToggleBookmark,
}: {
  jams: JamRow[]
  now?: number
  savedSlugs?: ReadonlySet<string>
  pendingSlugs?: ReadonlySet<string>
  onToggleBookmark?: (jam: JamRow) => void
}) {
  const [mountNow] = useState(() => Date.now())
  const nowMs = now ?? mountNow

  return (
    <ul className="flex list-none flex-col gap-3 p-0">
      {jams.map((jam) => {
        const status = jamStatus(jam, nowMs)
        const title = jam.title.trim() || "Untitled jam"
        const safeUrl = toSafeExternalUrl(jam.url)
        const recruitingLabel = formatRecruitingSquads(jam.recruiting_squads_count)
        const detailHref = jamDetailHref(jam)

        return (
          <li key={jam.id} className="min-w-0">
            <article className="flex min-w-0 flex-col gap-4 rounded-2xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <h3 className="text-balance text-lg font-extrabold leading-snug text-foreground [overflow-wrap:anywhere]">
                  <Link
                    href={detailHref}
                    className="rounded-md transition-colors hover:text-teal hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                  >
                    {title}
                  </Link>
                </h3>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-base">
                  {status.live ? (
                    <span className="inline-flex items-center gap-1.5 text-base font-bold text-foreground">
                      <span aria-hidden className="size-2 shrink-0 rounded-full bg-destructive" />
                      {status.label}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 font-bold tabular-nums text-teal">
                      <CalendarDays className="size-4 shrink-0" aria-hidden />
                      {status.label}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5 tabular-nums text-muted-foreground">
                    <UsersRound className="size-4 shrink-0" aria-hidden />
                    {recruitingLabel}
                  </span>
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Link href={detailHref} className={BTN_PRIMARY}>
                  View jam
                </Link>
                <Link href={jamCreateSquadHref(title)} className={BTN_SECONDARY}>
                  Create a squad
                </Link>
                {onToggleBookmark ? (
                  <button
                    type="button"
                    aria-pressed={savedSlugs?.has((jam.slug ?? jam.id).toLowerCase()) ?? false}
                    aria-label={
                      savedSlugs?.has((jam.slug ?? jam.id).toLowerCase())
                        ? `Remove ${title} from saved jams`
                        : `Save ${title}`
                    }
                    disabled={pendingSlugs?.has((jam.slug ?? jam.id).toLowerCase()) ?? false}
                    onClick={() => onToggleBookmark(jam)}
                    className={cn(
                      BTN_SECONDARY,
                      "px-3",
                      savedSlugs?.has((jam.slug ?? jam.id).toLowerCase()) &&
                        "border-teal bg-teal/10 text-foreground",
                    )}
                  >
                    <Bookmark
                      className={cn(
                        "size-4 shrink-0",
                        savedSlugs?.has((jam.slug ?? jam.id).toLowerCase()) &&
                          "fill-current text-teal",
                      )}
                      aria-hidden
                    />
                    <span>
                      {savedSlugs?.has((jam.slug ?? jam.id).toLowerCase()) ? "Saved" : "Save"}
                    </span>
                  </button>
                ) : null}
                {safeUrl ? (
                  <a
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={LINK_ITCH}
                    aria-label={`${title} on itch.io (opens in a new tab)`}
                  >
                    itch.io
                    <ExternalLink className="size-4 shrink-0" aria-hidden />
                  </a>
                ) : null}
              </div>
            </article>
          </li>
        )
      })}
    </ul>
  )
}

export function JamsStateBlock({ state, onRetry, emptyText }: { state: LoadState; onRetry: () => void; emptyText: string }) {
  if (state === "loading") {
    return (
      <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading jams">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-24 rounded-2xl" />
        ))}
      </div>
    )
  }
  if (state === "error") {
    return (
      <Empty className="rounded-2xl border border-border bg-card">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <CalendarDays />
          </EmptyMedia>
          <EmptyTitle>We couldn&apos;t load jams right now</EmptyTitle>
          <EmptyDescription>Check your connection and try again.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button type="button" className="min-h-11 rounded-xl" onClick={onRetry}>
            Try again
          </Button>
        </EmptyContent>
      </Empty>
    )
  }
  return (
    <Empty className="rounded-2xl border border-border bg-card">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <CalendarDays />
        </EmptyMedia>
        <EmptyTitle>{emptyText}</EmptyTitle>
        <EmptyDescription>
          Active and upcoming jams appear here automatically. You can still browse squads or start one for any jam.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Link href="/create-team" className={BTN_SECONDARY}>
          Create a squad
        </Link>
      </EmptyContent>
    </Empty>
  )
}

/** Jams list with List / Monthly calendar toggle, optional Saved filter, and pager A. */
export function JamsPaged({ heading = "Jams" }: { heading?: string }) {
  const { jams, state, reload } = useJams(EXPLORE_JAMS_FETCH_LIMIT)
  const { authState, bookmarksBySlug, savedCount, pendingSlugs, toggleBookmark } = useJamBookmarks()
  const [viewMode, setViewMode] = useState<"list" | "calendar">("list")
  const [savedOnly, setSavedOnly] = useState(false)

  const savedSlugSet = new Set(bookmarksBySlug.keys())
  const visibleJams =
    savedOnly && savedCount > 0
      ? jams.filter((j) => savedSlugSet.has((j.slug ?? j.id).toLowerCase()))
      : jams
  const paged = usePaged(visibleJams, 3, 4, `${viewMode}|${savedOnly}`)

  const handleToggle = (jam: JamRow) => {
    const slug = jam.slug?.trim() || jam.id.trim()
    void toggleBookmark({
      slug,
      title: jam.title,
      starts_at: jam.starts_at,
      ends_at: jam.ends_at,
      url: jam.url,
    })
  }

  return (
    <section aria-labelledby="explore-jams-title" className="min-w-0">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 id="explore-jams-title" className="text-2xl font-extrabold text-foreground">
            {heading}
          </h2>
          {state === "ready" ? (
            <span className="text-base font-bold tabular-nums text-muted-foreground">
              {visibleJams.length}
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {authState === "signed_in" && savedCount > 0 ? (
            <button
              type="button"
              aria-pressed={savedOnly}
              onClick={() => setSavedOnly((v) => !v)}
              className={cn(
                BTN_SECONDARY,
                "px-3",
                savedOnly && "border-teal bg-teal/10 text-foreground",
              )}
            >
              <Bookmark className={cn("size-4 shrink-0", savedOnly && "fill-current text-teal")} aria-hidden />
              <span className="tabular-nums">Saved ({savedCount})</span>
            </button>
          ) : null}
          <div role="group" aria-label="Jams view mode" className="inline-flex items-center gap-1">
            <button
              type="button"
              aria-pressed={viewMode === "list"}
              onClick={() => setViewMode("list")}
              className={cn(
                BTN_SECONDARY,
                "px-3",
                viewMode === "list" && "border-teal bg-teal/10 text-foreground",
              )}
            >
              <List className="size-4 shrink-0" aria-hidden />
              <span>List</span>
            </button>
            <button
              type="button"
              aria-pressed={viewMode === "calendar"}
              onClick={() => setViewMode("calendar")}
              className={cn(
                BTN_SECONDARY,
                "px-3",
                viewMode === "calendar" && "border-teal bg-teal/10 text-foreground",
              )}
            >
              <CalendarDays className="size-4 shrink-0" aria-hidden />
              <span>Calendar</span>
            </button>
          </div>
        </div>
      </div>
      {state !== "ready" || visibleJams.length === 0 ? (
        <JamsStateBlock state={state} onRetry={reload} emptyText="No upcoming jams on the calendar yet" />
      ) : viewMode === "calendar" ? (
        <JamCalendarView jams={visibleJams} savedSlugs={savedSlugSet} />
      ) : (
        <>
          <JamRows
            jams={paged.slice}
            savedSlugs={savedSlugSet}
            pendingSlugs={pendingSlugs}
            onToggleBookmark={handleToggle}
          />
          <PagerA
            className="min-w-0 max-w-full"
            page={paged.page}
            pageCount={paged.pageCount}
            onPageChange={paged.setPage}
            label={heading}
          />
        </>
      )}
    </section>
  )
}