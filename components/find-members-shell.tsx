"use client"

import { useState, useTransition } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useIsInAppShell } from "@/components/app-shell/app-shell-context"
import { cn } from "@/lib/utils"
import { Navbar } from "@/components/navbar"
import { JammersFiltersV4, type JammersBrowseMode } from "@/components/explore/jammers-filters-v4"
import { MembersGrid } from "@/components/members-grid"
import { DirectoryGrid } from "@/components/directory-grid"
import { ActiveFilterChips, type ActiveFilterChip } from "@/components/active-filter-chips"
import { SignedOutNotice } from "@/components/signed-out-notice"
import { Search, SlidersHorizontal, UserRoundSearch } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import {
  ENGINE_OPTIONS,
  EXPERIENCE_OPTIONS,
  LANGUAGE_OPTIONS,
  PROGRAMMING_LANGUAGE_OPTIONS,
  ROLE_OPTIONS,
} from "@/lib/constants"
import type { AvailablePlayerListItem, DirectoryJammerListItem } from "@/lib/queries"

export type MembersBrowseMode = JammersBrowseMode

type FindMembersShellProps = {
  initialMembers: AvailablePlayerListItem[]
  initialHasMore: boolean
  initialDirectory: DirectoryJammerListItem[]
  initialDirectoryHasMore: boolean
  initialMode?: MembersBrowseMode
  /** False for signed-out visitors: no jammer data, sign-in prompt instead. */
  signedIn?: boolean
}

