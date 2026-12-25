"use client"

/* eslint-disable react-hooks/set-state-in-effect */

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { ArrowRight, SlidersHorizontal } from "lucide-react"
import { Hero } from "@/components/hero"
import { Search } from "@/components/search"
import { ActiveFilterChips, type ActiveFilterChip } from "@/components/active-filter-chips"
import { TeamGrid, type ExploreFilterCounts, type TeamSort } from "@/components/team-grid"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import { PagerA } from "@/components/ui/pager-a"
import { useIsInAppShell } from "@/components/app-shell/app-shell-context"
import { MySquadsRow } from "@/components/teams/my-squads-row"
import { ExploreHeader, type ExploreTabId } from "@/components/explore/explore-tabs"
import { ExploreFiltersV4 } from "@/components/explore/explore-filters-v4"
import {
  JammerGrid,
  JammersPanel,
  JammersStateBlock,
  useAvailableJammers,
  useMySquadOptions,
} from "@/components/explore/jammers-panel"
import { JamsPanel } from "@/components/explore/jams-panel"
import { EXPLORE_JAMS_FETCH_LIMIT, useJams } from "@/components/explore/jams-list"
import { usePaged } from "@/components/explore/use-paged"
import { ENGINE_OPTIONS, EXPERIENCE_OPTIONS, JAM_STYLE_OPTIONS, LANGUAGE_OPTIONS, ROLE_OPTIONS } from "@/lib/constants"
import { cn } from "@/lib/utils"

const TEAM_SORTS: TeamSort[] = ["starting", "recent", "spots"]

function parseTeamSort(raw: string | null): TeamSort {
  return TEAM_SORTS.includes(raw as TeamSort) ? (raw as TeamSort) : "starting"
}

