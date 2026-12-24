"use server"

import { createClient } from "@/lib/supabase/server"
import { toSafeExternalUrl } from "@/lib/safe-url"
import {
  JAM_BOOKMARK_COLUMNS,
  MAX_JAM_BOOKMARKS,
  toggleJamBookmarkSchema,
  updateJamBookmarkRemindersSchema,
  type JamBookmarkRow,
  type ToggleJamBookmarkInput,
  type UpdateJamBookmarkRemindersInput,
} from "@/lib/jam-bookmarks-schema"

type DbErrorLike = { code?: string | null; message?: string | null } | null | undefined

function mapBookmarkDbError(
  scope: string,
  error: DbErrorLike,
  fallback: string,
  quotaMessage?: string,
): string {
  if (error) {
    console.error(`[jam-bookmarks:${scope}]`, {
      code: error.code ?? null,
      message: error.message ?? null,
    })
  }
  if (error?.code === "23514" && quotaMessage && (error.message ?? "").toLowerCase().includes("limit reached")) {
    return quotaMessage
  }
  return fallback
}

export type ListMyJamBookmarksResult =
  | { success: true; bookmarks: JamBookmarkRow[] }
  | { success: false; error: string }

export type ToggleJamBookmarkResult =
  | { success: true; bookmarked: true; bookmark: JamBookmarkRow }
  | { success: true; bookmarked: false }
  | { success: false; error: string }

export type UpdateJamBookmarkRemindersResult =
  | { success: true; bookmark: JamBookmarkRow }
  | { success: false; error: string }

export async function listMyJamBookmarks(): Promise<ListMyJamBookmarksResult> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return { success: false, error: "You must be signed in to view your bookmarks." }
  }

  const { data, error } = await supabase
    .from("jam_bookmarks")
    .select(JAM_BOOKMARK_COLUMNS)
    .eq("user_id", user.id)
    .order("starts_at", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false })

  if (error) {
    return {
      success: false,
      error: mapBookmarkDbError(
        "listMyJamBookmarks",
        error,
        "Could not load jam bookmarks. Please try again.",
      ),
    }
  }

  return { success: true, bookmarks: (data ?? []) as JamBookmarkRow[] }
}

export async function toggleJamBookmark(
  input: ToggleJamBookmarkInput,
): Promise<ToggleJamBookmarkResult> {
  const parsed = toggleJamBookmarkSchema.safeParse(input)
  if (!parsed.success) {
    const flat = parsed.error.flatten()
    const fieldMsg = Object.values(flat.fieldErrors).flat().find(Boolean)
    return { success: false, error: fieldMsg ?? flat.formErrors[0] ?? "Invalid bookmark data." }
  }

  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return { success: false, error: "You must be signed in to bookmark a jam." }
  }

  const { jamSlug, jamTitle, startsAt, endAt, jamUrl, reminder7d, reminder1d } = parsed.data

  const { data: existing, error: lookupError } = await supabase
    .from("jam_bookmarks")
    .select("id")
    .eq("user_id", user.id)
    .eq("jam_slug", jamSlug)
    .maybeSingle()

  if (lookupError) {
    return {
      success: false,
      error: mapBookmarkDbError(
        "toggleJamBookmark:lookup",
        lookupError,
        "Could not check bookmark status. Please try again.",
      ),
    }
  }

  if (existing?.id) {
    const { error: deleteError } = await supabase
      .from("jam_bookmarks")
      .delete()
      .eq("id", existing.id)
      .eq("user_id", user.id)

    if (deleteError) {
      return {
        success: false,
        error: mapBookmarkDbError(
          "toggleJamBookmark:delete",
          deleteError,
          "Could not remove bookmark. Please try again.",
        ),
      }
    }
    return { success: true, bookmarked: false }
  }

  const safeUrl = jamUrl ? toSafeExternalUrl(jamUrl) : null
  const { data: inserted, error: insertError } = await supabase
    .from("jam_bookmarks")
    .insert({
      user_id: user.id,
      jam_slug: jamSlug,
      jam_title: jamTitle,
      starts_at: startsAt ?? null,
      end_at: endAt ?? null,
      jam_url: safeUrl,
      reminder_7d: reminder7d ?? true,
      reminder_1d: reminder1d ?? true,
    })
    .select(JAM_BOOKMARK_COLUMNS)
    .single()

  if (insertError || !inserted) {
    return {
      success: false,
      error: mapBookmarkDbError(
        "toggleJamBookmark:insert",
        insertError,
        "Could not save bookmark. Please try again.",
        `Saved jam limit reached (max ${MAX_JAM_BOOKMARKS}).`,
      ),
    }
  }

  return { success: true, bookmarked: true, bookmark: inserted as JamBookmarkRow }
}

export async function updateJamBookmarkReminders(
  input: UpdateJamBookmarkRemindersInput,
): Promise<UpdateJamBookmarkRemindersResult> {
  const parsed = updateJamBookmarkRemindersSchema.safeParse(input)
  if (!parsed.success) {
    const flat = parsed.error.flatten()
    const fieldMsg = Object.values(flat.fieldErrors).flat().find(Boolean)
    return { success: false, error: fieldMsg ?? flat.formErrors[0] ?? "Invalid reminder settings." }
  }

  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return { success: false, error: "You must be signed in to update reminders." }
  }

  const patch: { reminder_7d?: boolean; reminder_1d?: boolean } = {}
  if (parsed.data.reminder7d !== undefined) patch.reminder_7d = parsed.data.reminder7d
  if (parsed.data.reminder1d !== undefined) patch.reminder_1d = parsed.data.reminder1d

  const { data, error } = await supabase
    .from("jam_bookmarks")
    .update(patch)
    .eq("user_id", user.id)
    .eq("jam_slug", parsed.data.jamSlug)
    .select(JAM_BOOKMARK_COLUMNS)
    .maybeSingle()

  if (error) {
    return {
      success: false,
      error: mapBookmarkDbError(
        "updateJamBookmarkReminders",
        error,
        "Could not update reminders. Please try again.",
      ),
    }
  }
  if (!data) {
    return { success: false, error: "Bookmark not found." }
  }

  return { success: true, bookmark: data as JamBookmarkRow }
}
