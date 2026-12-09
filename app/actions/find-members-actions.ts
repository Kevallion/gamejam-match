"use server"

import {
  getAvailablePlayers,
  type AvailablePlayersFilters,
  type GamejamSupabaseClient,
} from "@/lib/queries"
import { sanitizeMembersFilters } from "@/lib/find-members-input"
import { createClient } from "@/lib/supabase/server"

/**
 * Public on purpose (U2-3): signed-out visitors get card fields only, through the
 * get_public_availability_posts RPC inside getAvailablePlayers; signed-in users get the
 * richer card. Filters come from the client, so they are sanitized here.
 */
export async function loadMoreAvailablePlayers(
  filters: AvailablePlayersFilters,
) {
  const supabase = (await createClient()) as unknown as GamejamSupabaseClient
  return getAvailablePlayers(sanitizeMembersFilters(filters), supabase)
}