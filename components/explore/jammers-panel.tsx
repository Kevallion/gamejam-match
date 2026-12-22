"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { Cpu, Hand, SlidersHorizontal, UsersRound } from "lucide-react"
import { JammerCard, type SquadOption } from "@/components/player-card"
import { TagMark } from "@/components/tag-icon"
import { shortLanguageCode } from "@/components/team-card"
import { ActiveFilterChips, type ActiveFilterChip } from "@/components/active-filter-chips"
import { Skeleton } from "@/components/ui/skeleton"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { PagerA } from "@/components/ui/pager-a"
import { usePaged } from "@/components/explore/use-paged"
import { ENGINE_OPTIONS, LANGUAGE_OPTIONS, ROLE_OPTIONS, engineOptionKey } from "@/lib/constants"
import { supabase } from "@/lib/supabase"
import { loadMoreAvailablePlayers } from "@/app/actions/find-members-actions"
import type { AvailablePlayerListItem } from "@/lib/queries"
import { cn } from "@/lib/utils"

type LoadState = "loading" | "ready" | "error"

const STEP = 48

const FILTER_ITEM =
  "flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-base transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"

/** Loads every available jammer through the existing public read action (no new data). */
export function useAvailableJammers() {
  const [players, setPlayers] = useState<AvailablePlayerListItem[]>([])
  const [state, setState] = useState<LoadState>("loading")
  const load = useCallback(async () => {
    setState("loading")
    const all: AvailablePlayerListItem[] = []
    let offset = 0
    try {
      for (let i = 0; i < 40; i++) {
        const result = await loadMoreAvailablePlayers({ offset, limit: STEP })
        if (result.error) {
          setState("error")
          return
        }
        all.push(...result.players)
        if (!result.hasMore) break
        offset = result.nextOffset
      }
    } catch {
      setState("error")
      return
    }
    setPlayers(all)
    setState("ready")
  }, [])
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
  }, [load])
  return { players, state, reload: load }
}

/** Squads of the signed-in user, for the invite action on jammer cards (same read as the jammers grid). */
export function useMySquadOptions() {
  const [squads, setSquads] = useState<SquadOption[]>([])
  useEffect(() => {
    let cancelled = false
    const run = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      const uid = session?.user?.id
      if (!uid) return
      const { data } = await supabase
        .from("teams")
        .select("id, team_name, game_name")
        .eq("user_id", uid)
        .gt("expires_at", new Date().toISOString())
      if (!cancelled && data) {
        setSquads(data.map((t) => ({ id: t.id as string, team_name: (t.team_name as string | null) ?? "Untitled Squad", game_name: (t.game_name as string | null) ?? undefined })))
      }
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [])
  return squads
}

export function JammerGrid({
  players,
  mySquads,
  columns = 4,
}: {
  players: AvailablePlayerListItem[]
  mySquads: SquadOption[]
  columns?: 3 | 4
}) {
  return (
    <ul
      className={cn(
        "app-card-grid grid w-full list-none grid-cols-1 items-stretch gap-4 p-0 sm:grid-cols-2",
        columns === 3 ? "xl:grid-cols-3" : "lg:grid-cols-3 xl:grid-cols-4",
      )}
    >
      {players.map((player) => (
        <li key={player.id} className="h-full min-h-0 min-w-0">
          <JammerCard player={player} mySquads={mySquads} />
        </li>
      ))}
    </ul>
  )
}

export function JammersStateBlock({
  state,
  onRetry,
  hasFilters = false,
  onResetFilters,
}: {
  state: LoadState
  onRetry: () => void
  hasFilters?: boolean
  onResetFilters?: () => void
}) {
  if (state === "loading") {
    return (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label="Loading jammers">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-44 rounded-2xl" />
        ))}
      </div>
    )
  }
  const error = state === "error"
  return (
    <div className="flex flex-col items-start gap-4 py-10">
      <p className="text-base font-semibold text-muted-foreground">
        {error
          ? "We couldn't load jammers right now. Check your connection and try again."
          : hasFilters
            ? "No jammers match your current filters."
            : "No jammers are available right now. Post your availability so squads can find you."}
      </p>
      {error ? (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-teal bg-teal px-5 text-base font-extrabold text-teal-foreground transition-colors hover:bg-teal/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
        >
          Try again
        </button>
      ) : hasFilters && onResetFilters ? (
        <button
          type="button"
          onClick={onResetFilters}
          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-teal bg-teal px-5 text-base font-extrabold text-teal-foreground transition-colors hover:bg-teal/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
        >
          Reset filters
        </button>
      ) : (
        <Link
          href="/dashboard?tab=availability"
          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border/70 bg-background px-5 text-base font-extrabold text-foreground transition-colors hover:border-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal dark:border-white/[0.1]"
        >
          Post availability
        </Link>
      )}
    </div>
  )
}

