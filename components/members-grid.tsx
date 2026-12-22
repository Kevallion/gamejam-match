"use client"

import { useEffect, useRef, useState } from "react"
import { useListScrollRestoration } from "@/hooks/use-list-scroll-restoration"
import Link from "next/link"
import { JammerCard, type SquadOption } from "@/components/player-card"
import { Button } from "@/components/ui/button"
import { LoaderCircle } from "lucide-react"
import { supabase } from "@/lib/supabase"
import { toast } from "sonner"
import { ROLE_STYLES } from "@/lib/constants"
import { loadMoreAvailablePlayers } from "@/app/actions/find-members-actions"
import type { AvailablePlayerListItem } from "@/lib/queries"
import { PagerA } from "@/components/ui/pager-a"
import { usePaged } from "@/components/explore/use-paged"
import { cn } from "@/lib/utils"

const PAGE_SIZE = 24

interface MembersGridProps {
  initialMembers: AvailablePlayerListItem[]
  initialHasMore: boolean
  searchQuery: string
  roleFilter: string
  engineFilter: string
  levelFilter: string
  langFilter?: string
  programmingLanguageFilter?: string
  jamIdFilter?: string
  onResultsCountChange?: (count: number) => void
  isRefreshing?: boolean
  onSwitchToDirectory?: () => void
  onReset?: () => void
  signedIn?: boolean
  embedded?: boolean
}

export function MembersGrid({
  initialMembers,
  initialHasMore,
  searchQuery = "",
  roleFilter = "all",
  engineFilter = "all",
  levelFilter = "all",
  langFilter = "all",
  programmingLanguageFilter = "all",
  jamIdFilter = "",
  onResultsCountChange,
  isRefreshing = false,
  onReset,
  signedIn = false,
  embedded = false,
}: MembersGridProps) {
  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    jamIdFilter.trim() !== "" ||
    [roleFilter, engineFilter, levelFilter, langFilter, programmingLanguageFilter].some((value) => value !== "all")
  const [members, setMembers] = useState<AvailablePlayerListItem[]>(initialMembers)
  const [mySquads, setMySquads] = useState<SquadOption[]>([])
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(initialHasMore)
  const offsetRef = useRef(initialMembers.length)

  useEffect(() => {
    setMembers(initialMembers)
    setHasMore(initialHasMore)
    offsetRef.current = initialMembers.length
  }, [initialMembers, initialHasMore])

  useEffect(() => {
    const init = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      const userId = session?.user?.id ?? null

      if (userId) {
        const { data: teamsData, error: teamsError } = await supabase
          .from("teams")
          .select("id, team_name, game_name, looking_for")
          .eq("user_id", userId)

        if (!teamsError && teamsData) {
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
              const userId = row.user_id as string | null
              if (!teamId || !userId) continue
              const list = memberIdsByTeam.get(teamId) ?? []
              list.push(userId)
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
      }
    }

    void init()
  }, [])

  const handleLoadMore = async () => {
    setLoadingMore(true)
    try {
      const result = await loadMoreAvailablePlayers({
        searchQuery,
        role: roleFilter,
        engine: engineFilter,
        experience: levelFilter,
        language: langFilter,
        programmingLanguage: programmingLanguageFilter,
        jamId: jamIdFilter,
        offset: offsetRef.current,
        limit: PAGE_SIZE,
      })

      if (result.error) {
        toast.error("Error loading profiles.", { description: result.error })
        setHasMore(false)
        return
      }

      setMembers((prev) => [...prev, ...result.players])
      setHasMore(result.hasMore)
      offsetRef.current = result.nextOffset
    } finally {
      setLoadingMore(false)
    }
  }

  useEffect(() => {
    onResultsCountChange?.(members.length)
  }, [members.length, onResultsCountChange])

  const paged = usePaged(members, 9, 4)
  useListScrollRestoration("members", members.length > 0)

  return (
    <section className={cn(embedded ? "min-w-0" : "px-4 pb-16 pt-4 sm:px-6 lg:pb-24")}>
      <div className={cn(embedded ? "w-full" : "mx-auto w-full max-w-6xl")}>
        <div className="mb-5 flex items-center justify-between">
          <p className="text-base text-muted-foreground" aria-live="polite">
            Showing <span className="font-bold tabular-nums text-foreground">{members.length}</span> available{" "}
            {members.length === 1 ? "jammer" : "jammers"}
          </p>
          {isRefreshing ? (
            <span className="inline-flex items-center gap-2 text-base text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" aria-hidden />
              Refreshing
            </span>
          ) : null}
        </div>

        {members.length === 0 ? (
          <div className="flex flex-col items-start gap-4 py-10">
            <p className="text-base font-semibold text-muted-foreground">
              {hasActiveFilters
                ? "No available jammers match your current filters."
                : "No jammers have posted availability yet. Post yours so squads can find you."}
            </p>
            {onReset && hasActiveFilters ? (
              <button
                type="button"
                onClick={onReset}
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-teal bg-teal px-5 text-base font-extrabold text-teal-foreground transition-colors hover:bg-teal/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
              >
                Reset filters
              </button>
            ) : (
              <Link
                href={signedIn ? "/dashboard?tab=availability&new=1" : "/create-profile"}
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-teal bg-teal px-5 text-base font-extrabold text-teal-foreground transition-colors hover:bg-teal/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
              >
                Post availability
              </Link>
            )}
          </div>
        ) : (
          <ul className="app-card-grid grid w-full list-none grid-cols-1 items-stretch gap-4 p-0 sm:grid-cols-2 xl:grid-cols-3">
            {paged.slice.map((jammer) => (
              <li key={jammer.availabilityPostId ?? jammer.id} className="h-full min-h-0 min-w-0">
                <JammerCard
                  player={jammer}
                  mySquads={mySquads}
                />
              </li>
            ))}
          </ul>
        )}

        {paged.pageCount > 1 ? (
          <div className="mt-6">
            <PagerA page={paged.page} pageCount={paged.pageCount} onPageChange={paged.setPage} label="Available jammers" />
          </div>
        ) : null}

        {hasMore && paged.page === paged.pageCount && (
          <div className="mt-10 flex justify-center">
            <Button
              variant="outline"
              onClick={handleLoadMore}
              disabled={loadingMore || isRefreshing}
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

