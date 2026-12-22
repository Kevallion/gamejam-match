import { z } from "zod"
import {
  ITCH_GAME_ENGINE_MAX_LENGTH,
  ITCH_GAME_JAM_NAME_MAX_LENGTH,
  ITCH_GAME_ROLE_MAX_LENGTH,
  ITCH_GAME_SUMMARY_MAX_LENGTH,
  ITCH_GAME_THUMBNAIL_MAX_LENGTH,
  ITCH_GAME_TITLE_MAX_LENGTH,
  ITCH_GAME_URL_MAX_LENGTH,
  MAX_ITCH_GAMES_PER_PROFILE,
  parseItchGameUrl,
  validateItchThumbnailUrl,
} from "./itch-game-url"

export type ItchGameSource = "url_import" | "manual" | "oauth_sync" | "oauth_import"

export type ProfileItchGame = {
  id: string
  user_id: string
  itch_url: string
  itch_creator: string
  itch_slug: string
  itch_game_id: number | null
  title: string
  summary: string | null
  thumbnail_url: string | null
  engine: string | null
  role: string | null
  jam_name: string | null
  published_year: number | null
  source: ItchGameSource
  sort_order: number
  created_at: string
  updated_at: string
}

const optionalTrimmedString = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, label + " must be " + max + " characters or fewer.")
    .optional()
    .nullable()
    .transform((v) => {
      if (v === undefined) return undefined
      if (v === null || v === "") return null
      return v
    })

const optionalThumbnailSchema = z
  .string()
  .trim()
  .max(
    ITCH_GAME_THUMBNAIL_MAX_LENGTH,
    "Thumbnail URL must be " + ITCH_GAME_THUMBNAIL_MAX_LENGTH + " characters or fewer.",
  )
  .optional()
  .nullable()
  .superRefine((val, ctx) => {
    if (val === undefined || val === null || val === "") return
    const check = validateItchThumbnailUrl(val)
    if (!check.ok) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: check.error,
      })
    }
  })
  .transform((val) => {
    if (val === undefined) return undefined
    if (val === null || val === "") return null
    const check = validateItchThumbnailUrl(val)
    return check.ok ? check.value : null
  })

const optionalPublishedYearSchema = z
  .union([z.number().int().min(1990).max(2100), z.null()])
  .optional()

export const importItchGameSchema = z.object({
  itchUrl: z
    .string()
    .trim()
    .min(1, "Please enter an itch.io game URL.")
    .max(
      ITCH_GAME_URL_MAX_LENGTH,
      "URL must be " + ITCH_GAME_URL_MAX_LENGTH + " characters or fewer.",
    )
    .superRefine((val, ctx) => {
      const check = parseItchGameUrl(val)
      if (!check.ok) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: check.error,
        })
      }
    }),
  title: optionalTrimmedString(ITCH_GAME_TITLE_MAX_LENGTH, "Game title"),
  summary: optionalTrimmedString(ITCH_GAME_SUMMARY_MAX_LENGTH, "Summary"),
  thumbnailUrl: optionalThumbnailSchema,
  engine: optionalTrimmedString(ITCH_GAME_ENGINE_MAX_LENGTH, "Engine"),
  role: optionalTrimmedString(ITCH_GAME_ROLE_MAX_LENGTH, "Role"),
  jamName: optionalTrimmedString(ITCH_GAME_JAM_NAME_MAX_LENGTH, "Jam name"),
  publishedYear: optionalPublishedYearSchema,
  skipFetch: z.boolean().optional(),
})

export type ImportItchGameInput = z.input<typeof importItchGameSchema>

export const updateItchGameSchema = z.object({
  id: z.string().uuid("Invalid game ID."),
  title: z
    .string()
    .trim()
    .min(1, "Game title cannot be empty.")
    .max(
      ITCH_GAME_TITLE_MAX_LENGTH,
      "Game title must be " + ITCH_GAME_TITLE_MAX_LENGTH + " characters or fewer.",
    )
    .optional(),
  summary: optionalTrimmedString(ITCH_GAME_SUMMARY_MAX_LENGTH, "Summary"),
  thumbnailUrl: optionalThumbnailSchema,
  engine: optionalTrimmedString(ITCH_GAME_ENGINE_MAX_LENGTH, "Engine"),
  role: optionalTrimmedString(ITCH_GAME_ROLE_MAX_LENGTH, "Role"),
  jamName: optionalTrimmedString(ITCH_GAME_JAM_NAME_MAX_LENGTH, "Jam name"),
  publishedYear: optionalPublishedYearSchema,
  sortOrder: z.number().int().min(0).max(1000).optional(),
})

export type UpdateItchGameInput = z.input<typeof updateItchGameSchema>

export const reorderItchGamesSchema = z.object({
  orderedIds: z
    .array(z.string().uuid("Invalid game ID."))
    .min(1, "Provide at least one game ID.")
    .max(
      MAX_ITCH_GAMES_PER_PROFILE,
      "Cannot reorder more than " + MAX_ITCH_GAMES_PER_PROFILE + " games.",
    )
    .refine((ids) => new Set(ids).size === ids.length, {
      message: "Game IDs must be unique.",
    }),
})

export type ReorderItchGamesInput = z.input<typeof reorderItchGamesSchema>

export const deleteItchGameSchema = z.object({
  id: z.string().uuid("Invalid game ID."),
})

export type DeleteItchGameInput = z.input<typeof deleteItchGameSchema>
