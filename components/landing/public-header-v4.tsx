"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Compass } from "lucide-react"
import { AppIcon } from "@/components/ui/app-icon"
import { AuthModal } from "@/components/auth-modal"
import { Navbar } from "@/components/navbar"
import { useIsInAppShell } from "@/components/app-shell/app-shell-context"
import { ICON } from "@/lib/icons"
import { supabase } from "@/lib/supabase"
import { cn } from "@/lib/utils"

const BTN_PRIMARY =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-teal bg-teal px-4 text-base font-extrabold text-teal-foreground transition-colors hover:bg-teal/90 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
const BTN_SECONDARY =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border/70 bg-background px-4 text-base font-extrabold text-foreground transition-colors hover:border-teal hover:bg-muted/40 dark:border-white/[0.12] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"

/**
 * INT-9 / UI-ANTI-AI-P4: Reusable v4 public navbar (identical to PUB-v4.1 PublicHeader).
 * Used on /signup, /legal, /privacy, and signed-out 404.
 */
export function PublicHeaderV4({
  onSignIn,
  hideSignUp = false,
}: {
  onSignIn?: () => void
  hideSignUp?: boolean
}) {
  const [authOpen, setAuthOpen] = useState(false)
  const handleSignIn = onSignIn ?? (() => setAuthOpen(true))

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-border/60 bg-background/95 backdrop-blur-sm dark:border-white/[0.07] pt-[env(safe-area-inset-top,0px)]">
        <div className="mx-auto flex min-h-16 w-full max-w-7xl items-center gap-2 px-4 py-2 min-[901px]:gap-4 lg:px-6">
          <Link href="/" aria-label="GameJamCrew home" className="flex min-h-11 shrink-0 items-center gap-2 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground">
              <AppIcon icon={ICON.jam} size="xl" className="text-primary-foreground" />
            </span>
            <span className="font-display text-lg font-extrabold tracking-tight max-[560px]:hidden" translate="no">
              GameJamCrew
            </span>
          </Link>
          <nav aria-label="Main" className="flex min-w-0">
            <Link
              href="/teams"
              aria-label="Explore"
              className="inline-flex min-h-11 items-center justify-center rounded-xl px-3 text-base font-extrabold text-muted-foreground transition-colors hover:text-foreground motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal max-[480px]:w-11 max-[480px]:px-0"
            >
              <Compass className="size-5 min-[481px]:hidden" aria-hidden />
              <span className="max-[480px]:hidden">Explore</span>
            </Link>
          </nav>
          <span className="flex-1" />
          <button
            type="button"
            data-auth-trigger=""
            onClick={handleSignIn}
            className={cn(BTN_SECONDARY, "max-[560px]:px-3 min-[901px]:px-6")}
          >
            Sign in
          </button>
          {!hideSignUp ? (
            <Link href="/signup" className={cn(BTN_PRIMARY, "max-[560px]:px-3 min-[901px]:px-6")}>
              Sign up
            </Link>
          ) : null}
        </div>
      </header>
      {!onSignIn ? <AuthModal open={authOpen} onOpenChange={setAuthOpen} initialMode="signin" /> : null}
    </>
  )
}

/**
 * Renders the v4 public navbar when signed out (including SSR),
 * and falls back to the signed-in Navbar when a session is active (e.g. signed-in 404).
 */
export function PublicOrAppNavbar({ hideSignUp = false }: { hideSignUp?: boolean }) {
  const inAppShell = useIsInAppShell()
  const [signedIn, setSignedIn] = useState(false)

  useEffect(() => {
    let active = true
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (active) setSignedIn(Boolean(data.session?.user))
      })
      .catch(() => {})
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setSignedIn(Boolean(session?.user))
    })
    return () => {
      active = false
      sub.subscription.unsubscribe()
    }
  }, [])

  if (inAppShell) return null
  if (signedIn) return <Navbar />
  return <PublicHeaderV4 hideSignUp={hideSignUp} />
}
