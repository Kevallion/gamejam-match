"use client"

import { OnboardingModal } from "@/components/onboarding-modal"

export type CreateProfilePrefill = {
  username?: string | null
  default_role?: string | null
  default_engine?: string | null
  default_language?: string | null
  portfolio_url?: string | null
} | null

/**
 * /create-profile onboarding for signed-in users who have not finished setup.
 * INT-6: the steps now sit in the page (mockup onboarding.html) instead of a dialog over an empty page.
 * Leaving the page does not call completeOnboarding, as before when the dialog was closed.
 */
export function CreateProfileOnboarding({ profile = null }: { profile?: CreateProfilePrefill }) {
  return <OnboardingModal open variant="page" profile={profile} />
}
