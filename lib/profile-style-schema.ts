import { z } from "zod"

/**
 * S7 visual profile customization.
 *
 * Naming: client input uses camelCase (`bannerPreset`, `profileAccent`, `profileSectionOrder`);
 * DB and `ProfileRow` use snake_case (`banner_preset`, `profile_accent`, `profile_section_order`).
 */

export const BANNER_PRESETS = [
  "none",
  "teal-grid",
  "lavender-wave",
  "amber-dots",
  "rose-horizon",
  "sky-nodes",
  "neutral-slate",
] as const
export type BannerPreset = (typeof BANNER_PRESETS)[number]
export const DEFAULT_BANNER_PRESET: BannerPreset = "none"

export const PROFILE_ACCENTS = ["teal", "lavender", "amber", "rose", "sky", "neutral"] as const
export type ProfileAccent = (typeof PROFILE_ACCENTS)[number]
export const DEFAULT_PROFILE_ACCENT: ProfileAccent = "teal"

export const PROFILE_SECTIONS = ["about", "games", "squads", "badges"] as const
export type ProfileSection = (typeof PROFILE_SECTIONS)[number]
export const DEFAULT_PROFILE_SECTION_ORDER: readonly ProfileSection[] = [
  "about",
  "games",
  "squads",
  "badges",
]

export const PROFILE_STYLE_COLUMNS = "banner_preset, profile_accent, profile_section_order" as const

const emptyToUndefined = (v: unknown) =>
  v === null || (typeof v === "string" && v.trim() === "") ? undefined : v

function dedupePreserveOrder<T>(items: readonly T[]): T[] {
  return Array.from(new Set(items))
}

export const bannerPresetSchema = z.preprocess(
  emptyToUndefined,
  z.enum(BANNER_PRESETS, { message: "Invalid banner preset." }).optional(),
)

export const profileAccentSchema = z.preprocess(
  emptyToUndefined,
  z.enum(PROFILE_ACCENTS, { message: "Invalid profile accent." }).optional(),
)

/**
 * Deduplicated list of up to 4 profile sections in display order.
 * Omitted sections stay omitted (allowing the user to hide sections);
 * omitting the field itself keeps the stored order unchanged on update.
 */
export const profileSectionOrderSchema = z.preprocess(
  (v) => (v === null ? undefined : v),
  z
    .array(z.enum(PROFILE_SECTIONS, { message: "Invalid profile section." }), {
      message: "Profile section order must be a list.",
    })
    .transform(dedupePreserveOrder)
    .refine((items) => items.length <= PROFILE_SECTIONS.length, {
      message: `Choose up to ${PROFILE_SECTIONS.length} profile sections.`,
    })
    .optional(),
)

export const profileCustomizationSchema = z.object({
  bannerPreset: bannerPresetSchema,
  profileAccent: profileAccentSchema,
  profileSectionOrder: profileSectionOrderSchema,
})

export type ProfileCustomizationInput = z.input<typeof profileCustomizationSchema>
export type ProfileCustomizationParsed = z.infer<typeof profileCustomizationSchema>

export type ProfileStylePatch = {
  banner_preset?: BannerPreset
  profile_accent?: ProfileAccent
  profile_section_order?: ProfileSection[]
}

/**
 * Builds a partial snake_case DB patch containing only the fields explicitly
 * provided by the caller.
 */
export function normalizeProfileStyle(input: ProfileCustomizationParsed): ProfileStylePatch {
  const patch: ProfileStylePatch = {}
  if (input.bannerPreset !== undefined) patch.banner_preset = input.bannerPreset
  if (input.profileAccent !== undefined) patch.profile_accent = input.profileAccent
  if (input.profileSectionOrder !== undefined) {
    patch.profile_section_order = dedupePreserveOrder(input.profileSectionOrder)
  }
  return patch
}
