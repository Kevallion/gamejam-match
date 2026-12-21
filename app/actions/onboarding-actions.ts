"use server"

import { createClient } from "@/lib/supabase/server"
import { sendEmailWithLayout } from "@/lib/mail"
import { escapeHtml } from "@/lib/mail-template"
import { CURRENT_ONBOARDING_VERSION } from "@/lib/onboarding"
import { awardXP } from "@/lib/gamification"
import type { GamificationRewardSummary } from "@/lib/gamification-reward-types"
import { gamificationRewardHasToast } from "@/lib/gamification-reward-types"
import { readOwnDiscordUsername, upsertOwnDiscordUsername } from "@/lib/profile-discord"
import { resolveUsernameSubmission } from "@/lib/name-limits"
import { normalizePortfolioUrl, validatePortfolioUrl } from "@/lib/portfolio-url"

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

/** First non-empty trimmed string, or null — used so "None / No default" does not wipe existing profile data. */
function firstNonEmpty(...parts: (string | null | undefined)[]): string | null {
  for (const p of parts) {
    if (typeof p === "string" && p.trim()) return p.trim()
  }
  return null
}

export async function completeOnboarding(
  input: CompleteOnboardingInput
): Promise<{ success: boolean; error?: string; warning?: string; gamification?: OnboardingGamificationStep[] }> {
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
  // Only insert when the client explicitly sends true (avoids accidental defaults).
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

  // NOM-1: username 3-20 characters after trim, only when it changes (same rule as profile settings).
  // The stored username is read above from the user's own row; an unchanged one is kept as is,
  // even if it is outside the limits.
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

  // default_* = what the user chose in onboarding (may be null = "no default" for forms).
  // role / engine / language = public profile: keep existing values when user picks "None / No default".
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

  // Prefer UPDATE on the existing signup row (same path as Settings).
  // Upsert/INSERT can fail or skip columns when the profile already exists.
  // discord_username is kept only in profile_discord_usernames (below):
  // since S7 an upsert of profiles.discord_username is refused (no SELECT on it).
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
  // Compare trimmed: an unchanged stored username is kept exactly as stored (may have outer spaces).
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

  // Fire-and-forget welcome email once onboarding is marked as completed.
  try {
    const to = user.email
    if (to) {
      const displayName =
        mergedDiscord ||
        chosenUsername ||
        (to ? to.split("@")[0]?.trim() : "") ||
        "there"

      const safeName = escapeHtml(displayName)
      const subject = "Welcome to the crew 🚀 (and why I built this)"

      const P =
        "margin:0 0 14px;color:#4b5563;font-size:16px;line-height:1.65;"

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
        to,
        subject,
        "Welcome to the crew 🚀",
        contentHtml,
        {
          from: "Wisllor | GameJamCrew <notifications@gamejamcrew.com>",
          recipient: { userId: user.id, category: "matching_announcements" },
        },
      )
    }
  } catch {
    // Silent failure: email should never block onboarding.
  }

  if (!publishImmediately) {
    return {
      success: true,
      ...(gamificationSteps.length > 0 ? { gamification: gamificationSteps } : {}),
    }
  }

  try {
    const { data: newPost, error: postError } = await supabase
      .from("availability_posts")
      // S7: the post only stores availability; profile fields are read from
      // the (now published) profile.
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
