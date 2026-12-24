"use server"

import { createClient } from "@/lib/supabase/server"
import { isMissingColumnError } from "@/lib/optional-column"
import {
  normalizeProfileStyle,
  profileCustomizationSchema,
  type ProfileCustomizationInput,
  type ProfileStylePatch,
} from "@/lib/profile-style-schema"

export type UpdateProfileCustomizationResult =
  | { success: true; updated: ProfileStylePatch }
  | { success: false; error: string }

function isMissingProfileStyleColumn(error: { code?: string | null; message?: string | null } | null) {
  return (
    isMissingColumnError(error, "banner_preset") ||
    isMissingColumnError(error, "profile_accent") ||
    isMissingColumnError(error, "profile_section_order")
  )
}

export async function updateProfileCustomization(
  input: ProfileCustomizationInput,
): Promise<UpdateProfileCustomizationResult> {
  const parsed = profileCustomizationSchema.safeParse(input)
  if (!parsed.success) {
    const flat = parsed.error.flatten()
    const fieldMsg = Object.values(flat.fieldErrors).flat().find(Boolean)
    return { success: false, error: fieldMsg ?? flat.formErrors[0] ?? "Invalid profile customization." }
  }

  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return { success: false, error: "You must be signed in to update your profile." }
  }

  const patch = normalizeProfileStyle(parsed.data)
  if (Object.keys(patch).length === 0) {
    return { success: true, updated: {} }
  }

  const { error } = await supabase.from("profiles").update(patch).eq("id", user.id)
  if (error) {
    if (isMissingProfileStyleColumn(error)) {
      console.error("[updateProfileCustomization] profile style columns missing (run s7_profile_customization migration)")
      return { success: false, error: "Profile customization is not enabled yet." }
    }
    return { success: false, error: error.message ?? "Could not save profile customization." }
  }

  return { success: true, updated: patch }
}
