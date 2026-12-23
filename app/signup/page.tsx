import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { CircleCheck } from "lucide-react"
import { PublicHeaderV4 } from "@/components/landing/public-header-v4"
import { ITCH_AUTO_LINK_NEXT, SignupAuthCard } from "@/components/signup-auth-card"
import { safeRelativeNextPath } from "@/lib/safe-next-path"
import { createClient } from "@/lib/supabase/server"

export const metadata: Metadata = {
  title: "Create an account",
  description: "Create a GameJamCrew account with Discord, Google, or a magic link.",
}

type SignUpPageProps = {
  searchParams?: Promise<{
    itch_error?: string | string[]
    next?: string | string[]
    mode?: string | string[]
  }>
}

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

export default async function SignUpPage({ searchParams }: SignUpPageProps) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (user) redirect("/dashboard")

  const params = searchParams ? await searchParams : undefined
  const itchError = firstParam(params?.itch_error)?.trim().toUpperCase()
  const isItchUsernameTaken = itchError === "ITCH_USERNAME_TAKEN"
  const rawNext = firstParam(params?.next)
  const nextPath = isItchUsernameTaken
    ? ITCH_AUTO_LINK_NEXT
    : safeRelativeNextPath(rawNext, "/dashboard")
  const rawMode = firstParam(params?.mode)?.trim().toLowerCase()
  const startInSignIn = isItchUsernameTaken || rawMode === "signin"

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <PublicHeaderV4 hideSignUp />
      {/* INT-6 / UI-ANTI-AI-P4: canvas-first two-column layout with whisper-thin vertical hairline, zero boxed wrappers. */}
      <main id="main-content" tabIndex={-1} className="flex flex-1 items-center px-4 py-8 lg:px-6 min-[901px]:py-14">
        <div className="mx-auto grid w-full max-w-6xl items-center gap-12 lg:grid-cols-[minmax(0,1fr)_31rem]">
          <section aria-label="Why GameJamCrew" className="hidden min-w-0 lg:block">
            <p className="text-4xl font-extrabold leading-tight tracking-tight text-foreground">
              Find your crew for the next game jam.
            </p>
            <p className="mt-4 max-w-[44ch] text-lg leading-relaxed text-muted-foreground">
              Post what you can do, join a squad that fits, and ship a small game together.
            </p>
            <ul className="mt-6 flex flex-col gap-3">
              {[
                "Squads looking for your role",
                "Applications and invitations in one inbox",
                "Squad chat during the jam",
              ].map((item) => (
                <li key={item} className="flex items-center gap-3 text-base font-bold text-foreground">
                  <CircleCheck className="size-5 shrink-0 text-teal" aria-hidden />
                  {item}
                </li>
              ))}
            </ul>
            <div className="mt-8 overflow-hidden rounded-2xl bg-muted/30 dark:bg-white/[0.02]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/art/hero.svg" alt="" aria-hidden="true" className="aspect-[16/10] w-full object-cover" />
            </div>
          </section>
          <div className="mx-auto w-full max-w-[30rem] min-w-0 lg:max-w-none lg:border-l lg:border-border/60 lg:pl-12 lg:dark:border-white/[0.07]">
            {startInSignIn ? (
              <SignupAuthCard
                initialMode="signin"
                nextPath={nextPath}
                isItchUsernameTaken={isItchUsernameTaken}
              />
            ) : (
              <SignupAuthCard
                initialMode="signup"
                nextPath={nextPath}
                isItchUsernameTaken={false}
              />
            )}
          </div>
        </div>
      </main>
    </div>
  )
}