export function HomeShell() {
  const searchParams = useSearchParams()
  const tabParam = searchParams.get("tab")
  const tab: ExploreTabId = tabParam === "jammers" || tabParam === "jams" ? tabParam : "squads"

  const [searchQuery, setSearchQuery] = useState("")
  const [engineFilter, setEngineFilter] = useState("all")
  const [roleFilter, setRoleFilter] = useState("all")
  const [levelFilter, setLevelFilter] = useState("all")
  const [languageFilter, setLanguageFilter] = useState("all")
  const [styleFilter, setStyleFilter] = useState("all")
  const [sort, setSort] = useState<TeamSort>("starting")
  const [resultsCount, setResultsCount] = useState<number | null>(null)
  const [facetCounts, setFacetCounts] = useState<ExploreFilterCounts | null>(null)
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)

  // INT-10: datasets for Explore sidebar live counts and the "Jammers looking for a squad" block below squads.
  const { players: availableJammers, state: jammersState, reload: reloadJammers } = useAvailableJammers()
  const mySquads = useMySquadOptions()
  const { jams, state: jamsState } = useJams(EXPLORE_JAMS_FETCH_LIMIT)
  const liveJamsCount = useMemo(() => {
    if (jamsState !== "ready") return null
    return jams.filter((j) => j.is_live).length
  }, [jams, jamsState])
  const jammersPaged = usePaged(availableJammers, 6, 4)

  // Sync URL to state on load and when URL changes
  useEffect(() => {
    const q = searchParams.get("q") ?? searchParams.get("search") ?? ""
    const engine = searchParams.get("engine") ?? "all"
    const role = searchParams.get("role") ?? "all"
    const level = searchParams.get("level") ?? "all"
    const language = searchParams.get("language") ?? "all"
    const style = searchParams.get("style") ?? "all"
    const sortParam = parseTeamSort(searchParams.get("sort"))
    setSearchQuery(q)
    setEngineFilter(engine)
    setRoleFilter(role)
    setLevelFilter(level)
    setLanguageFilter(language)
    setStyleFilter(style)
    setSort(sortParam)
  }, [searchParams])

  // Update URL when filters change (link sharing)
  const updateUrl = useCallback(
    (updates: { q?: string; engine?: string; role?: string; level?: string; language?: string; style?: string; sort?: TeamSort }) => {
      const params = new URLSearchParams(typeof window === "undefined" ? searchParams.toString() : window.location.search)
      const set = (key: string, val: string) => {
        if (val && val !== "all") params.set(key, val)
        else params.delete(key)
      }
      if (updates.q !== undefined) {
        set("q", updates.q)
        params.delete("search")
      }
      if (updates.engine !== undefined) set("engine", updates.engine)
      if (updates.role !== undefined) set("role", updates.role)
      if (updates.level !== undefined) set("level", updates.level)
      if (updates.language !== undefined) set("language", updates.language)
      if (updates.style !== undefined) set("style", updates.style)
      if (updates.sort !== undefined) {
        if (updates.sort && updates.sort !== "starting") params.set("sort", updates.sort)
        else params.delete("sort")
      }
      const qs = params.toString()
      window.history.replaceState(null, "", qs ? `${window.location.pathname}?${qs}` : window.location.pathname)
    },
    [searchParams],
  )

  const handleSearchChange = (val: string) => {
    setSearchQuery(val)
    updateUrl({ q: val })
  }

  const handleEngineChange = (val: string) => {
    setEngineFilter(val)
    updateUrl({ engine: val })
  }

  const handleRoleChange = (val: string) => {
    setRoleFilter(val)
    updateUrl({ role: val })
  }

  const handleLevelChange = (val: string) => {
    setLevelFilter(val)
    updateUrl({ level: val })
  }

  const handleLanguageChange = (val: string) => {
    setLanguageFilter(val)
    updateUrl({ language: val })
  }

  const handleStyleChange = (val: string) => {
    setStyleFilter(val)
    updateUrl({ style: val })
  }

  const handleSortChange = (next: TeamSort) => {
    setSort(next)
    updateUrl({ sort: next })
  }

  const hasActiveFilters =
    searchQuery !== "" ||
    engineFilter !== "all" ||
    roleFilter !== "all" ||
    levelFilter !== "all" ||
    languageFilter !== "all" ||
    styleFilter !== "all"

  const handleResetFilters = () => {
    setSearchQuery("")
    setEngineFilter("all")
    setRoleFilter("all")
    setLevelFilter("all")
    setLanguageFilter("all")
    setStyleFilter("all")
    const params = new URLSearchParams()
    if (sort !== "starting") params.set("sort", sort)
    const qs = params.toString()
    window.history.replaceState(null, "", qs ? `${window.location.pathname}?${qs}` : window.location.pathname)
  }

  const activeFilterChips: ActiveFilterChip[] = []
  if (searchQuery.trim()) activeFilterChips.push({ id: "q", label: `Search: ${searchQuery.trim()}` })
  if (engineFilter !== "all") {
    const engineLabel = ENGINE_OPTIONS.find((e) => e.value === engineFilter)?.label ?? engineFilter
    activeFilterChips.push({ id: "engine", label: engineLabel })
  }
  if (roleFilter !== "all") {
    const roleLabel = ROLE_OPTIONS.find((r) => r.value === roleFilter)?.label ?? roleFilter
    activeFilterChips.push({ id: "role", label: roleLabel })
  }
  if (levelFilter !== "all") {
    const levelLabel = EXPERIENCE_OPTIONS.find((l) => l.value === levelFilter)?.label ?? levelFilter
    activeFilterChips.push({ id: "level", label: levelLabel })
  }
  if (languageFilter !== "all") {
    const languageLabel = LANGUAGE_OPTIONS.find((l) => l.value === languageFilter)?.label ?? languageFilter
    activeFilterChips.push({ id: "language", label: languageLabel })
  }
  if (styleFilter !== "all") {
    const styleLabel = JAM_STYLE_OPTIONS.find((s) => s.value === styleFilter)?.label ?? styleFilter
    activeFilterChips.push({ id: "style", label: styleLabel })
  }

  const removeFilterChip = (id: string) => {
    if (id === "q") handleSearchChange("")
    if (id === "engine") handleEngineChange("all")
    if (id === "role") handleRoleChange("all")
    if (id === "level") handleLevelChange("all")
    if (id === "language") handleLanguageChange("all")
    if (id === "style") handleStyleChange("all")
  }

  const inAppShell = useIsInAppShell()
  const Main = inAppShell ? "div" : "main"

  const filterProps = {
    role: roleFilter,
    engine: engineFilter,
    language: languageFilter,
    sort,
    hasActiveFilters,
    counts: facetCounts,
    jammersCount: jammersState === "ready" ? availableJammers.length : null,
    jamsCount: liveJamsCount,
    onRoleChange: handleRoleChange,
    onEngineChange: handleEngineChange,
    onLanguageChange: handleLanguageChange,
    onSortChange: handleSortChange,
    onReset: handleResetFilters,
  }

  return (
    <div className={cn("flex flex-col", inAppShell ? "min-h-0" : "min-h-dvh")}>
      <Main className="flex-1" {...(!inAppShell ? { id: "main-content", tabIndex: -1 } : {})}>
        {/* Signed-out visitors keep the marketing hero; signed-in Explore gets the v4 heading and tabs. */}
        {!inAppShell ? <Hero /> : null}
        <ExploreHeader value={tab} asH2={!inAppShell} />

        {tab === "jammers" ? <JammersPanel /> : null}
        {tab === "jams" ? <JamsPanel /> : null}
        {tab === "squads" ? (
          <div role="tabpanel" id="explore-panel-squads" aria-labelledby="explore-tab-squads">
            <MySquadsRow />

            {/* INT-8 / INT-10: v4 two-column Explore (left filter column with live counts on desktop, drawer on mobile). */}
            <div className="mx-auto w-full max-w-7xl px-4 pb-16 pt-6 lg:px-6">
              <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-8">
                <aside aria-label="Squad filters" className="hidden min-w-0 lg:sticky lg:top-20 lg:block">
                  <ExploreFiltersV4 {...filterProps} />
                </aside>

                <div className="flex min-w-0 flex-col gap-5">
                  {/* Top bar: search, sort, and mobile filters button */}
                  <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 flex-1 sm:max-w-md">
                      <Search value={searchQuery} onChange={handleSearchChange} />
                    </div>
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <Sheet open={mobileFiltersOpen} onOpenChange={setMobileFiltersOpen}>
                        <SheetTrigger asChild>
                          <button
                            type="button"
                            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border/70 bg-background px-4 text-base font-bold text-foreground transition-colors hover:bg-muted/60 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal dark:border-white/[0.1] lg:hidden"
                          >
                            <SlidersHorizontal className="size-4 text-teal" aria-hidden />
                            <span>Filters</span>
                            {activeFilterChips.length > 0 ? (
                              <span className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-full bg-teal px-1.5 text-base font-extrabold tabular-nums text-teal-foreground">
                                {activeFilterChips.length}
                              </span>
                            ) : null}
                          </button>
                        </SheetTrigger>
                        <SheetContent side="left" className="flex w-[min(100vw-2rem,320px)] flex-col overflow-y-auto border-r border-border/60 bg-background p-5 dark:border-white/[0.08]">
                          <SheetHeader className="mb-4 p-0 text-left">
                            <SheetTitle className="text-xl font-extrabold text-foreground">Filter squads</SheetTitle>
                          </SheetHeader>
                          <ExploreFiltersV4
                            {...filterProps}
                            onSelectDone={() => setMobileFiltersOpen(false)}
                          />
                          <div className="mt-6 flex flex-col gap-2 border-t border-border/60 pt-4 dark:border-white/[0.07]">
                            {hasActiveFilters ? (
                              <button
                                type="button"
                                onClick={() => {
                                  handleResetFilters()
                                  setMobileFiltersOpen(false)
                                }}
                                className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-border/70 bg-background px-4 text-base font-bold text-foreground dark:border-white/[0.1]"
                              >
                                Reset filters
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => setMobileFiltersOpen(false)}
                              className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-teal px-4 text-base font-extrabold text-teal-foreground"
                            >
                              {resultsCount != null ? `Show ${resultsCount} squads` : "Show squads"}
                            </button>
                          </div>
                        </SheetContent>
                      </Sheet>

                      <Select value={sort} onValueChange={(value) => handleSortChange(value as TeamSort)}>
                        <SelectTrigger
                          aria-label="Sort squads"
                          className="min-h-11 w-full rounded-xl border-border/70 bg-background px-3 text-base font-bold dark:border-white/[0.1] sm:w-[220px]"
                        >
                          <SelectValue placeholder="Sort" />
                        </SelectTrigger>
                        <SelectContent className="rounded-xl">
                          <SelectItem value="starting">Sort: Starting soon</SelectItem>
                          <SelectItem value="recent">Sort: Recent</SelectItem>
                          <SelectItem value="spots">Sort: Open spots</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {/* Active filter chips + Clear filters */}
                  {activeFilterChips.length > 0 ? (
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <ActiveFilterChips chips={activeFilterChips} onRemove={removeFilterChip} />
                      <button
                        type="button"
                        onClick={handleResetFilters}
                        className="inline-flex min-h-11 items-center rounded-xl px-3 text-base font-bold text-teal underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                      >
                        Reset filters
                      </button>
                    </div>
                  ) : null}

                  <TeamGrid
                    searchQuery={searchQuery}
                    engineFilter={engineFilter}
                    roleFilter={roleFilter}
                    levelFilter={levelFilter}
                    languageFilter={languageFilter}
                    styleFilter={styleFilter}
                    sort={sort}
                    embedded
                    columns={3}
                    onReset={handleResetFilters}
                    onResultsCountChange={setResultsCount}
                    onFacetCountsChange={setFacetCounts}
                  />

                  {/* INT-10: v4 "Jammers looking for a squad" block below the squads grid (flat v4 JammerCard, no level/title). */}
                  <section aria-labelledby="explore-jammers-block-title" className="mt-6 min-w-0 border-t border-border/60 pt-8 dark:border-white/[0.07]">
                    <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                      <div className="flex min-w-0 items-baseline gap-2">
                        <h2 id="explore-jammers-block-title" className="text-xl font-extrabold text-foreground">
                          Jammers looking for a squad
                        </h2>
                        {jammersState === "ready" ? (
                          <span className="text-base font-bold tabular-nums text-muted-foreground">
                            {availableJammers.length}
                          </span>
                        ) : null}
                      </div>
                      <Link
                        href="/teams?tab=jammers"
                        className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-1 text-base font-bold text-teal hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                      >
                        <span>Browse all</span>
                        <ArrowRight className="size-4 shrink-0" aria-hidden />
                      </Link>
                    </div>

                    {jammersState === "ready" && availableJammers.length > 0 ? (
                      <>
                        <JammerGrid players={jammersPaged.slice} mySquads={mySquads} columns={3} />
                        <PagerA
                          page={jammersPaged.page}
                          pageCount={jammersPaged.pageCount}
                          onPageChange={jammersPaged.setPage}
                          label="Jammers looking for a squad pages"
                        />
                      </>
                    ) : (
                      <JammersStateBlock state={jammersState} hasFilters={false} onRetry={reloadJammers} />
                    )}
                  </section>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </Main>
    </div>
  )
}

