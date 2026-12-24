"use client"

/* eslint-disable react-hooks/set-state-in-effect */

import { useCallback, useEffect, useMemo, useState } from "react"
import { useListScrollRestoration } from "@/hooks/use-list-scroll-restoration"
import Link from "next/link"
import { TeamCard, type TeamCardData } from "@/components/team-card"
import type { AccentColor, CardStyle } from "@/lib/team-style-schema"
import { normalizeAccentColor, normalizeCardStyle, normalizeListingTags } from "@/lib/team-style-ui"
import { Skeleton } from "@/components/ui/skeleton"
import { getRecommendedTeams } from "@/lib/matchmaking"
import { supabase } from "@/lib/supabase"
import { fetchPublicProfileDisplays } from "@/lib/public-profile-displays"
import { TEAMS_READABLE_COLUMNS } from "@/lib/team-discord"
import { anonymousMemberRows, fetchTeamMemberCounts } from "@/lib/team-member-counts"
import { PagerA } from "@/components/ui/pager-a"
import { usePaged } from "@/components/explore/use-paged"
import { toast } from "sonner"
import { ENGINE_OPTIONS, EXPERIENCE_STYLES, JAM_STYLE_STYLES, LANGUAGE_OPTIONS, ROLE_OPTIONS, ROLE_STYLES } from "@/lib/constants"

const PAGE_SIZE = 24

export type TeamSort = "recent" | "starting" | "spots"

export type ExploreFilterCounts = {
  all: number
  recruiting: number
  roles: Record<string, number>
  engines: Record<string, number>
  languages: Record<string, number>
}

interface TeamGridProps {
  searchQuery: string
  engineFilter: string
  roleFilter: string
  levelFilter: string
  languageFilter: string
  styleFilter?: string
  sort?: TeamSort
  onReset?: () => void
  onResultsCountChange?: (count: number) => void
  /** INT-10: live counts for the Explore left filter column (computed from the loaded dataset). */
  onFacetCountsChange?: (counts: ExploreFilterCounts) => void
  /** INT-7: key for the saved scroll position (the home Squads tab must not reuse the /teams one). */
  scrollRestoreKey?: string
  /** INT-8: omit outer container gutters when embedded inside Explore's two-column layout. */
  embedded?: boolean
  /** INT-8: desktop grid columns (3 beside filters on Explore, 4 on wide full-width Home). */
  columns?: 3 | 4
}

type RawRoleEntry = { role?: string | null; level?: string | null }

type TeamRowDb = {
  id: string
  user_id: string
  team_name: string | null
  game_name: string | null
  engine: string | null
  language: string | null
  description: string | null
  team_vibe: string | null
  looking_for: unknown
  team_members: { id: string; role?: string | null }[] | null
  jam_start_date?: string | null
  jam_end_date?: string | null
  cover_mode?: "engine" | "genre" | null
  game_genre?: string | null
  card_style?: CardStyle | null
  accent_color?: AccentColor | null
  listing_tags?: string[] | null
  created_at?: string | null
  jam_id?: string | null
}

type TeamWithMeta = TeamCardData & {
  rawRoles: RawRoleEntry[]
  rawTeamVibe: string | null
  isRecommended?: boolean
  /** Internal until enrichTeamsWithItchJam merges into itchJam */
  jam_id?: string | null
}

type GridFilterOpts = {
  debouncedSearch: string
  engineFilter: string
  roleFilter: string
  levelFilter: string
  languageFilter: string
  styleFilter: string
}

async function attachOwnerProfiles(teams: TeamWithMeta[]): Promise<TeamWithMeta[]> {
  const ownerIds = teams
    .map((t) => t.user_id)
    .filter((id): id is string => Boolean(id))
  const profilesMap = await fetchPublicProfileDisplays(supabase, ownerIds)
  return teams.map((team) => {
    const owner = team.user_id ? profilesMap[team.user_id] : undefined
    const ownerUsername = owner?.username?.trim() || ""
    return {
      ...team,
      ownerProfileExists: ownerUsername.length > 0,
      ownerUsername: ownerUsername || "Squad owner",
      ownerAvatarUrl: owner?.avatar_url ?? null,
    }
  })
}

