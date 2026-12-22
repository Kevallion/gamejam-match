"use server"

import { revalidatePath } from "next/cache"
import { createClient } from "@/lib/supabase/server"
import {
  MAX_ITCH_GAMES_PER_PROFILE,
  parseItchGameUrl,
  slugToFallbackTitle,
} from "@/lib/itch-game-url"
import {
  fetchItchGameMetadata,
  type ItchGameMetadata,
} from "@/lib/itch-game-metadata"
import {
  deleteItchGameSchema,
  importItchGameSchema,
  reorderItchGamesSchema,
  updateItchGameSchema,
  type DeleteItchGameInput,
  type ImportItchGameInput,
  type ProfileItchGame,
  type ReorderItchGamesInput,
  type UpdateItchGameInput,
} from "@/lib/itch-games-schema"
import {
  isMissingItchGamesTableError,
  PROFILE_ITCH_GAMES_COLUMNS,
} from "@/lib/itch-games"

export type ItchGamesActionErrorCode =
  | "UNAUTHORIZED"
  | "INVALID_INPUT"
  | "NOT_FOUND"
  | "DUPLICATE"
  | "LIMIT_REACHED"
  | "SSRF_BLOCKED"
  | "MIGRATION_PENDING"
  | "UNKNOWN"

export type PreviewItchGameResult =
  | {
      success: true
      canonicalUrl: string
      creator: string
      slug: string
      status: "ok" | "rate_limited" | "unavailable"
      metadata: ItchGameMetadata
      warning?: string
    }
  | {
      success: false
      code: ItchGamesActionErrorCode
      error: string
    }

export type ImportItchGameResult =
  | {
      success: true
      game: ProfileItchGame
      warning?: string
    }
  | {
      success: false
      code: ItchGamesActionErrorCode
      error: string
      fieldErrors?: Record<string, string>
    }

export type UpdateItchGameResult =
  | { success: true; game: ProfileItchGame }
  | {
      success: false
      code: ItchGamesActionErrorCode
      error: string
      fieldErrors?: Record<string, string>
    }

export type ReorderItchGamesResult =
  | { success: true }
  | {
      success: false
      code: ItchGamesActionErrorCode
      error: string
    }

export type DeleteItchGameResult =
  | { success: true }
  | {
      success: false
      code: ItchGamesActionErrorCode
      error: string
    }

export type ListMyItchGamesResult =
  | { success: true; games: ProfileItchGame[] }
  | {
      success: false
      code: ItchGamesActionErrorCode
      error: string
    }

function toFieldErrorMap(
  issues: Array<{ path: readonly PropertyKey[]; message: string }>,
): Record<string, string> {
  const fieldErrors: Record<string, string> = {}
  for (const issue of issues) {
    const key = issue.path
      .map((part) => (typeof part === "number" ? String(part) : String(part)))
      .join(".")
    if (key && !fieldErrors[key]) {
      fieldErrors[key] = issue.message
    }
  }
  return fieldErrors
}

function revalidateProfileGamePaths(userId: string) {
  revalidatePath("/dashboard")
  revalidatePath(`/jammer/${userId}`)
  revalidatePath("/showcase")
}

/**
 * Authenticated preview of an itch.io game URL (no DB write).
 * Useful for pre-filling the "Add shipped game" form before saving.
 */
export async function previewItchGameUrl(
  rawUrl: string,
): Promise<PreviewItchGameResult> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return {
      success: false,
      code: "UNAUTHORIZED",
      error: "Please sign in to preview an itch.io game.",
    }
  }

  const fetched = await fetchItchGameMetadata(rawUrl)
  if (!fetched.ok) {
    return {
      success: false,
      code:
        fetched.code === "INVALID_URL"
          ? "INVALID_INPUT"
          : fetched.code === "NOT_FOUND"
            ? "NOT_FOUND"
            : "SSRF_BLOCKED",
      error: fetched.error,
    }
  }

  return {
    success: true,
    canonicalUrl: fetched.canonicalUrl,
    creator: fetched.creator,
    slug: fetched.slug,
    status: fetched.status,
    metadata: fetched.metadata,
    ...(fetched.warning ? { warning: fetched.warning } : {}),
  }
}

/**
 * Lists all shipped itch.io games belonging to the signed-in user.
 */
export async function listMyItchGames(): Promise<ListMyItchGamesResult> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return {
      success: false,
      code: "UNAUTHORIZED",
      error: "Please sign in to view your shipped games.",
    }
  }

  const { data, error } = await supabase
    .from("profile_itch_games")
    .select(PROFILE_ITCH_GAMES_COLUMNS)
    .eq("user_id", user.id)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false })

  if (error) {
    if (isMissingItchGamesTableError(error)) {
      return { success: true, games: [] }
    }
    return {
      success: false,
      code: "UNKNOWN",
      error: "Could not load your shipped games right now.",
    }
  }

  return { success: true, games: (data ?? []) as ProfileItchGame[] }
}

/**
 * Imports and saves an itch.io game to the signed-in user's profile.
 * Falls back gracefully to manual/slug metadata if itch.io rate-limits (HTTP 429).
 */
