import {
  ACCENT_COLORS,
  CARD_STYLES,
  DEFAULT_ACCENT_COLOR,
  DEFAULT_CARD_STYLE,
  LISTING_TAG_LABELS,
  LISTING_TAG_SLUGS,
  MAX_LISTING_TAGS,
  type AccentColor,
  type CardStyle,
  type ListingTagSlug,
} from "@/lib/team-style-schema"

/**
 * S8 hybrid listing customization UI tokens (DS-1 curated AA/AAA dark + warm-cream light).
 * Values are mirrored in `app/globals.css` via `[data-squad-accent="..."]` for zero-flash SSR.
 */

export type SquadAccentToken = {
  value: AccentColor
  label: string
  dark: string
  onDark: string
  light: string
  onLight: string
}

export const SQUAD_ACCENT_TOKENS: Record<AccentColor, SquadAccentToken> = {
  teal: {
    value: "teal",
    label: "Teal",
    dark: "#43c6b9",
    onDark: "#0a2120",
    light: "#0f766e",
    onLight: "#faf7f2",
  },
  lavender: {
    value: "lavender",
    label: "Lavender",
    dark: "#b4a5f8",
    onDark: "#171128",
    light: "#5b42b8",
    onLight: "#faf7f2",
  },
  amber: {
    value: "amber",
    label: "Amber",
    dark: "#e8b454",
    onDark: "#231703",
    light: "#965f08",
    onLight: "#faf7f2",
  },
  rose: {
    value: "rose",
    label: "Rose",
    dark: "#ec89b0",
    onDark: "#240a16",
    light: "#a12f62",
    onLight: "#faf7f2",
  },
  sky: {
    value: "sky",
    label: "Sky",
    dark: "#6cc2ef",
    onDark: "#071f2b",
    light: "#0c6591",
    onLight: "#faf7f2",
  },
  neutral: {
    value: "neutral",
    label: "Neutral",
    dark: "#9b96ad",
    onDark: "#13111c",
    light: "#575266",
    onLight: "#faf7f2",
  },
}

export const CARD_STYLE_OPTIONS: readonly {
  value: CardStyle
  label: string
  hint: string
}[] = [
  {
    value: "banner",
    label: "Banner artwork",
    hint: "Illustrated cover with a subtle accent line.",
  },
  {
    value: "minimal",
    label: "Minimal accent bar",
    hint: "Clean 4 px accent bar, no cover artwork.",
  },
] as const

const CARD_STYLE_SET = new Set<string>(CARD_STYLES)
const ACCENT_COLOR_SET = new Set<string>(ACCENT_COLORS)
const LISTING_TAG_SET = new Set<string>(LISTING_TAG_SLUGS)

export function normalizeCardStyle(raw: unknown): CardStyle {
  if (typeof raw === "string" && CARD_STYLE_SET.has(raw)) {
    return raw as CardStyle
  }
  return DEFAULT_CARD_STYLE
}

export function normalizeAccentColor(raw: unknown): AccentColor {
  if (typeof raw === "string" && ACCENT_COLOR_SET.has(raw)) {
    return raw as AccentColor
  }
  return DEFAULT_ACCENT_COLOR
}

export function normalizeListingTags(raw: unknown): ListingTagSlug[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<ListingTagSlug>()
  const out: ListingTagSlug[] = []
  for (const item of raw) {
    if (typeof item !== "string" || !LISTING_TAG_SET.has(item)) continue
    const slug = item as ListingTagSlug
    if (seen.has(slug)) continue
    seen.add(slug)
    out.push(slug)
    if (out.length >= MAX_LISTING_TAGS) break
  }
  return out
}

/**
 * Formats curated listing tags as flat inline text separated by middle dots.
 * Passive metadata stays flat (zero bordered pills).
 */
export function formatListingTagsText(tags: readonly string[] | null | undefined): string {
  const normalized = normalizeListingTags(tags)
  if (normalized.length === 0) return ""
  return normalized.map((slug) => LISTING_TAG_LABELS[slug]).join(" \u00b7 ")
}

/** Data attribute helper for theming squad accents via CSS variables in dark and light modes. */
export function squadAccentAttr(accent: AccentColor | string | null | undefined): AccentColor {
  return normalizeAccentColor(accent)
}