export function FindMembersShell({
  initialMembers,
  initialHasMore,
  initialDirectory,
  initialDirectoryHasMore,
  initialMode = "available",
  signedIn = true,
}: FindMembersShellProps) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [isPending, startTransition] = useTransition()
  const [, setResultsCount] = useState<number | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)

  const mode: MembersBrowseMode =
    (searchParams.get("view") ?? initialMode) === "directory" ? "directory" : "available"
  const searchQuery = searchParams.get("q") ?? ""
  const roleFilter = searchParams.get("role") ?? "all"
  const engineFilter = searchParams.get("engine") ?? "all"
  const levelFilter = searchParams.get("level") ?? "all"
  const langFilter = searchParams.get("lang") ?? "all"
  const codeFilter = searchParams.get("code") ?? "all"
  const jamIdFilter = searchParams.get("jam_id") ?? ""
  const isDirectory = mode === "directory"

  const hasActiveFilters = isDirectory
    ? searchQuery !== "" ||
      roleFilter !== "all" ||
      engineFilter !== "all" ||
      levelFilter !== "all" ||
      langFilter !== "all" ||
      codeFilter !== "all"
    : searchQuery !== "" ||
      roleFilter !== "all" ||
      engineFilter !== "all" ||
      levelFilter !== "all" ||
      langFilter !== "all" ||
      codeFilter !== "all" ||
      jamIdFilter !== ""

  const activeFilterCount =
    (roleFilter !== "all" ? 1 : 0) +
    (engineFilter !== "all" ? 1 : 0) +
    (levelFilter !== "all" ? 1 : 0) +
    (langFilter !== "all" ? 1 : 0) +
    (codeFilter !== "all" ? 1 : 0) +
    (!isDirectory && jamIdFilter !== "" ? 1 : 0)

  const replaceUrlWithFilters = (updates: Record<string, string | null>) => {
    const nextParams = new URLSearchParams(searchParams.toString())
    Object.entries(updates).forEach(([key, value]) => {
      if (!value || value === "all") {
        nextParams.delete(key)
      } else {
        nextParams.set(key, value)
      }
    })

    nextParams.delete("offset")
    const query = nextParams.toString()
    startTransition(() => {
      router.push(query ? `${pathname}?${query}` : pathname)
    })
  }

  const handleResetFilters = () => {
    replaceUrlWithFilters({
      q: null,
      role: null,
      engine: null,
      level: null,
      lang: null,
      code: null,
      jam_id: null,
    })
  }

  const activeFilterChips: ActiveFilterChip[] = []
  if (searchQuery.trim()) activeFilterChips.push({ id: "q", label: `Search: ${searchQuery.trim()}` })
  if (roleFilter !== "all") {
    const roleLabel = ROLE_OPTIONS.find((r) => r.value === roleFilter)?.label ?? roleFilter
    activeFilterChips.push({ id: "role", label: `Role: ${roleLabel}` })
  }
  if (engineFilter !== "all") {
    const engineLabel = ENGINE_OPTIONS.find((e) => e.value === engineFilter)?.label ?? engineFilter
    activeFilterChips.push({ id: "engine", label: `Engine: ${engineLabel}` })
  }
  if (levelFilter !== "all") {
    const levelLabel = EXPERIENCE_OPTIONS.find((l) => l.value === levelFilter)?.label ?? levelFilter
    activeFilterChips.push({ id: "level", label: `Experience: ${levelLabel}` })
  }
  if (langFilter !== "all") {
    const langLabel = LANGUAGE_OPTIONS.find((l) => l.value === langFilter)?.label ?? langFilter
    activeFilterChips.push({ id: "lang", label: `Language: ${langLabel}` })
  }
  if (codeFilter !== "all") {
    const codeLabel = PROGRAMMING_LANGUAGE_OPTIONS.find((l) => l.value === codeFilter)?.label ?? codeFilter
    activeFilterChips.push({ id: "code", label: `Code: ${codeLabel}` })
  }

  const inAppShell = useIsInAppShell()
  const Main = inAppShell ? "div" : "main"

  const filterProps = {
    mode,
    role: roleFilter,
    engine: engineFilter,
    level: levelFilter,
    language: langFilter,
    programmingLanguage: codeFilter,
    hasActiveFilters,
    onModeChange: (next: JammersBrowseMode) =>
      replaceUrlWithFilters({ view: next === "directory" ? "directory" : null }),
    onRoleChange: (value: string) => replaceUrlWithFilters({ role: value }),
    onEngineChange: (value: string) => replaceUrlWithFilters({ engine: value }),
    onLevelChange: (value: string) => replaceUrlWithFilters({ level: value }),
    onLanguageChange: (value: string) => replaceUrlWithFilters({ lang: value }),
    onProgrammingLanguageChange: (value: string) => replaceUrlWithFilters({ code: value }),
    onReset: handleResetFilters,
  }

  return (
    <div className={cn("flex flex-col", inAppShell ? "min-h-0" : "min-h-dvh")}>
      <Navbar />
      <Main className="flex-1" {...(!inAppShell ? { id: "main-content", tabIndex: -1 } : {})}>
        <div
          className={cn(
            "mx-auto w-full max-w-7xl px-4 pb-16 lg:px-6 lg:pb-20",
            inAppShell ? "pt-4 lg:pt-6" : "pt-8 lg:pt-12",
          )}
        >
          {/* v4 Page header */}
          <header className="mb-6 flex min-w-0 flex-col gap-2">
            <h1 className="text-3xl font-extrabold tracking-tight text-foreground min-[901px]:text-4xl">
              Find jammers
            </h1>
            <p className="max-w-2xl text-base text-muted-foreground">
              {isDirectory
                ? "Browse every onboarded jammer. Filter by role, engine, and language, then invite them to your squad."
                : "Discover jammers who marked themselves available for upcoming jams, or switch to the full directory."}
            </p>
          </header>

          {/* v4 2-column layout: left filter sidebar on desktop (>=1024px) + main column */}
          <div className="grid min-w-0 gap-6 lg:grid-cols-[240px_minmax(0,1fr)] lg:items-start lg:gap-8">
            <aside aria-label="Jammer filters" className="hidden min-w-0 lg:sticky lg:top-20 lg:block">
              <JammersFiltersV4 {...filterProps} />
            </aside>

            <div className="flex min-w-0 flex-col gap-5">
              {/* Top controls: Available / Directory tabs + Search + Mobile Filters button */}
              <div className="flex min-w-0 flex-wrap items-center gap-3">
                <Tabs
                  value={mode}
                  onValueChange={(next) =>
                    replaceUrlWithFilters({ view: next === "directory" ? "directory" : null })
                  }
                >
                  <TabsList className="h-11 rounded-xl border border-border/70 bg-background p-1 dark:border-white/[0.1]">
                    <TabsTrigger
                      value="available"
                      aria-controls={undefined}
                      className="min-h-9 gap-2 rounded-lg px-3.5 text-base font-bold data-[state=active]:bg-teal data-[state=active]:text-teal-foreground"
                    >
                      <UserRoundSearch className="size-4" aria-hidden />
                      Available
                    </TabsTrigger>
                    <TabsTrigger
                      value="directory"
                      aria-controls={undefined}
                      className="min-h-9 gap-2 rounded-lg px-3.5 text-base font-bold data-[state=active]:bg-teal data-[state=active]:text-teal-foreground"
                    >
                      <UserRoundSearch className="size-4" aria-hidden />
                      Directory
                    </TabsTrigger>
                  </TabsList>
                </Tabs>

                <div className="relative flex min-w-0 flex-1 items-center overflow-hidden rounded-xl border border-border/70 bg-background focus-within:ring-2 focus-within:ring-ring dark:border-white/[0.1] sm:min-w-[14rem]">
                  <Search className="ml-3.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <label htmlFor="find-members-search" className="sr-only">
                    Search jammers by name
                  </label>
                  <Input
                    id="find-members-search"
                    name="q"
                    type="search"
                    autoComplete="off"
                    placeholder="Search jammers by name…"
                    value={searchQuery}
                    onChange={(e) => replaceUrlWithFilters({ q: e.target.value })}
                    className="h-11 border-0 bg-transparent px-3 text-base shadow-none ring-0 placeholder:text-muted-foreground focus-visible:ring-0"
                  />
                </div>

                {/* Mobile filter drawer trigger (< 1024px) */}
                <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
                  <SheetTrigger asChild>
                    <button
                      type="button"
                      className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-border/70 bg-background px-4 text-base font-bold text-foreground transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal dark:border-white/[0.1] lg:hidden"
                    >
                      <SlidersHorizontal className="size-4 text-teal" aria-hidden />
                      <span>Filters</span>
                      {activeFilterCount > 0 ? (
                        <span className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-full bg-teal px-1.5 text-base font-extrabold tabular-nums text-teal-foreground">
                          {activeFilterCount}
                        </span>
                      ) : null}
                    </button>
                  </SheetTrigger>
                  <SheetContent side="left" className="w-[300px] overflow-y-auto border-r border-border/60 bg-background p-5 sm:w-[340px] dark:border-white/[0.08]">
                    <SheetHeader className="mb-4 p-0 text-left">
                      <SheetTitle className="text-xl font-extrabold text-foreground">Filter jammers</SheetTitle>
                    </SheetHeader>
                    <JammersFiltersV4 {...filterProps} onSelectDone={() => setDrawerOpen(false)} />
                  </SheetContent>
                </Sheet>
              </div>

              {activeFilterChips.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2">
                  <ActiveFilterChips
                    chips={activeFilterChips}
                    onRemove={(id) => replaceUrlWithFilters({ [id]: null })}
                  />
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="inline-flex min-h-11 items-center rounded-xl px-3 text-base font-bold text-teal underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                  >
                    Reset filters
                  </button>
                </div>
              ) : null}

              {isDirectory && !signedIn ? (
                <SignedOutNotice
                  title="Sign in to browse the directory"
                  description="The jammer directory is only visible to signed-in members."
                  next="/find-members?view=directory"
                />
              ) : isDirectory ? (
                <DirectoryGrid
                  key={`${searchQuery}|${roleFilter}|${engineFilter}|${levelFilter}|${langFilter}|${codeFilter}`}
                  embedded
                  searchQuery={searchQuery}
                  roleFilter={roleFilter}
                  engineFilter={engineFilter}
                  levelFilter={levelFilter}
                  languageFilter={langFilter}
                  programmingLanguageFilter={codeFilter}
                  initialJammers={initialDirectory}
                  initialHasMore={initialDirectoryHasMore}
                  onResultsCountChange={setResultsCount}
                  onSwitchToAvailable={() => replaceUrlWithFilters({ view: null })}
                  onReset={handleResetFilters}
                />
              ) : (
                <MembersGrid
                  key={`${searchQuery}|${roleFilter}|${engineFilter}|${levelFilter}|${langFilter}|${codeFilter}|${jamIdFilter}`}
                  embedded
                  initialMembers={initialMembers}
                  initialHasMore={initialHasMore}
                  searchQuery={searchQuery}
                  roleFilter={roleFilter}
                  engineFilter={engineFilter}
                  levelFilter={levelFilter}
                  langFilter={langFilter}
                  programmingLanguageFilter={codeFilter}
                  jamIdFilter={jamIdFilter}
                  signedIn={signedIn}
                  onResultsCountChange={setResultsCount}
                  isRefreshing={isPending}
                  onSwitchToDirectory={() => replaceUrlWithFilters({ view: "directory" })}
                  onReset={handleResetFilters}
                />
              )}
            </div>
          </div>
        </div>
      </Main>
    </div>
  )
}

