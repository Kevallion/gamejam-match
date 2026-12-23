import type { Metadata } from "next"
import { PublicLandingV4, type PublicLandingSquad } from "@/components/landing/public-landing-v4"
import { createAnonClient } from "@/lib/supabase/anon"
import { AccountDeletedNotice } from "@/components/account-deleted-notice"
import { sanitizeJamDisplayName } from "@/lib/teams-public"
import { fetchTeamMemberCounts } from "@/lib/team-member-counts"

export const revalidate = 300

/** INT-7: up to 16 recruiting squads for the public page (pager A, 8 per page on desktop, 4 below 901 px). */
const PUBLIC_SQUAD_LIMIT = 16

/**
 * Recruiting squads with their member count. Signed-out visitors cannot read
 * team_members (S7): never embed it, counts come from the get_team_member_counts RPC.
 * Returns null when the read fails, so the page can show its error state.
 */
async function fetchRecruitingSquads(
  supabase: ReturnType<typeof createAnonClient>,
  nowIso: string,
): Promise<PublicLandingSquad[] | null> {
  // Read a few more rows than shown: full squads (no open seat) are filtered out below.
  const { data, error } = await supabase
    .from("teams")
    .select("id, team_name, game_name, looking_for, engine, language, cover_mode, game_genre")
    .gt("expires_at", nowIso)
    .order("created_at", { ascending: false })
    .limit(48)
  if (error) return null
  const rows = data ?? []
  const counts = await fetchTeamMemberCounts(supabase, rows.map((row) => row.id as string))
  return rows
    .map((row) => {
      const roles = Array.isArray(row.looking_for) ? row.looking_for : []
      const members = Number(counts[row.id as string] ?? 0)
      return {
        id: row.id as string,
        name: ((row.team_name as string | null) ?? "Untitled Squad").trim() || "Untitled Squad",
        jam: sanitizeJamDisplayName(row.game_name as string | null),
        engine: (row.engine as string | null) ?? null,
        language: (row.language as string | null) ?? null,
        openSeats: Math.max(0, roles.length - members),
        cover_mode: row.cover_mode === "engine" || row.cover_mode === "genre" ? row.cover_mode : null,
        game_genre: (row.game_genre as string | null) ?? null,
      }
    })
    .filter((squad) => squad.openSeats > 0)
    .slice(0, PUBLIC_SQUAD_LIMIT)
}

export const metadata: Metadata = {
  title: {
    absolute: "GameJamCrew | Find your perfect Game Jam Squad",
  },
  description:
    "Find your perfect game jam squad. Connect with developers, artists, and composers who share your vision on GameJamCrew.",
  openGraph: {
    title: "GameJamCrew | Find your perfect Game Jam Squad",
    description:
      "Find your perfect game jam squad. Connect with developers, artists, and composers who share your vision.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "GameJamCrew | Find your perfect Game Jam Squad",
    description:
      "Find your perfect game jam squad. Connect with developers, artists, and composers who share your vision.",
  },
}

/**
 * INT-7: public page PUB-v4.1 for signed-out visitors. Signed-in visitors never get this page:
 * the proxy serves them the v4 signed-in home (app/(app)/home) on the same `/` URL.
 */
export default async function HomePage() {
  const supabase = createAnonClient()
  const squads = await fetchRecruitingSquads(supabase, new Date().toISOString())

  return (
    <>
      {/* S6: confirmation after account deletion (/?account_deleted=1), client-only. */}
      <AccountDeletedNotice />
      <PublicLandingV4 squads={squads} />
    </>
  )
}
