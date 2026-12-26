"use server"

import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { sendEmailWithLayout } from "@/lib/mail"
import { escapeHtml } from "@/lib/mail-template"
import { CURRENT_ONBOARDING_VERSION } from "@/lib/onboarding"
import { awardXP } from "@/lib/gamification"
import type { GamificationRewardSummary } from "@/lib/gamification-reward-types"
import { gamificationRewardHasToast } from "@/lib/gamification-reward-types"
import { parseProgrammingLanguages } from "@/lib/constants"
import { isMissingColumnError } from "@/lib/optional-column"
import { readOwnDiscordUsername, upsertOwnDiscordUsername } from "@/lib/profile-discord"
import { resolveUsernameSubmission } from "@/lib/name-limits"
import { normalizePortfolioUrl, validatePortfolioUrl } from "@/lib/portfolio-url"
import {
  ONBOARDING_STEP_MAX,
  computeNextOnboardingStep,
  normalizeOnboardingRolesPayload,
  saveOnboardingStepSchema,
  shouldAwardOnboardingCompletionXp,
  toOnboardingFieldErrorMap,
  type NormalizedProfileRolePayload,
  type OnboardingAvailabilityStepInput,
  type OnboardingCompleteStepInput,
  type OnboardingRoleEntry,
  type OnboardingRoleStepInput,
  type OnboardingSkillsStepInput,
  type OnboardingStepKey,
  type SaveOnboardingStepInput,
} from "@/lib/onboarding-steps-schema"

export type OnboardingGamificationStep = {
  action: string
  reward: GamificationRewardSummary
}

/**
 * Persists onboarding preferences for the current user
 * and marks the onboarding as completed.
 */
export type CompleteOnboardingInput = {
  username?: string | null
  defaultRole?: string | null
  defaultEngine?: string | null
  defaultLanguage?: string | null
  discordUsername?: string | null
  portfolioUrl?: string | null
  publishImmediately?: boolean
}

export type SaveOnboardingStepErrorCode =
  | "UNAUTHORIZED"
  | "INVALID_INPUT"
  | "USERNAME_TAKEN"
  | "INCOMPLETE_PROFILE"
  | "UNKNOWN"

export type SaveOnboardingStepResult =
  | {
      success: true
      step: OnboardingStepKey
      onboardingStep: number
      hasCompletedOnboarding: boolean
      alreadyCompleted?: boolean
      warning?: string
      gamification?: OnboardingGamificationStep[]
    }
  | {
      success: false
      error: string
      code: SaveOnboardingStepErrorCode
      fieldErrors?: Record<string, string>
    }

export type OnboardingProgressData = {
  hasCompletedOnboarding: boolean
  onboardingStep: number
  username: string | null
  defaultRole: string | null
  defaultEngine: string | null
  defaultLanguage: string | null
  experienceLevel: string | null
  jamStyle: string | null
  programmingLanguages: string[]
  availability: string | null
  bio: string | null
  portfolioUrl: string | null
  discordUsername: string | null
  roles: OnboardingRoleEntry[]
}

export type GetOnboardingProgressResult =
  | { success: true; data: OnboardingProgressData }
  | { success: false; error: string; code: "UNAUTHORIZED" | "UNKNOWN" }

/** First non-empty trimmed string, or null — used so "None / No default" does not wipe existing profile data. */
function firstNonEmpty(...parts: (string | null | undefined)[]): string | null {
  for (const p of parts) {
    if (typeof p === "string" && p.trim()) return p.trim()
  }
  return null
}

function isMissingRpcError(
  error: { code?: string | null; message?: string | null } | null | undefined,
  functionName: string,
): boolean {
  if (!error) return false
  const code = (error.code ?? "").toUpperCase()
  const message = (error.message ?? "").toLowerCase()
  return (
    code === "PGRST202" ||
    (code === "42883" && message.includes(functionName.toLowerCase()))
  )
}

