import type { CSSProperties } from "react"
import {
  BANNER_PRESETS,
  DEFAULT_BANNER_PRESET,
  DEFAULT_PROFILE_ACCENT,
  DEFAULT_PROFILE_SECTION_ORDER,
  PROFILE_ACCENTS,
  PROFILE_SECTIONS,
  PROFILE_STYLE_COLUMNS,
  type BannerPreset,
  type ProfileAccent,
  type ProfileSection,
} from "@/lib/profile-style-schema"

export {
  BANNER_PRESETS,
  DEFAULT_BANNER_PRESET,
  DEFAULT_PROFILE_ACCENT,
  DEFAULT_PROFILE_SECTION_ORDER,
  PROFILE_ACCENTS,
  PROFILE_SECTIONS,
  PROFILE_STYLE_COLUMNS,
  type BannerPreset,
  type ProfileAccent,
  type ProfileSection,
}

export type ProfileAccentToken = {
  id: ProfileAccent
  label: string
  dark: string
  onDark: string
  light: string
  onLight: string
}

/** Curated DS-1 AA/AAA profile accents (same 6 values as S8 squad accents). */
export const PROFILE_ACCENT_TOKENS: Record<ProfileAccent, ProfileAccentToken> = {
  teal: {
    id: "teal",
    label: "Teal",
    dark: "#43c6b9",
    onDark: "#0a2120",
    light: "#0f766e",
    onLight: "#faf7f2",
  },
  lavender: {
    id: "lavender",
    label: "Lavender",
    dark: "#b4a5f8",
    onDark: "#171128",
    light: "#5b42b8",
    onLight: "#faf7f2",
  },
  amber: {
    id: "amber",
    label: "Amber",
    dark: "#e8b454",
    onDark: "#231703",
    light: "#965f08",
    onLight: "#faf7f2",
  },
  rose: {
    id: "rose",
    label: "Rose",
    dark: "#ec89b0",
    onDark: "#240a16",
    light: "#a12f62",
    onLight: "#faf7f2",
  },
  sky: {
    id: "sky",
    label: "Sky",
    dark: "#6cc2ef",
    onDark: "#071f2b",
    light: "#0c6591",
    onLight: "#faf7f2",
  },
  neutral: {
    id: "neutral",
    label: "Neutral",
    dark: "#9b96ad",
    onDark: "#13111c",
    light: "#575266",
    onLight: "#faf7f2",
  },
}

export type BannerPresetMeta = {
  id: BannerPreset
  label: string
  accent: ProfileAccent
}

export const BANNER_PRESET_META: Record<BannerPreset, BannerPresetMeta> = {
  none: { id: "none", label: "None", accent: "neutral" },
  "teal-grid": { id: "teal-grid", label: "Teal grid", accent: "teal" },
  "lavender-wave": { id: "lavender-wave", label: "Lavender wave", accent: "lavender" },
  "amber-dots": { id: "amber-dots", label: "Amber dots", accent: "amber" },
  "rose-horizon": { id: "rose-horizon", label: "Rose horizon", accent: "rose" },
  "sky-nodes": { id: "sky-nodes", label: "Sky nodes", accent: "sky" },
  "neutral-slate": { id: "neutral-slate", label: "Neutral slate", accent: "neutral" },
}

export type ProfileSectionMeta = {
  id: ProfileSection
  label: string
  description: string
}

export const PROFILE_SECTION_META: Record<ProfileSection, ProfileSectionMeta> = {
  about: { id: "about", label: "About", description: "Short bio and introduction" },
  games: { id: "games", label: "Shipped games", description: "itch.io projects on your profile" },
  squads: { id: "squads", label: "Squads", description: "Current jam squads" },
  badges: { id: "badges", label: "Badges", description: "Earned milestones and stats" },
}

export function resolveBannerPreset(raw: unknown): BannerPreset {
  if (typeof raw === "string" && (BANNER_PRESETS as readonly string[]).includes(raw)) {
    return raw as BannerPreset
  }
  return DEFAULT_BANNER_PRESET
}

export function resolveProfileAccent(raw: unknown): ProfileAccent {
  if (typeof raw === "string" && (PROFILE_ACCENTS as readonly string[]).includes(raw)) {
    return raw as ProfileAccent
  }
  return DEFAULT_PROFILE_ACCENT
}

/**
 * Resolves stored section order.
 * Null or undefined falls back to DEFAULT_PROFILE_SECTION_ORDER.
 * An explicit array (including empty []) preserves the user's chosen visibility and order.
 */
export function resolveProfileSectionOrder(raw: unknown): ProfileSection[] {
  if (!Array.isArray(raw)) {
    return [...DEFAULT_PROFILE_SECTION_ORDER]
  }
  const seen = new Set<ProfileSection>()
  const result: ProfileSection[] = []
  for (const item of raw) {
    if (
      typeof item === "string" &&
      (PROFILE_SECTIONS as readonly string[]).includes(item) &&
      !seen.has(item as ProfileSection)
    ) {
      seen.add(item as ProfileSection)
      result.push(item as ProfileSection)
    }
  }
  return result
}

export function profileAccentStyle(accent: ProfileAccent): CSSProperties {
  const token = PROFILE_ACCENT_TOKENS[accent]
  return {
    "--profile-accent-dark": token.dark,
    "--profile-accent-on-dark": token.onDark,
    "--profile-accent-light": token.light,
    "--profile-accent-on-light": token.onLight,
  } as CSSProperties
}
