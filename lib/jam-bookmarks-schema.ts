import { z } from "zod"
import { toSafeExternalUrl } from "@/lib/safe-url"

export const MAX_JAM_BOOKMARKS = 200

export const JAM_BOOKMARK_COLUMNS =
  "id, user_id, jam_slug, jam_title, starts_at, end_at, jam_url, reminder_7d, reminder_1d, reminded_7d_at, reminded_1d_at, created_at" as const

const JAM_SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,119}$/i

export const jamSlugSchema = z
  .string()
  .trim()
  .min(1, "Jam slug is required.")
  .max(120, "Jam slug is too long.")
  .regex(JAM_SLUG_PATTERN, "Invalid jam slug.")

const optionalIsoDate = z.preprocess(
  (v) => (v === undefined || v === null || (typeof v === "string" && v.trim() === "") ? null : v),
  z
    .string()
    .trim()
    .refine((s) => !Number.isNaN(Date.parse(s)), "Invalid jam date.")
    .transform((s) => new Date(s).toISOString())
    .nullable()
    .optional(),
)

const optionalSafeJamUrl = z.preprocess(
  (v) => (v === undefined || v === null || (typeof v === "string" && v.trim() === "") ? null : v),
  z
    .string()
    .trim()
    .max(500, "Jam URL is too long.")
    .refine((s) => toSafeExternalUrl(s) !== null, "Jam URL must start with http:// or https://.")
    .transform((s) => toSafeExternalUrl(s))
    .nullable()
    .optional(),
)

export const toggleJamBookmarkSchema = z.object({
  jamSlug: jamSlugSchema,
  jamTitle: z
    .string()
    .trim()
    .min(1, "Jam title is required.")
    .max(120, "Jam title must be 120 characters or fewer."),
  startsAt: optionalIsoDate,
  endAt: optionalIsoDate,
  jamUrl: optionalSafeJamUrl,
  reminder7d: z.boolean().optional(),
  reminder1d: z.boolean().optional(),
})

export const updateJamBookmarkRemindersSchema = z
  .object({
    jamSlug: jamSlugSchema,
    reminder7d: z.boolean().optional(),
    reminder1d: z.boolean().optional(),
  })
  .refine((d) => d.reminder7d !== undefined || d.reminder1d !== undefined, {
    message: "Provide at least one reminder setting to update.",
  })

export type ToggleJamBookmarkInput = z.input<typeof toggleJamBookmarkSchema>
export type UpdateJamBookmarkRemindersInput = z.input<typeof updateJamBookmarkRemindersSchema>

export type JamBookmarkRow = {
  id: string
  user_id: string
  jam_slug: string
  jam_title: string
  starts_at: string | null
  end_at: string | null
  jam_url: string | null
  reminder_7d: boolean
  reminder_1d: boolean
  reminded_7d_at: string | null
  reminded_1d_at: string | null
  created_at: string
}