async function replaceProfileRolesAtomic(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  profileRoles: NormalizedProfileRolePayload[],
): Promise<string | null> {
  const { error: rpcError } = await supabase.rpc("replace_own_profile_roles", {
    p_roles: profileRoles,
  })
  if (!rpcError) return null
  if (!isMissingRpcError(rpcError, "replace_own_profile_roles")) {
    return rpcError.message
  }

  // Fallback when migration 20261116224000 is not in schema cache.
  const { error: deleteErr } = await supabase
    .from("profile_roles")
    .delete()
    .eq("user_id", userId)
  if (deleteErr) return deleteErr.message

  if (profileRoles.length > 0) {
    const { error: insertErr } = await supabase
      .from("profile_roles")
      .insert(profileRoles.map((r) => ({ user_id: userId, ...r })))
    if (insertErr) return insertErr.message
  }
  return null
}

function sendOnboardingWelcomeEmail(
  userId: string,
  email: string | undefined,
  displayNameCandidate: string | null,
) {
  try {
    if (!email) return
    const displayName =
      displayNameCandidate ||
      email.split("@")[0]?.trim() ||
      "there"

    const safeName = escapeHtml(displayName)
    const subject = "Welcome to the crew 🚀 (and why I built this)"
    const P = "margin:0 0 14px;color:#4b5563;font-size:16px;line-height:1.65;"

    const contentHtml = `
        <p style="${P}">Hey ${safeName}!</p>
        <p style="${P}">First of all, welcome to GameJamCrew. I'm really glad you're here.</p>
        <p style="${P}">Since you just joined, I wanted to take a quick minute to introduce myself and tell you why this platform exists.</p>
        <p style="${P}">I'm the solo developer behind GameJamCrew. I built this tool for one simple reason: getting into the game industry and finding a team shouldn't be a nightmare.</p>
        <p style="${P}">As a former game dev student who had to drop out due to a lack of funds, I know how frustrating the "experience paradox" is. You need a portfolio to get a team, but you need a team to build a portfolio. For too long, the only way to find jam partners was to scroll endlessly through chaotic Discord servers, hoping to get noticed.</p>
        <p style="${P}">I got tired of it, so I coded this platform.</p>
        <p style="${P}">I truly believe that the future of gaming doesn't belong to 1,000-person AAA studios. It belongs to small, passionate teams: developers, artists, and musicians, who come together to build games with complete creative freedom.</p>
        <p style="${P}">GameJamCrew is here to help you find your squad, build your portfolio, and launch your career.</p>
        <p style="${P}"><strong style="color:#1f2937;">So, what's next?</strong><br/>The best way to start is to complete your Jammer profile so teams can find you.</p>
        <p style="${P}">But before you do that, I have a quick question for you (just hit "reply" to this email, I read every single one!):<br/>👉 What is your main role (Coder, 2D Artist, Audio...) and what is the #1 thing you struggle with when participating in a Game Jam?</p>
        <p style="${P}">Let's build some great games together.</p>
        <p style="margin:0;color:#9ca3af;font-size:14px;line-height:1.5;">Cheers,<br/>Founder of GameJamCrew</p>
      `

    void sendEmailWithLayout(
      email,
      subject,
      "Welcome to the crew 🚀",
      contentHtml,
      {
        from: "Wisllor | GameJamCrew <notifications@gamejamcrew.com>",
        recipient: { userId, category: "matching_announcements" },
      },
    )
  } catch {
    // Silent failure: email should never block onboarding.
  }
}

/**
 * Legacy single-shot onboarding completion action — preserved 100% backward compatible
 * for existing UI callers until Sentinelle switches to `saveOnboardingStep`.
 */
