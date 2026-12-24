"use client"

import { cn } from "@/lib/utils"
import { useState, useEffect, useMemo, useRef, useCallback } from "react"
import { useRouter } from "next/navigation"
import { unsavedChangesSnapshot, useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard"
import { useSearchParams } from "next/navigation"
import type { DateRange } from "react-day-picker"
import { Skeleton } from "@/components/ui/skeleton"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Button } from "@/components/ui/button"
import { DateRangeField } from "@/components/date-range-field"
import { supabase } from "@/lib/supabase"
import type { User } from "@supabase/supabase-js"
import { StepsV4 } from "@/components/wizard/steps-v4"
import { NameLengthHint, nameDescribedBy, nameLengthError } from "@/components/name-length-hint"
import { JAM_NAME_LIMITS, TEAM_NAME_LIMITS, checkNameLength } from "@/lib/name-limits"
import { PitchField } from "@/components/wizard/pitch-field"

import { WizardActions } from "@/components/wizard/wizard-actions"
import { isCoarsePointer, revealFirstError } from "@/lib/reveal-first-error"
import { scrollBehavior } from "@/lib/motion"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { ArrowRight, ChevronDown, Plus, X, Rocket, LoaderCircle, CircleAlert, LogIn } from "lucide-react"
import { SignInButton } from "@/components/sign-in-button"
import { toast } from "sonner"
import { track } from "@vercel/analytics"
import { ENGINE_OPTIONS, EXPERIENCE_OPTIONS, ROLE_OPTIONS, engineOptionLabel, languageOptionLabel } from "@/lib/constants"
import { JamStyleSelectItems } from "@/components/jam-style-select-items"
import { TagMark } from "@/components/tag-icon"
import { squadCoverSrc, type SquadCoverMode } from "@/lib/v4-art"
import { CoverArtworkPicker } from "@/components/squad/cover-artwork-picker"
import { ListingStylePicker } from "@/components/squad/listing-style-picker"
import { DEFAULT_ACCENT_COLOR, DEFAULT_CARD_STYLE, type AccentColor, type CardStyle, type ListingTagSlug } from "@/lib/team-style-schema"
import { formatListingTagsText } from "@/lib/team-style-ui"
import { formatSquadCardTiming, shortLanguageCode } from "@/components/team-card"
import { getJamListingStatus } from "@/lib/jam-calendar-status"
import { Check, Clock, Timer } from "lucide-react"
import { JamSearchSelector } from "@/components/jam-search-selector"
import { createTeam } from "@/app/actions/create-team-actions"
import { sendTeamInvitation } from "@/app/actions/invite-actions"
import { showGamificationRewards } from "@/components/gamification-reward-toasts"
import { gamificationRewardHasToast } from "@/lib/gamification-reward-types"
import { dateInputToUtcEnd, dateInputToUtcStart } from "@/lib/jam-date-utc"
import { hrefAfterSuccessfulTeamCreate } from "@/lib/create-team-success-navigation"
import { navigateAfterServerAction } from "@/lib/navigate-after-server-action"
import { dateRangeFromExternalJam } from "@/lib/jam-dates-from-external"
import type { ExternalJam } from "@/app/actions/jam-actions"
import { FLEXIBLE_DATES_LABEL, formatJamDateRangeReview, validateOptionalJamRange } from "@/lib/listing-dates"

type RoleEntry = {
  id: number
  role: string
  level: string
}

interface CreateTeamFormProps {
  embeddedInvite?: {
    inviteeId: string
    inviteeUsername: string
    targetRole?: string | null
  } | null
  onCompleted?: (teamId: string | null) => void
}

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

const TEAM_FORM_ENGINE_VALUES = new Set<string>(ENGINE_OPTIONS.map((o) => o.value))
const TEAM_FORM_LANGUAGE_VALUES = new Set<string>(LANGUAGE_OPTIONS.map((o) => o.value))

/** INT-6: the four v4 steps (mockup create-squad.html). */
const STEP_LABELS = ["Jam and name", "Roles and seats", "Details", "Review"] as const

let roleIdCounter = 1

function nextRoleId() {
  return roleIdCounter++
}

function clampQueryJamName(raw: string | null | undefined): string {
  const trimmed = typeof raw === "string" ? raw.trim() : ""
  if (!trimmed) return ""
  return [...trimmed].slice(0, JAM_NAME_LIMITS.max).join("").trim()
}