function formatTeam(t: TeamRowDb): TeamWithMeta {
  const parsedRoles: RawRoleEntry[] = Array.isArray(t.looking_for) ? (t.looking_for as RawRoleEntry[]) : []
  const roleBadges = parsedRoles.map((r) => {
    const roleKey = (r.role ?? "").trim().toLowerCase()
    const known = ROLE_STYLES[roleKey]
    if (known) return { ...known, key: roleKey }
    // Unknown role: keep the raw key for roster matching; TagIcon falls back to the "other" mark.
    return { ...ROLE_STYLES.other, label: r.role || ROLE_STYLES.other.label, key: roleKey || "other" }
  })
  const mainLevel = (parsedRoles.length > 0 ? parsedRoles[0].level : "beginner") ?? "beginner"
  const levelKey = EXPERIENCE_STYLES[mainLevel] ? mainLevel : "beginner"
  const levelBadge = { ...EXPERIENCE_STYLES[levelKey], key: levelKey }
  const acceptedRoleKeys: string[] = (t.team_members ?? [])
    .map((m) => m.role ?? null)
    .filter((r): r is string => !!r)
  const acceptedMembersCount = t.team_members ? t.team_members.length : 0
  const vibeStyle = t.team_vibe ? JAM_STYLE_STYLES[t.team_vibe] : undefined
  const teamVibe = vibeStyle && t.team_vibe ? { ...vibeStyle, key: t.team_vibe } : undefined

  return {
    id: t.id,
    user_id: t.user_id,
    name: t.team_name || "Unknown squad",
    jam: t.game_name || "",
    engine: t.engine || "",
    language: t.language || "",
    description: t.description || "",
    rawRoles: parsedRoles,
    rawTeamVibe: t.team_vibe || null,
    members: 1 + acceptedMembersCount,
    maxMembers: 1 + parsedRoles.length,
    roles: roleBadges,
    level: levelBadge,
    teamVibe: teamVibe ?? undefined,
    filledRoleKeys: acceptedRoleKeys,
    jamStartDate: t.jam_start_date ?? null,
    jamEndDate: t.jam_end_date ?? null,
    createdAt: t.created_at ?? null,
    jam_id: t.jam_id ?? null,
    cover_mode: t.cover_mode === "genre" ? "genre" : "engine",
    game_genre: t.game_genre ?? null,
    card_style: normalizeCardStyle(t.card_style),
    accent_color: normalizeAccentColor(t.accent_color),
    listing_tags: normalizeListingTags(t.listing_tags),
  }
}

async function enrichTeamsWithItchJam(teams: TeamWithMeta[]): Promise<TeamWithMeta[]> {
  const jamIds = [...new Set(teams.map((t) => t.jam_id).filter(Boolean))] as string[]
  if (jamIds.length === 0) {
    return teams.map((t) => {
      const copy = { ...t }
      delete copy.jam_id
      return copy
    })
  }
  const { data: jamsData } = await supabase
    .from("external_jams")
    .select("id, title, url")
    .in("id", jamIds)
  const map: Record<string, { title: string | null; url: string | null }> = {}
  for (const j of jamsData ?? []) {
    map[j.id] = { title: j.title ?? null, url: j.url ?? null }
  }
  return teams.map(({ jam_id, ...rest }) => ({
    ...rest,
    itchJam: jam_id && map[jam_id] ? map[jam_id] : null,
  }))
}