export async function completeOnboarding(
  input: CompleteOnboardingInput,
): Promise<{
  success: boolean
  error?: string
  warning?: string
  gamification?: OnboardingGamificationStep[]
}> {
  const supabase = await createClient()

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return { success: false, error: "User not authenticated" }
  }

  const pickedDefaultRole = input.defaultRole?.trim() || null
  const pickedDefaultEngine = input.defaultEngine?.trim() || null
  const pickedDefaultLanguage = input.defaultLanguage?.trim() || null
  const pickedDiscord = input.discordUsername?.trim() || null
  const portfolioCheck = validatePortfolioUrl(input.portfolioUrl)
  if (!portfolioCheck.ok) {
    return { success: false, error: portfolioCheck.error }
  }
  const pickedPortfolio = portfolioCheck.value
  const publishImmediately = input.publishImmediately === true

  const { data: existingProfile, error: existingProfileError } = await supabase
    .from("profiles")
    .select(
      "username, has_completed_onboarding, role, engine, language, default_role, default_engine, default_language, main_role, experience, experience_level, jam_style, bio, portfolio_link, portfolio_url",
    )
    .eq("id", user.id)
    .maybeSingle()

  if (existingProfileError) {
    return { success: false, error: "Could not check your username. Please try again." }
  }

  const usernameDecision = resolveUsernameSubmission(
    input.username,
    (existingProfile?.username as string | null | undefined) ?? null,
  )
  if (!usernameDecision.ok) {
    return {
      success: false,
      error: usernameDecision.empty ? "Username is required." : usernameDecision.error,
    }
  }
  const chosenUsername = usernameDecision.value

  const firstTimeCompletingOnboarding = existingProfile?.has_completed_onboarding !== true

  const mergedRole = firstNonEmpty(
    pickedDefaultRole,
    existingProfile?.role,
    existingProfile?.default_role,
    existingProfile?.main_role,
  )
  const mergedEngine = firstNonEmpty(
    pickedDefaultEngine,
    existingProfile?.engine,
    existingProfile?.default_engine,
  )
  const mergedLanguage = firstNonEmpty(
    pickedDefaultLanguage,
    existingProfile?.language,
    existingProfile?.default_language,
  )
  const storedDiscord = await readOwnDiscordUsername(supabase, user.id)
  const mergedDiscord = firstNonEmpty(pickedDiscord, storedDiscord)
  const mergedPortfolio =
    pickedPortfolio ??
    normalizePortfolioUrl(existingProfile?.portfolio_link) ??
    normalizePortfolioUrl(existingProfile?.portfolio_url) ??
    null

  const profilePatch = {
    username: chosenUsername,
    default_role: pickedDefaultRole,
    default_engine: pickedDefaultEngine,
    default_language: pickedDefaultLanguage,
    role: mergedRole,
    engine: mergedEngine,
    language: mergedLanguage,
    portfolio_url: mergedPortfolio,
    portfolio_link: mergedPortfolio,
    has_completed_onboarding: true,
    onboarding_version: CURRENT_ONBOARDING_VERSION,
  }

  const write = existingProfile
    ? await supabase.from("profiles").update(profilePatch).eq("id", user.id).select("username").maybeSingle()
    : await supabase.from("profiles").insert({ id: user.id, ...profilePatch }).select("username").maybeSingle()

  if (write.error) {
    if (write.error.code === "23505") {
      return { success: false, error: "This username is already taken. Please choose another one." }
    }
    return { success: false, error: write.error.message }
  }

  const savedUsername = write.data?.username?.trim() ?? ""
  if (!savedUsername || savedUsername !== chosenUsername.trim()) {
    return {
      success: false,
      error: "Your username could not be saved. Please try another name, or try again.",
    }
  }

  await upsertOwnDiscordUsername(supabase, user.id, mergedDiscord)

  const gamificationSteps: OnboardingGamificationStep[] = []

  if (firstTimeCompletingOnboarding) {
    const gamification = await awardXP(user.id, "COMPLETE_PROFILE")
    if (!gamification.ok) {
      console.error("[gamification] COMPLETE_PROFILE:", gamification.error)
    } else if (gamification.reward && gamificationRewardHasToast(gamification.reward)) {
      gamificationSteps.push({ action: "COMPLETE_PROFILE", reward: gamification.reward })
    }
  }

  sendOnboardingWelcomeEmail(user.id, user.email, firstNonEmpty(mergedDiscord, chosenUsername))

  if (!publishImmediately) {
    return {
      success: true,
      ...(gamificationSteps.length > 0 ? { gamification: gamificationSteps } : {}),
    }
  }

  try {
    const { data: newPost, error: postError } = await supabase
      .from("availability_posts")
      .insert({
        user_id: user.id,
        availability: "Ready for upcoming game jams!",
        expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      })
      .select("id")
      .single()

    if (postError) {
      return {
        success: true,
        warning: "Your onboarding was completed, but we could not publish your profile automatically yet.",
        ...(gamificationSteps.length > 0 ? { gamification: gamificationSteps } : {}),
      }
    }

    if (newPost?.id) {
      const postXp = await awardXP(user.id, "POST_ANNOUNCEMENT")
      if (!postXp.ok) {
        console.error("[gamification] POST_ANNOUNCEMENT (onboarding):", postXp.error)
      } else if (postXp.reward && gamificationRewardHasToast(postXp.reward)) {
        gamificationSteps.push({ action: "POST_ANNOUNCEMENT", reward: postXp.reward })
      }
    }
  } catch {
    return {
      success: true,
      warning: "Your onboarding was completed, but we could not publish your profile automatically yet.",
      ...(gamificationSteps.length > 0 ? { gamification: gamificationSteps } : {}),
    }
  }

  return {
    success: true,
    ...(gamificationSteps.length > 0 ? { gamification: gamificationSteps } : {}),
  }
}


