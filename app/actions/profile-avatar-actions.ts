"use server"

import { revalidatePath } from "next/cache"
import { createClient } from "@/lib/supabase/server"
import {
  isAllowedProfileAvatarUrl,
  listProfileAvatarOptions,
  type ProfileAvatarOption,
} from "@/lib/avatar-gallery"

export type GetProfileAvatarOptionsResult =
  | { success: true; options: ProfileAvatarOption[] }
  | { success: false; error: string; code: "UNAUTHORIZED" }

export type SaveProfileAvatarChoiceResult =
  | { success: true; avatarUrl: string }
  | {
      success: false
      error: string
      code: "UNAUTHORIZED" | "INVALID_INPUT" | "UNKNOWN"
    }

/**
 * Returns the curated avatar list for the signed-in user.
 * Sentinelle can also import listProfileAvatarOptions() from @/lib/avatar-gallery
 * for a client-side grid; this action exists so the picker can load through the session.
 */
export async function getProfileAvatarOptions(): Promise<GetProfileAvatarOptionsResult> {
  const supabase = await createClient()
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()
  if (error || !user) {
    return { success: false, error: "You must be signed in.", code: "UNAUTHORIZED" }
  }
  return { success: true, options: listProfileAvatarOptions() }
}

/**
 * Saves a chosen avatar on profiles.avatar_url (existing column).
 * `avatarUrl` must be in the curated gallery or match the official DiceBear pattern.
 */
export async function saveProfileAvatarChoice(
  avatarUrl: string,
): Promise<SaveProfileAvatarChoiceResult> {
  if (typeof avatarUrl !== "string" || !isAllowedProfileAvatarUrl(avatarUrl)) {
    return {
      success: false,
      error: "Choose an avatar from the official list.",
      code: "INVALID_INPUT",
    }
  }
  const url = avatarUrl.trim()

  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()
  if (authError || !user) {
    return { success: false, error: "You must be signed in.", code: "UNAUTHORIZED" }
  }

  const { error } = await supabase.from("profiles").update({ avatar_url: url }).eq("id", user.id)
  if (error) {
    return { success: false, error: error.message, code: "UNKNOWN" }
  }

  revalidatePath("/dashboard")
  revalidatePath("/find-members")
  return { success: true, avatarUrl: url }
}