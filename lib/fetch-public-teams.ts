import { createAnonClient } from "@/lib/supabase/anon"
import { EXPERIENCE_STYLES, JAM_STYLE_STYLES, ROLE_STYLES } from "@/lib/constants"
import { TEAMS_PUBLIC_COLUMNS, sanitizeJamDisplayName } from "@/lib/teams-public"
import type { TeamCardData } from "@/components/team-card"
import { anonymousMemberRows, fetchTeamMemberCounts } from "@/lib/team-member-counts"
import { fetchPublicProfileDisplays } from "@/lib/public-profile-displays"

const INITIAL_PAGE_SIZE = 24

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
  created_at?: string | null
}

export type PublicTeamCard = TeamCardData & {
  rawRoles: RawRoleEntry[]
  rawTeamVibe: string | null
}

function formatTeam(t: TeamRowDb): PublicTeamCard {
  const parsedRoles: RawRoleEntry[] = Array.isArray(t.looking_for)
    ? (t.looking_for as RawRoleEntry[])
    : []
  const roleBadges = parsedRoles.map((r) => {
    const roleKey = (r.role ?? "").trim().toLowerCase()
    const known = ROLE_STYLES[roleKey]
    if (known) return { ...known, key: roleKey }
    // Unknown role: keep the raw key for roster matching; TagIcon falls back to the "other" mark.
    return {
      ...ROLE_STYLES.other,
      label: r.role || ROLE_STYLES.other.label,
      key: roleKey || "other",
    }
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
    name: t.team_name || "Unknown Team",
    jam: sanitizeJamDisplayName(t.game_name),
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
    cover_mode: t.cover_mode === "genre" ? "genre" : "engine",
    game_genre: t.game_genre ?? null,
  }
}

/**
 * Server-side public squad listing for SEO / no-JS HTML on `/teams`.
 */
export async function fetchPublicTeamsPage(): Promise<{
  teams: PublicTeamCard[]
  hasMore: boolean
}> {
  const supabase = createAnonClient()
  const listingOnly = await supabase
    .from("teams")
    .select(TEAMS_PUBLIC_COLUMNS)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .range(0, INITIAL_PAGE_SIZE - 1)

  if (listingOnly.error || !listingOnly.data) {
    console.error("[fetchPublicTeamsPage]", listingOnly.error?.message)
    return { teams: [], hasMore: false }
  }

  const counts = await fetchTeamMemberCounts(
    supabase,
    listingOnly.data.map((row) => row.id as string),
  )
  const data = listingOnly.data.map((row) => ({
    ...row,
    team_members: anonymousMemberRows(row.id as string, counts[row.id as string] ?? 0),
  }))

  const formatted = (data as TeamRowDb[]).map(formatTeam)
  const ownerIds = formatted.map((t) => t.user_id).filter((id): id is string => Boolean(id))
  const profilesMap = await fetchPublicProfileDisplays(supabase, ownerIds)

  const teams = formatted.map((team) => {
    const owner = team.user_id ? profilesMap[team.user_id] : undefined
    const ownerUsername = owner?.username?.trim() || ""
    return {
      ...team,
      ownerProfileExists: ownerUsername.length > 0,
      ownerUsername: ownerUsername || "Team owner",
      ownerAvatarUrl: owner?.avatar_url ?? null,
    }
  })

  return {
    teams,
    hasMore: listingOnly.data.length === INITIAL_PAGE_SIZE,
  }
}
