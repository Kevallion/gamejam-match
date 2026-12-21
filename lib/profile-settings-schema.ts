import { z } from "zod"
import {
  EXPERIENCE_OPTIONS,
  JAM_STYLE_OPTIONS,
  PROGRAMMING_LANGUAGE_OPTIONS,
  ROLE_OPTIONS,
} from "@/lib/constants"
import { PORTFOLIO_URL_ERROR, PORTFOLIO_URL_MAX_LENGTH, normalizePortfolioUrl } from "@/lib/portfolio-url"

const ROLE_VALUES = ROLE_OPTIONS.map((option) => option.value)
const EXPERIENCE_VALUES = EXPERIENCE_OPTIONS.map((option) => option.value)
const JAM_STYLE_VALUES = JAM_STYLE_OPTIONS.map((option) => option.value)
const PROGRAMMING_LANGUAGE_VALUES = PROGRAMMING_LANGUAGE_OPTIONS.map((option) => option.value)

const profileRoleSchema = z.object({
  role: z.enum(ROLE_VALUES as [string, ...string[]]),
  experienceLevel: z.enum(EXPERIENCE_VALUES as [string, ...string[]]),
  isPrimary: z.boolean(),
})

export const saveProfileSettingsSchema = z
  .object({
    // NOM-1: trimmed here; the 3-20 limit is enforced in saveProfileSettings, only when the
    // username differs from the one stored in the database (existing usernames are tolerated).
    username: z.string().trim(),
    discordUsername: z.string().trim().max(100).nullable().optional(),
    defaultEngine: z.string().trim().max(100).nullable().optional(),
    defaultLanguage: z.string().trim().max(100).nullable().optional(),
    programmingLanguages: z
      .array(z.enum(PROGRAMMING_LANGUAGE_VALUES as [string, ...string[]]))
      .max(10)
      .optional(),
    portfolioUrl: z
      .string()
      .trim()
      .max(PORTFOLIO_URL_MAX_LENGTH, `Portfolio link must be ${PORTFOLIO_URL_MAX_LENGTH} characters or fewer.`)
      .superRefine((value, ctx) => {
        if (!value) return
        if (!normalizePortfolioUrl(value)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: PORTFOLIO_URL_ERROR,
          })
        }
      })
      .nullable()
      .optional(),
    jamStyle: z.enum(JAM_STYLE_VALUES as [string, ...string[]]).nullable().optional(),
    roles: z.array(profileRoleSchema).max(2, "You can only keep up to 2 roles."),
  })
  .superRefine((value, ctx) => {
    const dedup = new Set<string>()
    value.roles.forEach((role, index) => {
      if (dedup.has(role.role)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["roles", index, "role"],
          message: "Roles must be different.",
        })
      }
      dedup.add(role.role)
    })

    if (value.roles.length === 0) {
      return
    }

    const primaryCount = value.roles.filter((role) => role.isPrimary).length
    if (primaryCount !== 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["roles"],
        message: "Exactly one primary role is required when roles are set.",
      })
    }
  })

export type SaveProfileSettingsInput = z.infer<typeof saveProfileSettingsSchema>
