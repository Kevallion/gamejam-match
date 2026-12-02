import type { SupabaseClient } from "@supabase/supabase-js"

export type PublicProfileDisplay = {
  username: string
  avatar_url: string | null
}

/**
 * Public card fields (username, avatar) for a list of profile ids.
 * Uses the get_public_profile_displays RPC, readable without a session
 * and returning no email, Discord, or other private columns. Empty map
 * on error so callers keep a generic fallback label.
 */
export async function fetchPublicProfileDisplays(
  client: SupabaseClient,
  userIds: string[],
): Promise<Record<string, PublicProfileDisplay>> {
  const ids = Array.from(new Set(userIds.filter(Boolean)))
  if (ids.length === 0) return {}
  const { data, error } = await client.rpc("get_public_profile_displays", { p_user_ids: ids })
  if (error || !Array.isArray(data)) return {}
  const map: Record<string, PublicProfileDisplay> = {}
  for (const row of data as { id?: string | null; username?: string | null; avatar_url?: string | null }[]) {
    if (!row.id) continue
    map[row.id] = {
      username: (row.username ?? "").trim() || "",
      avatar_url: (row.avatar_url ?? "").trim() || null,
    }
  }
  return map
}
