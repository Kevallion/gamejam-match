"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useListScrollRestoration } from "@/hooks/use-list-scroll-restoration"
import { type JammerCardData, type SquadOption } from "@/components/player-card"
import { DirectoryCard } from "@/components/directory-card"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { LoaderCircle } from "lucide-react"
import { supabase } from "@/lib/supabase"
import { toast } from "sonner"
import { ROLE_STYLES } from "@/lib/constants"
import { loadDirectoryJammers } from "@/app/actions/directory-actions"
import type { DirectoryJammerListItem } from "@/lib/queries"
import { PagerA } from "@/components/ui/pager-a"
import { usePaged } from "@/components/explore/use-paged"
import { cn } from "@/lib/utils"

const PAGE_SIZE = 24

type DirectoryGridProps = {
  searchQuery: string
  roleFilter: string
  engineFilter: string
  levelFilter?: string
  languageFilter: string
  programmingLanguageFilter?: string
  initialJammers: DirectoryJammerListItem[]
  initialHasMore: boolean
  onResultsCountChange?: (count: number) => void
  onSwitchToAvailable?: () => void
  onReset?: () => void
  embedded?: boolean
}

function toCardData(jammer: DirectoryJammerListItem): JammerCardData {
  return {
    id: jammer.id,
    username: jammer.username,
    avatar_url: jammer.avatar_url,
    role: jammer.role,
    level: jammer.level,
    jamStyle: jammer.jamStyle,
    engine: jammer.engine,
    bio: jammer.bio,
    language: jammer.language,
    portfolio_link: jammer.portfolio_link,
    jam: jammer.jam
      ? { title: jammer.jam.title, url: jammer.jam.url ?? undefined }
      : undefined,
    jammerTitle: jammer.jammerTitle,
    jammerLevel: jammer.jammerLevel,
    kudosCounts: jammer.kudosCounts,
    programmingLanguages: jammer.programmingLanguages,
  }
}

