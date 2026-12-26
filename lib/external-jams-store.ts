import "server-only"

import { createAdminClient } from "@/lib/supabase/admin"
import { isMissingColumnError } from "@/lib/optional-column"
import {
  isInt32ItchId,
  isSafeItchId,
  jamUrlsMatch,
  legacyHashSlug,
  nextProbeItchId,
  normalizeJamSlug,
  slugFromJamUrl,
  wideSlugItchId,
} from "@/lib/itch-jam-id"

export type ExternalJamRecord = {
  id: string
  itch_id: number
  title: string | null
  url: string | null
  thumbnail_url: string | null
  starts_at: string | null
  ends_at: string | null
}

export type ExternalJamWrite = {
  preferredItchId?: number | null
  slug: string | null
  title: string | null
  url: string | null
  thumbnail_url: string | null
  starts_at?: string | null
  ends_at: string | null
}

type AdminClient = ReturnType<typeof createAdminClient>

const JAM_SELECT = "id, itch_id, title, url, thumbnail_url, starts_at, ends_at"
const JAM_SELECT_WITH_SLUG = `${JAM_SELECT}, slug`

function asJamRecord(row: Record<string, unknown> | null): ExternalJamRecord | null {
  if (!row || typeof row.id !== "string") return null
  const itchId = typeof row.itch_id === "number" ? row.itch_id : Number(row.itch_id)
  if (!isSafeItchId(itchId)) return null
  return {
    id: row.id,
    itch_id: itchId,
    title: (row.title as string | null) ?? null,
    url: (row.url as string | null) ?? null,
    thumbnail_url: (row.thumbnail_url as string | null) ?? null,
    starts_at: (row.starts_at as string | null) ?? null,
    ends_at: (row.ends_at as string | null) ?? null,
  }
}

function rowSlug(row: Record<string, unknown> | null): string | null {
  if (!row) return null
  if (typeof row.slug === "string" && row.slug.trim()) return normalizeJamSlug(row.slug)
  return slugFromJamUrl(typeof row.url === "string" ? row.url : null)
}

async function selectJam(
  admin: AdminClient,
  column: "id" | "itch_id" | "url" | "slug",
  value: string | number,
): Promise<Record<string, unknown> | null> {
  const withSlug = await admin.from("external_jams").select(JAM_SELECT_WITH_SLUG).eq(column, value).maybeSingle()
  if (!withSlug.error) return (withSlug.data as Record<string, unknown> | null) ?? null
  if (column === "slug" || isMissingColumnError(withSlug.error, "slug")) {
    if (column === "slug") return null
    const fallback = await admin.from("external_jams").select(JAM_SELECT).eq(column, value).maybeSingle()
    if (fallback.error) return null
    return (fallback.data as Record<string, unknown> | null) ?? null
  }
  return null
}

function sameJam(row: Record<string, unknown> | null, slug: string | null, url: string | null): boolean {
  if (!row) return false
  if (slug && rowSlug(row) === slug) return true
  if (url && typeof row.url === "string" && row.url === url) return true
  if (slug && jamUrlsMatch(typeof row.url === "string" ? row.url : null, slug)) return true
  return false
}

async function findExistingJam(
  admin: AdminClient,
  input: ExternalJamWrite,
): Promise<Record<string, unknown> | null> {
  const slug = input.slug ? normalizeJamSlug(input.slug) : slugFromJamUrl(input.url)
  if (slug) {
    const bySlug = await selectJam(admin, "slug", slug)
    if (bySlug) return bySlug
  }
  if (input.url) {
    const byUrl = await selectJam(admin, "url", input.url)
    if (byUrl) return byUrl
    if (input.url.startsWith("https://itch.io/")) {
      const wwwUrl = input.url.replace("https://itch.io/", "https://www.itch.io/")
      const byWww = await selectJam(admin, "url", wwwUrl)
      if (byWww) return byWww
    }
  }
  if (input.preferredItchId && isSafeItchId(input.preferredItchId)) {
    const byPreferred = await selectJam(admin, "itch_id", input.preferredItchId)
    if (byPreferred && (!slug || sameJam(byPreferred, slug, input.url))) return byPreferred
  }
  if (slug) {
    const legacy = await selectJam(admin, "itch_id", legacyHashSlug(slug))
    if (legacy && sameJam(legacy, slug, input.url)) return legacy
  }
  return null
}

async function itchIdTaken(admin: AdminClient, itchId: number): Promise<boolean> {
  const row = await selectJam(admin, "itch_id", itchId)
  return row !== null
}

