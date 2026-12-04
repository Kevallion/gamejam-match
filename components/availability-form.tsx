"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import { unsavedChangesSnapshot, useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard"
import { format, isValid, parse } from "date-fns"
import type { DateRange } from "react-day-picker"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

import { Button } from "@/components/ui/button"
import { DateRangeField } from "@/components/date-range-field"
import { WizardProgress } from "@/components/wizard/wizard-progress"
import { PitchField } from "@/components/wizard/pitch-field"
import { WIZARD_CARD_CLASS, WIZARD_CARD_CONTENT_CLASS } from "@/components/wizard/wizard-surface"

import { WizardActions } from "@/components/wizard/wizard-actions"
import { isCoarsePointer, revealFirstError } from "@/lib/reveal-first-error"
import { scrollBehavior } from "@/lib/motion"
import { notifyAvailabilityPostsChanged } from "@/lib/availability-count"
import { supabase } from "@/lib/supabase"
import type { User } from "@supabase/supabase-js"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { ChevronDown, LoaderCircle, CircleAlert } from "lucide-react"
import { SignInButton } from "@/components/sign-in-button"
import { cn } from "@/lib/utils"
import { toast } from "sonner"
import { ENGINE_OPTIONS_WITH_ANY, EXPERIENCE_OPTIONS, JAM_STYLE_OPTIONS, ROLE_OPTIONS } from "@/lib/constants"
import { TagMark } from "@/components/tag-icon"
import { JamSearchSelector } from "@/components/jam-search-selector"
import type { ExternalJam } from "@/app/actions/jam-actions"
import { dateRangeFromExternalJam } from "@/lib/jam-dates-from-external"
import { FLEXIBLE_DATES_LABEL, isUnspecifiedAvailability } from "@/lib/listing-dates"
import { claimAvailabilityPostXp } from "@/app/actions/availability-actions"
import { showGamificationRewards } from "@/components/gamification-reward-toasts"
import { gamificationRewardHasToast } from "@/lib/gamification-reward-types"
import { useRouter } from "next/navigation"
import { dashboardHref } from "@/components/app-shell/nav-config"

const LANGUAGE_OPTIONS = [
  { value: "english", label: "English" },
  { value: "french", label: "French" },
  { value: "spanish", label: "Spanish" },
  { value: "portuguese", label: "Portuguese" },
  { value: "german", label: "German" },
  { value: "japanese", label: "Japanese" },
  { value: "korean", label: "Korean" },
  { value: "chinese", label: "Chinese" },
]

export type AvailabilityFormPost = {
  id: string
  availability: string
  jam?: { id: string; title: string | null; url: string | null } | null
}

function parseAvailabilityRange(value: string | null | undefined): DateRange | undefined {
  if (isUnspecifiedAvailability(value) || value == null) return undefined
  const [fromRaw, toRaw] = value.split(" to ").map((part) => part.trim())
  const from = parse(fromRaw, "yyyy-MM-dd", new Date())
  if (!isValid(from)) return undefined
  const to = toRaw ? parse(toRaw, "yyyy-MM-dd", new Date()) : undefined
  return { from, to: to && isValid(to) ? to : undefined }
}

