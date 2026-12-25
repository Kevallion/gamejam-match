"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { ArrowUpDown, Bookmark, CalendarDays, List, Search, SlidersHorizontal, X } from "lucide-react"
import { EXPLORE_JAMS_FETCH_LIMIT, useJams, type JamRow } from "@/components/explore/jams-list"
import { useJamBookmarks } from "@/components/explore/use-jam-bookmarks"
import { JamCalendarView } from "@/components/explore/jam-calendar-view"
import { usePaged } from "@/components/explore/use-paged"
import { JamCard } from "@/components/explore/jam-card"
import { JamsFilterRail } from "@/components/explore/jams-filter-rail"
import {
  DEFAULT_JAM_FILTERS,
  computeJamFacetCounts,
  countActiveRailFilters,
  filterJams,
  hasAnyJamFilter,
  sortJams,
  type JamFilterState,
  type JamSortOption,
} from "@/components/explore/jams-filters"
import { PagerA } from "@/components/ui/pager-a"
import { Skeleton } from "@/components/ui/skeleton"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { cn } from "@/lib/utils"

const PAGE_SIZE = 6

const STATUS_LABELS: Record<Exclude<JamFilterState["status"], "all">, string> = {
  live: "Live now",
  upcoming: "Upcoming",
}

const WHEN_LABELS: Record<Exclude<JamFilterState["when"], "any">, string> = {
  week: "This week",
  month: "This month",
  later: "Later",
}

const LENGTH_LABELS: Record<Exclude<JamFilterState["length"], "any">, string> = {
  weekend: "Weekend (≤ 3d)",
  week: "1 week (4–9d)",
  extended: "Extended (10d+)",
}

type RemovableChip = {
  id: "query" | "status" | "recruiting" | "when" | "length"
  label: string
}

