import { z } from "zod"

/**
 * S8 listing customization (Option C hybrid).
 *
 * Naming: the client sends camelCase (`cardStyle`, `accentColor`, `listingTags`);
 * the DB and `TeamRow` use snake_case (`card_style`, `accent_color`, `listing_tags`).
 */

export const CARD_STYLES = ["banner", "minimal"] as const
export type CardStyle = (typeof CARD_STYLES)[number]
export const DEFAULT_CARD_STYLE: CardStyle = "banner"

export const ACCENT_COLORS = ["teal", "lavender", "amber", "rose", "sky", "neutral"] as const
export type AccentColor = (typeof ACCENT_COLORS)[number]
export const DEFAULT_ACCENT_COLOR: AccentColor = "teal"

/** Allowed `teams.listing_tags` slugs (same list as the DB CHECK constraint). No free text. */
export const LISTING_TAG_SLUGS = [
  "2d",
  "3d",
  "pixel-art",
  "cozy",
  "horror",
  "narrative",
  "puzzle",
  "beginner-friendly",
  "voice-chat",
  "async-friendly",
] as const
export type ListingTagSlug = (typeof LISTING_TAG_SLUGS)[number]

export const LISTING_TAG_LABELS: Record<ListingTagSlug, string> = {
  "2d": "2D",
  "3d": "3D",
  "pixel-art": "Pixel Art",
  cozy: "Cozy",
  horror: "Horror",
  narrative: "Narrative",
  puzzle: "Puzzle",
  "beginner-friendly": "Beginner-friendly",
  "voice-chat": "Voice chat",
  "async-friendly": "Async-friendly",
}

export const MAX_LISTING_TAGS = 4

/** Columns to add to a teams select when the listing style is needed. */
export const TEAM_STYLE_COLUMNS = "card_style, accent_color, listing_tags" as const

const emptyToUndefined = (v: unknown) =>
  v === null || (typeof v === "string" && v.trim() === "") ? undefined : v

export const cardStyleSchema = z.preprocess(
  emptyToUndefined,
  z.enum(CARD_STYLES, { message: "Invalid card style." }).optional(),
)

export const accentColorSchema = z.preprocess(
  emptyToUndefined,
  z.enum(ACCENT_COLORS, { message: "Invalid accent color." }).optional(),
)

function dedupePreserveOrder(tags: ListingTagSlug[]): ListingTagSlug[] {
  return Array.from(new Set(tags))
}

/**
 * Optional list of allowlisted slugs. Duplicates are removed (first occurrence
 * kept); more than MAX_LISTING_TAGS unique tags is rejected.
 */
export const listingTagsSchema = z.preprocess(
  (v) => (v === null ? undefined : v),
  z
    .array(z.enum(LISTING_TAG_SLUGS, { message: "Unknown listing tag. Pick tags from the list." }), {
      message: "Listing tags must be a list.",
    })
    .transform(dedupePreserveOrder)
    .refine((tags) => tags.length <= MAX_LISTING_TAGS, {
      message: `Choose up to ${MAX_LISTING_TAGS} listing tags.`,
    })
    .optional(),
)

/** Shape shared by the create and update team schemas (camelCase input). */
export const teamStyleFields = {
  cardStyle: cardStyleSchema,
  accentColor: accentColorSchema,
  listingTags: listingTagsSchema,
}

export type TeamStyleInput = {
  cardStyle?: CardStyle | null
  accentColor?: AccentColor | null
  listingTags?: ListingTagSlug[] | null
}

export type TeamStyleValue = {
  card_style: CardStyle
  accent_color: AccentColor
  listing_tags: ListingTagSlug[]
}

export type TeamStylePatch = Partial<TeamStyleValue>

/** Create: every column is written, omitted fields get the defaults. Input must already be parsed. */
export function normalizeTeamStyle(input: TeamStyleInput): TeamStyleValue {
  return {
    card_style: input.cardStyle ?? DEFAULT_CARD_STYLE,
    accent_color: input.accentColor ?? DEFAULT_ACCENT_COLOR,
    listing_tags: input.listingTags ? dedupePreserveOrder(input.listingTags) : [],
  }
}

/**
 * Update: only fields the client actually sent are written, so omitted fields
 * keep their stored value. `null` / `""` reset a field to its default.
 */
export function buildTeamStylePatch(input: TeamStyleInput): TeamStylePatch {
  const patch: TeamStylePatch = {}
  if (input.cardStyle !== undefined) patch.card_style = input.cardStyle ?? DEFAULT_CARD_STYLE
  if (input.accentColor !== undefined) patch.accent_color = input.accentColor ?? DEFAULT_ACCENT_COLOR
  if (input.listingTags !== undefined) {
    patch.listing_tags = input.listingTags ? dedupePreserveOrder(input.listingTags) : []
  }
  return patch
}
