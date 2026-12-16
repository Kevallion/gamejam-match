"use client"

import { useEffect, useRef, useState } from "react"
import { unsavedChangesSnapshot, useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard"
import { useRouter } from "next/navigation"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Progress } from "@/components/ui/progress"
import { StepsV4 } from "@/components/wizard/steps-v4"
import { NameLengthHint, nameDescribedBy } from "@/components/name-length-hint"
import { USERNAME_LIMITS, checkNameLength } from "@/lib/name-limits"
import { Switch } from "@/components/ui/switch"
import { Card, CardContent } from "@/components/ui/card"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { completeOnboarding } from "@/app/actions/onboarding-actions"
import { showGamificationRewardBatch } from "@/components/gamification-reward-toasts"
import { ENGINE_OPTIONS, LANGUAGE_OPTIONS, ROLE_OPTIONS } from "@/lib/constants"
import { cn } from "@/lib/utils"
import { toast } from "sonner"
import {
  ChevronLeft,
  ChevronRight,
  Flag,
  Gamepad2,
  Hand,
  Globe,
  Link2,
  LoaderCircle,
  MessageCircle,
  Search,
  UserRound,
  UserRoundSearch,
  UsersRound,
} from "lucide-react"

interface OnboardingModalProps {
  open: boolean
  /** "page": in-page card wizard (INT-6, /create-profile). Default "dialog". */
  variant?: "dialog" | "page"
  onOpenChange?: (open: boolean) => void
  dismissible?: boolean
  profile?: {
    username?: string | null
    default_role?: string | null
    default_engine?: string | null
    default_language?: string | null
    discord_username?: string | null
    portfolio_url?: string | null
  } | null
}

const TOTAL_STEPS = 3
const STEP_LABELS = ["Name and goal", "Preferences", "Contact"] as const

const CHOICE_OPTIONS = [
  {
    id: "looking-for-team",
    title: "I am looking for a squad",
    description: "Find an existing squad and join a project that matches your skills.",
    href: "/",
    icon: Search,
  },
  {
    id: "looking-for-jammers",
    title: "I am looking for jammers",
    description: "Browse available profiles and discover teammates for your next jam.",
    href: "/find-members",
    icon: UserRoundSearch,
  },
  {
    id: "create-team",
    title: "I want to create a squad",
    description: "Start a new squad and recruit the right people around your idea.",
    href: "/create-team",
    icon: Flag,
  },
  {
    id: "available-for-jam",
    title: "I am available for a Game Jam",
    description: "Publish your profile and let teams know you are ready to join.",
    href: "/create-profile",
    icon: Hand,
  },
] as const