export async function importItchGame(
  input: ImportItchGameInput,
): Promise<ImportItchGameResult> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return {
      success: false,
      code: "UNAUTHORIZED",
      error: "Please sign in to add a shipped game.",
    }
  }

  const parsedInput = importItchGameSchema.safeParse(input)
  if (!parsedInput.success) {
    const fieldErrors = toFieldErrorMap(parsedInput.error.issues)
    const firstMessage =
      parsedInput.error.issues[0]?.message ?? "Invalid game details."
    return {
      success: false,
      code: "INVALID_INPUT",
      error: firstMessage,
      fieldErrors,
    }
  }

  const data = parsedInput.data
  const urlResult = parseItchGameUrl(data.itchUrl)
  if (!urlResult.ok) {
    return {
      success: false,
      code: "INVALID_INPUT",
      error: urlResult.error,
      fieldErrors: { itchUrl: urlResult.error },
    }
  }

  // Enforce per-profile cap and compute next sort_order.
  const { data: existingRows, error: countError } = await supabase
    .from("profile_itch_games")
    .select("id, itch_creator, itch_slug, sort_order")
    .eq("user_id", user.id)

  if (countError) {
    if (isMissingItchGamesTableError(countError)) {
      return {
        success: false,
        code: "MIGRATION_PENDING",
        error: "Shipped games storage is not enabled yet.",
      }
    }
    return {
      success: false,
      code: "UNKNOWN",
      error: "Could not verify your shipped games list right now.",
    }
  }

  const existing = existingRows ?? []
  if (
    existing.some(
      (row) =>
        row.itch_creator === urlResult.creator &&
        row.itch_slug === urlResult.slug,
    )
  ) {
    return {
      success: false,
      code: "DUPLICATE",
      error: "This itch.io game is already on your profile.",
      fieldErrors: { itchUrl: "This itch.io game is already on your profile." },
    }
  }

  if (existing.length >= MAX_ITCH_GAMES_PER_PROFILE) {
    return {
      success: false,
      code: "LIMIT_REACHED",
      error: `You can showcase up to ${MAX_ITCH_GAMES_PER_PROFILE} shipped games on your profile.`,
    }
  }

  let fetchedMetadata: ItchGameMetadata | null = null
  let warning: string | undefined
  let source: "url_import" | "manual" = data.skipFetch ? "manual" : "url_import"

  if (!data.skipFetch) {
    const fetched = await fetchItchGameMetadata(urlResult.canonical)
    if (!fetched.ok) {
      return {
        success: false,
        code:
          fetched.code === "NOT_FOUND"
            ? "NOT_FOUND"
            : fetched.code === "SSRF_BLOCKED"
              ? "SSRF_BLOCKED"
              : "INVALID_INPUT",
        error: fetched.error,
        fieldErrors: { itchUrl: fetched.error },
      }
    }
    fetchedMetadata = fetched.metadata
    if (fetched.warning) {
      warning = fetched.warning
      source = "manual"
    }
  }

  const finalTitle =
    data.title ??
    fetchedMetadata?.title ??
    slugToFallbackTitle(urlResult.slug)
  const finalSummary =
    data.summary !== undefined
      ? data.summary
      : (fetchedMetadata?.summary ?? null)
  const finalThumbnail =
    data.thumbnailUrl !== undefined
      ? data.thumbnailUrl
      : (fetchedMetadata?.thumbnailUrl ?? null)
  const nextSortOrder =
    existing.reduce((max, row) => Math.max(max, row.sort_order ?? 0), -1) + 1

  const { data: inserted, error: insertError } = await supabase
    .from("profile_itch_games")
    .insert({
      user_id: user.id,
      itch_url: urlResult.canonical,
      itch_creator: urlResult.creator,
      itch_slug: urlResult.slug,
      itch_game_id: fetchedMetadata?.itchGameId ?? null,
      title: finalTitle,
      summary: finalSummary,
      thumbnail_url: finalThumbnail,
      engine: data.engine ?? null,
      role: data.role ?? null,
      jam_name: data.jamName ?? null,
      published_year: data.publishedYear ?? null,
      source,
      sort_order: Math.min(nextSortOrder, 1000),
    })
    .select(PROFILE_ITCH_GAMES_COLUMNS)
    .single()

  if (insertError) {
    if (insertError.code === "23505") {
      return {
        success: false,
        code: "DUPLICATE",
        error: "This itch.io game is already on your profile.",
        fieldErrors: { itchUrl: "This itch.io game is already on your profile." },
      }
    }
    return {
      success: false,
      code: "UNKNOWN",
      error: "Could not save this shipped game right now.",
    }
  }

  revalidateProfileGamePaths(user.id)
  return {
    success: true,
    game: inserted as ProfileItchGame,
    ...(warning ? { warning } : {}),
  }
}

/**
 * Updates metadata of an owned shipped itch.io game.
 */
