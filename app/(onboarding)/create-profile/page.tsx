import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { Navbar } from "@/components/navbar"
import { CreateProfileAvailabilitySection } from "@/components/create-profile-availability-section"
import { ProgressiveOnboarding } from "@/components/onboarding/progressive-onboarding"
import { getOnboardingProgress, type OnboardingProgressData } from "@/app/actions/onboarding-actions"
import { COMPOSE_AVAILABILITY_HREF } from "@/components/app-shell/nav-config"
import { getCurrentUser } from "@/lib/supabase/get-current-user"
import { createClient } from "@/lib/supabase/server"

export const metadata: Metadata = {
  title: "Create your profile",
  description: "Set up your solo profile and let squads know you're ready to jam. Share your skills and get discovered.",
  openGraph: {
    title: "Create your profile — GameJamCrew",
    description: "Set up your solo profile and let squads know you're ready to jam. Share your skills and get discovered.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Create your profile — GameJamCrew",
    description: "Set up your solo profile and let squads know you're ready to jam. Share your skills and get discovered.",
  },
}

const EMPTY_PROGRESS: OnboardingProgressData = {
  hasCompletedOnboarding: false,
  onboardingStep: 0,
  username: null,
  defaultRole: null,
  defaultEngine: null,
  defaultLanguage: null,
  experienceLevel: null,
  jamStyle: null,
  programmingLanguages: [],
  availability: null,
  bio: null,
  portfolioUrl: null,
  discordUsername: null,
  roles: [],
}

export default async function AvailabilityPage() {
  const user = await getCurrentUser()
  let progress: OnboardingProgressData | null = null
  if (user) {
    // ONB-FRONT-1: resume from the saved step (read-only). Completed profiles leave onboarding.
    const result = await getOnboardingProgress()
    if (result.success) {
      if (result.data.hasCompletedOnboarding) redirect(COMPOSE_AVAILABILITY_HREF)
      progress = result.data
    } else {
      const supabase = await createClient()
      const { data: profile } = await supabase
        .from("profiles")
        .select("has_completed_onboarding")
        .eq("id", user.id)
        .maybeSingle()
      if (profile?.has_completed_onboarding === true) redirect(COMPOSE_AVAILABILITY_HREF)
      progress = EMPTY_PROGRESS
    }
  }

  if (progress) {
    return (
      <section className="px-4 pb-16 pt-6 lg:px-6 min-[901px]:pt-10">
        <div className="mx-auto w-full max-w-3xl">
          <div className="mb-6 min-w-0">
            <h1 className="text-3xl font-extrabold tracking-tight text-foreground min-[901px]:text-4xl">Set up your profile</h1>
            <p className="mt-1 text-base text-muted-foreground">Three short steps and a review. Each one is saved as you go.</p>
          </div>
          <ProgressiveOnboarding initial={progress} />
        </div>
      </section>
    )
  }

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <Navbar />
      <main id="main-content" tabIndex={-1} className="flex-1">
        <section className="relative px-4 pb-8 pt-16 lg:px-8 lg:pt-24 lg:pb-8">
          <div className="relative mx-auto max-w-xl text-left">
            <h1 className="text-balance font-display text-4xl font-extrabold tracking-tight text-foreground md:text-5xl">
              Join a <span className="text-primary">Squad</span>
            </h1>

            <p className="mt-4 max-w-lg text-pretty text-lg leading-relaxed text-muted-foreground">
              Let teams know you are ready to jam! Share your skills and find the
              perfect project to contribute to.
            </p>
          </div>
        </section>

        <section className="px-4 pb-16 pt-8 lg:px-8 lg:pb-24">
          <div className="mx-auto max-w-xl">
            <CreateProfileAvailabilitySection />
          </div>
        </section>
      </main>
    </div>
  )
}