/** Columns `authenticated` can SELECT after the S7 profiles lockdown. */
const ONBOARDING_PUBLIC_SELECT =
  "username, has_completed_onboarding, role, engine, language, default_role, default_engine, default_language, main_role, experience, experience_level, jam_style, programming_languages, bio, portfolio_link, portfolio_url"
const ONBOARDING_PUBLIC_SELECT_FALLBACK =
  "username, has_completed_onboarding, role, engine, language, default_role, default_engine, default_language, main_role, experience, experience_level, jam_style, bio, portfolio_link, portfolio_url"

type OnboardingPrivateFields = {
  onboarding_step: number | null
  availability: string | null
}

/**
 * `onboarding_step` and `availability` are not granted to `authenticated`.
 * Read them for the caller's own row only, with the service role (same pattern
 * as gamification private stats). Never used to read another user's profile.
 */
async function readOwnOnboardingPrivateFields(userId: string): Promise<OnboardingPrivateFields> {
  const empty: OnboardingPrivateFields = { onboarding_step: null, availability: null }
  try {
    const admin = createAdminClient()
    const withStep = await admin
      .from("profiles")
      .select("onboarding_step, availability")
      .eq("id", userId)
      .maybeSingle()

    if (!withStep.error) {
      const step = withStep.data?.onboarding_step
      const availability = withStep.data?.availability
      return {
        onboarding_step: typeof step === "number" ? step : null,
        availability: typeof availability === "string" ? availability : null,
      }
    }

    if (isMissingColumnError(withStep.error, "onboarding_step")) {
      const availabilityOnly = await admin
        .from("profiles")
        .select("availability")
        .eq("id", userId)
        .maybeSingle()
      if (availabilityOnly.error) return empty
      const availability = availabilityOnly.data?.availability
      return {
        onboarding_step: null,
        availability: typeof availability === "string" ? availability : null,
      }
    }

    console.error(
      "[onboarding] private profile fields:",
      withStep.error.code ?? "",
      withStep.error.message ?? "",
    )
    return empty
  } catch (err) {
    console.error(
      "[onboarding] private profile fields:",
      err instanceof Error ? err.message : "unknown",
    )
    return empty
  }
}

async function readExistingProfileForOnboarding(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
) {
  const first = await supabase
    .from("profiles")
    .select(ONBOARDING_PUBLIC_SELECT)
    .eq("id", userId)
    .maybeSingle()

  const publicRes =
    first.error && isMissingColumnError(first.error, "programming_languages")
      ? await supabase
          .from("profiles")
          .select(ONBOARDING_PUBLIC_SELECT_FALLBACK)
          .eq("id", userId)
          .maybeSingle()
      : first

  if (publicRes.error) return publicRes

  const privateFields = await readOwnOnboardingPrivateFields(userId)
  if (!publicRes.data) {
    return { data: null, error: null }
  }

  return {
    data: {
      ...(publicRes.data as Record<string, unknown>),
      onboarding_step: privateFields.onboarding_step,
      availability: privateFields.availability,
    },
    error: null,
  }
}

/**
 * Read the signed-in user's progressive onboarding progress so the client can
 * resume seamlessly at the last saved step.
 */
