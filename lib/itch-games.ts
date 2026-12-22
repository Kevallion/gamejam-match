import "server-only"

import { createClient } from "@/lib/supabase/server"
import type { ProfileItchGame } from "@/lib/itch-games-schema"

export const PROFILE_ITCH_GAMES_COLUMNS =
  "id, user_id, itch_url, itch_creator, itch_slug, itch_game_id, title, summary, thumbnail_url, engine, role, jam_name, published_year, source, sort_order, created_at, updated_at"

/**
 * PostgREST / Postgres error when `profile_itch_games` has not been created yet
 * (e.g. code deployed before applying the SQL migration).
 */
export function isMissingItchGamesTableError(
  error: { code?: string | null; message?: string | null } | null | undefined,
): boolean {
  if (!error) return false
  const code = (error.code ?? "").toUpperCase()
  const message = (error.message ?? "").toLowerCase()
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    (message.includes("profile_itch_games") &&
      (message.includes("does not exist") ||
        message.includes("could not find") ||
        message.includes("schema cache")))
  )
}

/**
 * Reads a user's shipped itch.io games ordered for display on profile cards.
 * Returns an empty array if the migration has not been applied yet.
 */
export async function getProfileItchGames(
  userId: string,
): Promise<ProfileItchGame[]> {
  if (!userId) return []
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("profile_itch_games")
    .select(PROFILE_ITCH_GAMES_COLUMNS)
    .eq("user_id", userId)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false })

  if (error) {
    if (isMissingItchGamesTableError(error)) {
      return []
    }
    console.error("[itch-games] getProfileItchGames error:", error.message)
    return []
  }

  return (data ?? []) as ProfileItchGame[]
}