type JammerFacetCounts = {
  all: number
  roles: Record<string, number>
  engines: Record<string, number>
  languages: Record<string, number>
}

function JammerFilterCount({ value }: { value: number | null | undefined }) {
  if (value == null) return null
  return (
    <span className="ml-auto shrink-0 text-base font-bold tabular-nums text-muted-foreground">
      {value}
    </span>
  )
}

function ExploreJammersSidebar({
  role,
  engine,
  language,
  hasFilters,
  counts,
  onRoleChange,
  onEngineChange,
  onLanguageChange,
  onReset,
  onSelectDone,
}: {
  role: string
  engine: string
  language: string
  hasFilters: boolean
  counts?: JammerFacetCounts | null
  onRoleChange: (val: string) => void
  onEngineChange: (val: string) => void
  onLanguageChange: (val: string) => void
  onReset: () => void
  onSelectDone?: () => void
}) {
  const toggle = (current: string, value: string, apply: (v: string) => void) => {
    apply(current === value ? "all" : value)
    onSelectDone?.()
  }

  return (
    <div className="flex min-w-0 flex-col divide-y divide-border/60 dark:divide-white/[0.07]">
      {/* Availability */}
      <div className="flex flex-col gap-1 pb-5" role="group" aria-label="Availability">
        <div className="mb-1 flex items-center justify-between px-3">
          <p className="text-base font-extrabold text-foreground">Availability</p>
          {hasFilters ? (
            <button
              type="button"
              onClick={() => {
                onReset()
                onSelectDone?.()
              }}
              className="inline-flex min-h-11 items-center rounded-lg px-2 text-base font-bold text-teal underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
            >
              Reset
            </button>
          ) : null}
        </div>
        <button
          type="button"
          aria-pressed={!hasFilters}
          onClick={() => {
            onReset()
            onSelectDone?.()
          }}
          className={cn(
            FILTER_ITEM,
            !hasFilters
              ? "bg-teal/15 font-extrabold text-foreground"
              : "font-semibold text-muted-foreground hover:bg-muted/50 hover:text-foreground",
          )}
        >
          <Hand className="size-4 shrink-0 text-teal" aria-hidden />
          <span className="min-w-0 flex-1 truncate">Available now</span>
          <JammerFilterCount value={counts?.all} />
        </button>
        <Link
          href="/find-members?view=directory"
          onClick={onSelectDone}
          className={cn(
            FILTER_ITEM,
            "font-semibold text-muted-foreground hover:bg-muted/50 hover:text-foreground",
          )}
        >
          <UsersRound className="size-4 shrink-0 text-teal" aria-hidden />
          <span className="min-w-0 flex-1 truncate">Full directory</span>
        </Link>
      </div>

      {/* Role */}
      <div className="flex flex-col gap-1 py-5" role="group" aria-label="Role">
        <p className="mb-1 px-3 text-base font-extrabold text-foreground">Role</p>
        {ROLE_OPTIONS.map((opt) => {
          const active = role === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={active}
              onClick={() => toggle(role, opt.value, onRoleChange)}
              className={cn(
                FILTER_ITEM,
                active
                  ? "bg-teal/15 font-extrabold text-foreground"
                  : "font-semibold text-muted-foreground hover:bg-muted/50 hover:text-foreground",
              )}
            >
              <TagMark kind="role" value={opt.value} size="xs" />
              <span className="min-w-0 flex-1 truncate">{opt.label}</span>
              <JammerFilterCount value={counts ? (counts.roles[opt.value] ?? 0) : null} />
            </button>
          )
        })}
      </div>

      {/* Engine */}
      <div className="flex flex-col gap-1 py-5" role="group" aria-label="Engine">
        <p className="mb-1 px-3 text-base font-extrabold text-foreground">Engine</p>
        {ENGINE_OPTIONS.map((opt) => {
          const active = engine === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={active}
              onClick={() => toggle(engine, opt.value, onEngineChange)}
              className={cn(
                FILTER_ITEM,
                active
                  ? "bg-teal/15 font-extrabold text-foreground"
                  : "font-semibold text-muted-foreground hover:bg-muted/50 hover:text-foreground",
              )}
            >
              {opt.value === "pico8" || opt.value === "custom" ? (
                <span aria-hidden="true" className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-muted/40 text-muted-foreground">
                  <Cpu className="size-3.5" />
                </span>
              ) : (
                <TagMark kind="engine" value={opt.value} size="xs" />
              )}
              <span className="min-w-0 flex-1 truncate">{opt.label}</span>
              <JammerFilterCount value={counts ? (counts.engines[opt.value] ?? 0) : null} />
            </button>
          )
        })}
      </div>

      {/* Language */}
      <div className="flex flex-col gap-1 pt-5" role="group" aria-label="Language">
        <p className="mb-1 px-3 text-base font-extrabold text-foreground">Language</p>
        {LANGUAGE_OPTIONS.map((opt) => {
          const active = language === opt.value
          const code = shortLanguageCode(opt.value)
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={active}
              onClick={() => toggle(language, opt.value, onLanguageChange)}
              className={cn(
                FILTER_ITEM,
                active
                  ? "bg-teal/15 font-extrabold text-foreground"
                  : "font-semibold text-muted-foreground hover:bg-muted/50 hover:text-foreground",
              )}
            >
              <span className="inline-flex w-7 shrink-0 items-center justify-center text-base font-extrabold text-teal">
                {code || opt.value.slice(0, 2).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1 truncate">{opt.label}</span>
              <JammerFilterCount value={counts ? (counts.languages[opt.value] ?? 0) : null} />
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Explore › Jammers: v4 2-column layout keeping the left filter sidebar visible (role, engine, language, availability) + pager A. */
export function JammersPanel() {
  const { players, state, reload } = useAvailableJammers()
  const mySquads = useMySquadOptions()
  const [role, setRole] = useState("all")
  const [engine, setEngine] = useState("all")
  const [language, setLanguage] = useState("all")
  const [drawerOpen, setDrawerOpen] = useState(false)

  const filtered = useMemo(() => {
    return players.filter((player) => {
      if (role !== "all") {
        const pRole = (player.role?.key || player.role?.label || "").trim().toLowerCase()
        if (pRole !== role) return false
      }
      if (engine !== "all") {
        const pEng = engineOptionKey(player.engine)
        if (pEng !== engine) return false
      }
      if (language !== "all") {
        const pLang = (player.language || "").trim().toLowerCase()
        if (pLang !== language && shortLanguageCode(player.language).toLowerCase() !== shortLanguageCode(language).toLowerCase()) return false
      }
      return true
    })
  }, [players, role, engine, language])

  const hasFilters = role !== "all" || engine !== "all" || language !== "all"
  const activeCount = (role !== "all" ? 1 : 0) + (engine !== "all" ? 1 : 0) + (language !== "all" ? 1 : 0)
  const reset = () => {
    setRole("all")
    setEngine("all")
    setLanguage("all")
  }

  const chips: ActiveFilterChip[] = []
  if (role !== "all") {
    chips.push({ id: "role", label: `Role: ${ROLE_OPTIONS.find((r) => r.value === role)?.label ?? role}` })
  }
  if (engine !== "all") {
    chips.push({ id: "engine", label: `Engine: ${ENGINE_OPTIONS.find((e) => e.value === engine)?.label ?? engine}` })
  }
  if (language !== "all") {
    chips.push({ id: "language", label: `Language: ${LANGUAGE_OPTIONS.find((l) => l.value === language)?.label ?? language}` })
  }

  const paged = usePaged(filtered, 9, 4)

  const counts = useMemo<JammerFacetCounts | null>(() => {
    if (state !== "ready") return null
    const roles: Record<string, number> = {}
    for (const opt of ROLE_OPTIONS) {
      roles[opt.value] = players.filter((pl) => (pl.role?.key || pl.role?.label || "").trim().toLowerCase() === opt.value.toLowerCase()).length
    }
    const engines: Record<string, number> = {}
    for (const opt of ENGINE_OPTIONS) {
      engines[opt.value] = players.filter((pl) => engineOptionKey(pl.engine) === opt.value).length
    }
    const languages: Record<string, number> = {}
    for (const opt of LANGUAGE_OPTIONS) {
      languages[opt.value] = players.filter((pl) => pl.language?.toLowerCase() === opt.value.toLowerCase()).length
    }
    return { all: players.length, roles, engines, languages }
  }, [players, state])

  const sidebarProps = {
    role,
    engine,
    language,
    hasFilters,
    counts,
    onRoleChange: setRole,
    onEngineChange: setEngine,
    onLanguageChange: setLanguage,
    onReset: reset,
  }

  return (
    <section
      role="tabpanel"
      id="explore-panel-jammers"
      aria-labelledby="explore-tab-jammers"
      className="mx-auto w-full max-w-7xl px-4 pb-16 pt-6 lg:px-6"
    >
      <div className="grid min-w-0 gap-6 lg:grid-cols-[240px_minmax(0,1fr)] lg:items-start lg:gap-8">
        <aside aria-label="Jammer filters" className="hidden min-w-0 lg:sticky lg:top-20 lg:block">
          <ExploreJammersSidebar {...sidebarProps} />
        </aside>

        <div className="flex min-w-0 flex-col gap-5">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-2xl font-extrabold text-foreground">Jammers looking for a squad</h2>
            {state === "ready" ? (
              <span className="text-base font-bold tabular-nums text-muted-foreground" aria-live="polite">
                {filtered.length}
              </span>
            ) : null}

            <div className="ml-auto flex items-center gap-3">
              <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
                <SheetTrigger asChild>
                  <button
                    type="button"
                    className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-border/70 bg-background px-4 text-base font-bold text-foreground transition-colors hover:bg-muted/60 active:opacity-85 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal dark:border-white/[0.1] lg:hidden"
                  >
                    <SlidersHorizontal className="size-4 text-teal" aria-hidden />
                    <span>Filters</span>
                    {activeCount > 0 ? (
                      <span className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-full bg-teal px-1.5 text-base font-extrabold tabular-nums text-teal-foreground">
                        {activeCount}
                      </span>
                    ) : null}
                  </button>
                </SheetTrigger>
                <SheetContent side="left" className="w-[300px] overflow-y-auto border-r border-border/60 bg-background p-5 sm:w-[340px] dark:border-white/[0.08]">
                  <SheetHeader className="mb-4 p-0 text-left">
                    <SheetTitle className="text-xl font-extrabold text-foreground">Filter jammers</SheetTitle>
                  </SheetHeader>
                  <ExploreJammersSidebar {...sidebarProps} onSelectDone={() => setDrawerOpen(false)} />
                </SheetContent>
              </Sheet>

              <Link
                href="/find-members?view=directory"
                className="inline-flex min-h-11 items-center text-base font-bold text-teal underline-offset-4 hover:underline"
              >
                Directory
              </Link>
            </div>
          </div>

          {chips.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <ActiveFilterChips
                chips={chips}
                onRemove={(id) => {
                  if (id === "role") setRole("all")
                  if (id === "engine") setEngine("all")
                  if (id === "language") setLanguage("all")
                }}
              />
              <button
                type="button"
                onClick={reset}
                className="inline-flex min-h-11 items-center rounded-xl px-3 text-base font-bold text-teal underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
              >
                Reset filters
              </button>
            </div>
          ) : null}

          {state !== "ready" || filtered.length === 0 ? (
            <JammersStateBlock state={state} onRetry={reload} hasFilters={hasFilters} onResetFilters={reset} />
          ) : (
            <>
              <JammerGrid players={paged.slice} mySquads={mySquads} columns={3} />
              <PagerA page={paged.page} pageCount={paged.pageCount} onPageChange={paged.setPage} label="Jammers" />
            </>
          )}
        </div>
      </div>
    </section>
  )
}