export async function getOnboardingProgress(): Promise<GetOnboardingProgressResult> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return { success: false, error: "User not authenticated", code: "UNAUTHORIZED" }
  }

  const [profileRes, rolesRes, discordUsername] = await Promise.all([
    readExistingProfileForOnboarding(supabase, user.id),
    supabase
      .from("profile_roles")
      .select("role, experience_level, is_primary")
      .eq("user_id", user.id),
    readOwnDiscordUsername(supabase, user.id),
  ])

  if (profileRes.error) {
    return { success: false, error: "Could not load your onboarding progress.", code: "UNKNOWN" }
  }

  const row = (profileRes.data ?? null) as Record<string, unknown> | null
  const hasCompleted = row?.has_completed_onboarding === true
  const rawStep = typeof row?.onboarding_step === "number" ? row.onboarding_step : hasCompleted ? ONBOARDING_STEP_MAX : 0
  const onboardingStep = Math.max(0, Math.min(ONBOARDING_STEP_MAX, Math.floor(rawStep)))

  const roles: OnboardingRoleEntry[] = Array.isArray(rolesRes.data)
    ? rolesRes.data.map((entry) => ({
        role: String(entry.role),
        experienceLevel: String(entry.experience_level),
        isPrimary: entry.is_primary === true,
      }))
    : []

  return {
    success: true,
    data: {
      hasCompletedOnboarding: hasCompleted,
      onboardingStep,
      username: typeof row?.username === "string" ? row.username : null,
      defaultRole: firstNonEmpty(row?.default_role as string | null, row?.role as string | null, row?.main_role as string | null),
      defaultEngine: firstNonEmpty(row?.default_engine as string | null, row?.engine as string | null),
      defaultLanguage: firstNonEmpty(row?.default_language as string | null, row?.language as string | null),
      experienceLevel: firstNonEmpty(row?.experience_level as string | null, row?.experience as string | null),
      jamStyle: typeof row?.jam_style === "string" ? row.jam_style : null,
      programmingLanguages: parseProgrammingLanguages(row?.programming_languages),
      availability: typeof row?.availability === "string" ? row.availability : null,
      bio: typeof row?.bio === "string" ? row.bio : null,
      portfolioUrl:
        normalizePortfolioUrl(row?.portfolio_link as string | null) ??
        normalizePortfolioUrl(row?.portfolio_url as string | null) ??
        null,
      discordUsername,
      roles,
    },
  }
}

/**
 * ONB-BACK-1 (S5): Progressive step-by-step onboarding save action.
 *
 * Steps:
 *   - "role": saves 1-2 roles atomically via `replace_own_profile_roles` (+ optional username with NOM-1)
 *   - "skills": saves engine, programmingLanguages, experienceLevel, jamStyle
 *   - "availability": saves defaultLanguage, availability, bio, discordUsername, portfolioUrl (SEC-BACK-1)
 *   - "complete": validates required username (NOM-1) + role, marks `has_completed_onboarding = true`,
 *                 and idempotently awards `COMPLETE_PROFILE` XP once (ONB-3).
 *
 * ONB-3 invariant: intermediate steps ("role", "skills", "availability") NEVER set
 * `has_completed_onboarding = true` and NEVER call `awardXP`.
 */
