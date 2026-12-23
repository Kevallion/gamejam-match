import type { TeamCardData } from "@/components/team-card"
import type { AccentColor, CardStyle } from "@/lib/team-style-schema"
import { normalizeAccentColor, normalizeCardStyle, normalizeListingTags } from "@/lib/team-style-ui"
import { EXPERIENCE_STYLES, JAM_STYLE_STYLES, ROLE_STYLES } from "@/lib/constants"

type RawRoleEntry = { role?: string | null; level?: string | null }

/**
 * True when `team_members` fills every slot in `looking_for` (multiset match on role keys).
 * Owner is not in `team_members`; only recruited slots count.
 */
export function teamRosterIsComplete(
  lookingForRaw: unknown,
  members: { role?: string | null }[],
): boolean {
  const slots = Array.isArray(lookingForRaw) ? (lookingForRaw as RawRoleEntry[]) : []
  if (slots.length === 0) return false
  const need = slots.map((s) => (s.role ?? "").trim().toLowerCase()).filter(Boolean).sort()
  const have = members.map((m) => (m.role ?? "").trim().toLowerCase()).filter(Boolean).sort()
  if (need.length !== have.length) return false
  return need.every((v, i) => v === have[i])
}

export type TeamRowDb = {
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
  jam_id?: string | null
  jam_start_date?: string | null
  jam_end_date?: string | null
  cover_mode?: "engine" | "genre" | null
  game_genre?: string | null
  card_style?: CardStyle | null
  accent_color?: AccentColor | null
  listing_tags?: string[] | null
  created_at?: string | null
}

export function formatTeamToCardData(t: TeamRowDb): TeamCardData {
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
  const mainLevel =
    (parsedRoles.length > 0 ? parsedRoles[0].level : "beginner") ?? "beginner"
  const levelBadge = {
    ...(EXPERIENCE_STYLES[mainLevel] || EXPERIENCE_STYLES.beginner),
    key: mainLevel,
  }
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
    jam: t.game_name || "",
    engine: t.engine || "",
    language: t.language || "",
    description: t.description || "",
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
    card_style: normalizeCardStyle(t.card_style),
    accent_color: normalizeAccentColor(t.accent_color),
    listing_tags: normalizeListingTags(t.listing_tags),
  }
}