export function DirectoryGrid({
  searchQuery = "",
  roleFilter = "all",
  engineFilter = "all",
  levelFilter = "all",
  languageFilter = "all",
  programmingLanguageFilter = "all",
  initialJammers,
  initialHasMore,
  onResultsCountChange,
  onSwitchToAvailable,
  onReset,
  embedded = false,
}: DirectoryGridProps) {
  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    [roleFilter, engineFilter, levelFilter, languageFilter, programmingLanguageFilter].some((value) => value !== "all")
  const [jammers, setJammers] = useState<DirectoryJammerListItem[]>(initialJammers)
  const [mySquads, setMySquads] = useState<SquadOption[]>([])
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(initialHasMore)
  const offsetRef = useRef(initialJammers.length)
  const filtersKeyRef = useRef("")

  const [debouncedSearch, setDebouncedSearch] = useState(searchQuery)
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery), 250)
    return () => clearTimeout(timer)
  }, [searchQuery])

  const fetchPage = useCallback(
    async (from: number, append: boolean) => {
      const result = await loadDirectoryJammers({
        searchQuery: debouncedSearch,
        role: roleFilter,
        engine: engineFilter,
        experience: levelFilter,
        language: languageFilter,
        programmingLanguage: programmingLanguageFilter,
        offset: from,
        limit: PAGE_SIZE,
      })

      if (result.error) {
        if (!append) setJammers([])
        setHasMore(false)
        toast.error("Error loading directory.", { description: result.error })
        return
      }

      setJammers((prev) => (append ? [...prev, ...result.jammers] : result.jammers))
      setHasMore(result.hasMore)
      offsetRef.current = result.nextOffset
    },
    [debouncedSearch, roleFilter, engineFilter, levelFilter, languageFilter, programmingLanguageFilter],
  )

  useEffect(() => {
    const key = `${debouncedSearch}|${roleFilter}|${engineFilter}|${levelFilter}|${languageFilter}|${programmingLanguageFilter}`
    const isFirstMount = filtersKeyRef.current === ""
    filtersKeyRef.current = key

    if (isFirstMount) {
      onResultsCountChange?.(initialJammers.length)
      return
    }

    let cancelled = false
    const run = async () => {
      setLoading(true)
      await fetchPage(0, false)
      if (!cancelled) setLoading(false)
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [
    debouncedSearch,
    roleFilter,
    engineFilter,
    levelFilter,
    languageFilter,
    programmingLanguageFilter,
    fetchPage,
    initialJammers.length,
    onResultsCountChange,
  ])

  useEffect(() => {
    onResultsCountChange?.(jammers.length)
  }, [jammers.length, onResultsCountChange])

  useEffect(() => {
    const initSquads = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      const userId = session?.user?.id ?? null
      if (!userId) return

      const { data: teamsData, error: teamsError } = await supabase
        .from("teams")
        .select("id, team_name, game_name, looking_for")
        .eq("user_id", userId)

      if (teamsError || !teamsData) return

      type TeamMiniRow = {
        id: string
        team_name: string | null
        game_name: string | null
        looking_for: unknown
      }
      type LookingForRole = { role?: string | null }

      const teamIds = (teamsData as TeamMiniRow[]).map((team) => team.id)
      const memberIdsByTeam = new Map<string, string[]>()
      if (teamIds.length > 0) {
        const { data: memberRows } = await supabase
          .from("team_members")
          .select("team_id, user_id")
          .in("team_id", teamIds)
        for (const row of memberRows ?? []) {
          const teamId = row.team_id as string | null
          const memberId = row.user_id as string | null
          if (!teamId || !memberId) continue
          const list = memberIdsByTeam.get(teamId) ?? []
          list.push(memberId)
          memberIdsByTeam.set(teamId, list)
        }
      }

      const squads: SquadOption[] = (teamsData as TeamMiniRow[]).map((t) => {
        const parsedRoles: LookingForRole[] = Array.isArray(t.looking_for)
          ? (t.looking_for as LookingForRole[])
          : []
        const needed_roles = parsedRoles.map((r) => {
          const roleKey = (r.role ?? "").trim().toLowerCase()
          const known = ROLE_STYLES[roleKey]
          if (known) return { key: roleKey, ...known }
          return {
            key: roleKey || "other",
            ...ROLE_STYLES.other,
            label: r.role || ROLE_STYLES.other.label,
          }
        })
        return {
          id: t.id,
          team_name: t.team_name ?? "Untitled squad",
          game_name: t.game_name ?? undefined,
          needed_roles,
          memberIds: memberIdsByTeam.get(t.id) ?? [],
        }
      })
      setMySquads(squads)
    }

    void initSquads()
  }, [])

  const handleLoadMore = async () => {
    setLoadingMore(true)
    await fetchPage(offsetRef.current, true)
    setLoadingMore(false)
  }

  const paged = usePaged(jammers, 9, 4)
  useListScrollRestoration("directory", !loading && jammers.length > 0)

  if (loading) {
    return (
      <section
        className={cn(embedded ? "min-w-0" : "px-4 pb-16 pt-4 sm:px-6 lg:pb-24")}
        aria-busy="true"
        aria-label="Loading directory"
      >
        <div className={cn(embedded ? "w-full" : "mx-auto w-full max-w-6xl")}>
          <div className="mb-4">
            <Skeleton className="h-5 w-56 rounded-md" />
          </div>
          <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 9 }).map((_, i) => (
              <div
                key={i}
                className="flex flex-col gap-4 rounded-xl border border-border/60 bg-card/40 p-4 sm:p-6"
              >
                <div className="flex items-center gap-4">
                  <Skeleton className="size-12 shrink-0 rounded-full" />
                  <div className="flex flex-1 flex-col gap-2">
                    <Skeleton className="h-5 w-3/5 max-w-[180px]" />
                    <Skeleton className="h-4 w-2/5 max-w-[120px]" />
                  </div>
                </div>
                <Skeleton className="h-16 w-full rounded-lg" />
              </div>
            ))}
          </div>
        </div>
      </section>
    )
  }

  return (
    <section className={cn(embedded ? "min-w-0" : "px-4 pb-16 pt-4 sm:px-6 lg:pb-24")}>
      <div className={cn(embedded ? "w-full" : "mx-auto w-full max-w-6xl")}>
        <div className="mb-5 flex items-center justify-between">
          <p className="text-base text-muted-foreground" aria-live="polite">
            Showing <span className="font-bold tabular-nums text-foreground">{jammers.length}</span>{" "}
            {jammers.length === 1 ? "jammer" : "jammers"} in the directory
          </p>
        </div>

        {jammers.length === 0 ? (
          <div className="flex flex-col items-start gap-4 py-10">
            <p className="text-base font-semibold text-muted-foreground">
              {hasActiveFilters
                ? "No jammers match your current filters."
                : "No jammers in the directory yet."}
            </p>
            {onReset && hasActiveFilters ? (
              <button
                type="button"
                onClick={onReset}
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-teal bg-teal px-5 text-base font-extrabold text-teal-foreground transition-colors hover:bg-teal/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
              >
                Reset filters
              </button>
            ) : onSwitchToAvailable ? (
              <button
                type="button"
                onClick={onSwitchToAvailable}
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border/70 bg-background px-5 text-base font-extrabold text-foreground transition-colors hover:border-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal dark:border-white/[0.1]"
              >
                Browse available jammers
              </button>
            ) : null}
          </div>
        ) : (
          <ul className="app-card-grid grid w-full list-none grid-cols-1 items-stretch gap-4 p-0 sm:grid-cols-2 xl:grid-cols-3">
            {paged.slice.map((jammer) => (
              <li key={jammer.id} className="h-full min-h-0 min-w-0">
                <DirectoryCard player={toCardData(jammer)} mySquads={mySquads} />
              </li>
            ))}
          </ul>
        )}

        {paged.pageCount > 1 ? (
          <div className="mt-6">
            <PagerA page={paged.page} pageCount={paged.pageCount} onPageChange={paged.setPage} label="Directory jammers" />
          </div>
        ) : null}

        {hasMore && paged.page === paged.pageCount && (
          <div className="mt-10 flex justify-center">
            <Button
              variant="outline"
              onClick={handleLoadMore}
              disabled={loadingMore}
              className="gap-2 rounded-xl"
            >
              {loadingMore ? (
                <>
                  <LoaderCircle className="size-4 animate-spin" />
                  Loading…
                </>
              ) : (
                "Load more jammers"
              )}
            </Button>
          </div>
        )}
      </div>
    </section>
  )
}

