"use client"

import { useState, type FormEvent } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { Input } from "@/components/ui/input"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { DiscordIcon, GoogleIcon, ItchIoIcon } from "@/components/brand-icons"
import { buildItchOAuthStartUrl } from "@/lib/itch-oauth-errors"
import { safeRelativeNextPath } from "@/lib/safe-next-path"
import { Link2, LoaderCircle, Mail } from "lucide-react"
import { AppIcon } from "@/components/ui/app-icon"
import { signInWithDiscord, signInWithGoogle } from "@/lib/auth-utils"
import {
  requestSignInMagicLink,
  requestSignUpMagicLink,
} from "@/app/actions/auth-otp-actions"
import {
  SIGN_IN_OTP_SUCCESS_MESSAGE,
  SIGN_UP_OTP_SUCCESS_MESSAGE,
  type AuthOtpPurpose,
} from "@/lib/auth-otp"
import { toast } from "sonner"

export type AuthFormProps = {
  initialMode?: AuthOtpPurpose
  next?: string
  /** When set, tab changes stay in this component (modal). Otherwise Sign up can go to /signup. */
  mode?: AuthOtpPurpose
  onModeChange?: (mode: AuthOtpPurpose) => void
  /** Heading level of the form title: h1 on the /signup page, h2 inside the modal. */
  headingLevel?: "h1" | "h2"
  /** Hide the itch.io sign-in button (e.g. when guiding an existing user to sign in & link itch.io). */
  hideItchProvider?: boolean
  /** Optional plain-text notice shown inside the form when itch.io will link automatically after sign-in. */
  autoLinkNotice?: string
}