export function CreateTeamForm({ embeddedInvite = null, onCompleted }: CreateTeamFormProps) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const totalSteps = 4
  const [step, setStep] = useState(1)
  const [loading, setLoading] = useState(false)
  const queryJamName = clampQueryJamName(searchParams.get("jam"))
  const appliedQueryJamRef = useRef(queryJamName)
  const [teamName, setTeamName] = useState("")
  const [jamName, setJamName] = useState(() => queryJamName)
  const [engine, setEngine] = useState("")
  const [coverMode, setCoverMode] = useState<SquadCoverMode>("engine")
  const [gameGenre, setGameGenre] = useState<string | null>(null)
  const [cardStyle, setCardStyle] = useState<CardStyle>(DEFAULT_CARD_STYLE)
  const [accentColor, setAccentColor] = useState<AccentColor>(DEFAULT_ACCENT_COLOR)
  const [listingTags, setListingTags] = useState<ListingTagSlug[]>([])
  const [language, setLanguage] = useState("")
  const [teamVibe, setTeamVibe] = useState("")
  const [experienceRequired, setExperienceRequired] = useState("")
  /** Single empty row so the user can type the first needed role without clicking "Add another role". */
  const [roles, setRoles] = useState<RoleEntry[]>([{ id: nextRoleId(), role: "", level: "" }])
  const [discordLink, setDiscordLink] = useState("")
  const [discordLinkError, setDiscordLinkError] = useState("")
  const [rolesError, setRolesError] = useState("")
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<StepField, string>>>({})
  const [jamId, setJamId] = useState<string | null>(null)
  const [jamDateRange, setJamDateRange] = useState<DateRange | undefined>(undefined)

  const handleJamMetaChange = useCallback((jam: ExternalJam | null) => {
    if (!jam) return
    const title = jam.title?.trim()
    if (title) setJamName(title)
    const range = dateRangeFromExternalJam(jam)
    if (range) setJamDateRange(range)
  }, [])
  const [description, setDescription] = useState("")

  const [user, setUser] = useState<User | null>(null)
  const [checkingAuth, setCheckingAuth] = useState(true)

  const formRef = useRef<HTMLFormElement | null>(null)
  /** Évite un second « clic » sur le bouton qui devient « Publish » au même endroit (surtout au tactile). */
  const [publishTapGuard, setPublishTapGuard] = useState(false)
  const queryInviteeId = searchParams.get("inviteeId")?.trim() ?? ""
  const queryInviteeUsername = searchParams.get("inviteeUsername")?.trim() ?? ""
  const queryTargetRole = searchParams.get("targetRole")?.trim() ?? ""
  const inviteContext = useMemo(
    () =>
      embeddedInvite ??
      (queryInviteeId && queryInviteeUsername
        ? {
            inviteeId: queryInviteeId,
            inviteeUsername: queryInviteeUsername,
            targetRole: queryTargetRole || null,
          }
        : null),
    [embeddedInvite, queryInviteeId, queryInviteeUsername, queryTargetRole]
  )
  const requestedTargetRole = inviteContext?.targetRole?.trim().toLowerCase() ?? ""
  const isEmbeddedInvite = Boolean(inviteContext)
  const lockedInviteRoleOption =
    inviteContext && requestedTargetRole
      ? ROLE_OPTIONS.find((opt) => opt.value === requestedTargetRole) ?? null
      : null
  const [inviteMessage, setInviteMessage] = useState("")

  useEffect(() => {
    if (!queryJamName || appliedQueryJamRef.current === queryJamName) return
    appliedQueryJamRef.current = queryJamName
    setJamName((prev) => (prev.trim() ? prev : queryJamName))
  }, [queryJamName])

  useEffect(() => {
    if (!inviteContext) return
    setInviteMessage((prev) =>
      prev.trim()
        ? prev
        : `Hey ${inviteContext.inviteeUsername}! I just created this squad and would love to jam with you.`
    )
  }, [inviteContext])

  useEffect(() => {
    if (!lockedInviteRoleOption) return
    setRoles((prev) => {
      const existingIndex = prev.findIndex((r) => r.role === lockedInviteRoleOption.value)
      if (existingIndex >= 0) {
        const existing = prev[existingIndex]
        if (existing.level) return prev
        return prev.map((r, idx) =>
          idx === existingIndex ? { ...r, level: "regular" } : r,
        )
      }
      return [{ id: nextRoleId(), role: lockedInviteRoleOption.value, level: "regular" }, ...prev]
    })
  }, [lockedInviteRoleOption])

  useEffect(() => {
    async function checkUser() {
      const { data: { session } } = await supabase.auth.getSession()
      const nextUser = session?.user ?? null
      setUser(nextUser)

      if (nextUser) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("default_engine, default_language, engine, language")
          .eq("id", nextUser.id)
          .maybeSingle()

        if (profile) {
          const p = profile as {
            default_engine?: string | null
            default_language?: string | null
            engine?: string | null
            language?: string | null
          }
          const enginePref =
            p.default_engine?.trim() || p.engine?.trim() || ""
          const languagePref =
            p.default_language?.trim() || p.language?.trim() || ""

          if (enginePref && enginePref !== "any" && TEAM_FORM_ENGINE_VALUES.has(enginePref)) {
            setEngine(enginePref)
          }
          if (languagePref && languagePref !== "any" && TEAM_FORM_LANGUAGE_VALUES.has(languagePref)) {
            setLanguage(languagePref)
          }
        }
      }

      setCheckingAuth(false)
    }
    checkUser()
  }, [])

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

  function getCleanRoles() {
    return roles.filter((r) => r.role !== "" && r.level !== "")
  }

  function roleStepError() {
    const namedRoles = roles.filter((r) => r.role !== "")
    const cleanRoles = getCleanRoles()
    if (namedRoles.length > 0 && cleanRoles.length < namedRoles.length) {
      return "Please select an experience level for each role you are looking for."
    }
    if (cleanRoles.length < 1) {
      return "Please select at least one role you are looking for."
    }
    return null
  }

  /** Same rules as before, regrouped by the v4 steps (INT-6): 1 jam and squad name, 2 roles and seats, 3 details, 4 review. */
  function validateStep(currentStep: number) {
    if (currentStep === 1) {
      const errors: Partial<Record<StepField, string>> = {}
      if (!jamName.trim()) errors.jamName = "Enter the game jam name."
      else {
        const jamCheck = checkNameLength(jamName, JAM_NAME_LIMITS)
        if (!jamCheck.ok) errors.jamName = jamCheck.error
      }
      const jamDates = validateOptionalJamRange(jamDateRange)
      if (!jamDates.ok) errors.jamDates = jamDates.message
      if (!teamName.trim()) errors.teamName = "Enter a squad name."
      else {
        const teamCheck = checkNameLength(teamName, TEAM_NAME_LIMITS)
        if (!teamCheck.ok) errors.teamName = teamCheck.error
      }
      setFieldErrors(errors)
      if (Object.keys(errors).length > 0) {
        revealFirstError(formRef.current)
        return false
      }
    }

    // INT-6: step 2 is "Roles and seats" (roles, engine, language).
    if (currentStep === 2) {
      const errors: Partial<Record<StepField, string>> = {}
      if (!engine) errors.engine = "Pick an engine."
      if (!language) errors.language = "Pick a spoken language."
      const roleError = roleStepError()
      setRolesError(roleError ?? "")
      setFieldErrors(errors)
      if (roleError || Object.keys(errors).length > 0) {
        revealFirstError(formRef.current)
        return false
      }
    }

    // INT-6: step 3 is "Details" (pitch and Discord, or the invitation message).
    if (currentStep === 3) {
      if (inviteContext && !inviteMessage.trim()) {
        setFieldErrors({ inviteMessage: "Write your invitation message." })
        revealFirstError(formRef.current)
        return false
      }
      if (!isEmbeddedInvite && description.trim() === "") {
        setFieldErrors({ description: "Write a short description of your project." })
        revealFirstError(formRef.current)
        return false
      }
      const discordValue = discordLink.trim()
      if (!isEmbeddedInvite && discordValue !== "" && !/^https:\/\/discord\.(gg|com\/invite)\//.test(discordValue)) {
        setDiscordLinkError("Please enter a valid Discord invite link")
        revealFirstError(formRef.current)
        return false
      }
    }

    return true
  }

  // Too long shows at once; too short / empty shows after a Continue attempt (fieldErrors).
  const jamNameError = fieldErrors.jamName ?? nameLengthError(jamName, JAM_NAME_LIMITS, false)
  const teamNameError = fieldErrors.teamName ?? nameLengthError(teamName, TEAM_NAME_LIMITS, false)

  function clearFieldError(field: StepField) {
    setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev))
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
    if (step < totalSteps) {
      goToNextStep()
      return
    }
    if (publishTapGuard) return
    formRef.current?.requestSubmit()
  }

  function addRole() {
    setRolesError("")
    setRoles((prev) => [...prev, { id: nextRoleId(), role: "", level: "" }])
  }

  function removeRole(id: number) {
    if (lockedInviteRoleOption && roles.find((r) => r.id === id)?.role === lockedInviteRoleOption.value) {
      return
    }
    setRolesError("")
    setRoles((prev) => prev.filter((r) => r.id !== id))
  }

  function updateRole(id: number, field: "role" | "level", value: string) {
    if (
      lockedInviteRoleOption &&
      field === "role" &&
      roles.find((r) => r.id === id)?.role === lockedInviteRoleOption.value
    ) {
      return
    }
    setRolesError("")
    setRoles((prev) =>
      prev.map((r) => (r.id === id ? { ...r, [field]: value } : r))
    )
  }

  const [createTeamBaseline, setCreateTeamBaseline] = useState<string | null>(null)
  const [createTeamSaved, setCreateTeamSaved] = useState(false)
  const createTeamReady = !checkingAuth
  const createTeamSnapshot = unsavedChangesSnapshot({
    teamName,
    jamName,
    engine,
    coverMode,
    gameGenre,
    cardStyle,
    accentColor,
    listingTags,
    language,
    teamVibe,
    experienceRequired,
    roles: roles.map(({ role, level }) => ({ role, level })),
    discordLink,
    jamId,
    jamFrom: jamDateRange?.from?.toISOString() ?? null,
    jamTo: jamDateRange?.to?.toISOString() ?? null,
    description,
    inviteMessage,
  })
  useEffect(() => {
    if (!createTeamReady || createTeamBaseline !== null) return
    setCreateTeamBaseline(createTeamSnapshot)
  }, [createTeamReady, createTeamSnapshot, createTeamBaseline])
  useUnsavedChangesGuard(!createTeamSaved && createTeamBaseline !== null && createTeamSnapshot !== createTeamBaseline)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user) return
    if (step !== totalSteps) return

    // Ensure previous steps are valid before final submission
    for (const previousStep of [1, 2, 3]) {
      if (!validateStep(previousStep)) {
        setStep(previousStep)
        return
      }
    }

    // Same rule as the former native `required` on the textarea, shown inline (FORM-1).
    if (!isEmbeddedInvite && description === "") {
      setFieldErrors({ description: "Write a short description of your project." })
      revealFirstError(formRef.current)
      return
    }

    // The form is noValidate since FORM-1 lot 0: keep the invite message rule
    // (formerly native `required` + the step 3 check) enforced on submit.
    if (inviteContext && !inviteMessage.trim()) {
      setFieldErrors({ inviteMessage: "Write your invitation message." })
      revealFirstError(formRef.current)
      return
    }

    setLoading(true)
    setDiscordLinkError("")
    setRolesError("")

    const roleError = roleStepError()
    const cleanRoles = getCleanRoles()
    if (roleError) {
      setLoading(false)
      setRolesError(roleError)
      toast.error("Please complete the squad setup.", { description: roleError, duration: 8000 })
      revealFirstError(formRef.current)
      return
    }

    const effectiveDescription = isEmbeddedInvite ? "" : description.trim()
    const discordLinkValue = isEmbeddedInvite ? "" : discordLink.trim()
    if (!isEmbeddedInvite &&
      discordLinkValue !== "" &&
      !/^https:\/\/discord\.(gg|com\/invite)\//.test(discordLinkValue)
    ) {
      setLoading(false)
      setDiscordLinkError("Please enter a valid Discord invite link")
      revealFirstError(formRef.current)
      return
    }
        const effectiveTeamVibe = isEmbeddedInvite ? (teamVibe || "chill") : teamVibe || null
    const effectiveExperienceRequired = isEmbeddedInvite ? (experienceRequired || "any") : experienceRequired || null

    const jamDates = validateOptionalJamRange(jamDateRange)
    if (!jamDates.ok) {
      setLoading(false)
      toast.error(jamDates.message)
      return
    }
    const jamYmd = jamDates.ymd

    try {
      const result = await createTeam({
        teamName: teamName.trim(),
        jamName: jamName.trim(),
        description: effectiveDescription,
        engine,
        coverMode: coverMode === "genre" && gameGenre ? "genre" : "engine",
        gameGenre: (coverMode === "genre" ? gameGenre : null) as Parameters<typeof createTeam>[0]["gameGenre"],
        cardStyle,
        accentColor,
        listingTags,
        language,
        lookingFor: cleanRoles,
        discordLink: discordLinkValue,
        teamVibe: effectiveTeamVibe,
        experienceRequired: effectiveExperienceRequired,
        jamId: jamId || null,
        // undefined (not "") when dates are omitted. Current schema still requires
        // the fields until Pixel pushes f96451e; the assertion is dropped after that.
        jamStartDate: jamYmd ? dateInputToUtcStart(jamYmd.start) : undefined,
        jamEndDate: jamYmd ? dateInputToUtcEnd(jamYmd.end) : undefined,
      } as Parameters<typeof createTeam>[0])
      if (!result.success) {
        toast.error("Could not create the squad.", { description: result.error, duration: 12000 })
      } else {
        if (result.teamId && inviteContext?.inviteeId && inviteContext?.inviteeUsername) {
          const preferredRole =
            cleanRoles.find((r) => r.role.trim().toLowerCase() === requestedTargetRole)?.role ??
            cleanRoles[0]?.role
          if (preferredRole) {
            const inviteResult = await sendTeamInvitation({
              teamId: result.teamId,
              inviteeUserId: inviteContext.inviteeId,
              inviteeUsername: inviteContext.inviteeUsername,
              targetRole: preferredRole,
              message: inviteMessage.trim(),
            })
            if (!inviteResult.success) {
              toast.error("Squad created, but invitation failed.", { description: inviteResult.error })
            } else {
              toast.success("Squad created & invitation sent", {
                description: "Don't forget to add a description and Discord link to your squad.",
                action: {
                  label: "Set up squad",
                  onClick: () => router.push(`/teams/${result.teamId}/manage`),
                },
              })
            }
          }
        }

        if (result.gamification && gamificationRewardHasToast(result.gamification)) {
          showGamificationRewards("CREATE_TEAM", result.gamification)
        }
        track("Created Team", { engine })
        if (!(result.teamId && inviteContext?.inviteeId && inviteContext?.inviteeUsername)) {
          toast.success("Squad created successfully!", { description: "Your listing is now live." })
        }
        // Navigate before resetting fields. A dated review re-render can throw
        // if format() sees a bad Date after the Server Action, which cancelled
        // router.push (flex has no dates in the review, so it still redirected).
        setCreateTeamSaved(true)
        if (onCompleted) {
          setTeamName("")
          setJamName("")
          setEngine("")
          setLanguage("")
          setTeamVibe("")
          setExperienceRequired("")
          setDiscordLink("")
          setJamId(null)
          setJamDateRange(undefined)
          setDiscordLinkError("")
          setDescription("")
          setRoles([{ id: nextRoleId(), role: "", level: "" }])
          onCompleted(result.teamId ?? null)
        } else {
          navigateAfterServerAction(hrefAfterSuccessfulTeamCreate(result.teamId))
        }
      }
    } catch (err) {
      toast.error("An error occurred.", {
        description: err instanceof Error ? err.message : "Please try again.",
        duration: 12000,
      })
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      {/* INT-6 loading state: the session check runs before the form can show. */}
      {checkingAuth && (
        <div aria-busy="true" aria-label="Loading the squad form" className="flex flex-col gap-5 py-4">
          <div className="grid grid-cols-4 gap-2">
            {STEP_LABELS.map((label) => (
              <Skeleton key={label} className="h-12 rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-8 w-2/3 rounded-lg" />
          <Skeleton className="h-12 rounded-xl" />
          <Skeleton className="h-12 rounded-xl" />
        </div>
      )}

      {/* Signed out (empty state): sign in first. */}
      {!checkingAuth && !user && (
        <section
          role="status"
          className="flex flex-col items-start gap-3 py-6"
        >
          <h2 className="inline-flex items-center gap-2 text-xl font-extrabold text-foreground">
            <LogIn className="size-5 text-teal" aria-hidden />
            Sign in to form a squad
          </h2>
          <p className="max-w-prose text-base text-muted-foreground">You need a GameJamCrew account to create a squad listing.</p>
          <SignInButton next="/create-team" className="min-h-11 px-4 text-base font-bold" />
        </section>
      )}

      {/* Form (shown only when user is signed in) */}
      {user && (
        <div className={cn(!isEmbeddedInvite && "min-w-0 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-10")}>
        <div className="min-w-0">
            <form ref={formRef} onSubmit={handleSubmit} noValidate className="flex scroll-mt-24 flex-col gap-6">
              <StepsV4 labels={STEP_LABELS} current={step} />
              <h2 className="text-2xl font-extrabold tracking-tight text-foreground">
                {
                  [
                    "Which jam is this squad for?",
                    "Who do you need?",
                    isEmbeddedInvite ? "Write your invitation" : "Tell jammers about the squad",
                    "Review and publish",
                  ][step - 1]
                }
              </h2>

              <div className="relative flex flex-col gap-8 pb-[calc(7rem+env(safe-area-inset-bottom,0px)+var(--app-kb-inset,0px))] md:pb-10">
                {step === 1 && (
                  <div className="flex flex-col gap-6 animate-in fade-in slide-in-from-right-2 duration-200 motion-reduce:animate-none">
                    {/* Jam Itch.io (optional link) */}
                    <div className="flex flex-col gap-3">
                      <Label className="text-sm font-bold text-foreground">
                        Link to an Itch.io jam (optional)
                      </Label>
                      <JamSearchSelector
                        value={jamId}
                        onValueChange={setJamId}
                        onJamMetaChange={handleJamMetaChange}
                        hint="Pick a jam from the Itch.io list, or paste a jam link. We fill in the name and dates for you."
                        activeOnly={true}
                      />
                    </div>

                    {/* Game Jam Name */}
                    <div className="flex flex-col gap-3">
                      <Label htmlFor="jamName" className="text-sm font-bold text-foreground">
                        Game jam name
                      </Label>
                      <Input
                        id="jamName"
                        data-step-autofocus=""
                        name="jamName" type="text" autoComplete="off" autoCapitalize="words" enterKeyHint="next"
                        required
                        placeholder="e.g. Ludum Dare 57, GMTK 2026…"
                        value={jamName}
                        onChange={(e) => {
                          setJamName(e.target.value)
                          clearFieldError("jamName")
                        }}
                        maxLength={JAM_NAME_LIMITS.max}
                        aria-invalid={jamNameError ? true : undefined}
                        aria-describedby={nameDescribedBy("jamName")}
                        className="h-12 rounded-xl border-border/60 bg-secondary/50 text-foreground"
                      />
                      <NameLengthHint id="jamName" value={jamName} limit={JAM_NAME_LIMITS} error={jamNameError} />
                    </div>

                    <DateRangeField
                      label="Jam date range"
                      value={jamDateRange}
                      onChange={(range) => {
                        setJamDateRange(range)
                        clearFieldError("jamDates")
                      }}
                      placeholder="Choose your jam start and end dates"
                      drawerTitle="When does your jam run?"
                      dateFormat="long"
                      numberOfMonthsDesktop={2}
                      helperText={`Jam dates are optional. Leave them empty to show ${FLEXIBLE_DATES_LABEL} on your listing. If you set a range, the listing stays public until the jam end.`}
                    />
                    <FieldError id="jamDates-error" message={fieldErrors.jamDates} />

                    {/* Team / Project Name */}
                    <div className="flex flex-col gap-3">
                      <Label htmlFor="teamName" className="text-sm font-bold text-foreground">
                        Squad name
                      </Label>
                      <Input
                        id="teamName"
                        name="teamName" type="text" autoComplete="off" autoCapitalize="words" enterKeyHint="next"
                        required
                        placeholder="e.g. The Pixel Knights…"
                        value={teamName}
                        onChange={(e) => {
                          setTeamName(e.target.value)
                          clearFieldError("teamName")
                        }}
                        maxLength={TEAM_NAME_LIMITS.max}
                        aria-invalid={teamNameError ? true : undefined}
                        aria-describedby={nameDescribedBy("teamName")}
                        className="h-12 rounded-xl border-border/60 bg-secondary/50 text-foreground"
                      />
                      <NameLengthHint id="teamName" value={teamName} limit={TEAM_NAME_LIMITS} error={teamNameError} />
                    </div>
                  </div>
                )}

                {step === 2 && (
                  <div className="flex flex-col gap-6 animate-in fade-in slide-in-from-right-2 duration-200 motion-reduce:animate-none">
                    {/* Roles Needed */}
                    <div className="flex flex-col gap-4">
                      <div className="flex items-center justify-between">
                        <Label className="text-sm font-bold text-foreground">Roles needed</Label>
                        <span className="text-xs font-medium text-muted-foreground">
                          {roles.length} role{roles.length !== 1 ? "s" : ""} added
                        </span>
                      </div>
                      {lockedInviteRoleOption && (
                        <p className="rounded-xl border border-primary/30 bg-primary/5 px-3 py-2 text-xs text-primary">
                          The role &ldquo;{lockedInviteRoleOption.label}&rdquo; is locked because this jammer is invited for that role.
                        </p>
                      )}

                      <div className="flex flex-col divide-y divide-border/60 border-y border-border/60 dark:divide-white/[0.07] dark:border-white/[0.07]">
                        {roles.map((entry) => (
                          <div
                            key={entry.id}
                            className="group flex flex-col gap-3 py-4 sm:flex-row sm:items-center"
                          >
                            {(() => {
                              const isLockedInviteRole =
                                Boolean(lockedInviteRoleOption) &&
                                entry.role === lockedInviteRoleOption?.value
                              return (
                                <>
                            <div className="flex flex-1 flex-col gap-3 sm:flex-row">
                              <Select value={entry.role} onValueChange={(v) => updateRole(entry.id, "role", v)}>
                                <SelectTrigger aria-label="Role"
                            aria-invalid={rolesError && !entry.role ? true : undefined}
                            className="h-11 w-full min-w-0 flex-1 rounded-xl border-border/70 bg-background/70 text-foreground"
                                  disabled={isLockedInviteRole}
                                >
                                  <SelectValue placeholder="Select role" />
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

                              <Select value={entry.level} onValueChange={(v) => updateRole(entry.id, "level", v)}>
                                <SelectTrigger aria-label="Role experience" aria-invalid={rolesError && entry.role && !entry.level ? true : undefined} className="h-11 w-full min-w-0 flex-1 rounded-xl border-border/70 bg-background/70 text-foreground">
                                  <SelectValue placeholder="Experience" />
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
                            </div>

                            {roles.length > 1 && !isLockedInviteRole && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() => removeRole(entry.id)}
                                aria-label="Remove this role"
                                className="size-11 shrink-0 self-end rounded-xl text-muted-foreground hover:bg-destructive/10 hover:text-destructive sm:self-auto"
                              >
                                <X className="size-4" aria-hidden="true" />
                              </Button>
                            )}
                                </>
                              )
                            })()}
                          </div>
                        ))}
                      </div>

                      {rolesError && (
                  <div role="alert" data-wizard-error className="status-error flex items-center gap-2 text-sm text-destructive">
                          <CircleAlert className="size-4 shrink-0" />
                          <span>{rolesError}</span>
                        </div>
                      )}

                      <Button
                        type="button"
                        variant="outline"
                        onClick={addRole}
                        className="min-h-11 gap-2 self-start rounded-xl border-dashed border-border/60 text-muted-foreground hover:border-primary/40 hover:text-primary"
                      >
                        <Plus className="size-4" />
                        Add another role
                      </Button>
                    </div>

                    {/* Engine & Language row */}
                    <div className="grid grid-cols-2 gap-4 sm:gap-6">
                      <div className="flex flex-col gap-3">
                        <Label className="text-sm font-bold text-foreground">Engine</Label>
                        <Select value={engine} onValueChange={(value) => { setEngine(value); clearFieldError("engine") }} required>
                          <SelectTrigger aria-label="Engine"
                            aria-invalid={fieldErrors.engine ? true : undefined}
                            aria-describedby={fieldErrors.engine ? "engine-error" : undefined}
                                                        className="h-12 w-full rounded-xl border-border/60 bg-secondary/50"
                          >
                            <SelectValue placeholder="Pick an engine" />
                          </SelectTrigger>
                          <SelectContent className="rounded-xl">
                            {ENGINE_OPTIONS.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FieldError id="engine-error" message={fieldErrors.engine} />
                      </div>

                      <div className="flex flex-col gap-3">
                        <Label className="text-sm font-bold text-foreground">Spoken language</Label>
                        <Select value={language} onValueChange={(value) => { setLanguage(value); clearFieldError("language") }} required>
                          <SelectTrigger aria-label="Spoken language"
                            aria-invalid={fieldErrors.language ? true : undefined}
                            aria-describedby={fieldErrors.language ? "language-error" : undefined}
                            className="h-12 w-full rounded-xl border-border/60 bg-secondary/50">
                            <SelectValue placeholder="Pick a language" />
                          </SelectTrigger>
                          <SelectContent className="rounded-xl">
                            {LANGUAGE_OPTIONS.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FieldError id="language-error" message={fieldErrors.language} />
                      </div>
                    </div>

                    <ListingStylePicker
                      cardStyle={cardStyle}
                      accentColor={accentColor}
                      listingTags={listingTags}
                      onCardStyleChange={setCardStyle}
                      onAccentColorChange={setAccentColor}
                      onListingTagsChange={setListingTags}
                      previewTitle={teamName}
                      previewJam={jamName}
                      previewEngine={engine}
                      previewCoverMode={coverMode}
                      previewGameGenre={gameGenre}
                      previewArtKey={teamName.trim() || jamName.trim()}
                      coverPicker={
                        <CoverArtworkPicker
                          artKey={teamName.trim() || jamName.trim()}
                          engine={engine}
                          coverMode={coverMode}
                          gameGenre={gameGenre}
                          onCoverModeChange={(mode) => {
                            setCoverMode(mode)
                            if (mode === "genre" && !gameGenre) setGameGenre("platformer")
                          }}
                          onGameGenreChange={setGameGenre}
                          className="border-t-0 pt-0"
                        />
                      }
                    />
                  </div>
                )}

                {step === 3 && (
                  <div className="flex flex-col gap-6 animate-in fade-in slide-in-from-right-2 duration-200 motion-reduce:animate-none">
                    {!isEmbeddedInvite && (
                      <>
                        {/* Pitch: isolated field, the future formatting toolbar plugs in here (FORM-1) */}
                        <PitchField
                          id="description"
                          name="description"
                          label="Project description / vibe"
                          placeholder="Tell people about your project idea…"
                          rows={5}
                          data-step-autofocus=""
                          value={description}
                          onChange={(e) => {
                            setDescription(e.target.value)
                            clearFieldError("description")
                          }}
                          error={fieldErrors.description}
                        />

                        {/* Discord Invitation Link */}
                        <div className="flex flex-col gap-3">
                          <Label htmlFor="discordLink" className="text-sm font-bold text-foreground">
                            Discord invitation link (optional)
                          </Label>
                          <Input
                            id="discordLink"
                            name="discordLink"
                          inputMode="url"
                          autoCapitalize="none"
                          autoCorrect="off"
                          spellCheck={false}
                            type="url"
                            placeholder="e.g. https://discord.gg/your-server…"
                            value={discordLink}
                            onChange={(e) => {
                              setDiscordLink(e.target.value)
                              if (discordLinkError) setDiscordLinkError("")
                            }}
                            autoComplete="off"
                          aria-invalid={discordLinkError ? true : undefined}
                          aria-describedby={discordLinkError ? "discordLink-error" : undefined}
                          className={cn("h-12 rounded-xl border-border/60 bg-secondary/50 text-foreground", discordLinkError ? " border-destructive" : "")}
                          />
                          {discordLinkError && (
                          <div id="discordLink-error" role="alert" className="status-error flex items-center gap-2 text-sm text-destructive">
                              <CircleAlert className="size-4 shrink-0" />
                              <span>{discordLinkError}</span>
                            </div>
                          )}
                        </div>
                      </>
                    )}

                    {inviteContext && (
                      <div className="flex flex-col gap-3 border-l-2 border-primary/50 py-1 pl-4">
                        <Label htmlFor="inviteMessage" className="text-sm font-bold text-foreground">
                          Invitation message for {inviteContext.inviteeUsername}
                        </Label>
                        <Textarea
                          id="inviteMessage"
                          data-step-autofocus=""
                          name="inviteMessage" autoComplete="off" autoCapitalize="sentences"
                          required
                          placeholder="Write a short message to invite this jammer…"
                          rows={4}
                          value={inviteMessage}
                          onChange={(e) => {
                            setInviteMessage(e.target.value)
                            clearFieldError("inviteMessage")
                          }}
                          aria-invalid={fieldErrors.inviteMessage ? true : undefined}
                          aria-describedby={fieldErrors.inviteMessage ? "inviteMessage-error" : undefined}
                          className="rounded-xl border-border/60 bg-background text-foreground"
                        />
                        <FieldError id="inviteMessage-error" message={fieldErrors.inviteMessage} />
                        <p className="text-xs text-muted-foreground">
                          This message will be sent automatically after your squad is created.
                        </p>
                      </div>
                    )}

                                        <details className="group border-y border-border/60 dark:border-white/[0.07]">
                        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-3 text-base font-bold text-foreground [&::-webkit-details-marker]:hidden">
                          <span>
                            More options{" "}
                            <span className="font-normal text-muted-foreground">(jam style, experience)</span>
                          </span>
                          <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
                        </summary>
                        <div className="flex flex-col gap-6 px-4 pt-2 pb-4">
                        {/* Jam Style — full width to avoid dropdown overlap */}
                        <div className="flex flex-col gap-3">
                          <Label className="text-sm font-bold text-foreground">Jam style</Label>
                          <Select value={teamVibe} onValueChange={setTeamVibe}>
                            <SelectTrigger aria-label="Jam style" className="h-12 w-full rounded-xl border-border/60 bg-secondary/50">
                              <SelectValue placeholder="What vibe is your squad?" />
                            </SelectTrigger>
                                                        <SelectContent className="rounded-xl">
                              <JamStyleSelectItems />
                            </SelectContent>
                          </Select>
                          <p className="text-xs text-muted-foreground">
                            Attracts jammers who match your squad&apos;s energy.
                          </p>
                        </div>

                        {/* Experience Required */}
                        <div className="flex flex-col gap-3">
                          <Label className="text-sm font-bold text-foreground">Preferred experience level</Label>
                          <Select value={experienceRequired || "any"} onValueChange={setExperienceRequired}>
                            <SelectTrigger aria-label="Preferred experience level" className="h-12 w-full rounded-xl border-border/60 bg-secondary/50">
                              <SelectValue placeholder="Minimum level (optional)" />
                            </SelectTrigger>
                            <SelectContent className="rounded-xl">
                              <SelectItem value="any">Any level</SelectItem>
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
                          <p className="text-xs text-muted-foreground">
                            Indicates the minimum experience you expect.
                          </p>
                        </div>
                      </div>
                                            </details>
                  </div>
                )}

                {step === 4 && (
                  <div className="flex flex-col gap-6 animate-in fade-in slide-in-from-right-2 duration-200 motion-reduce:animate-none">
                    <dl className="grid grid-cols-1 gap-x-6 gap-y-5 border-y border-border/60 py-5 text-base dark:border-white/[0.07] sm:grid-cols-2 [overflow-wrap:anywhere]">
                      <ReviewItem label="Squad name" value={teamName.trim()} />
                      <ReviewItem label="Jam" value={jamName.trim()} />
                      <ReviewItem label="Jam dates" value={formatJamDateRangeReview(jamDateRange, FLEXIBLE_DATES_LABEL).text} />
                      <ReviewItem
                        label="Engine and language"
                        value={engine || language ? `${engineOptionLabel(engine) || "Any"} · ${languageOptionLabel(language) || "Any"}` : ""}
                      />
                      <ReviewItem
                        label="Open seats"
                        value={getCleanRoles().map((r) => ROLE_OPTIONS.find((o) => o.value === r.role)?.label ?? r.role).join(", ")}
                        className="sm:col-span-2"
                      />
                      {!isEmbeddedInvite ? (
                        <>
                          <ReviewItem label="Pitch" value={description.trim()} className="sm:col-span-2" clamp />
                          <ReviewItem label="Discord" value={discordLink.trim()} empty="No invite link" className="sm:col-span-2" />
                        </>
                      ) : (
                        <ReviewItem label={`Invitation for ${inviteContext?.inviteeUsername ?? ""}`} value={inviteMessage.trim()} className="sm:col-span-2" clamp />
                      )}
                    </dl>
                    <div className="flex flex-wrap gap-2">
                      {([1, 2, 3] as const).map((target) => (
                        <button
                          key={target}
                          type="button"
                          onClick={() => setStep(target)}
                          className="inline-flex min-h-11 items-center rounded-xl border border-border bg-card px-4 text-base font-bold text-foreground transition-colors hover:bg-muted motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                        >
                          Edit {STEP_LABELS[target - 1].toLowerCase()}
                        </button>
                      ))}
                    </div>
                    <p className="text-base text-muted-foreground">
                      {jamDateRange?.to
                        ? "The listing stays public until the jam ends. You can edit everything later from Manage."
                        : "You can edit everything later from Manage."}
                    </p>
                  </div>
                )}

                {/* Bottom actions: fixed on mobile, above the keyboard (FORM-1) */}
                <WizardActions
                  hint={
                    <>
                      {step === 1 && "Step 1 of 4: the jam and your squad name."}
                      {step === 2 && "Step 2 of 4: open seats, engine and language."}
                      {step === 3 &&
                        (isEmbeddedInvite ? "Step 3 of 4: your invitation message." : "Step 3 of 4: pitch, Discord and options.")}
                      {step === 4 && "Step 4 of 4: check and publish."}
                    </>
                  }
                >
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={step === 1 || loading}
                        onClick={goToPreviousStep}
                        className="min-h-11 shrink-0 rounded-xl px-4 text-muted-foreground hover:text-foreground"
                      >
                        Back
                      </Button>
                      <Button
                        type="button"
                        disabled={loading || (step === totalSteps && publishTapGuard)}
                        onClick={handlePrimaryAction}
                        className="ml-auto h-auto min-h-11 min-w-0 flex-1 justify-center gap-2 whitespace-normal rounded-2xl bg-primary py-3 px-3 text-center text-sm font-extrabold leading-tight text-primary-foreground sm:flex-none sm:px-6"
                      >
                        {step === totalSteps ? (
                          loading ? (
                            <>
                              <LoaderCircle className="size-4 animate-spin" />
                              {isEmbeddedInvite ? "Creating squad & sending invite…" : "Publishing…"}
                            </>
                          ) : (
                            <>
                              <Rocket className="size-4 max-[359px]:hidden" />
                              {isEmbeddedInvite ? "Create squad & send invite" : "Publish announcement"}
                            </>
                          )
                        ) : (
                          <>
                            {step === totalSteps - 1 ? "Review" : "Continue"}
                            <ArrowRight className="size-4" />
                          </>
                        )}
                      </Button>
                </WizardActions>
              </div>
            </form>
        </div>
        {!isEmbeddedInvite ? (
          <SquadPreviewCard
            teamName={teamName}
            jamName={jamName}
            engine={engine}
            coverMode={coverMode}
            gameGenre={gameGenre}
            cardStyle={cardStyle}
            accentColor={accentColor}
            listingTags={listingTags}
            language={language}
            roles={getCleanRoles().map((r) => r.role)}
            description={description}
            jamStartDate={jamDateRange?.from?.toISOString() ?? null}
            jamEndDate={jamDateRange?.to?.toISOString() ?? null}
          />
        ) : null}
        </div>
      )}
    </>
  )
}

/** Review step row (INT-6). */
function ReviewItem({
  label,
  value,
  empty = "Not set",
  className,
  clamp,
}: {
  label: string
  value: string
  empty?: string
  className?: string
  clamp?: boolean
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", className)}>
      <dt className="text-base font-bold text-muted-foreground">{label}</dt>
      <dd className={cn("min-w-0 text-base text-foreground", clamp && "line-clamp-3 whitespace-pre-line")}>
        {value || <span className="italic text-muted-foreground">{empty}</span>}
      </dd>
    </div>
  )
}

/**
 * INT-6: live preview beside the wizard from 1024 px (mockup create-squad.html).
 * Below 1024 the Review step plays this role, so the page stays short.
 */
function SquadPreviewCard({
  teamName,
  jamName,
  engine,
  language,
  roles,
  description,
  jamStartDate,
  jamEndDate,
  coverMode,
  gameGenre,
  cardStyle,
  accentColor,
  listingTags,
}: {
  teamName: string
  jamName: string
  engine: string
  coverMode: SquadCoverMode
  gameGenre: string | null
  cardStyle: CardStyle
  accentColor: AccentColor
  listingTags: ListingTagSlug[]
  language: string
  roles: string[]
  description: string
  jamStartDate?: string | null
  jamEndDate?: string | null
}) {
  const pitch = description.trim().split("\n")[0] ?? ""
  const coverSrc = squadCoverSrc(teamName.trim() || jamName.trim() || "tide-pool-club", engine, coverMode, gameGenre)
  const totalSeats = Math.max(1, 1 + roles.length)
  const fillPct = Math.round((1 / totalSeats) * 100)
  const langCode = language ? shortLanguageCode(language) : ""
  const previewStatus = getJamListingStatus(jamStartDate ?? null, jamEndDate ?? null)
  const timing = formatSquadCardTiming(jamStartDate ?? null, jamEndDate ?? null, previewStatus)
  const flatTagsText = formatListingTagsText(listingTags)
  return (
    <aside aria-label="Listing preview" className="hidden min-w-0 flex-col gap-3 lg:sticky lg:top-24 lg:flex">
      <h2 className="text-base font-extrabold text-muted-foreground">Preview</h2>
      <div
        data-squad-accent={accentColor}
        className="overflow-hidden rounded-2xl border border-border/60 bg-card dark:border-white/[0.07]"
      >
        {cardStyle === "minimal" ? (
          <div className="h-1 w-full bg-[var(--squad-accent)]" aria-hidden="true" />
        ) : (
          <div className="relative aspect-[16/9] w-full overflow-hidden border-b-2 border-[var(--squad-accent)] bg-muted/30">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={coverSrc} alt="" aria-hidden="true" className="size-full object-cover" />
            <span className="pointer-events-none absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-full border border-border bg-background/90 px-2.5 py-0.5 text-base font-extrabold tabular-nums text-foreground">
              1/{totalSeats}
            </span>
          </div>
        )}
        <div className="flex min-w-0 flex-col gap-3 p-4">
          <div className="flex min-w-0 flex-col gap-1">
            {cardStyle === "minimal" ? (
              <p className="text-base font-extrabold tabular-nums text-[var(--squad-accent)]">1/{totalSeats}</p>
            ) : null}
            <p className="text-xl font-extrabold text-foreground [overflow-wrap:anywhere]">{teamName.trim() || "Your squad name"}</p>
            <p className="text-base text-muted-foreground [overflow-wrap:anywhere]">{jamName.trim() || "Pick a jam"}</p>
            {flatTagsText ? (
              <p className="text-base text-muted-foreground [overflow-wrap:anywhere]">{flatTagsText}</p>
            ) : null}
          </div>
          {pitch ? <p className="line-clamp-2 text-base text-muted-foreground [overflow-wrap:anywhere]">{pitch}</p> : null}
          {engine || language ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-base font-bold text-foreground">
              {engine ? (
                <span className="inline-flex items-center gap-1.5">
                  <TagMark kind="engine" value={engine} size="xs" />
                  <span>{engineOptionLabel(engine)}</span>
                </span>
              ) : null}
              {language ? (
                <span className="inline-flex items-center gap-1.5">
                  {langCode ? <span className="font-extrabold text-teal">{langCode}</span> : null}
                  <span>{languageOptionLabel(language)}</span>
                </span>
              ) : null}
            </div>
          ) : null}
          <div className="flex flex-col gap-1.5">
            <p className="text-base font-bold text-muted-foreground">Needs</p>
            {roles.length > 0 ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                {roles.map((role, i) => (
                  <span key={`${role}-${i}`} className="inline-flex items-center gap-1.5 text-base font-bold text-foreground">
                    <TagMark kind="role" value={role} size="xs" />
                    <span>{ROLE_OPTIONS.find((o) => o.value === role)?.label ?? role}</span>
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-base text-muted-foreground">No open seats yet.</p>
            )}
          </div>
          <div aria-hidden="true" className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-teal" style={{ width: `${fillPct}%` }} />
          </div>
          <p className={cn("flex items-center gap-1.5 text-base", timing.live ? "font-extrabold text-foreground" : "font-semibold text-muted-foreground")}>
            {timing.icon === "timer" ? <Timer className="size-4 shrink-0" aria-hidden /> : timing.icon === "check" ? <Check className="size-4 shrink-0" aria-hidden /> : <Clock className="size-4 shrink-0" aria-hidden />}
            <span>{timing.text}</span>
          </p>
        </div>
      </div>
      <p className="text-base text-muted-foreground">This is how your squad appears in Explore.</p>
    </aside>
  )
}

type StepField = "teamName" | "jamName" | "jamDates" | "engine" | "language" | "inviteMessage" | "description"

/** Inline validation message shown right under the field it describes. */
function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null
  return (
    <p id={id} role="alert" className="status-error flex items-center gap-2 text-sm text-destructive">
      <CircleAlert className="size-4 shrink-0" aria-hidden />
      <span>{message}</span>
    </p>
  )
}