/** Explore > Jams: Mix Option C (unboxed left filter rail) + Option B (2-column jam cards grid). */
export function JamsPanel() {
  const { jams, state, reload } = useJams(EXPLORE_JAMS_FETCH_LIMIT)
  const [mountNow] = useState(() => Date.now())
  const [filters, setFilters] = useState<JamFilterState>(DEFAULT_JAM_FILTERS)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [viewMode, setViewMode] = useState<"list" | "calendar">("list")
  const [savedOnly, setSavedOnly] = useState(false)
  const { authState, bookmarksBySlug, savedCount, pendingSlugs, toggleBookmark } = useJamBookmarks()
  const savedSlugSet = useMemo(() => new Set(bookmarksBySlug.keys()), [bookmarksBySlug])

  const filtered = useMemo(() => {
    const matched = filterJams(jams, filters, mountNow)
    const scoped =
      savedOnly && savedCount > 0
        ? matched.filter((jam) => savedSlugSet.has((jam.slug ?? jam.id).toLowerCase()))
        : matched
    return sortJams(scoped, filters.sort, mountNow)
  }, [jams, filters, mountNow, savedOnly, savedCount, savedSlugSet])

  const counts = useMemo(
    () => (state === "ready" ? computeJamFacetCounts(jams, filters, mountNow) : null),
    [jams, filters, mountNow, state],
  )

  const resetKey = `${filters.query}|${filters.status}|${filters.recruitingOnly}|${filters.when}|${filters.length}|${filters.sort}|${savedOnly}`
  const paged = usePaged(filtered, PAGE_SIZE, PAGE_SIZE, resetKey)

  const activeRailCount = countActiveRailFilters(filters)
  const hasFilters = hasAnyJamFilter(filters)

  const resetAll = () => {
    setFilters((prev) => ({ ...DEFAULT_JAM_FILTERS, sort: prev.sort }))
    setSavedOnly(false)
  }

  const handleToggleJamBookmark = (jam: JamRow) => {
    const slug = jam.slug?.trim() || jam.id.trim()
    void toggleBookmark({
      slug,
      title: jam.title,
      starts_at: jam.starts_at,
      ends_at: jam.ends_at,
      url: jam.url,
    })
  }

  const chips: RemovableChip[] = []
  if (filters.query.trim()) {
    chips.push({ id: "query", label: `Search: "${filters.query.trim()}"` })
  }
  if (filters.status !== "all") {
    chips.push({ id: "status", label: `Status: ${STATUS_LABELS[filters.status]}` })
  }
  if (filters.recruitingOnly) {
    chips.push({ id: "recruiting", label: "Recruiting now" })
  }
  if (filters.when !== "any") {
    chips.push({ id: "when", label: `When: ${WHEN_LABELS[filters.when]}` })
  }
  if (filters.length !== "any") {
    chips.push({ id: "length", label: `Length: ${LENGTH_LABELS[filters.length]}` })
  }

  const removeChip = (id: RemovableChip["id"]) => {
    setFilters((prev) => {
      if (id === "query") return { ...prev, query: "" }
      if (id === "status") return { ...prev, status: "all" }
      if (id === "recruiting") return { ...prev, recruitingOnly: false }
      if (id === "when") return { ...prev, when: "any" }
      return { ...prev, length: "any" }
    })
  }

  const resultsLabel =
    state !== "ready"
      ? null
      : hasFilters
        ? `${filtered.length} of ${jams.length} ${jams.length === 1 ? "jam" : "jams"}`
        : `${jams.length} ${jams.length === 1 ? "jam" : "jams"}`

  const railProps = {
    filters,
    counts,
    hasActiveFilters: hasFilters,
    onStatusChange: (status: JamFilterState["status"]) => setFilters((prev) => ({ ...prev, status })),
    onRecruitingChange: (recruitingOnly: boolean) => setFilters((prev) => ({ ...prev, recruitingOnly })),
    onWhenChange: (when: JamFilterState["when"]) => setFilters((prev) => ({ ...prev, when })),
    onLengthChange: (length: JamFilterState["length"]) => setFilters((prev) => ({ ...prev, length })),
    onReset: resetAll,
  }

  return (
    <section
      role="tabpanel"
      id="explore-panel-jams"
      aria-labelledby="explore-tab-jams"
      className="mx-auto w-full max-w-7xl px-4 pb-16 pt-6 lg:px-6"
    >
      <div className="grid min-w-0 gap-6 min-[901px]:grid-cols-[240px_minmax(0,1fr)] min-[901px]:items-start min-[901px]:gap-8">
        {/* Left — Unboxed Filter Rail on desktop */}
        <aside
          aria-label="Jam filters"
          className="hidden min-w-0 min-[901px]:sticky min-[901px]:top-20 min-[901px]:block"
        >
          <JamsFilterRail {...railProps} />
        </aside>

        {/* Right — Header, Toolbar, Active Chips, 2-column Jam Cards Grid & Pager */}
        <div className="flex min-w-0 flex-col gap-5">
          {/* Heading + dynamic results counter */}
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
            <div className="flex flex-wrap items-baseline gap-3">
              <h2 id="explore-jams-title" className="text-2xl font-extrabold text-foreground">
                Jams on the calendar
              </h2>
              {resultsLabel ? (
                <p className="text-base font-bold tabular-nums text-muted-foreground" aria-live="polite">
                  {resultsLabel}
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {authState === "signed_in" && savedCount > 0 ? (
                <button
                  type="button"
                  aria-pressed={savedOnly}
                  onClick={() => setSavedOnly((v) => !v)}
                  className={cn(
                    "inline-flex min-h-11 items-center gap-2 rounded-xl border px-3 text-base font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal",
                    savedOnly
                      ? "border-teal bg-teal/10 text-foreground"
                      : "border-border/70 bg-background text-muted-foreground hover:border-teal hover:text-foreground dark:border-white/[0.1]",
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
                    "inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-base font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal",
                    viewMode === "list"
                      ? "border-teal bg-teal/10 text-foreground"
                      : "border-border/70 bg-background text-muted-foreground hover:border-teal hover:text-foreground dark:border-white/[0.1]",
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
                    "inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-base font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal",
                    viewMode === "calendar"
                      ? "border-teal bg-teal/10 text-foreground"
                      : "border-border/70 bg-background text-muted-foreground hover:border-teal hover:text-foreground dark:border-white/[0.1]",
                  )}
                >
                  <CalendarDays className="size-4 shrink-0" aria-hidden />
                  <span>Calendar</span>
                </button>
              </div>
            </div>
          </div>

          {/* Top-right toolbar: search + sort + mobile filters drawer trigger */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <label htmlFor="jams-search-input" className="sr-only">
                Search jams by title or host
              </label>
              <input
                id="jams-search-input"
                type="search"
                value={filters.query}
                onChange={(e) => setFilters((prev) => ({ ...prev, query: e.target.value }))}
                placeholder="Search jams by title or host…"
                className="min-h-11 w-full rounded-xl border border-border/70 bg-background py-2 pl-10 pr-11 text-base font-semibold text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal dark:border-white/[0.1]"
              />
              {filters.query.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setFilters((prev) => ({ ...prev, query: "" }))}
                  aria-label="Clear search"
                  className="absolute right-0.5 top-1/2 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                >
                  <X className="size-4" aria-hidden />
                </button>
              ) : null}
            </div>

            <div className="flex items-center gap-2 sm:shrink-0">
              {/* Mobile filter drawer trigger */}
              <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
                <SheetTrigger asChild>
                  <button
                    type="button"
                    className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-border/70 bg-background px-4 text-base font-bold text-foreground transition-colors hover:bg-muted/60 active:opacity-85 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal dark:border-white/[0.1] min-[901px]:hidden"
                  >
                    <SlidersHorizontal className="size-4 text-teal" aria-hidden />
                    <span>Filters</span>
                    {activeRailCount > 0 ? (
                      <span className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-full bg-teal px-1.5 text-base font-extrabold tabular-nums text-teal-foreground">
                        {activeRailCount}
                      </span>
                    ) : null}
                  </button>
                </SheetTrigger>
                <SheetContent
                  side="left"
                  className="w-[300px] overflow-y-auto border-r border-border/60 bg-background p-5 sm:w-[340px] dark:border-white/[0.08]"
                >
                  <SheetHeader className="mb-4 p-0 text-left">
                    <SheetTitle className="text-xl font-extrabold text-foreground">Filter jams</SheetTitle>
                  </SheetHeader>
                  <JamsFilterRail {...railProps} onSelectDone={() => setDrawerOpen(false)} />
                </SheetContent>
              </Sheet>

              {/* Sort select */}
              <div className="relative flex-1 sm:flex-initial">
                <ArrowUpDown
                  className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <label htmlFor="jams-sort-select" className="sr-only">
                  Sort jams
                </label>
                <select
                  id="jams-sort-select"
                  value={filters.sort}
                  onChange={(e) => setFilters((prev) => ({ ...prev, sort: e.target.value as JamSortOption }))}
                  className="min-h-11 w-full cursor-pointer rounded-xl border border-border/70 bg-background py-2 pl-10 pr-4 text-base font-bold text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal dark:border-white/[0.1] sm:w-auto"
                >
                  <option value="soonest">Soonest &amp; live</option>
                  <option value="squads">Most squads recruiting</option>
                  <option value="popular">Most popular (itch.io)</option>
                  <option value="az">A–Z</option>
                </select>
              </div>
            </div>
          </div>

          {/* Interactive removable active filter chips + 1-click Reset filters */}
          {chips.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              {chips.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => removeChip(chip.id)}
                  aria-label={`Remove ${chip.label}`}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full border border-teal/40 bg-teal/10 px-4 text-base font-bold text-foreground transition-colors hover:bg-teal/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                >
                  <span>{chip.label}</span>
                  <X className="size-4 shrink-0 opacity-80" aria-hidden />
                </button>
              ))}
              <button
                type="button"
                onClick={resetAll}
                className="inline-flex min-h-11 items-center rounded-xl px-3 text-base font-bold text-teal underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
              >
                Reset filters
              </button>
            </div>
          ) : null}

          {/* Main content area */}
          {state === "loading" ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2" aria-busy="true" aria-label="Loading jams">
              {Array.from({ length: PAGE_SIZE }).map((_, i) => (
                <Skeleton key={i} className="h-56 rounded-2xl" />
              ))}
            </div>
          ) : state === "error" ? (
            <div className="flex flex-col items-start gap-4 py-10">
              <p className="text-base font-semibold text-muted-foreground">
                We couldn&apos;t load jams right now. Check your connection and try again.
              </p>
              <button
                type="button"
                onClick={reload}
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-teal bg-teal px-5 text-base font-extrabold text-teal-foreground transition-colors hover:bg-teal/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
              >
                Try again
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-start gap-4 py-10">
              <p className="text-base font-semibold text-muted-foreground">
                {hasFilters
                  ? "No jams match your current filters."
                  : "No upcoming jams on the calendar yet."}
              </p>
              {hasFilters ? (
                <button
                  type="button"
                  onClick={resetAll}
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-teal bg-teal px-5 text-base font-extrabold text-teal-foreground transition-colors hover:bg-teal/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                >
                  Reset filters
                </button>
              ) : (
                <Link
                  href="/create-team"
                  className={cn(
                    "inline-flex min-h-11 items-center justify-center rounded-xl border border-border/70 bg-background px-5 text-base font-extrabold text-foreground transition-colors hover:border-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal dark:border-white/[0.1]",
                  )}
                >
                  Create a squad
                </Link>
              )}
            </div>
          ) : viewMode === "calendar" ? (
            <JamCalendarView jams={filtered} savedSlugs={savedSlugSet} />
          ) : (
            <>
              <ul className="grid list-none grid-cols-1 gap-4 p-0 md:grid-cols-2">
                {paged.slice.map((jam) => {
                  const key = (jam.slug ?? jam.id).toLowerCase()
                  return (
                    <li key={jam.id} className="min-w-0">
                      <JamCard
                        jam={jam}
                        nowMs={mountNow}
                        saved={savedSlugSet.has(key)}
                        bookmarkPending={pendingSlugs.has(key)}
                        onToggleBookmark={handleToggleJamBookmark}
                      />
                    </li>
                  )
                })}
              </ul>
              <PagerA
                className="min-w-0 max-w-full"
                page={paged.page}
                pageCount={paged.pageCount}
                onPageChange={paged.setPage}
                label="Jams"
              />
            </>
          )}
        </div>
      </div>
    </section>
  )
}
