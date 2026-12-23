"use client"

import { useRef, useState } from "react"
import { CircleAlert, Link2 } from "lucide-react"
import { AuthForm } from "@/components/auth-form"
import { ItchIoIcon } from "@/components/brand-icons"
import { AppIcon } from "@/components/ui/app-icon"
import { Button } from "@/components/ui/button"
import type { AuthOtpPurpose } from "@/lib/auth-otp"

export const ITCH_AUTO_LINK_NEXT =
  "/api/auth/itch/start?mode=link&next=%2Fdashboard%3Ftab%3Dsettings"
export const ITCH_FORCE_NEW_HREF =
  "/api/auth/itch/start?mode=login&force_new=1"

export type SignupAuthCardProps = {
  initialMode: AuthOtpPurpose
  nextPath: string
  isItchUsernameTaken: boolean
}

export function SignupAuthCard({
  initialMode,
  nextPath,
  isItchUsernameTaken,
}: SignupAuthCardProps) {
  const [mode, setMode] = useState<AuthOtpPurpose>(initialMode)
  const [activeNext, setActiveNext] = useState<string>(
    isItchUsernameTaken ? ITCH_AUTO_LINK_NEXT : nextPath,
  )
  const formCardRef = useRef<HTMLDivElement | null>(null)

  const handleSignInAndLink = () => {
    setMode("signin")
    setActiveNext(ITCH_AUTO_LINK_NEXT)
    const container = formCardRef.current
    if (!container) return
    container.scrollIntoView({ behavior: "smooth", block: "nearest" })
    const focusTarget =
      container.querySelector<HTMLElement>("#auth-magic-email") ??
      container.querySelector<HTMLElement>("button, input, a")
    focusTarget?.focus({ preventScroll: true })
  }

  return (
    <div className="flex flex-col gap-6">
      {isItchUsernameTaken ? (
        <section
          role="region"
          aria-labelledby="itch-username-taken-heading"
          className="rounded-r-2xl border-l-4 border-peach bg-muted/40 p-5 dark:bg-white/[0.04]"
        >
          <div className="flex items-start gap-3">
            <AppIcon icon={CircleAlert} size="md" className="mt-0.5 shrink-0 text-peach" />
            <div className="min-w-0 flex-1 space-y-2">
              <h2
                id="itch-username-taken-heading"
                className="text-lg font-extrabold leading-snug text-foreground"
              >
                This username already has a GameJamCrew account
              </h2>
              <p className="text-base leading-relaxed text-muted-foreground">
                A GameJamCrew profile already uses your itch.io username, so we did not create a
                duplicate account. Sign in to your existing account below to link itch.io
                automatically, or create a separate account with a new username.
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-col gap-2.5">
            <Button
              type="button"
              onClick={handleSignInAndLink}
              className="h-auto min-h-12 w-full gap-2 whitespace-normal rounded-xl bg-teal px-4 py-2.5 text-center text-base font-extrabold leading-tight text-teal-foreground hover:bg-teal/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
            >
              <AppIcon icon={Link2} size="md" />
              Sign in &amp; link itch.io
            </Button>

            <a
              href={ITCH_FORCE_NEW_HREF}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-border/70 bg-background px-4 py-2.5 text-center text-base font-bold leading-tight text-foreground transition-colors hover:border-teal hover:bg-muted/40 dark:border-white/[0.12] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
            >
              <ItchIoIcon className="size-5 shrink-0 text-[#FA5C5C]" />
              Create a new account anyway
            </a>

            <p className="text-base text-muted-foreground">
              Creates a new account with a unique Jammer username.
            </p>
          </div>
        </section>
      ) : null}

      <div ref={formCardRef} className="min-w-0">
        <AuthForm
          mode={mode}
          onModeChange={setMode}
          next={activeNext}
          headingLevel="h1"
          hideItchProvider={isItchUsernameTaken}
          autoLinkNotice={
            isItchUsernameTaken
              ? "itch.io will link automatically right after you sign in."
              : undefined
          }
        />
      </div>
    </div>
  )
}