export function AuthForm({
  initialMode = "signin",
  next,
  mode: controlledMode,
  onModeChange,
  headingLevel = "h2",
  hideItchProvider = false,
  autoLinkNotice,
}: AuthFormProps) {
  const Heading = headingLevel
  const isModal = headingLevel === "h2"
  const returnTo = safeRelativeNextPath(next, "/dashboard")
  const [uncontrolledMode, setUncontrolledMode] = useState<AuthOtpPurpose>(initialMode)
  const mode = controlledMode ?? uncontrolledMode
  const setMode = (nextMode: AuthOtpPurpose) => {
    onModeChange?.(nextMode)
    if (controlledMode === undefined) setUncontrolledMode(nextMode)
    setMagicSent(false)
  }

  const [isLoading, setIsLoading] = useState(false)
  const [email, setEmail] = useState("")
  const [isMagicLoading, setIsMagicLoading] = useState(false)
  const [magicSent, setMagicSent] = useState(false)

  const isSignUp = mode === "signup"
  const successMessage = isSignUp ? SIGN_UP_OTP_SUCCESS_MESSAGE : SIGN_IN_OTP_SUCCESS_MESSAGE

  const handleSignInDiscord = async () => {
    if (isLoading) return
    setIsLoading(true)
    try {
      await signInWithDiscord({ next: returnTo })
    } catch (error) {
      toast.error("Sign-in error", {
        description: error instanceof Error ? error.message : "Something went wrong. Please try again.",
      })
      setIsLoading(false)
    }
  }

  const handleSignInItch = () => {
    if (isLoading) return
    setIsLoading(true)
    const itchNext = returnTo.startsWith("/api/auth/itch/") ? "/dashboard" : returnTo
    window.location.assign(buildItchOAuthStartUrl("login", itchNext))
  }

  const handleSignInGoogle = async () => {
    if (isLoading) return
    setIsLoading(true)
    try {
      await signInWithGoogle({ next: returnTo })
    } catch (error) {
      toast.error("Sign-in error", {
        description: error instanceof Error ? error.message : "Something went wrong. Please try again.",
      })
      setIsLoading(false)
    }
  }

  const handleMagicLink = async (event?: FormEvent) => {
    event?.preventDefault()
    if (isMagicLoading || !email.trim()) return
    setIsMagicLoading(true)
    setMagicSent(false)
    try {
      const result = isSignUp
        ? await requestSignUpMagicLink(email, returnTo)
        : await requestSignInMagicLink(email, returnTo)
      if (!result.success) {
        toast.error(isSignUp ? "Unable to send sign-up link" : "Unable to send sign-in link", {
          description: result.error,
        })
        setIsMagicLoading(false)
        return
      }
      setMagicSent(true)
      setIsMagicLoading(false)
      toast.success("Check your email", {
        description: successMessage,
      })
    } catch {
      toast.error("Something went wrong", {
        description: "Please try again.",
      })
      setIsMagicLoading(false)
    }
  }

  const providerBtn =
    "min-h-12 w-full gap-2 rounded-xl border border-border/70 bg-background text-base font-bold text-foreground hover:border-teal hover:bg-muted/40 dark:border-white/[0.12] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal disabled:opacity-50"
  const textLink =
    "-my-2.5 inline-block cursor-pointer py-2.5 font-bold text-teal underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"

  // INT-6 confirmation state (mockup auth.html "Check your email"): replaces the form once the link is sent.
  if (magicSent) {
    return (
      <div className={cn("flex flex-col items-start gap-4 text-left", isModal ? "px-6 pt-8 pb-6 items-center text-center" : "py-2")}>
        <AppIcon icon={Mail} size="lg" className="text-teal" />
        <Heading className="text-2xl font-extrabold tracking-tight text-foreground">Check your email</Heading>
        <p role="status" className="text-base leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
          {isSignUp
            ? SIGN_UP_OTP_SUCCESS_MESSAGE
            : "If an account exists for this email, we've sent you a sign-in link."}
        </p>
        <p className="text-base text-muted-foreground [overflow-wrap:anywhere]">
          Sent to <span className="font-bold text-foreground">{email.trim()}</span>
        </p>
        <div className="mt-2 flex w-full flex-col gap-2">
          <Button type="button" variant="outline" className={providerBtn} onClick={() => setMagicSent(false)}>
            Use a different email
          </Button>
          {!isSignUp ? (
            <Button type="button" variant="ghost" className="min-h-11 w-full rounded-xl text-base font-bold text-teal" onClick={() => setMode("signup")}>
              New here? Create an account
            </Button>
          ) : null}
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col">
      {/* INT-6 / UI-ANTI-AI-P4: modal keeps card padding; /signup renders directly on canvas with zero outer box. */}
      <div className={cn("space-y-1 pb-5", isModal ? "pt-6 pl-6 pr-14" : "pt-0 px-0")}>
        <Heading className="text-2xl font-extrabold tracking-tight text-foreground">
          {isSignUp ? "Create your account" : "Welcome back"}
        </Heading>
        <p className="text-base text-muted-foreground">
          {isSignUp ? "Free. Your profile takes two minutes." : "Sign in to find your squad."}
        </p>
      </div>

      <div className={cn("flex flex-col gap-5", isModal ? "px-6 pb-6" : "px-0 pb-0")}>
        <Tabs
          value={mode}
          onValueChange={(value) => {
            if (value === "signin" || value === "signup") setMode(value)
          }}
        >
          <TabsList
            aria-label="Sign in or sign up"
            className="h-[52px] w-full overflow-hidden rounded-xl bg-muted/50 p-1 dark:bg-white/[0.04] scrollbar-none snap-none [scrollbar-width:none] [-ms-overflow-style:none] md:w-full"
          >
            <TabsTrigger
              value="signin"
              aria-controls={undefined}
              className="h-11 min-h-11 flex-1 rounded-lg border border-transparent text-base font-extrabold text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal data-[state=active]:border-teal data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-none"
            >
              Sign in
            </TabsTrigger>
            <TabsTrigger
              value="signup"
              aria-controls={undefined}
              className="h-11 min-h-11 flex-1 rounded-lg border border-transparent text-base font-extrabold text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal data-[state=active]:border-teal data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-none"
            >
              Sign up
            </TabsTrigger>
          </TabsList>
        </Tabs>

        {autoLinkNotice ? (
          <p role="status" className="flex items-start gap-2 text-base font-bold text-teal">
            <AppIcon icon={Link2} size="md" className="mt-0.5 shrink-0" />
            <span>{autoLinkNotice}</span>
          </p>
        ) : null}

        <div className="flex flex-col gap-2.5">
          <Button onClick={handleSignInDiscord} disabled={isLoading} variant="outline" className={providerBtn}>
            {isLoading ? (
              <AppIcon icon={LoaderCircle} size="md" className="animate-spin" />
            ) : (
              <DiscordIcon className="size-5 text-[#5865F2]" />
            )}
            Continue with Discord
          </Button>
          <Button onClick={handleSignInGoogle} disabled={isLoading} variant="outline" className={providerBtn}>
            {isLoading ? (
              <AppIcon icon={LoaderCircle} size="md" className="animate-spin" />
            ) : (
              <GoogleIcon className="size-4" />
            )}
            Continue with Google
          </Button>
          {!hideItchProvider ? (
            <Button onClick={handleSignInItch} disabled={isLoading} variant="outline" className={providerBtn}>
              {isLoading ? (
                <AppIcon icon={LoaderCircle} size="md" className="animate-spin" />
              ) : (
                <ItchIoIcon className="size-5 text-[#FA5C5C]" />
              )}
              Continue with itch.io
            </Button>
          ) : null}
        </div>

        <p className="flex items-center gap-3 text-base font-bold text-muted-foreground before:flex-1 before:border-t before:border-border/60 before:content-[''] after:flex-1 after:border-t after:border-border/60 after:content-[''] dark:before:border-white/[0.08] dark:after:border-white/[0.08]">
          or with email
        </p>

        <form onSubmit={handleMagicLink} className="flex flex-col gap-2">
          <label htmlFor="auth-magic-email" className="text-base font-bold text-foreground">
            Email
          </label>
          <Input
            id="auth-magic-email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            spellCheck={false}
            required
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-describedby="auth-magic-hint"
            className="min-h-12 rounded-xl border-control-border bg-background text-base text-foreground"
          />
          <Button
            type="submit"
            disabled={isMagicLoading}
            className="mt-2 h-auto min-h-12 w-full gap-2 whitespace-normal rounded-xl bg-teal py-2 text-center text-base font-extrabold leading-tight text-teal-foreground hover:bg-teal/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal disabled:opacity-60"
          >
            {isMagicLoading ? (
              <AppIcon icon={LoaderCircle} size="md" className="animate-spin" />
            ) : (
              <AppIcon icon={Mail} size="md" />
            )}
            {isMagicLoading ? "Sending…" : isSignUp ? "Email me a sign-up link" : "Email me a sign-in link"}
          </Button>
          <p id="auth-magic-hint" className="text-base text-muted-foreground">
            No password needed. We send a one-time link to your inbox.
          </p>
        </form>

        {isSignUp ? (
          <p className="text-base text-muted-foreground">
            By continuing you agree to the{" "}
            <Link href="/legal" className={textLink}>
              legal notice
            </Link>{" "}
            and{" "}
            <Link href="/privacy" className={textLink}>
              privacy policy
            </Link>
            .
          </p>
        ) : null}

        <p className="text-base text-muted-foreground">
          {isSignUp ? (
            <>
              Already have an account?{" "}
              <button type="button" className={textLink} onClick={() => setMode("signin")}>
                Sign in
              </button>
            </>
          ) : (
            <>
              New here?{" "}
              <Link href="/signup" className={textLink}>
                Create an account
              </Link>
            </>
          )}
        </p>
      </div>
    </div>
  )
}