export async function saveOnboardingStep(
  rawInput: SaveOnboardingStepInput,
): Promise<SaveOnboardingStepResult> {
  const parsed = saveOnboardingStepSchema.safeParse(rawInput)
  if (!parsed.success) {
    const fieldErrors = toOnboardingFieldErrorMap(parsed.error.issues)
    const firstMessage = parsed.error.issues[0]?.message ?? "Please check your onboarding fields."
    return {
      success: false,
      error: firstMessage,
      code: "INVALID_INPUT",
      fieldErrors,
    }
  }

  const input = parsed.data
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return { success: false, error: "User not authenticated", code: "UNAUTHORIZED" }
  }

  const { data: existingData, error: existingError } = await readExistingProfileForOnboarding(
    supabase,
    user.id,
  )

  if (existingError) {
    return {
      success: false,
      error: "Could not load your profile. Please try again.",
      code: "UNKNOWN",
    }
  }

  const existingProfile = (existingData ?? null) as Record<string, unknown> | null
  const hasExistingRow = existingProfile !== null
  const wasAlreadyCompleted = existingProfile?.has_completed_onboarding === true
  const currentStep =
    typeof existingProfile?.onboarding_step === "number" ? existingProfile.onboarding_step : 0
  const nextStep = computeNextOnboardingStep(currentStep, input.step)

  // --- Step 1: Role (+ optional username) ---
  if (input.step === "role") {
    const patch: Record<string, unknown> = {
      onboarding_step: nextStep,
    }

    if (input.username !== undefined && input.username !== null) {
      const usernameDecision = resolveUsernameSubmission(
        input.username,
        (existingProfile?.username as string | null | undefined) ?? null,
      )
      if (!usernameDecision.ok) {
        const msg = usernameDecision.empty ? "Username is required." : usernameDecision.error
        return {
          success: false,
          error: msg,
          code: "INVALID_INPUT",
          fieldErrors: { username: msg },
        }
      }
      patch.username = usernameDecision.value
    }

    const normalizedRoles = normalizeOnboardingRolesPayload(input.roles)
    const primaryRole = normalizedRoles.find((r) => r.is_primary)
    if (!primaryRole) {
      return {
        success: false,
        error: "Exactly one primary role is required.",
        code: "INVALID_INPUT",
        fieldErrors: { roles: "Exactly one primary role is required." },
      }
    }

    patch.default_role = primaryRole.role
    patch.role = primaryRole.role
    patch.main_role = primaryRole.role
    patch.experience = primaryRole.experience_level
    patch.experience_level = primaryRole.experience_level

    const write = await writeProfilePatchWithOptionalColumns(
      supabase,
      user.id,
      hasExistingRow,
      patch,
    )
    if (write.error) {
      if (write.error.code === "23505") {
        return {
          success: false,
          error: "This username is already taken. Please choose another one.",
          code: "USERNAME_TAKEN",
          fieldErrors: { username: "This username is already taken. Please choose another one." },
        }
      }
      return { success: false, error: write.error.message, code: "UNKNOWN" }
    }

    const rolesError = await replaceProfileRolesAtomic(supabase, user.id, normalizedRoles)
    if (rolesError) {
      return { success: false, error: rolesError, code: "UNKNOWN" }
    }

    return {
      success: true,
      step: "role",
      onboardingStep: nextStep,
      hasCompletedOnboarding: wasAlreadyCompleted,
    }
  }

  // --- Step 2: Engine, Skills & Experience ---
  if (input.step === "skills") {
    const patch: Record<string, unknown> = {
      onboarding_step: nextStep,
    }

    if (input.defaultEngine !== undefined) {
      const engineVal = input.defaultEngine?.trim() || null
      patch.default_engine = engineVal
      patch.engine = firstNonEmpty(
        engineVal,
        existingProfile?.engine as string | null,
        existingProfile?.default_engine as string | null,
      )
    }

    if (input.programmingLanguages !== undefined) {
      patch.programming_languages = parseProgrammingLanguages(input.programmingLanguages)
    }

    if (input.experienceLevel !== undefined) {
      const expVal = input.experienceLevel?.trim() || null
      patch.experience_level = expVal
      patch.experience = expVal
    }

    if (input.jamStyle !== undefined) {
      patch.jam_style = input.jamStyle?.trim() || null
    }

    const write = await writeProfilePatchWithOptionalColumns(
      supabase,
      user.id,
      hasExistingRow,
      patch,
    )
    if (write.error) {
      return { success: false, error: write.error.message, code: "UNKNOWN" }
    }

    return {
      success: true,
      step: "skills",
      onboardingStep: nextStep,
      hasCompletedOnboarding: wasAlreadyCompleted,
    }
  }

  // --- Step 3: Availability, Languages & Links ---
  if (input.step === "availability") {
    const patch: Record<string, unknown> = {
      onboarding_step: nextStep,
    }

    if (input.defaultLanguage !== undefined) {
      const langVal = input.defaultLanguage?.trim() || null
      patch.default_language = langVal
      patch.language = firstNonEmpty(
        langVal,
        existingProfile?.language as string | null,
        existingProfile?.default_language as string | null,
      )
    }

    if (input.availability !== undefined) {
      patch.availability = input.availability?.trim() || null
    }

    if (input.bio !== undefined) {
      patch.bio = input.bio?.trim() || null
    }

    if (input.portfolioUrl !== undefined) {
      const portfolioCheck = validatePortfolioUrl(input.portfolioUrl)
      if (!portfolioCheck.ok) {
        return {
          success: false,
          error: portfolioCheck.error,
          code: "INVALID_INPUT",
          fieldErrors: { portfolioUrl: portfolioCheck.error },
        }
      }
      patch.portfolio_url = portfolioCheck.value
      patch.portfolio_link = portfolioCheck.value
    }

    const write = await writeProfilePatchWithOptionalColumns(
      supabase,
      user.id,
      hasExistingRow,
      patch,
    )
    if (write.error) {
      return { success: false, error: write.error.message, code: "UNKNOWN" }
    }

    if (input.discordUsername !== undefined) {
      const cleanedDiscord = input.discordUsername?.trim() || null
      await upsertOwnDiscordUsername(supabase, user.id, cleanedDiscord)
    }

    return {
      success: true,
      step: "availability",
      onboardingStep: nextStep,
      hasCompletedOnboarding: wasAlreadyCompleted,
    }
  }

  // --- Step 4: Explicit Onboarding Completion (ONB-3 gate + idempotent XP) ---
  const candidateUsername =
    input.username !== undefined && input.username !== null
      ? input.username
      : ((existingProfile?.username as string | null | undefined) ?? null)

  const usernameDecision = resolveUsernameSubmission(
    candidateUsername,
    (existingProfile?.username as string | null | undefined) ?? null,
  )
  if (!usernameDecision.ok) {
    const msg = usernameDecision.empty ? "Username is required." : usernameDecision.error
    return {
      success: false,
      error: msg,
      code: "INVALID_INPUT",
      fieldErrors: { username: msg },
    }
  }
  const chosenUsername = usernameDecision.value

  // Ensure at least one role was saved before completing onboarding.
  const storedRole = firstNonEmpty(
    existingProfile?.role as string | null,
    existingProfile?.default_role as string | null,
    existingProfile?.main_role as string | null,
  )
  let hasRole = Boolean(storedRole)
  if (!hasRole) {
    const { data: roleRows } = await supabase
      .from("profile_roles")
      .select("role")
      .eq("user_id", user.id)
      .limit(1)
    hasRole = Array.isArray(roleRows) && roleRows.length > 0
  }

  if (!hasRole) {
    return {
      success: false,
      error: "Please select at least one role before completing onboarding.",
      code: "INCOMPLETE_PROFILE",
      fieldErrors: { roles: "Please select at least one role before completing onboarding." },
    }
  }

  // Idempotent short-circuit if already completed: never double-award XP or re-send welcome email.
  if (wasAlreadyCompleted) {
    return {
      success: true,
      step: "complete",
      onboardingStep: ONBOARDING_STEP_MAX,
      hasCompletedOnboarding: true,
      alreadyCompleted: true,
    }
  }

  const completePatch: Record<string, unknown> = {
    username: chosenUsername,
    has_completed_onboarding: true,
    onboarding_version: CURRENT_ONBOARDING_VERSION,
    onboarding_step: ONBOARDING_STEP_MAX,
  }
  if (input.availability !== undefined) {
    completePatch.availability = input.availability?.trim() || null
  }

  const write = await writeProfilePatchWithOptionalColumns(
    supabase,
    user.id,
    hasExistingRow,
    completePatch,
  )

  if (write.error) {
    if (write.error.code === "23505") {
      return {
        success: false,
        error: "This username is already taken. Please choose another one.",
        code: "USERNAME_TAKEN",
        fieldErrors: { username: "This username is already taken. Please choose another one." },
      }
    }
    return { success: false, error: write.error.message, code: "UNKNOWN" }
  }

  const savedUsername = write.data?.username?.trim() ?? ""
  if (!savedUsername || savedUsername !== chosenUsername.trim()) {
    return {
      success: false,
      error: "Your username could not be saved. Please try another name, or try again.",
      code: "UNKNOWN",
    }
  }

  const gamificationSteps: OnboardingGamificationStep[] = []
  if (shouldAwardOnboardingCompletionXp("complete", wasAlreadyCompleted)) {
    const gamification = await awardXP(user.id, "COMPLETE_PROFILE")
    if (!gamification.ok) {
      console.error("[gamification] COMPLETE_PROFILE:", gamification.error)
    } else if (gamification.reward && gamificationRewardHasToast(gamification.reward)) {
      gamificationSteps.push({ action: "COMPLETE_PROFILE", reward: gamification.reward })
    }
  }

  const storedDiscord = await readOwnDiscordUsername(supabase, user.id)
  sendOnboardingWelcomeEmail(user.id, user.email, firstNonEmpty(storedDiscord, chosenUsername))

  const publishImmediately = input.publishImmediately === true
  if (!publishImmediately) {
    return {
      success: true,
      step: "complete",
      onboardingStep: ONBOARDING_STEP_MAX,
      hasCompletedOnboarding: true,
      ...(gamificationSteps.length > 0 ? { gamification: gamificationSteps } : {}),
    }
  }

  const postAvailability =
    firstNonEmpty(
      input.availability,
      existingProfile?.availability as string | null,
    ) ?? "Ready for upcoming game jams!"

  try {
    const { data: newPost, error: postError } = await supabase
      .from("availability_posts")
      .insert({
        user_id: user.id,
        availability: postAvailability,
        expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      })
      .select("id")
      .single()

    if (postError) {
      return {
        success: true,
        step: "complete",
        onboardingStep: ONBOARDING_STEP_MAX,
        hasCompletedOnboarding: true,
        warning:
          "Your onboarding was completed, but we could not publish your profile automatically yet.",
        ...(gamificationSteps.length > 0 ? { gamification: gamificationSteps } : {}),
      }
    }

    if (newPost?.id) {
      const postXp = await awardXP(user.id, "POST_ANNOUNCEMENT")
      if (!postXp.ok) {
        console.error("[gamification] POST_ANNOUNCEMENT (onboarding):", postXp.error)
      } else if (postXp.reward && gamificationRewardHasToast(postXp.reward)) {
        gamificationSteps.push({ action: "POST_ANNOUNCEMENT", reward: postXp.reward })
      }
    }
  } catch {
    return {
      success: true,
      step: "complete",
      onboardingStep: ONBOARDING_STEP_MAX,
      hasCompletedOnboarding: true,
      warning:
        "Your onboarding was completed, but we could not publish your profile automatically yet.",
      ...(gamificationSteps.length > 0 ? { gamification: gamificationSteps } : {}),
    }
  }

  return {
    success: true,
    step: "complete",
    onboardingStep: ONBOARDING_STEP_MAX,
    hasCompletedOnboarding: true,
    ...(gamificationSteps.length > 0 ? { gamification: gamificationSteps } : {}),
  }
}

