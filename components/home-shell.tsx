"use client"

/* eslint-disable react-hooks/set-state-in-effect */

import { useCallback, useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"
import { Hero } from "@/components/hero"
import { Search } from "@/components/search"
import { Filters } from "@/components/filters"
import { ActiveFilterChips, type ActiveFilterChip } from "@/components/active-filter-chips"
import { TeamGrid, type TeamSort } from "@/components/team-grid"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useIsInAppShell } from "@/components/app-shell/app-shell-context"
import { MySquadsRow } from "@/components/teams/my-squads-row"
import { ExploreHeader, type ExploreTabId } from "@/components/explore/explore-tabs"
import { JammersPanel } from "@/components/explore/jammers-panel"
import { JamsPanel } from "@/components/explore/jams-panel"
import { TeamGridPreview } from "@/components/explore/team-grid-preview"
import { ENGINE_OPTIONS, EXPERIENCE_OPTIONS, JAM_STYLE_OPTIONS, LANGUAGE_OPTIONS, ROLE_OPTIONS } from "@/lib/constants"
import { cn } from "@/lib/utils"

const TEAM_SORTS: TeamSort[] = ["recent", "starting", "spots"]

function parseTeamSort(raw: string | null): TeamSort {
  return TEAM_SORTS.includes(raw as TeamSort) ? (raw as TeamSort) : "recent"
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
  const [sort, setSort] = useState<TeamSort>("recent")
  const [resultsCount, setResultsCount] = useState<number | null>(null)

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
        if (updates.sort && updates.sort !== "recent") params.set("sort", updates.sort)
        else params.delete("sort")
      }
      const qs = params.toString()
      window.history.replaceState(null, "", qs ? `${window.location.pathname}?${qs}` : window.location.pathname)
    },
    [searchParams]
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
    if (sort !== "recent") params.set("sort", sort)
    const qs = params.toString()
    window.history.replaceState(null, "", qs ? `${window.location.pathname}?${qs}` : window.location.pathname)
  }

  const activeFilterChips: ActiveFilterChip[] = []
  if (searchQuery.trim()) activeFilterChips.push({ id: "q", label: `Search: ${searchQuery.trim()}` })
  if (engineFilter !== "all") {
    const engineLabel = ENGINE_OPTIONS.find((e) => e.value === engineFilter)?.label ?? engineFilter
    activeFilterChips.push({ id: "engine", label: `Engine: ${engineLabel}` })
  }
  if (roleFilter !== "all") {
    const roleLabel = ROLE_OPTIONS.find((r) => r.value === roleFilter)?.label ?? roleFilter
    activeFilterChips.push({ id: "role", label: `Role: ${roleLabel}` })
  }
  if (levelFilter !== "all") {
    const levelLabel = EXPERIENCE_OPTIONS.find((l) => l.value === levelFilter)?.label ?? levelFilter
    activeFilterChips.push({ id: "level", label: `Experience: ${levelLabel}` })
  }
  if (languageFilter !== "all") {
    const languageLabel = LANGUAGE_OPTIONS.find((l) => l.value === languageFilter)?.label ?? languageFilter
    activeFilterChips.push({ id: "language", label: `Language: ${languageLabel}` })
  }
  if (styleFilter !== "all") {
    const styleLabel = JAM_STYLE_OPTIONS.find((s) => s.value === styleFilter)?.label ?? styleFilter
    activeFilterChips.push({ id: "style", label: `Jam style: ${styleLabel}` })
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

  return (
    <div className={cn("flex flex-col", inAppShell ? "min-h-0" : "min-h-dvh")}>
      <Main className="flex-1" {...(!inAppShell ? { id: "main-content", tabIndex: -1 } : {})}>
        {/* Marketing hero stays on the site layout only; the app header already titles this page. */}
        {/* INT-2: signed-out visitors keep the marketing hero; signed-in Explore gets the v4 heading and tabs. */}
        {!inAppShell ? <Hero /> : null}
        <ExploreHeader value={tab} />

        {tab === "jammers" ? <JammersPanel /> : null}
        {tab === "jams" ? <JamsPanel /> : null}
        {tab === "squads" ? (
        <div role="tabpanel" id="explore-panel-squads" aria-labelledby="explore-tab-squads">

        {/* Signed-in users with squads: compact "My squads" chips, each opening its squad chat. */}
        <MySquadsRow />

        {/* Search + filters (in document flow — avoids covering team cards while scrolling) */}
        <div>
          <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-4 sm:gap-6 sm:py-6 lg:px-6">
            <div className="w-full max-w-xl">
              <Search
                value={searchQuery}
                onChange={handleSearchChange}
              />
            </div>
            <Filters
              engine={engineFilter}
              role={roleFilter}
              level={levelFilter}
              language={languageFilter}
              style={styleFilter}
              compact
              hasActiveFilters={hasActiveFilters}
              resultsCount={resultsCount ?? undefined}
              onEngineChange={handleEngineChange}
              onRoleChange={handleRoleChange}
              onLevelChange={handleLevelChange}
              onLanguageChange={handleLanguageChange}
              onStyleChange={handleStyleChange}
              onReset={handleResetFilters}
            />
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <ActiveFilterChips chips={activeFilterChips} onRemove={removeFilterChip} />
              <Select value={sort} onValueChange={(value) => {
                const next = value as TeamSort
                setSort(next)
                updateUrl({ sort: next })
              }}>
                <SelectTrigger aria-label="Sort squads" className="h-12 w-full rounded-lg border-border bg-transparent sm:w-[180px]">
                  <SelectValue placeholder="Sort" />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="recent">Recent</SelectItem>
                  <SelectItem value="starting">Starting soon</SelectItem>
                  <SelectItem value="spots">Open spots</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        {/* Results — team grid (includes personalized matches when logged in) */}
        <div className="pt-8">
          <TeamGrid
            searchQuery={searchQuery}
            engineFilter={engineFilter}
            roleFilter={roleFilter}
            levelFilter={levelFilter}
            languageFilter={languageFilter}
            styleFilter={styleFilter}
            sort={sort}
            onReset={handleResetFilters}
            onResultsCountChange={setResultsCount}
          />
        </div>
        </div>
        ) : null}
        {tab === "squads" ? <TeamGridPreview /> : null}
      </Main>
    </div>
  )
}
