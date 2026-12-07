"use server"

import { revalidatePath } from "next/cache"
import { createClient } from "@/lib/supabase/server"
import {
  isAllowedProfileAvatarUrl,
  listProfileAvatarOptions,
  type ProfileAvatarOption,
} from "@/lib/avatar-gallery"
import { extractProviderAvatarFromAuthUser } from "@/lib/profile-provider-avatar"

export type ProviderAvatarInfo = {
  available: boolean
  url: string | null
  provider: "discord" | "google" | null
  isCurrent: boolean
}

export type GetProfileAvatarOptionsResult =
  | { success: true; options: ProfileAvatarOption[]; providerAvatar: ProviderAvatarInfo }
  | { success: false; error: string; code: "UNAUTHORIZED" }

export type SaveProfileAvatarChoiceInput =
  | string
  | { kind: "provider" }
  | { kind: "gallery"; url: string }

export type SaveProfileAvatarChoiceResult =
  | { success: true; avatarUrl: string }
  | {
      success: false
      error: string
      code: "UNAUTHORIZED" | "INVALID_INPUT" | "NO_PROVIDER_AVATAR" | "UNKNOWN"
    }

const EMPTY_PROVIDER: ProviderAvatarInfo = {
  available: false,
  url: null,
  provider: null,
  isCurrent: false,
}

/**
 * Returns the curated avatar list plus whether a Discord/Google photo is
 * available for the signed-in user (read server-side from auth metadata).
 * Sentinelle can also import listProfileAvatarOptions() from @/lib/avatar-gallery
 * for a client-side grid.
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

  const extracted = extractProviderAvatarFromAuthUser(user)
  let currentAvatarUrl: string | null = null
  const { data: profile } = await supabase
    .from("profiles")
    .select("avatar_url")
    .eq("id", user.id)
    .maybeSingle()
  if (profile && typeof profile.avatar_url === "string") {
    currentAvatarUrl = profile.avatar_url.trim() || null
  }

  const providerAvatar: ProviderAvatarInfo = extracted
    ? {
        available: true,
        url: extracted.url,
        provider: extracted.provider,
        isCurrent: currentAvatarUrl === extracted.url,
      }
    : EMPTY_PROVIDER

  return { success: true, options: listProfileAvatarOptions(), providerAvatar }
}

/**
 * Saves a chosen avatar on profiles.avatar_url (existing column).
 * Pass a gallery / official DiceBear URL string (or { kind: "gallery", url }),
 * or { kind: "provider" } to revert to the Discord/Google photo from the session.
 * The provider URL is always read server-side; client-supplied provider URLs are ignored.
 */
export async function saveProfileAvatarChoice(
  choice: SaveProfileAvatarChoiceInput,
): Promise<SaveProfileAvatarChoiceResult> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()
  if (authError || !user) {
    return { success: false, error: "You must be signed in.", code: "UNAUTHORIZED" }
  }

  let url: string

  if (typeof choice === "object" && choice !== null && choice.kind === "provider") {
    const extracted = extractProviderAvatarFromAuthUser(user)
    if (!extracted) {
      return {
        success: false,
        error: "No Discord or Google photo is available on this account.",
        code: "NO_PROVIDER_AVATAR",
      }
    }
    url = extracted.url
  } else {
    const raw = typeof choice === "string" ? choice : choice?.kind === "gallery" ? choice.url : null
    if (typeof raw !== "string" || !isAllowedProfileAvatarUrl(raw)) {
      return {
        success: false,
        error: "Choose an avatar from the official list.",
        code: "INVALID_INPUT",
      }
    }
    url = raw.trim()
  }

  const { error } = await supabase.from("profiles").update({ avatar_url: url }).eq("id", user.id)
  if (error) {
    return { success: false, error: error.message, code: "UNKNOWN" }
  }

  revalidatePath("/dashboard")
  revalidatePath("/find-members")
  return { success: true, avatarUrl: url }
}