export async function saveOnboardingRoleStep(
  input: Omit<OnboardingRoleStepInput, "step">,
): Promise<SaveOnboardingStepResult> {
  return saveOnboardingStep({ step: "role", ...input })
}

export async function saveOnboardingSkillsStep(
  input: Omit<OnboardingSkillsStepInput, "step">,
): Promise<SaveOnboardingStepResult> {
  return saveOnboardingStep({ step: "skills", ...input })
}

export async function saveOnboardingAvailabilityStep(
  input: Omit<OnboardingAvailabilityStepInput, "step">,
): Promise<SaveOnboardingStepResult> {
  return saveOnboardingStep({ step: "availability", ...input })
}

export async function finalizeProgressiveOnboarding(
  input: Omit<OnboardingCompleteStepInput, "step"> = {},
): Promise<SaveOnboardingStepResult> {
  return saveOnboardingStep({ step: "complete", ...input })
}

/**
 * Write a profile patch gracefully: strips optional columns (`onboarding_step`,
 * `programming_languages`) if a database has not applied those migrations yet.
 */
async function writeProfilePatchWithOptionalColumns(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  hasExistingRow: boolean,
  patch: Record<string, unknown>,
) {
  const runWrite = (payload: Record<string, unknown>) =>
    hasExistingRow
      ? supabase.from("profiles").update(payload).eq("id", userId).select("username").maybeSingle()
      : supabase.from("profiles").insert({ id: userId, ...payload }).select("username").maybeSingle()

  let currentPayload = { ...patch }
  let res = await runWrite(currentPayload)

  for (const optionalCol of ["onboarding_step", "programming_languages"] as const) {
    if (res.error && optionalCol in currentPayload && isMissingColumnError(res.error, optionalCol)) {
      const nextPayload = { ...currentPayload }
      delete nextPayload[optionalCol]
      currentPayload = nextPayload
      res = await runWrite(currentPayload)
    }
  }

  return res
}