function teamPassesGridFilters(t: TeamWithMeta, o: GridFilterOpts): boolean {
  if (t.rawRoles.length > 0 && t.members >= t.maxMembers) return false

  const searchLower = o.debouncedSearch.toLowerCase()
  const itchTitle = t.itchJam?.title?.toLowerCase() ?? ""
  const matchSearch =
    !searchLower ||
    t.name.toLowerCase().includes(searchLower) ||
    t.jam.toLowerCase().includes(searchLower) ||
    itchTitle.includes(searchLower) ||
    t.description.toLowerCase().includes(searchLower)

  const matchEngine =
    o.engineFilter === "all" || String(t.engine).toLowerCase() === o.engineFilter.toLowerCase()
  const matchLanguage =
    o.languageFilter === "all" || String(t.language).toLowerCase() === o.languageFilter.toLowerCase()
  const matchRole =
    o.roleFilter === "all" ||
    t.rawRoles.some((r) => r.role?.toLowerCase() === o.roleFilter.toLowerCase())
  const legacyMap: Record<string, string> = { hobbyist: "junior", confirmed: "regular", expert: "senior" }
  const matchLevel =
    o.levelFilter === "all" ||
    t.rawRoles.some((r) => {
      const raw = (r.level?.toLowerCase() || "")
      const normalized = legacyMap[raw] ?? raw
      const filter = o.levelFilter.toLowerCase()
      return normalized === filter
    })
  const matchStyle =
    o.styleFilter === "all" ||
    Boolean(
      t.rawTeamVibe && String(t.rawTeamVibe).toLowerCase() === o.styleFilter.toLowerCase(),
    )

  return matchSearch && matchEngine && matchLanguage && matchRole && matchLevel && matchStyle
}