export async function updateItchGame(
  input: UpdateItchGameInput,
): Promise<UpdateItchGameResult> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return {
      success: false,
      code: "UNAUTHORIZED",
      error: "Please sign in to update a shipped game.",
    }
  }

  const parsedInput = updateItchGameSchema.safeParse(input)
  if (!parsedInput.success) {
    const fieldErrors = toFieldErrorMap(parsedInput.error.issues)
    const firstMessage =
      parsedInput.error.issues[0]?.message ?? "Invalid game update."
    return {
      success: false,
      code: "INVALID_INPUT",
      error: firstMessage,
      fieldErrors,
    }
  }

  const { id, ...fields } = parsedInput.data
  const patch: Record<string, unknown> = {}
  if (fields.title !== undefined) patch.title = fields.title
  if (fields.summary !== undefined) patch.summary = fields.summary
  if (fields.thumbnailUrl !== undefined) patch.thumbnail_url = fields.thumbnailUrl
  if (fields.engine !== undefined) patch.engine = fields.engine
  if (fields.role !== undefined) patch.role = fields.role
  if (fields.jamName !== undefined) patch.jam_name = fields.jamName
  if (fields.publishedYear !== undefined) patch.published_year = fields.publishedYear
  if (fields.sortOrder !== undefined) patch.sort_order = fields.sortOrder

  if (Object.keys(patch).length === 0) {
    return {
      success: false,
      code: "INVALID_INPUT",
      error: "No fields provided to update.",
    }
  }

  const { data: updated, error } = await supabase
    .from("profile_itch_games")
    .update(patch)
    .eq("id", id)
    .eq("user_id", user.id)
    .select(PROFILE_ITCH_GAMES_COLUMNS)
    .maybeSingle()

  if (error) {
    if (isMissingItchGamesTableError(error)) {
      return {
        success: false,
        code: "MIGRATION_PENDING",
        error: "Shipped games storage is not enabled yet.",
      }
    }
    return {
      success: false,
      code: "UNKNOWN",
      error: "Could not update this shipped game right now.",
    }
  }

  if (!updated) {
    return {
      success: false,
      code: "NOT_FOUND",
      error: "Shipped game not found.",
    }
  }

  revalidateProfileGamePaths(user.id)
  return { success: true, game: updated as ProfileItchGame }
}

/**
 * Reorders the signed-in user's shipped itch.io games.
 */
export async function reorderItchGames(
  input: ReorderItchGamesInput,
): Promise<ReorderItchGamesResult> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return {
      success: false,
      code: "UNAUTHORIZED",
      error: "Please sign in to reorder your shipped games.",
    }
  }

  const parsedInput = reorderItchGamesSchema.safeParse(input)
  if (!parsedInput.success) {
    return {
      success: false,
      code: "INVALID_INPUT",
      error: parsedInput.error.issues[0]?.message ?? "Invalid game order.",
    }
  }

  const { orderedIds } = parsedInput.data

  const { data: ownedRows, error: fetchError } = await supabase
    .from("profile_itch_games")
    .select("id")
    .eq("user_id", user.id)
    .in("id", orderedIds)

  if (fetchError) {
    if (isMissingItchGamesTableError(fetchError)) {
      return {
        success: false,
        code: "MIGRATION_PENDING",
        error: "Shipped games storage is not enabled yet.",
      }
    }
    return {
      success: false,
      code: "UNKNOWN",
      error: "Could not verify your shipped games right now.",
    }
  }

  if ((ownedRows ?? []).length !== orderedIds.length) {
    return {
      success: false,
      code: "NOT_FOUND",
      error: "One or more shipped games could not be found.",
    }
  }

  for (let index = 0; index < orderedIds.length; index++) {
    const { error: updateError } = await supabase
      .from("profile_itch_games")
      .update({ sort_order: index })
      .eq("id", orderedIds[index])
      .eq("user_id", user.id)

    if (updateError) {
      return {
        success: false,
        code: "UNKNOWN",
        error: "Could not save the new game order right now.",
      }
    }
  }

  revalidateProfileGamePaths(user.id)
  return { success: true }
}

/**
 * Deletes an owned shipped itch.io game from the signed-in user's profile.
 */
export async function deleteItchGame(
  input: DeleteItchGameInput,
): Promise<DeleteItchGameResult> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return {
      success: false,
      code: "UNAUTHORIZED",
      error: "Please sign in to remove a shipped game.",
    }
  }

  const parsedInput = deleteItchGameSchema.safeParse(input)
  if (!parsedInput.success) {
    return {
      success: false,
      code: "INVALID_INPUT",
      error: parsedInput.error.issues[0]?.message ?? "Invalid game ID.",
    }
  }

  const { data: deleted, error } = await supabase
    .from("profile_itch_games")
    .delete()
    .eq("id", parsedInput.data.id)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle()

  if (error) {
    if (isMissingItchGamesTableError(error)) {
      return {
        success: false,
        code: "MIGRATION_PENDING",
        error: "Shipped games storage is not enabled yet.",
      }
    }
    return {
      success: false,
      code: "UNKNOWN",
      error: "Could not remove this shipped game right now.",
    }
  }

  if (!deleted) {
    return {
      success: false,
      code: "NOT_FOUND",
      error: "Shipped game not found.",
    }
  }

  revalidateProfileGamePaths(user.id)
  return { success: true }
}