export function OnboardingModal({ open, onOpenChange, profile, dismissible = false, variant = "dialog" }: OnboardingModalProps) {
  const router = useRouter()
  const [step, setStep] = useState(1)
  const [selectedChoice, setSelectedChoice] = useState<(typeof CHOICE_OPTIONS)[number] | null>(null)
  const [username, setUsername] = useState("")
  const [usernameTouched, setUsernameTouched] = useState(false)
  const [defaultRole, setDefaultRole] = useState("")
  const [defaultEngine, setDefaultEngine] = useState("")
  const [defaultLanguage, setDefaultLanguage] = useState("")
  const [discordUsername, setDiscordUsername] = useState("")
  const [portfolioUrl, setPortfolioUrl] = useState("")
  const [publishImmediately, setPublishImmediately] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const scrollPanelRef = useRef<HTMLDivElement>(null)
  const [canScrollMore, setCanScrollMore] = useState(false)

  useEffect(() => {
    if (!open) return

    setStep(1)
    setSelectedChoice(null)
    setUsername(profile?.username?.trim() ?? "")
    setUsernameTouched(false)
    setDefaultRole(profile?.default_role?.trim() ?? "")
    setDefaultEngine(profile?.default_engine?.trim() ?? "")
    setDefaultLanguage(profile?.default_language?.trim() ?? "")
    setDiscordUsername(profile?.discord_username?.trim() ?? "")
    setPortfolioUrl(profile?.portfolio_url?.trim() ?? "")
    setPublishImmediately(false)
    setIsSubmitting(false)
  }, [
    open,
    profile?.username,
    profile?.default_engine,
    profile?.default_language,
    profile?.default_role,
    profile?.discord_username,
    profile?.portfolio_url,
  ])

  useEffect(() => {
    if (!open) {
      setCanScrollMore(false)
      return
    }

    const el = scrollPanelRef.current
    if (!el) return

    el.scrollTop = 0

    const updateCanScrollMore = () => {
      setCanScrollMore(el.scrollHeight - el.scrollTop - el.clientHeight > 1)
    }

    updateCanScrollMore()
    let frame2 = 0
    const frame = requestAnimationFrame(() => {
      updateCanScrollMore()
      frame2 = requestAnimationFrame(updateCanScrollMore)
    })
    el.addEventListener("scroll", updateCanScrollMore, { passive: true })
    const observer = new ResizeObserver(updateCanScrollMore)
    observer.observe(el)
    for (const child of el.children) observer.observe(child)
    window.addEventListener("resize", updateCanScrollMore)

    return () => {
      cancelAnimationFrame(frame)
      cancelAnimationFrame(frame2)
      el.removeEventListener("scroll", updateCanScrollMore)
      observer.disconnect()
      window.removeEventListener("resize", updateCanScrollMore)
    }
  }, [open, step])

  // INT-6 (NOM-1): username 3-20 with a counter; an unchanged stored username is never blocked.
  const trimmedUsername = username.trim()
  const storedUsername = profile?.username?.trim() ?? ""
  const usernameUnchanged = storedUsername !== "" && trimmedUsername === storedUsername
  const usernameCheck = checkNameLength(trimmedUsername, USERNAME_LIMITS)
  const usernameInvalidEmpty = trimmedUsername.length === 0
  const usernameLengthError = usernameUnchanged || usernameCheck.ok ? null : usernameCheck.error
  const showUsernameError = usernameInvalidEmpty ? usernameTouched : Boolean(usernameLengthError)
  const usernameErrorMessage = usernameInvalidEmpty ? "Username is required." : usernameLengthError

  const progressValue = (step / TOTAL_STEPS) * 100

  const handleDialogOpenChange = (nextOpen: boolean) => {
    if (isSubmitting) return
    onOpenChange?.(nextOpen)
  }

  const assertUsernameValid = (): boolean => {
    setUsernameTouched(true)
    if (!trimmedUsername) {
      toast.error("Choose a username", { description: "Username is required." })
      return false
    }
    if (usernameUnchanged) return true
    if (!usernameCheck.ok) {
      toast.error("Check your username", { description: usernameCheck.error })
      return false
    }
    return true
  }

  const onboardingSnapshot = unsavedChangesSnapshot({
    username,
    selectedChoice: selectedChoice?.id ?? null,
    defaultRole,
    defaultEngine,
    defaultLanguage,
    discordUsername,
    portfolioUrl,
    publishImmediately,
  })
  const onboardingBaseline = unsavedChangesSnapshot({
    username: profile?.username?.trim() ?? "",
    selectedChoice: null,
    defaultRole: profile?.default_role?.trim() ?? "",
    defaultEngine: profile?.default_engine?.trim() ?? "",
    defaultLanguage: profile?.default_language?.trim() ?? "",
    discordUsername: profile?.discord_username?.trim() ?? "",
    portfolioUrl: profile?.portfolio_url?.trim() ?? "",
    publishImmediately: false,
  })
  useUnsavedChangesGuard(Boolean(open) && onboardingSnapshot !== onboardingBaseline)

  const handleNext = () => {
    if (step === 2 && !selectedChoice) {
      toast.error("Choose what you want to do first.", {
        description: "Select one option before continuing.",
      })
      return
    }

    setStep((currentStep) => Math.min(currentStep + 1, TOTAL_STEPS))
  }

  const handleBack = () => {
    setStep((currentStep) => Math.max(currentStep - 1, 1))
  }

  const handleFinish = async () => {
    if (!selectedChoice) {
      toast.error("Choose what you want to do first.", {
        description: "Select one option before finishing onboarding.",
      })
      setStep(1)
      return
    }

    if (!assertUsernameValid()) {
      setStep(1)
      return
    }

    setIsSubmitting(true)
    try {
      const result = await completeOnboarding({
        username: trimmedUsername,
        defaultRole,
        defaultEngine,
        defaultLanguage,
        discordUsername,
        portfolioUrl,
        publishImmediately,
      })

      if (!result.success) {
        toast.error("Error", { description: result.error ?? "Please try again." })
        return
      }

      if (result.gamification?.length) {
        void showGamificationRewardBatch(result.gamification)
      }

      toast.success("You're all set!", {
        description: "Your onboarding preferences have been saved.",
      })

      if (result.warning) {
        toast.error("Profile not published automatically.", {
          description: result.warning,
        })
      }

      onOpenChange?.(false)
      router.refresh()
      router.push(selectedChoice.href)
    } catch {
      toast.error("An error occurred.", { description: "Please try again." })
    } finally {
      setIsSubmitting(false)
    }
  }

  const STEP_CONTENT = {
    1: {
      title: "Welcome to GameJamCrew!",
      description: "What brings you here today?",
    },
    2: {
      title: "Set your Default Preferences",
      description: "Set this up once, and applying to jams will be a 1-click action later.",
    },
    3: {
      title: "Where can people find you?",
      description: "Add the contact links that help future teammates reach out quickly.",
    },
  } as const
  const stepContent = STEP_CONTENT[step as 1 | 2 | 3] ?? STEP_CONTENT[1]

  const stepBody = (
    <>
          {step === 1 && (
            <div className="mt-6 space-y-5">
              <div
                className={cn(
                  "space-y-2 rounded-2xl border bg-muted/20 p-4 transition-colors",
                  showUsernameError ? "border-destructive/40" : "border-border/60"
                )}
              >
                <Label htmlFor="onboarding-username" className="flex items-center gap-2 text-sm font-medium">
                  <UserRound className="size-4 text-teal" />
                  Username
                </Label>
                <Input
                  id="onboarding-username" name="username" type="text" spellCheck={false}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  onBlur={() => setUsernameTouched(true)}
                  placeholder="Your jammer name…"
                  autoComplete="username"
                  maxLength={USERNAME_LIMITS.max}
                  aria-invalid={showUsernameError}
                  aria-describedby={`onboarding-username-hint ${nameDescribedBy("onboarding-username")}`}
                  className="min-h-11 w-full rounded-xl border-control-border bg-background text-base"
                />
                <p id="onboarding-username-hint" className="text-base text-muted-foreground">
                  This is how you will appear to other jammers.
                </p>
                <NameLengthHint
                  id="onboarding-username"
                  value={username}
                  limit={USERNAME_LIMITS}
                  error={showUsernameError ? usernameErrorMessage : null}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {CHOICE_OPTIONS.map((option) => {
                const Icon = option.icon
                const isActive = selectedChoice?.id === option.id

                return (
                  <Button
                    key={option.id}
                    type="button"
                    variant="outline"
                    onClick={() => {
                      if (!assertUsernameValid()) return
                      setSelectedChoice(option)
                      setStep(2)
                    }}
                    className={cn(
                      "h-auto min-h-[5rem] flex-col items-start justify-between whitespace-normal rounded-2xl border-border/60 p-4 py-4 text-left transition-colors motion-reduce:transition-none",
                      "hover:border-teal/60 hover:bg-teal/5",
                      isActive && "border-teal bg-teal/10"
                    )}
                  >
                    <div className="flex size-12 items-center justify-center rounded-2xl bg-teal/15 text-teal">
                      <Icon className="size-5" />
                    </div>
                    <div className="space-y-2">
                      <div className="text-lg font-semibold text-foreground">{option.title}</div>
                      <p className="text-sm leading-relaxed text-muted-foreground">{option.description}</p>
                    </div>
                  </Button>
                )
              })}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="space-y-2 rounded-2xl border border-border/60 bg-muted/20 p-4">
                <Label htmlFor="onboarding-default-role" className="flex items-center gap-2 text-sm font-medium">
                  <Search className="size-4 text-teal" />
                  Default Role
                </Label>
                <Select value={defaultRole || "none"} onValueChange={(value) => setDefaultRole(value === "none" ? "" : value)}>
                  <SelectTrigger id="onboarding-default-role" className="h-11 w-full rounded-xl border-border/60 bg-background">
                    <SelectValue placeholder="Choose a role" />
                  </SelectTrigger>
                  <SelectContent position="popper" className="pointer-events-auto z-(--z-notice) rounded-xl">
                    <SelectItem value="none">None / No default</SelectItem>
                    {ROLE_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">Your main contribution when joining a jam.</p>
              </div>

              <div className="space-y-2 rounded-2xl border border-border/60 bg-muted/20 p-4">
                <Label htmlFor="onboarding-default-engine" className="flex items-center gap-2 text-sm font-medium">
                  <Gamepad2 className="size-4 text-teal" />
                  Default Engine
                </Label>
                <Select value={defaultEngine || "none"} onValueChange={(value) => setDefaultEngine(value === "none" ? "" : value)}>
                  <SelectTrigger id="onboarding-default-engine" className="h-11 w-full rounded-xl border-border/60 bg-background">
                    <SelectValue placeholder="Choose an engine" />
                  </SelectTrigger>
                  <SelectContent position="popper" className="pointer-events-auto z-(--z-notice) rounded-xl">
                    <SelectItem value="none">None / No default</SelectItem>
                    {ENGINE_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">Pre-fill the engine you use most often.</p>
              </div>

              <div className="space-y-2 rounded-2xl border border-border/60 bg-muted/20 p-4">
                <Label htmlFor="onboarding-default-language" className="flex items-center gap-2 text-sm font-medium">
                  <Globe className="size-4 text-teal" />
                  Default Language
                </Label>
                <Select value={defaultLanguage || "none"} onValueChange={(value) => setDefaultLanguage(value === "none" ? "" : value)}>
                  <SelectTrigger id="onboarding-default-language" className="h-11 w-full rounded-xl border-border/60 bg-background">
                    <SelectValue placeholder="Choose a language" />
                  </SelectTrigger>
                  <SelectContent position="popper" className="pointer-events-auto z-(--z-notice) rounded-xl">
                    <SelectItem value="none">None / No default</SelectItem>
                    {LANGUAGE_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">Set your preferred communication language.</p>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <div className="space-y-4">
                <div className="space-y-2 rounded-2xl border border-border/60 bg-muted/20 p-4">
                  <Label htmlFor="onboarding-discord" className="flex items-center gap-2 text-sm font-medium">
                    <MessageCircle className="size-4 text-teal" />
                    Discord Username
                  </Label>
                  <Input
                    id="onboarding-discord" name="discord_username" type="text" autoComplete="off" spellCheck={false}
                    value={discordUsername}
                    onChange={(event) => setDiscordUsername(event.target.value)}
                    placeholder="e.g. jammer_42…"
                    className="h-11 w-full rounded-xl border-border/60 bg-background"
                  />
                  <p className="text-xs text-muted-foreground">This helps teammates message you quickly after matching.</p>
                </div>

                <div className="space-y-2 rounded-2xl border border-border/60 bg-muted/20 p-4">
                  <Label htmlFor="onboarding-portfolio" className="flex items-center gap-2 text-sm font-medium">
                    <Link2 className="size-4 text-teal" />
                    Portfolio URL
                  </Label>
                  <Input
                    id="onboarding-portfolio" name="portfolio_url" autoComplete="off" spellCheck={false}
                    type="url"
                    value={portfolioUrl}
                    onChange={(event) => setPortfolioUrl(event.target.value)}
                    placeholder="https://yourportfolio.com…"
                    className="h-11 w-full rounded-xl border-border/60 bg-background"
                  />
                  <p className="text-xs text-muted-foreground">Share your itch.io page, website, or portfolio.</p>
                </div>
              </div>

              <Card
                className={cn(
                  "overflow-hidden rounded-2xl border-2 transition-colors",
                  publishImmediately
                    ? "border-teal/50 bg-teal/10 shadow-teal/10"
                    : "border-border/80 bg-muted/40",
                )}
              >
                <CardContent className="p-4 sm:p-5">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex items-center gap-2">
                        <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-teal/15 text-teal">
                          <UsersRound className="size-4" />
                        </div>
                        <Label
                          htmlFor="publish-immediately"
                          className="cursor-pointer text-base font-semibold leading-snug text-foreground"
                        >
                          Publish my profile to the &apos;Members&apos; list immediately
                        </Label>
                      </div>
                      <p
                        id="publish-immediately-description"
                        className="text-sm leading-relaxed text-muted-foreground pl-0 sm:pl-11"
                      >
                        If active, we will automatically create an availability post for you so teams can start
                        recruiting you right away. You can manage or delete this later in your Dashboard.
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center justify-end sm:pt-1">
                      <Switch
                        id="publish-immediately"
                        checked={publishImmediately}
                        onCheckedChange={setPublishImmediately}
                        className="data-[state=checked]:bg-teal"
                        aria-describedby="publish-immediately-description"
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}
    </>
  )

  const actions = (
    <>
            <Button
              type="button"
              variant="ghost"
              onClick={handleBack}
              disabled={step === 1 || isSubmitting}
              className="min-h-11 gap-2 rounded-xl px-4 text-base font-bold"
            >
              <ChevronLeft className="size-4" />
              Back
            </Button>

            {step > 1 ? (
              <Button
                type="button"
                onClick={step === TOTAL_STEPS ? handleFinish : handleNext}
                disabled={isSubmitting}
                className="min-h-11 gap-2 rounded-xl bg-teal px-4 text-base font-extrabold text-teal-foreground hover:bg-teal/90"
              >
                {isSubmitting ? (
                  <>
                    <LoaderCircle className="size-4 animate-spin" />
                    Finishing…
                  </>
                ) : step === TOTAL_STEPS ? (
                  <>
                    Finish
                    <ChevronRight className="size-4" />
                  </>
                ) : (
                  <>
                    Next
                    <ChevronRight className="size-4" />
                  </>
                )}
              </Button>
            ) : (
              <div />
            )}
    </>
  )

  // INT-6: in-page wizard (mockup onboarding.html) used by /create-profile; the dialog stays for other callers.
  if (variant === "page") {
    return (
      <section aria-labelledby="onboarding-step-title" className="flex min-w-0 flex-col gap-6 rounded-2xl border border-border bg-card p-4 min-[901px]:p-8">
        <StepsV4 labels={STEP_LABELS} current={step} />
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id="onboarding-step-title" className="text-2xl font-extrabold tracking-tight text-foreground">
            {stepContent.title}
          </h2>
          <p className="text-base text-muted-foreground">{stepContent.description}</p>
        </div>
        <div className="min-w-0">{stepBody}</div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">{actions}</div>
      </section>
    )
  }

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent
        data-onboarding-version="2"
        aria-modal="true"
        className="flex max-h-[min(90dvh,calc(100dvh-1.5rem))] min-h-0 flex-col gap-0 overflow-hidden rounded-2xl border border-border bg-background p-0 sm:max-w-xl"
        showCloseButton={dismissible}
        onPointerDownOutside={(e) => {
          const target = e.target as EventTarget | null
          if (target instanceof Element && target.closest("[data-slot='select-content']")) return
          if (!dismissible || isSubmitting) e.preventDefault()
        }}
        onFocusOutside={(e) => {
          const target = e.target as EventTarget | null
          if (target instanceof Element && target.closest("[data-slot='select-content']")) return
          if (!dismissible || isSubmitting) e.preventDefault()
        }}
        onEscapeKeyDown={(e) => {
          if (!dismissible || isSubmitting) e.preventDefault()
        }}
        onCloseAutoFocus={(e) => {
          if (dismissible) e.preventDefault()
        }}
      >
        <div className="relative flex min-h-0 flex-1 flex-col">
          <div
            ref={scrollPanelRef}
            tabIndex={0}
            role="region"
            aria-label="Onboarding step content"
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pt-6 pb-6 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
          <DialogHeader className="space-y-2 text-center">
            <DialogTitle className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              {stepContent.title}
            </DialogTitle>
            <DialogDescription className="mx-auto max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base">
              {stepContent.description}
            </DialogDescription>
          </DialogHeader>
          <Progress value={progressValue} aria-label="Onboarding progress" className="mt-4 h-1.5" />

          <div className="pt-6">
          {stepBody}

          </div>
          </div>
          <div
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-background to-transparent transition-opacity",
              canScrollMore ? "opacity-100" : "opacity-0"
            )}
          />
        </div>
        <DialogFooter className="shrink-0 border-t border-border/60 bg-background px-6 pt-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:justify-between">
          {actions}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
