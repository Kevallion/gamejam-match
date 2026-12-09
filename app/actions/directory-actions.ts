"use server"

import {
  getDirectoryJammers,
  type DirectoryJammersFilters,
  type GamejamSupabaseClient,
} from "@/lib/queries"
import { sanitizeMembersFilters } from "@/lib/find-members-input"
import { createClient } from "@/lib/supabase/server"

export async function loadDirectoryJammers(filters: DirectoryJammersFilters) {
  const supabase = (await createClient()) as unknown as GamejamSupabaseClient
  const clean = sanitizeMembersFilters(filters)
  return getDirectoryJammers(
    {
      searchQuery: clean.searchQuery,
      role: clean.role,
      engine: clean.engine,
      experience: clean.experience,
      language: clean.language,
      programmingLanguage: clean.programmingLanguage,
      offset: clean.offset,
      limit: clean.limit,
    },
    supabase,
  )
}