import { z } from "zod"
import {
  ENGINE_OPTIONS,
  EXPERIENCE_OPTIONS,
  JAM_STYLE_OPTIONS,
  LANGUAGE_OPTIONS,
  PROGRAMMING_LANGUAGE_OPTIONS,
  ROLE_OPTIONS,
} from "./constants"
import {
  PORTFOLIO_URL_ERROR,
  PORTFOLIO_URL_MAX_LENGTH,
  normalizePortfolioUrl,
} from "./portfolio-url"

const ROLE_VALUES = ROLE_OPTIONS.map((o) => o.value) as [string, ...string[]]
const EXPERIENCE_VALUES = EXPERIENCE_OPTIONS.map((o) => o.value) as [string, ...string[]]
const ENGINE_VALUES = ENGINE_OPTIONS.map((o) => o.value) as [string, ...string[]]
const LANGUAGE_VALUES = LANGUAGE_OPTIONS.map((o) => o.value) as [string, ...string[]]
const JAM_STYLE_VALUES = JAM_STYLE_OPTIONS.map((o) => o.value) as [string, ...string[]]
const PROGRAMMING_LANGUAGE_VALUES = PROGRAMMING_LANGUAGE_OPTIONS.map((o) => o.value) as [
  string,
  ...string[],
]

export const ONBOARDING_STEP_NUMBER = {
  role: 1,
  skills: 2,
  availability: 3,
  complete: 4,
} as const

export type OnboardingStepKey = keyof typeof ONBOARDING_STEP_NUMBER
export const ONBOARDING_STEP_MAX = 4

export const onboardingRoleEntrySchema = z.object({
  role: z.enum(ROLE_VALUES),
  experienceLevel: z.enum(EXPERIENCE_VALUES),
  isPrimary: z.boolean(),
})

export type OnboardingRoleEntry = z.infer<typeof onboardingRoleEntrySchema>

const optionalSafePortfolioUrlSchema = z
  .string()
  .trim()
  .max(
    PORTFOLIO_URL_MAX_LENGTH,
    `Portfolio link must be ${PORTFOLIO_URL_MAX_LENGTH} characters or fewer.`,
  )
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
  .optional()

export const onboardingRoleStepSchema = z
  .object({
    step: z.literal("role"),
    /** Optional on step 1; when provided, NOM-1 (3-20 chars if changed) is enforced server-side. */
    username: z.string().trim().nullable().optional(),
    roles: z
      .array(onboardingRoleEntrySchema)
      .min(1, "Please select at least one role.")
      .max(2, "You can only keep up to 2 roles."),
  })
  .superRefine((value, ctx) => {
    const seen = new Set<string>()
    value.roles.forEach((entry, index) => {
      if (seen.has(entry.role)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["roles", index, "role"],
          message: "Roles must be different.",
        })
      }
      seen.add(entry.role)
    })

    const primaryCount = value.roles.filter((entry) => entry.isPrimary).length
    if (primaryCount !== 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["roles"],
        message: "Exactly one primary role is required.",
      })
    }
  })

export const onboardingSkillsStepSchema = z.object({
  step: z.literal("skills"),
  defaultEngine: z.enum(ENGINE_VALUES).nullable().optional(),
  programmingLanguages: z
    .array(z.enum(PROGRAMMING_LANGUAGE_VALUES))
    .max(10, "You can select up to 10 programming languages.")
    .optional(),
  experienceLevel: z.enum(EXPERIENCE_VALUES).nullable().optional(),
  jamStyle: z.enum(JAM_STYLE_VALUES).nullable().optional(),
})

export const onboardingAvailabilityStepSchema = z.object({
  step: z.literal("availability"),
  defaultLanguage: z.enum(LANGUAGE_VALUES).nullable().optional(),
  availability: z
    .string()
    .trim()
    .max(240, "Availability note must be 240 characters or fewer.")
    .nullable()
    .optional(),
  bio: z
    .string()
    .trim()
    .max(500, "Bio must be 500 characters or fewer.")
    .nullable()
    .optional(),
  discordUsername: z
    .string()
    .trim()
    .max(100, "Discord username must be 100 characters or fewer.")
    .nullable()
    .optional(),
  portfolioUrl: optionalSafePortfolioUrlSchema,
})

export const onboardingCompleteStepSchema = z.object({
  step: z.literal("complete"),
  /** If omitted, the already-stored profile username is verified against NOM-1. */
  username: z.string().trim().nullable().optional(),
  publishImmediately: z.boolean().optional(),
  availability: z
    .string()
    .trim()
    .max(240, "Availability note must be 240 characters or fewer.")
    .nullable()
    .optional(),
})

export const saveOnboardingStepSchema = z.discriminatedUnion("step", [
  onboardingRoleStepSchema,
  onboardingSkillsStepSchema,
  onboardingAvailabilityStepSchema,
  onboardingCompleteStepSchema,
])

export type OnboardingRoleStepInput = z.infer<typeof onboardingRoleStepSchema>
export type OnboardingSkillsStepInput = z.infer<typeof onboardingSkillsStepSchema>
export type OnboardingAvailabilityStepInput = z.infer<typeof onboardingAvailabilityStepSchema>
export type OnboardingCompleteStepInput = z.infer<typeof onboardingCompleteStepSchema>
export type SaveOnboardingStepInput = z.infer<typeof saveOnboardingStepSchema>

export type NormalizedProfileRolePayload = {
  role: string
  experience_level: string
  is_primary: boolean
}

export function normalizeOnboardingRolesPayload(
  roles: ReadonlyArray<OnboardingRoleEntry>,
): NormalizedProfileRolePayload[] {
  if (roles.length === 0) return []
  const primary = roles.find((r) => r.isPrimary)
  if (!primary) return []
  const secondary = roles.find((r) => r.role !== primary.role)
  const out: NormalizedProfileRolePayload[] = [
    { role: primary.role, experience_level: primary.experienceLevel, is_primary: true },
  ]
  if (secondary) {
    out.push({
      role: secondary.role,
      experience_level: secondary.experienceLevel,
      is_primary: false,
    })
  }
  return out
}

/** Monotonic step progress calculation (clamped 0..4). */
export function computeNextOnboardingStep(
  currentStep: number | null | undefined,
  savedStep: OnboardingStepKey,
): number {
  const existing =
    typeof currentStep === "number" && Number.isFinite(currentStep)
      ? Math.max(0, Math.min(ONBOARDING_STEP_MAX, Math.floor(currentStep)))
      : 0
  return Math.max(existing, ONBOARDING_STEP_NUMBER[savedStep])
}

/**
 * ONB-3 invariant: onboarding XP (`COMPLETE_PROFILE`) and `has_completed_onboarding = true`
 * may ONLY be granted on the explicit `"complete"` step, and ONLY once (idempotent).
 */
export function shouldAwardOnboardingCompletionXp(
  step: OnboardingStepKey,
  wasAlreadyCompleted: boolean | null | undefined,
): boolean {
  return step === "complete" && wasAlreadyCompleted !== true
}

export function toOnboardingFieldErrorMap(
  issues: ReadonlyArray<{ path: readonly PropertyKey[]; message: string }>,
): Record<string, string> {
  const map: Record<string, string> = {}
  for (const issue of issues) {
    const key = issue.path.map((part) => String(part)).join(".") || "step"
    if (!map[key]) map[key] = issue.message
  }
  return map
}