export function TeamGrid({
  searchQuery = "",
  engineFilter = "all",
  roleFilter = "all",
  levelFilter = "all",
  languageFilter = "all",
  styleFilter = "all",
  sort = "starting",
  onReset,
  onResultsCountChange,
  onFacetCountsChange,
  scrollRestoreKey = "teams",
  embedded = false,
  columns = 3,
}: TeamGridProps) {
  const [teams, setTeams] = useState<TeamWithMeta[]>([])
  const [recommendedTeams, setRecommendedTeams] = useState<TeamWithMeta[]>([])
  const [loadError, setLoadError] = useState(false)
  const [loaded, setLoaded] = useState(false)

  // Debounced search query — updates 250ms after last keystroke
  const [debouncedSearch, setDebouncedSearch] = useState(searchQuery)
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery), 250)
    return () => clearTimeout(timer)
  }, [searchQuery])

  // INT-2: load every recruiting squad (pages of PAGE_SIZE) so the pager A can page through the full list.
  const fetchAll = useCallback(async () => {
    const nowIso = new Date().toISOString()
    const {
      data: { session },
    } = await supabase.auth.getSession()
    const all: TeamRowDb[] = []
    let error: { message: string } | null = null
    for (let from = 0; from < 2000; from += PAGE_SIZE) {
      if (session?.user) {
        const withMembers = await supabase
          .from("teams")
          .select(`${TEAMS_READABLE_COLUMNS}, team_members(id, role, user_id)`)
          .gt("expires_at", nowIso)
          .order("created_at", { ascending: false })
          .range(from, from + PAGE_SIZE - 1)
        if (withMembers.error) {
          error = withMembers.error
          break
        }
        const rows = (withMembers.data ?? []) as TeamRowDb[]
        all.push(...rows)
        if (rows.length < PAGE_SIZE) break
      } else {
        // Signed-out visitors cannot read team_members (S7): never embed it
        // (avoids a 42501), and take counts from get_team_member_counts.
        const listingOnly = await supabase
          .from("teams")
          .select(TEAMS_READABLE_COLUMNS)
          .gt("expires_at", nowIso)
          .order("created_at", { ascending: false })
          .range(from, from + PAGE_SIZE - 1)
        if (listingOnly.error) {
          error = listingOnly.error
          break
        }
        const rows = listingOnly.data ?? []
        const counts = await fetchTeamMemberCounts(supabase, rows.map((row) => row.id as string))
        all.push(
          ...(rows.map((row) => ({
            ...row,
            team_members: anonymousMemberRows(row.id as string, counts[row.id as string] ?? 0),
          })) as TeamRowDb[]),
        )
        if (rows.length < PAGE_SIZE) break
      }
    }

    if (!error) {
      const formatted = all.map(formatTeam)
      const withJams = await enrichTeamsWithItchJam(formatted)
      const formattedWithOwners = await attachOwnerProfiles(withJams)
      setTeams(formattedWithOwners)
      setLoadError(false)
    } else {
      setTeams([])
      setLoadError(true)
      toast.error("Couldn't load squads. Check your connection and retry.")
    }
    setLoaded(true)
  }, [])

  const loadRecommended = useCallback(async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession()
    if (!session?.user) {
      setRecommendedTeams([])
      return
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("default_role, default_engine, profile_roles(role, is_primary)")
      .eq("id", session.user.id)
      .maybeSingle()

    if (profileError) {
      setRecommendedTeams([])
      return
    }

    const sortedRoles = (
      (profile?.profile_roles ?? []) as { role?: string | null; is_primary?: boolean | null }[]
    )
      .filter((profileRole) => profileRole?.role?.trim())
      .sort((a, b) => Number(b.is_primary === true) - Number(a.is_primary === true))
    const role = sortedRoles[0]?.role?.trim() ?? profile?.default_role?.trim()
    if (!role) {
      setRecommendedTeams([])
      return
    }

    const engine = profile?.default_engine?.trim() ?? null
    const { teams: rec, error } = await getRecommendedTeams(role, engine)
    if (error || !rec.length) {
      setRecommendedTeams([])
      return
    }

    const ids = rec.map((t) => t.id)
    const { data: rows, error: teamsError } = await supabase
      .from("teams")
      .select(`${TEAMS_READABLE_COLUMNS}, team_members(id, role, user_id)`)
      .in("id", ids)
      .gt("expires_at", new Date().toISOString())

    if (teamsError || !rows?.length) {
      setRecommendedTeams([])
      return
    }

    const byId = new Map(rows.map((r) => [r.id, r as TeamRowDb]))
    const ordered: TeamWithMeta[] = []
    for (const item of rec) {
      const row = byId.get(item.id)
      if (!row) continue
      const meta = formatTeam(row)
      if (meta.rawRoles.length > 0 && meta.members >= meta.maxMembers) continue
      ordered.push({ ...meta, isRecommended: true })
      if (ordered.length >= 3) break
    }
    const withJams = await enrichTeamsWithItchJam(ordered)
    setRecommendedTeams(await attachOwnerProfiles(withJams))
  }, [])

  useEffect(() => {
    void fetchAll()
    void loadRecommended()
  }, [fetchAll, loadRecommended])

  const filterOpts: GridFilterOpts = useMemo(
    () => ({
      debouncedSearch,
      engineFilter,
      roleFilter,
      levelFilter,
      languageFilter,
      styleFilter,
    }),
    [debouncedSearch, engineFilter, roleFilter, levelFilter, languageFilter, styleFilter],
  )

  const hasActiveFilters =
    debouncedSearch.trim() !== "" ||
    [engineFilter, roleFilter, levelFilter, languageFilter, styleFilter].some((value) => value !== "all")

  const handleRetry = () => {
    setLoadError(false)
    setLoaded(false)
    void fetchAll()
  }

  const displayedTeams = useMemo(() => {
    const passes = (t: TeamWithMeta) => teamPassesGridFilters(t, filterOpts)
    const recFiltered = recommendedTeams.filter(passes)
    const recommendedIds = new Set(recommendedTeams.map((t) => t.id))
    const regularFiltered = teams.filter((t) => !recommendedIds.has(t.id)).filter(passes)
    const sortedRegular = [...regularFiltered].sort((a, b) => {
      if (sort === "spots") {
        return (b.maxMembers - b.members) - (a.maxMembers - a.members)
      }
      if (sort === "starting") {
        const aStart = a.jamStartDate ? new Date(a.jamStartDate).getTime() : Number.POSITIVE_INFINITY
        const bStart = b.jamStartDate ? new Date(b.jamStartDate).getTime() : Number.POSITIVE_INFINITY
        return aStart - bStart
      }
      const aCreated = a.createdAt ? new Date(a.createdAt).getTime() : 0
      const bCreated = b.createdAt ? new Date(b.createdAt).getTime() : 0
      return bCreated - aCreated
    })
    return [...recFiltered, ...sortedRegular]
  }, [teams, recommendedTeams, filterOpts, sort])

  const facetCounts = useMemo<ExploreFilterCounts>(() => {
    const recommendedIds = new Set(recommendedTeams.map((t) => t.id))
    const allTeams = [...recommendedTeams, ...teams.filter((t) => !recommendedIds.has(t.id))]
    const baseOpts: GridFilterOpts = {
      debouncedSearch: "",
      engineFilter: "all",
      roleFilter: "all",
      levelFilter: "all",
      languageFilter: "all",
      styleFilter: "all",
    }
    const roles: Record<string, number> = {}
    for (const opt of ROLE_OPTIONS) {
      roles[opt.value] = allTeams.filter((t) => teamPassesGridFilters(t, { ...baseOpts, roleFilter: opt.value })).length
    }
    const engines: Record<string, number> = {}
    for (const opt of ENGINE_OPTIONS) {
      engines[opt.value] = allTeams.filter((t) => teamPassesGridFilters(t, { ...baseOpts, engineFilter: opt.value })).length
    }
    const languages: Record<string, number> = {}
    for (const opt of LANGUAGE_OPTIONS) {
      languages[opt.value] = allTeams.filter((t) => teamPassesGridFilters(t, { ...baseOpts, languageFilter: opt.value })).length
    }
    return {
      all: allTeams.length,
      recruiting: allTeams.filter((t) => t.maxMembers > t.members).length,
      roles,
      engines,
      languages,
    }
  }, [teams, recommendedTeams])

  useEffect(() => {
    if (loaded) onFacetCountsChange?.(facetCounts)
  }, [loaded, facetCounts, onFacetCountsChange])

  useEffect(() => {
    onResultsCountChange?.(displayedTeams.length)
  }, [displayedTeams.length, onResultsCountChange])

  useListScrollRestoration(scrollRestoreKey, displayedTeams.length > 0)

  // INT-2 / INT-10: pager A, 6 squads per page in 3-col layout (2 full rows), 8 in 4-col, 4 on mobile.
  const desktopPageSize = columns === 3 ? 6 : 8
  const paged = usePaged(displayedTeams, desktopPageSize, 4, `${JSON.stringify(filterOpts)}|${sort}`)

  if (!loaded) {
    return (
      <section className="px-4 pb-16 pt-4 lg:px-6" aria-busy="true" aria-label="Loading squads">
        <div className="mx-auto grid max-w-6xl gap-5 md:grid-cols-2 min-[70rem]:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="h-44 rounded-xl" />
          ))}
        </div>
      </section>
    )
  }

  return (
    <section className={embedded ? "min-w-0 pb-12" : "px-4 pb-16 pt-4 lg:px-6 lg:pb-24"}>
      <div className={embedded ? "min-w-0" : "mx-auto max-w-7xl"}>
        <div className="mb-5 flex items-center justify-between">
          <p className="text-base text-muted-foreground" aria-live="polite">
            Showing{" "}
            <span className="font-bold tabular-nums text-foreground">{displayedTeams.length}</span>{" "}
            {displayedTeams.length === 1 ? "squad" : "squads"}
          </p>
        </div>

        {loadError && teams.length === 0 ? (
          <div className="flex flex-col items-start gap-4 py-10">
            <p className="text-base font-semibold text-muted-foreground">
              We couldn&apos;t load squads right now. Check your connection and try again.
            </p>
            <button
              type="button"
              onClick={handleRetry}
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-teal bg-teal px-5 text-base font-extrabold text-teal-foreground transition-colors hover:bg-teal/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
            >
              Try again
            </button>
          </div>
        ) : displayedTeams.length === 0 ? (
          <div className="flex flex-col items-start gap-4 py-10">
            <p className="text-base font-semibold text-muted-foreground">
              {hasActiveFilters
                ? "No squads match your current filters."
                : "No squads are recruiting right now. Create one for the jam you have in mind."}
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
                href="/create-team"
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-teal bg-teal px-5 text-base font-extrabold text-teal-foreground transition-colors hover:bg-teal/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
              >
                Create a squad
              </Link>
            )}
          </div>
        ) : (
          <ul className={columns === 4
            ? "app-card-grid grid list-none items-stretch gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
            : "app-card-grid grid list-none items-stretch gap-4 p-0 sm:grid-cols-2 xl:grid-cols-3"}>
            {paged.slice.map((team) => (
              <li key={team.id} className="min-h-0 h-full min-w-0">
                <TeamCard team={team} isRecommended={!!team.isRecommended} />
              </li>
            ))}
          </ul>
        )}

        {displayedTeams.length > 0 ? (
          <PagerA page={paged.page} pageCount={paged.pageCount} onPageChange={paged.setPage} label="Squads" />
        ) : null}
      </div>
    </section>
  )
}