export function AvailabilityForm({
  initialPost,
  onUpdated,
}: {
  initialPost?: AvailabilityFormPost
  onUpdated?: () => void
} = {}) {
  const isEditing = Boolean(initialPost)
  const totalSteps = 4
  const router = useRouter()
  const [step, setStep] = useState(1)
  // Form state
  const [loading, setLoading] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [dateRange, setDateRange] = useState<DateRange | undefined>()
  const [role, setRole] = useState("")
  const [level, setLevel] = useState("")
  const [jamStyle, setJamStyle] = useState("")
  const [engine, setEngine] = useState("")
  const [language, setLanguage] = useState("")
  const [portfolioLink, setPortfolioLink] = useState("")
  const [username, setUsername] = useState("")
  const [bio, setBio] = useState("")
  const [jamId, setJamId] = useState<string | null>(null)
  const handleJamMetaChange = useCallback((jam: ExternalJam | null) => {
    if (!jam) return
    const range = dateRangeFromExternalJam(jam)
    if (range) setDateRange(range)
  }, [])
  const [errors, setErrors] = useState<Record<string, string>>({})

  // Check if user is signed in
  const [user, setUser] = useState<User | null>(null)
  const [checkingAuth, setCheckingAuth] = useState(true)
  const [hasLoadedProfile, setHasLoadedProfile] = useState(false)

  const formRef = useRef<HTMLFormElement | null>(null)
  /** Même correctif que create-team : évite clic/tactile fantôme quand le bouton devient « envoyer ». */
  const [publishTapGuard, setPublishTapGuard] = useState(false)

  const fieldError = (field: string) => errors[field]

  const clearFieldError = (field: string) => {
    setErrors((prev) => {
      if (!(field in prev)) return prev
      const { [field]: _removed, ...rest } = prev
      return rest
    })
  }

  useEffect(() => {
    async function checkUser() {
      const { data: { session } } = await supabase.auth.getSession()
      setUser(session?.user || null)
      setCheckingAuth(false)
    }
    checkUser()
  }, [])

  useEffect(() => {
    if (!user || hasLoadedProfile) return
    async function loadProfile() {
      const { data } = await supabase
        .from("profiles")
        .select("username, role, experience, experience_level, jam_style, engine, language, bio, portfolio_link, default_role, default_engine, default_language, portfolio_url")
        .eq("id", user!.id)
        .single()
      if (data) {
        const d = data as {
          default_role?: string | null
          default_engine?: string | null
          default_language?: string | null
          portfolio_url?: string | null
        }
        setUsername(data.username || "")
        setRole(d.default_role?.trim() || data.role || "")
        setLevel(data.experience || data.experience_level || "")
        setJamStyle(data.jam_style || "")
        setEngine(d.default_engine?.trim() || data.engine || "")
        setLanguage(d.default_language?.trim() || data.language || "")
        setBio(data.bio || "")
        setPortfolioLink(d.portfolio_url?.trim() || data.portfolio_link || "")
        setHasLoadedProfile(true)
      }
    }
    loadProfile()
  }, [user, hasLoadedProfile])

  useEffect(() => {
    if (!initialPost) return
    setDateRange(parseAvailabilityRange(initialPost.availability))
    if (initialPost.jam?.id) setJamId(initialPost.jam.id)
  }, [initialPost])

  const firstStepRenderRef = useRef(true)
  useEffect(() => {
    const isFirstRender = firstStepRenderRef.current
    firstStepRenderRef.current = false
    // Touch screens: never open the keyboard on arrival (FORM-1). Bring the new
    // step into view instead; the step's first field is one tap away.
    if (isCoarsePointer()) {
      if (!isFirstRender) formRef.current?.scrollIntoView({ block: "start", behavior: scrollBehavior() })
      return
    }
    formRef.current?.querySelector<HTMLElement>("[data-step-autofocus]")?.focus()
  }, [step])

  useEffect(() => {
    if (step !== totalSteps) {
      setPublishTapGuard(false)
      return
    }
    const id = window.setTimeout(() => setPublishTapGuard(false), 900)
    return () => clearTimeout(id)
  }, [step])

  function validateStep(currentStep: number) {
    const newErrors: Record<string, string> = {}

    if (currentStep === 1) {
      if (!username.trim()) {
        newErrors.username = "Username is required"
      }
      if (!role) {
        newErrors.role = "Please select your main role"
      }
      if (!level) {
        newErrors.level = "Please select your experience level"
      }
    }

    // Step 2 (jam & dates) has no required field.
    if (currentStep === 3) {
      if (!engine) {
        newErrors.engine = "Please select a preferred engine"
      }
      if (!language) {
        newErrors.language = "Please select a spoken language"
      }
    }

    if (currentStep === 4) {
      if (!bio.trim()) {
        newErrors.bio = "About me is required"
      }
      // Same rule as the former native type="url" check, shown inline (FORM-1).
      const portfolioInput = formRef.current?.querySelector<HTMLInputElement>("#portfolio_link")
      if (portfolioInput?.validity.typeMismatch) {
        newErrors.portfolio = "Enter a full link, like https://yourname.itch.io"
      }
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors((prev) => ({ ...prev, ...newErrors }))
      toast.error("Please fill all required fields.", {
        description: "Check the highlighted fields and try again.",
      })
      revealFirstError(formRef.current)
      return false
    }

    return true
  }

  function goToNextStep() {
    if (!validateStep(step)) return
    if (step === totalSteps - 1) {
      setPublishTapGuard(true)
    }
    setStep((prev) => Math.min(prev + 1, totalSteps))
  }

  function goToPreviousStep() {
    setStep((prev) => Math.max(prev - 1, 1))
  }

  function handlePrimaryAction() {
    if (submitted) return
    if (step < totalSteps) {
      goToNextStep()
      return
    }
    if (publishTapGuard) return
    formRef.current?.requestSubmit()
  }

  function resetForNewAnnouncement() {
    setSubmitted(false)
    setStep(1)
    setDateRange(undefined)
    setJamId(null)
    setErrors({})
  }

  const [availabilityBaseline, setAvailabilityBaseline] = useState<string | null>(null)
  const availabilityReady = !checkingAuth && (!user || hasLoadedProfile)
  const availabilitySnapshot = unsavedChangesSnapshot({
    dateFrom: dateRange?.from?.toISOString() ?? null,
    dateTo: dateRange?.to?.toISOString() ?? null,
    role,
    level,
    jamStyle,
    engine,
    language,
    portfolioLink,
    username,
    bio,
    jamId,
  })
  useEffect(() => {
    if (!availabilityReady || availabilityBaseline !== null) return
    setAvailabilityBaseline(availabilitySnapshot)
  }, [availabilityReady, availabilitySnapshot, availabilityBaseline])
  useUnsavedChangesGuard(availabilityBaseline !== null && availabilitySnapshot !== availabilityBaseline)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user) return
    if (step !== totalSteps) return
    for (const anyStep of [1, 3, 4]) {
      if (!validateStep(anyStep)) {
        if (anyStep !== step) setStep(anyStep)
        return
      }
    }

    setLoading(true)

    // Stored sentinel kept as "Not specified" (existing column contract). Display uses FLEXIBLE_DATES_LABEL.
    let dateString = "Not specified"
    if (dateRange?.from) {
      dateString = dateRange.to
        ? `${format(dateRange.from, "yyyy-MM-dd")} to ${format(dateRange.to, "yyyy-MM-dd")}`
        : format(dateRange.from, "yyyy-MM-dd")
    }

    const usernameValue = username.trim()
    const bioValue = bio.trim()

    try {
      // Fetch existing avatar to avoid overwriting gallery choice
      const { data: existingProfile } = await supabase
        .from("profiles")
        .select("avatar_url")
        .eq("id", user.id)
        .single()

      const avatarUrl = existingProfile?.avatar_url ?? user.user_metadata?.avatar_url ?? null

      const upsertProfile = async () => {
        await supabase.from("profiles").upsert([{
          id: user.id,
          username: usernameValue,
          role: role,
          experience: level,
          experience_level: level,
          jam_style: jamStyle || null,
          engine: engine,
          language: language,
          bio: bioValue,
          portfolio_link: portfolioLink.trim() || null,
          avatar_url: avatarUrl,
          jam_id: jamId || null,
        }], { onConflict: "id" })
      }

      if (initialPost) {
        const { error: postError } = await supabase
          .from("availability_posts")
          .update({ availability: dateString })
          .eq("id", initialPost.id)
          .eq("user_id", user.id)

        if (postError) {
          toast.error("Could not update announcement.", { description: postError.message })
        } else {
          await upsertProfile()
          setAvailabilityBaseline(availabilitySnapshot)
          toast.success("Announcement updated!")
          onUpdated?.()
          router.push(dashboardHref("availability"))
        }
        return
      }

      // Check current count (max 3 per user)
      const { count, error: countError } = await supabase
        .from("availability_posts")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id)
        .gte("expires_at", new Date().toISOString())

      if (countError) {
        toast.error("Could not check your announcements.", { description: countError.message })
        setLoading(false)
        return
      }
      if ((count ?? 0) >= 3) {
        toast.error("Maximum reached.", {
          description: "You can have up to 3 availability announcements. Delete one from your dashboard to add another.",
        })
        setLoading(false)
        return
      }

      // S7: the post only stores the dates. Role, level, bio, etc. live on the
      // profile (upserted below) and are read from the published profile.
      const { data: insertedPost, error: postError } = await supabase
        .from("availability_posts")
        .insert({
          user_id: user.id,
          availability: dateString,
          expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        })
        .select("id")
        .single()

      if (!postError) {
        await upsertProfile()
      }

      if (postError) {
        toast.error("Could not add announcement.", { description: postError.message })
      } else {
        notifyAvailabilityPostsChanged()
        if (insertedPost?.id) {
          const xpRes = await claimAvailabilityPostXp(insertedPost.id)
          if (
            !xpRes.ok &&
            "error" in xpRes &&
            xpRes.error &&
            xpRes.error !== "Reward window expired."
          ) {
            // Ignore XP claiming issues; we still want to navigate.
          } else if (xpRes.ok && "reward" in xpRes && xpRes.reward && gamificationRewardHasToast(xpRes.reward)) {
            showGamificationRewards("POST_ANNOUNCEMENT", xpRes.reward)
          }
        }
        setAvailabilityBaseline(availabilitySnapshot)
        toast.success("Announcement added!", {
          description: `You have ${(count ?? 0) + 1} of 3 announcements.`,
        })
        setDateRange(undefined)
        // Keep other fields so user can add another with same profile info
        setSubmitted(true)
        router.push("/dashboard?flow=new-player")
      }
    } catch (err) {
      toast.error("An error occurred.", { description: err instanceof Error ? err.message : "Please try again." })
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      {/* Error message when not signed in */}
      {!checkingAuth && !user && (
        <Card className="mb-8 rounded-2xl border-border bg-card">
          <CardContent className="p-6 text-center">
            <h3 className="mb-2 text-lg font-bold text-foreground">Sign in to post your availability</h3>
            <p className="mb-4 text-muted-foreground">You need a GameJamCrew account to post your availability.</p>
            <SignInButton />
          </CardContent>
        </Card>
      )}

      {/* Form (shown only when user is signed in) */}
      {user && (
        <Card className={WIZARD_CARD_CLASS}>
          <CardContent className={WIZARD_CARD_CONTENT_CLASS}>
            <form ref={formRef} onSubmit={handleSubmit} noValidate className="flex scroll-mt-24 flex-col gap-6">
              <WizardProgress
                step={step}
                total={totalSteps}
                title={["Who you are", "Your jam", "Your preferences", "Your profile"][step - 1]}
              />

              <div className="relative flex flex-col gap-8 pb-[calc(7rem+env(safe-area-inset-bottom,0px)+var(--app-kb-inset,0px))] md:pb-10">
                {step === 1 && (
                  <div className="flex flex-col gap-6 animate-in fade-in slide-in-from-left-2 duration-200">
                    {/* Username */}
                    <div className="flex flex-col gap-3">
                      <Label htmlFor="username" className="text-sm font-bold text-foreground">
                        Username
                      </Label>
                      <Input
                        id="username"
                        name="username" type="text" autoComplete="off" spellCheck={false} autoCapitalize="none" autoCorrect="off" enterKeyHint="next"
                        required
                        data-step-autofocus=""
                        value={username}
                        onChange={(e) => {
                          setUsername(e.target.value)
                          clearFieldError("username")
                        }}
                        placeholder="e.g. PixelWizard42…"
                        className={cn(
                          "h-12 rounded-xl border-border/60 bg-secondary/50 text-foreground",
                          fieldError("username") && "border-destructive",
                        )}
                        aria-invalid={!!fieldError("username")}
                        aria-describedby={fieldError("username") ? "availability-username-error" : undefined}
                      />
                      {fieldError("username") && (
                        <div id="availability-username-error" className="status-error flex items-center gap-2 text-xs text-destructive">
                          <CircleAlert className="size-4 shrink-0" aria-hidden />
                          <span>{fieldError("username")}</span>
                        </div>
                      )}
                    </div>

                    {/* Role & Level row */}
                    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                      <div className="flex flex-col gap-3">
                        <Label className="text-sm font-bold text-foreground">Main role</Label>
                        <Select
                          value={role}
                          onValueChange={(value) => {
                            setRole(value)
                            clearFieldError("role")
                          }}
                          required
                        >
                          <SelectTrigger aria-label="Main role"
                            
                            className={cn(
                              "h-12 w-full min-w-0 rounded-xl border-border/60 bg-secondary/50",
                              fieldError("role") && "border-destructive",
                            )}
                            aria-invalid={!!fieldError("role")}
                        aria-describedby={fieldError("role") ? "availability-role-error" : undefined}
                          >
                            <SelectValue placeholder="What do you do?" />
                          </SelectTrigger>
                          <SelectContent className="rounded-xl">
                            {ROLE_OPTIONS.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value}>
                                <span className="inline-flex min-w-0 items-center gap-2">
                                  <TagMark kind="role" value={opt.value} size="xs" />
                                  <span className="truncate">{opt.label}</span>
                                </span>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {fieldError("role") && (
                          <div id="availability-role-error" className="status-error flex items-center gap-2 text-xs text-destructive">
                            <CircleAlert className="size-4 shrink-0" aria-hidden />
                            <span>{fieldError("role")}</span>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col gap-3">
                        <Label className="text-sm font-bold text-foreground">Experience level</Label>
                        <Select
                          value={level}
                          onValueChange={(value) => {
                            setLevel(value)
                            clearFieldError("level")
                          }}
                          required
                        >
                          <SelectTrigger aria-label="Experience level"
                            className={cn(
                              "h-12 w-full min-w-0 rounded-xl border-border/60 bg-secondary/50",
                              fieldError("level") && "border-destructive",
                            )}
                            aria-invalid={!!fieldError("level")}
                        aria-describedby={fieldError("level") ? "availability-level-error" : undefined}
                          >
                            <SelectValue placeholder="How experienced?" />
                          </SelectTrigger>
                          <SelectContent className="rounded-xl">
                            {EXPERIENCE_OPTIONS.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value}>
                                <span className="inline-flex min-w-0 items-center gap-2">
                                  <TagMark kind="level" value={opt.value} size="xs" />
                                  <span className="truncate">{opt.label}</span>
                                </span>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {fieldError("level") && (
                          <div id="availability-level-error" className="status-error flex items-center gap-2 text-xs text-destructive">
                            <CircleAlert className="size-4 shrink-0" aria-hidden />
                            <span>{fieldError("level")}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {step === 2 && (
                  <div className="flex flex-col gap-6 animate-in fade-in slide-in-from-right-2 duration-200">
                    {/* Jam Itch.io (optional) */}
                    <div className="flex flex-col gap-3">
                      <Label className="text-sm font-bold text-foreground">Link to an Itch.io jam (optional)</Label>
                      <JamSearchSelector
                        value={jamId}
                        onValueChange={setJamId}
                        onJamMetaChange={handleJamMetaChange}
                        hint="Pick a jam from the Itch.io list, or paste a jam link. We fill in the dates for you."
                        syncOnOpen={true}
                        activeOnly={true}
                      />
                    </div>

                    <DateRangeField
                      label="Availability date(s)"
                      value={dateRange}
                      onChange={setDateRange}
                      placeholder="Pick your available dates"
                      drawerTitle="Choose your availability"
                      dateFormat="short"
                      rangeSeparator=" - "
                      disabled={{ before: new Date() }}
                      numberOfMonthsDesktop={2}
                    />
                  </div>
                )}

                {step === 3 && (
                  <div className="flex flex-col gap-6 animate-in fade-in slide-in-from-right-2 duration-200">
                                        <details className="group rounded-2xl border border-border/50 bg-secondary/20">
                      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 py-2 text-sm font-bold text-foreground [&::-webkit-details-marker]:hidden">
                        <span>
                          More options{" "}
                          <span className="font-normal text-muted-foreground">(jam style)</span>
                        </span>
                        <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
                      </summary>
                      <div className="flex flex-col gap-6 px-4 pt-2 pb-4">
                    {/* Jam Style */}
                    <div className="flex flex-col gap-3">
                      <Label className="text-sm font-bold text-foreground">Jam style</Label>
                      <Select value={jamStyle} onValueChange={setJamStyle}>
                        <SelectTrigger aria-label="Jam style" className="h-12 w-full min-w-0 rounded-xl border-border/60 bg-secondary/50">
                          <SelectValue placeholder="What vibe are you looking for?" />
                        </SelectTrigger>
                        <SelectContent className="rounded-xl">
                          {JAM_STYLE_OPTIONS.map((opt) => (
                            <SelectItem key={opt.value} value={opt.value}>
                              <div className="flex min-w-0 items-center gap-2">
                                <TagMark kind="style" value={opt.value} size="xs" />
                                <span>{opt.label}</span>
                                <span className="text-xs text-muted-foreground">— {opt.description}</span>
                              </div>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                                            <p className="text-xs text-muted-foreground">
                        Chill, Learning, Dedicated, Competitive — helps match you with teams that share your approach.
                      </p>
                    </div>
                      </div>
                    </details>

                    {/* Engine & Language row */}
                    <div className="grid grid-cols-2 gap-4 sm:gap-6">
                      <div className="flex flex-col gap-3">
                        <Label className="text-sm font-bold text-foreground">Preferred engine</Label>
                        <Select
                          value={engine}
                          onValueChange={(value) => {
                            setEngine(value)
                            clearFieldError("engine")
                          }}
                          required
                        >
                          <SelectTrigger aria-label="Preferred engine"
                            className={cn(
                              "h-12 w-full min-w-0 rounded-xl border-border/60 bg-secondary/50",
                              fieldError("engine") && "border-destructive",
                            )}
                            aria-invalid={!!fieldError("engine")}
                        aria-describedby={fieldError("engine") ? "availability-engine-error" : undefined}
                          >
                            <SelectValue placeholder="Pick an engine" />
                          </SelectTrigger>
                          <SelectContent className="rounded-xl">
                            {ENGINE_OPTIONS_WITH_ANY.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {fieldError("engine") && (
                          <div id="availability-engine-error" className="status-error flex items-center gap-2 text-xs text-destructive">
                            <CircleAlert className="size-4 shrink-0" aria-hidden />
                            <span>{fieldError("engine")}</span>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col gap-3">
                        <Label className="text-sm font-bold text-foreground">Spoken language</Label>
                        <Select
                          value={language}
                          onValueChange={(value) => {
                            setLanguage(value)
                            clearFieldError("language")
                          }}
                          required
                        >
                          <SelectTrigger aria-label="Spoken language"
                            className={cn(
                              "h-12 w-full min-w-0 rounded-xl border-border/60 bg-secondary/50",
                              fieldError("language") && "border-destructive",
                            )}
                            aria-invalid={!!fieldError("language")}
                        aria-describedby={fieldError("language") ? "availability-language-error" : undefined}
                          >
                            <SelectValue placeholder="Pick a language" />
                          </SelectTrigger>
                          <SelectContent className="rounded-xl">
                            {LANGUAGE_OPTIONS.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {fieldError("language") && (
                          <div id="availability-language-error" className="status-error flex items-center gap-2 text-xs text-destructive">
                            <CircleAlert className="size-4 shrink-0" aria-hidden />
                            <span>{fieldError("language")}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {step === 4 && (
                  <div className="flex flex-col gap-6 animate-in fade-in slide-in-from-right-2 duration-200">
                    {/* About me: isolated pitch field, the future formatting toolbar plugs in here (FORM-1) */}
                    <PitchField
                      id="about"
                      name="about"
                      label="About me"
                      rows={4}
                      data-step-autofocus=""
                      value={bio}
                      onChange={(e) => {
                        setBio(e.target.value)
                        clearFieldError("bio")
                      }}
                      error={fieldError("bio")}
                      errorId="availability-bio-error"
                    />

                    {/* Portfolio / Itch.io */}
                    <div className="flex flex-col gap-3">
                      <Label htmlFor="portfolio_link" className="text-sm font-bold text-foreground">
                        Portfolio / Itch.io{" "}
                        <span className="text-xs font-normal text-muted-foreground">(optional)</span>
                      </Label>
                      <Input
                        id="portfolio_link"
                        name="portfolio_link" autoComplete="off" spellCheck={false} inputMode="url" autoCapitalize="none" autoCorrect="off"
                        type="url"
                        placeholder="https://yourname.itch.io or https://yourportfolio.com…"
                        value={portfolioLink}
                        onChange={(e) => {
                      setPortfolioLink(e.target.value)
                      clearFieldError("portfolio")
                    }}
                    aria-invalid={!!fieldError("portfolio")}
                    aria-describedby={fieldError("portfolio") ? "availability-portfolio-error" : undefined}
                    className={cn(
                      "h-12 rounded-xl border-border/60 bg-secondary/50 text-foreground",
                      fieldError("portfolio") && "border-destructive",
                    )}
                  />
                  {fieldError("portfolio") && (
                    <div id="availability-portfolio-error" role="alert" className="status-error flex items-center gap-2 text-xs text-destructive">
                      <CircleAlert className="size-4 shrink-0" aria-hidden />
                      <span>{fieldError("portfolio")}</span>
                    </div>
                  )}
                      <p className="text-xs text-muted-foreground">
                        Show off your best projects and games!
                      </p>
                    </div>

                    {/* Review */}
                    <div className="rounded-2xl border border-border/60 bg-secondary/40 p-4 text-sm text-muted-foreground">
                      <p className="mb-2 font-semibold text-foreground">Quick review of your profile</p>
                      <ul className="space-y-2">
                        <li>
                          <span className="font-medium text-foreground">Username:</span>{" "}
                          {username || <span className="italic text-muted-foreground">Not set</span>}
                        </li>
                        <li>
                          <span className="font-medium text-foreground">Role / Level:</span>{" "}
                          {role || level
                            ? `${role || "Any"} • ${level || "Any"}`
                            : <span className="italic text-muted-foreground">Not set</span>}
                        </li>
                        <li>
                          <span className="font-medium text-foreground">Engine / Language:</span>{" "}
                          {engine || language
                            ? `${engine || "Any"} • ${language || "Any"}`
                            : <span className="italic text-muted-foreground">Not set</span>}
                        </li>
                        <li>
                          <span className="font-medium text-foreground">Jam style:</span>{" "}
                          {jamStyle
                            ? JAM_STYLE_OPTIONS.find((j) => j.value === jamStyle)?.label ?? jamStyle
                            : <span className="italic text-muted-foreground">Not set</span>}
                        </li>
                        <li>
                          <span className="font-medium text-foreground">Availability:</span>{" "}
                          {dateRange?.from
                            ? dateRange.to
                              ? `${format(dateRange.from, "yyyy-MM-dd")} → ${format(dateRange.to, "yyyy-MM-dd")}`
                              : format(dateRange.from, "yyyy-MM-dd")
                            : <span className="italic text-muted-foreground">{FLEXIBLE_DATES_LABEL}</span>}
                        </li>
                      </ul>
                    </div>
                  </div>
                )}

                {/* Sticky bottom actions */}
                <WizardActions
                hint={
                  <>
                      {step === 1 && "Who you are — username & role."}
                      {step === 2 && "Your jam — which jam and when you are free."}
                      {step === 3 && "Your preferences — jam style, engine & language."}
                      {step === 4 && "Your profile — bio and links."}
                  </>
                }
              >
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={step === 1 || loading || submitted}
                        onClick={goToPreviousStep}
                        className="min-h-11 rounded-xl px-4 text-muted-foreground hover:text-foreground"
                      >
                        Back
                      </Button>
                      {submitted ? (
                        <div className="ml-auto flex flex-1 items-center justify-end gap-2 sm:flex-none">
                          <Button
                            type="button"
                            variant="outline"
                            onClick={resetForNewAnnouncement}
                            className="min-h-11 rounded-2xl px-4 text-sm font-semibold"
                          >
                            Post another availability
                          </Button>
                          <Button
                            type="button"
                            disabled
                            className="min-h-11 rounded-2xl bg-primary/80 py-3 text-sm font-extrabold text-primary-foreground"
                          >
                            Announcement posted
                          </Button>
                        </div>
                      ) : (
                        <Button
                          type="button"
                          disabled={loading || (step === totalSteps && publishTapGuard)}
                          onClick={handlePrimaryAction}
                          className="ml-auto min-h-11 flex-1 justify-center gap-2 rounded-2xl bg-primary py-3 text-sm font-extrabold text-primary-foreground sm:flex-none sm:px-6"
                        >
                          {step === totalSteps
                            ? loading
                              ? (
                                <>
                                  <LoaderCircle className="size-4 animate-spin" />
                                  Sending…
                                </>
                              )
                              : isEditing
                                ? "Save changes"
                                : "Post my availability"
                            : "Next step"}
                        </Button>
                    )}
              </WizardActions>
            </div>
          </form>
          </CardContent>
        </Card>
      )}
    </>
  )
}