"use server"

import { createClient } from "@/lib/supabase/server"
import { importItchJamByUrl } from "@/lib/itch-jam-import"

/** Type pour un jam externe renvoyé au client */
export type ExternalJam = {
  id: string
  itch_id: number
  title: string | null
  url: string | null
  thumbnail_url: string | null
  starts_at: string | null
  ends_at: string | null
}

/**
 * Liste les jams externes (optionnellement filtrées par date de fin).
 * Utilise le client serveur (lecture autorisée par RLS).
 */
export async function getExternalJams(options?: {
  activeOnly?: boolean
}): Promise<{ data: ExternalJam[]; error?: string }> {
  try {
    const supabase = await createClient()
    let query = supabase
      .from("external_jams")
      .select("id, itch_id, title, url, thumbnail_url, starts_at, ends_at")
      .order("ends_at", { ascending: true, nullsFirst: false })

    if (options?.activeOnly) {
      const nowIso = new Date().toISOString()
      // Ne garder que les jams qui n'ont pas encore fini
      // ou dont la date de fin est inconnue (ends_at IS NULL)
      query = query.or(`ends_at.is.null,ends_at.gte.${nowIso}`)
    }

    const { data, error } = await query
    if (error) {
      return { data: [], error: error.message }
    }
    return { data: (data ?? []) as ExternalJam[] }
  } catch (e) {
    const message = e instanceof Error ? e.message : "Unknown error"
    return { data: [], error: message }
  }
}

/**
 * Importe une jam depuis une URL Itch.io. Signed-in users only (SEC-5).
 * The URL is validated strictly and fetched server-side without redirects
 * (see lib/itch-jam-import.ts); the browser no longer goes through an HTTP hop.
 */
export async function importJamByUrl(
  url: string,
): Promise<{ success: true; jam: ExternalJam } | { success: false; error: string }> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()
    if (authError || !user) {
      return { success: false, error: "You must be signed in to import a jam." }
    }
    const result = await importItchJamByUrl(url)
    if (!result.success) return { success: false, error: result.error }
    return { success: true, jam: result.jam }
  } catch {
    return { success: false, error: "Import failed." }
  }
}