async function allocateItchId(admin: AdminClient, input: ExternalJamWrite): Promise<number> {
  const slug = input.slug ? normalizeJamSlug(input.slug) : slugFromJamUrl(input.url)
  const candidates: number[] = []
  if (input.preferredItchId && isSafeItchId(input.preferredItchId)) {
    candidates.push(input.preferredItchId)
  }
  if (slug) {
    candidates.push(legacyHashSlug(slug))
    candidates.push(wideSlugItchId(slug))
    for (let salt = 1; salt <= 8; salt++) candidates.push(wideSlugItchId(slug, salt))
  }

  for (const candidate of candidates) {
    if (!(await itchIdTaken(admin, candidate))) return candidate
  }

  let probe = candidates[0] ?? 1
  for (let salt = 1; salt <= 32; salt++) {
    probe = nextProbeItchId(probe, salt)
    if (!(await itchIdTaken(admin, probe))) return probe
  }
  throw new Error("Could not allocate a jam id.")
}

function writePayload(input: ExternalJamWrite, itchId: number, includeSlug: boolean): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    itch_id: itchId,
    title: input.title,
    url: input.url,
    thumbnail_url: input.thumbnail_url,
    ends_at: input.ends_at,
  }
  if (input.starts_at !== undefined) payload.starts_at = input.starts_at
  if (includeSlug && input.slug) payload.slug = normalizeJamSlug(input.slug)
  return payload
}

async function updateJam(
  admin: AdminClient,
  id: string,
  input: ExternalJamWrite,
  itchId: number,
): Promise<ExternalJamRecord | null> {
  const withSlug = await admin
    .from("external_jams")
    .update(writePayload(input, itchId, true))
    .eq("id", id)
    .select(JAM_SELECT)
    .single()
  if (!withSlug.error) return asJamRecord(withSlug.data as Record<string, unknown>)
  if (!isMissingColumnError(withSlug.error, "slug")) return null
  const fallback = await admin
    .from("external_jams")
    .update(writePayload(input, itchId, false))
    .eq("id", id)
    .select(JAM_SELECT)
    .single()
  if (fallback.error) return null
  return asJamRecord(fallback.data as Record<string, unknown>)
}

async function insertJam(
  admin: AdminClient,
  input: ExternalJamWrite,
  itchId: number,
): Promise<{ jam: ExternalJamRecord | null; overflow: boolean; conflict: boolean }> {
  const withSlug = await admin
    .from("external_jams")
    .insert(writePayload(input, itchId, true))
    .select(JAM_SELECT)
    .single()
  if (!withSlug.error) return { jam: asJamRecord(withSlug.data as Record<string, unknown>), overflow: false, conflict: false }

  if (isMissingColumnError(withSlug.error, "slug")) {
    const fallback = await admin
      .from("external_jams")
      .insert(writePayload(input, itchId, false))
      .select(JAM_SELECT)
      .single()
    if (!fallback.error) {
      return { jam: asJamRecord(fallback.data as Record<string, unknown>), overflow: false, conflict: false }
    }
    return {
      jam: null,
      overflow: fallback.error.code === "22003" || /out of range|integer/i.test(fallback.error.message ?? ""),
      conflict: fallback.error.code === "23505",
    }
  }

  return {
    jam: null,
    overflow: withSlug.error.code === "22003" || /out of range|integer/i.test(withSlug.error.message ?? ""),
    conflict: withSlug.error.code === "23505",
  }
}

/**
 * Insert or update one external_jams row without treating the legacy 32-bit
 * slug hash as a unique identity. Existing itch_id and UUID values are kept.
 */
export async function saveExternalJam(input: ExternalJamWrite): Promise<ExternalJamRecord> {
  const admin = createAdminClient()
  const existing = await findExistingJam(admin, input)
  if (existing && typeof existing.id === "string") {
    const currentId = typeof existing.itch_id === "number" ? existing.itch_id : Number(existing.itch_id)
    const updated = await updateJam(admin, existing.id, input, currentId)
    if (!updated) throw new Error("Could not save the jam.")
    return updated
  }

  let itchId = await allocateItchId(admin, input)
  for (let attempt = 0; attempt < 6; attempt++) {
    if (!isInt32ItchId(itchId) && attempt > 0) {
      itchId = legacyHashSlug(`${input.slug ?? "jam"}-${attempt}`)
      while (await itchIdTaken(admin, itchId)) {
        itchId = (itchId % 2147483646) + 1
      }
    }
    const inserted = await insertJam(admin, input, itchId)
    if (inserted.jam) return inserted.jam
    if (inserted.overflow) {
      itchId = ((legacyHashSlug(`${input.slug ?? "jam"}-${attempt + 1}`) + attempt) % 2147483646) + 1
      while (await itchIdTaken(admin, itchId)) {
        itchId = (itchId % 2147483646) + 1
      }
      continue
    }
    if (inserted.conflict) {
      const raced = await findExistingJam(admin, input)
      if (raced && typeof raced.id === "string") {
        const currentId = typeof raced.itch_id === "number" ? raced.itch_id : Number(raced.itch_id)
        const updated = await updateJam(admin, raced.id, input, currentId)
        if (updated) return updated
      }
      itchId = await allocateItchId(admin, input)
      continue
    }
    break
  }
  throw new Error("Could not save the jam.")
}
