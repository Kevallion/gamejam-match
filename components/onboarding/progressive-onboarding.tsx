"use client"

import { useState, useTransition, type FormEvent } from "react"
import { useRouter } from "next/navigation"
import { ArrowLeft, ArrowRight, Check, LoaderCircle } from "lucide-react"
import { toast } from "sonner"
import {
  finalizeProgressiveOnboarding,
  saveOnboardingAvailabilityStep,
  saveOnboardingRoleStep,
  saveOnboardingSkillsStep,
  type OnboardingProgressData,
  type SaveOnboardingStepResult,
} from "@/app/actions/onboarding-actions"
import { showGamificationRewardBatch } from "@/components/gamification-reward-toasts"
import { NameLengthHint, nameDescribedBy, nameLengthError } from "@/components/name-length-hint"
import { StepsV4 } from "@/components/wizard/steps-v4"
import {
  ENGINE_OPTIONS,
  EXPERIENCE_OPTIONS,
  JAM_STYLE_OPTIONS,
  LANGUAGE_OPTIONS,
  PROGRAMMING_LANGUAGE_OPTIONS,
  ROLE_OPTIONS,
} from "@/lib/constants"
import { USERNAME_LIMITS } from "@/lib/name-limits"
import { cn } from "@/lib/utils"

const STEP_LABELS = ["Role", "Skills", "Availability", "Review"] as const
const AVAILABILITY_MAX = 240
const BIO_MAX = 500
const DISCORD_MAX = 100
const PROG_LANG_MAX = 10

const BTN =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-5 text-base font-extrabold transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal disabled:pointer-events-none disabled:opacity-60"
const BTN_PRIMARY = cn(BTN, "border-teal bg-teal text-teal-foreground hover:bg-teal/90")
const BTN_SECONDARY = cn(BTN, "border-control-border bg-card text-foreground hover:border-teal")
const OPTION =
  "inline-flex min-h-11 items-center justify-center rounded-xl border px-3 text-base font-bold transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
const FIELD =
  "min-h-11 w-full rounded-xl border border-control-border bg-card px-3 text-base text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
const LABEL = "text-base font-extrabold text-foreground"

type StepNumber = 1 | 2 | 3 | 4

/** Saved step 0..3 resumes at the next step; 4 (completed) is redirected away by the page. */
function resumeStep(saved: number): StepNumber {
  const next = Math.floor(saved) + 1
  if (next <= 1) return 1
  if (next >= 4) return 4
  return next as StepNumber
}

function optionClass(selected: boolean) {
  return cn(
    OPTION,
    selected
      ? "border-teal bg-teal/15 text-foreground"
      : "border-control-border bg-card text-muted-foreground hover:border-teal hover:text-foreground",
  )
}

function CharCount({ id, value, max }: { id: string; value: string; max: number }) {
  const length = [...value.trim()].length
  return (
    <span id={id} className={cn("text-base tabular-nums", length > max ? "text-destructive-text" : "text-muted-foreground")}>
      {length}/{max}
    </span>
  )
}

function FieldError({ id, message }: { id: string; message?: string | null }) {
  return (
    <p id={id} role={message ? "alert" : undefined} className="min-h-6 text-base text-destructive-text">
      {message ?? ""}
    </p>
  )
}

export function ProgressiveOnboarding({ initial }: { initial: OnboardingProgressData }) {
  const router = useRouter()
  const [step, setStep] = useState<StepNumber>(() => resumeStep(initial.onboardingStep))
  const [pending, startTransition] = useTransition()
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)

  const initialPrimary = initial.roles.find((r) => r.isPrimary) ?? initial.roles[0]
  const initialSecondary = initial.roles.find((r) => r.role !== initialPrimary?.role)

  // Step 1: role
  const [username, setUsername] = useState(initial.username ?? "")
  const [primaryRole, setPrimaryRole] = useState(initialPrimary?.role ?? initial.defaultRole ?? "")
  const [primaryLevel, setPrimaryLevel] = useState(initialPrimary?.experienceLevel ?? initial.experienceLevel ?? "")
  const [secondaryRole, setSecondaryRole] = useState(initialSecondary?.role ?? "")

  // Step 2: skills
  const [engine, setEngine] = useState(initial.defaultEngine ?? "")
  const [progLangs, setProgLangs] = useState<string[]>(initial.programmingLanguages)
  const [jamStyle, setJamStyle] = useState(initial.jamStyle ?? "")

  // Step 3: availability
  const [language, setLanguage] = useState(initial.defaultLanguage ?? "")
  const [availability, setAvailability] = useState(initial.availability ?? "")
  const [bio, setBio] = useState(initial.bio ?? "")
  const [discord, setDiscord] = useState(initial.discordUsername ?? "")
  const [portfolio, setPortfolio] = useState(initial.portfolioUrl ?? "")

  // Step 4: review
  const [publishNow, setPublishNow] = useState(true)

  const usernameError = errors.username ?? nameLengthError(username, USERNAME_LIMITS, false)

  function goTo(next: StepNumber) {
    setErrors({})
    setFormError(null)
    setStep(next)
  }

  function handleFailure(result: Extract<SaveOnboardingStepResult, { success: false }>) {
    setErrors(result.fieldErrors ?? {})
    setFormError(result.error)
    if (result.code === "UNAUTHORIZED") router.push("/signup")
  }

  function toggleProgLang(value: string) {
    setProgLangs((prev) =>
      prev.includes(value) ? prev.filter((v) => v !== value) : prev.length >= PROG_LANG_MAX ? prev : [...prev, value],
    )
  }

  function submitRole() {
    const local: Record<string, string> = {}
    if (!primaryRole) local.roles = "Pick your main role."
    else if (!primaryLevel) local.roles = "Pick your experience level."
    const nameErr = nameLengthError(username, USERNAME_LIMITS, true)
    if (nameErr) local.username = nameErr
    if (Object.keys(local).length > 0) {
      setErrors(local)
      return
    }
    const roles = [{ role: primaryRole, experienceLevel: primaryLevel, isPrimary: true }]
    if (secondaryRole && secondaryRole !== primaryRole) {
      roles.push({ role: secondaryRole, experienceLevel: primaryLevel, isPrimary: false })
    }
    startTransition(async () => {
      const result = await saveOnboardingRoleStep({ username: username.trim(), roles })
      if (!result.success) return handleFailure(result)
      goTo(2)
    })
  }

  function submitSkills() {
    startTransition(async () => {
      const result = await saveOnboardingSkillsStep({
        defaultEngine: engine || null,
        programmingLanguages: progLangs,
        experienceLevel: primaryLevel || null,
        jamStyle: jamStyle || null,
      })
      if (!result.success) return handleFailure(result)
      goTo(3)
    })
  }

  function submitAvailability() {
    startTransition(async () => {
      const result = await saveOnboardingAvailabilityStep({
        defaultLanguage: language || null,
        availability: availability.trim() || null,
        bio: bio.trim() || null,
        discordUsername: discord.trim() || null,
        portfolioUrl: portfolio.trim() || null,
      })
      if (!result.success) return handleFailure(result)
      goTo(4)
    })
  }

  function submitComplete() {
    startTransition(async () => {
      const result = await finalizeProgressiveOnboarding({
        username: username.trim(),
        publishImmediately: publishNow,
        availability: availability.trim() || null,
      })
      if (!result.success) {
        handleFailure(result)
        if (result.code === "INCOMPLETE_PROFILE") setStep(1)
        return
      }
      // ONB-3: XP is granted server-side only on the first completion; a replay returns alreadyCompleted.
      if (!result.alreadyCompleted && result.gamification?.length) {
        void showGamificationRewardBatch(result.gamification)
      }
      if (result.warning) toast.warning(result.warning)
      toast.success("You're all set!")
      router.refresh()
      router.push("/")
    })
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    if (step === 1) submitRole()
    else if (step === 2) submitSkills()
    else if (step === 3) submitAvailability()
    else submitComplete()
  }

  const labelOf = (opts: ReadonlyArray<{ value: string; label: string }>, v: string) =>
    opts.find((o) => o.value === v)?.label ?? v

  const review: Array<[string, string]> = [
    ["Username", username.trim()],
    [
      "Role",
      [primaryRole && labelOf(ROLE_OPTIONS, primaryRole), secondaryRole && labelOf(ROLE_OPTIONS, secondaryRole)]
        .filter(Boolean)
        .join(" · "),
    ],
    ["Experience", primaryLevel ? labelOf(EXPERIENCE_OPTIONS, primaryLevel) : ""],
    ["Engine", engine ? labelOf(ENGINE_OPTIONS, engine) : "No preference"],
    ["Language", language ? labelOf(LANGUAGE_OPTIONS, language) : "No preference"],
    ["Availability", availability.trim() || "Not set"],
  ]

  return (
    <form onSubmit={onSubmit} noValidate className="flex min-w-0 flex-col gap-6">
      <StepsV4 labels={STEP_LABELS} current={step} label="Profile setup steps" />

      <div className="min-w-0 border-t border-border/60 pt-6 dark:border-white/[0.07]">
        {step === 1 ? (
          <fieldset className="flex min-w-0 flex-col gap-5">
            <legend className="mb-1 text-xl font-extrabold text-foreground">What do you bring to a squad?</legend>
            <div className="flex flex-col gap-2">
              <label htmlFor="onb-username" className={LABEL}>
                Username
              </label>
              <input
                id="onb-username"
                className={FIELD}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                aria-invalid={Boolean(usernameError)}
                aria-describedby={nameDescribedBy("onb-username")}
              />
              <NameLengthHint id="onb-username" value={username} limit={USERNAME_LIMITS} error={usernameError} />
            </div>
            <div className="flex flex-col gap-2">
              <span className={LABEL} id="onb-role-label">
                Main role
              </span>
              <div role="radiogroup" aria-labelledby="onb-role-label" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {ROLE_OPTIONS.map((o) => (
                  <button
                    key={o.value}
                    type="button"
                    role="radio"
                    aria-checked={primaryRole === o.value}
                    onClick={() => {
                      setPrimaryRole(o.value)
                      if (secondaryRole === o.value) setSecondaryRole("")
                    }}
                    className={optionClass(primaryRole === o.value)}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <label htmlFor="onb-level" className={LABEL}>
                  Experience
                </label>
                <select id="onb-level" className={FIELD} value={primaryLevel} onChange={(e) => setPrimaryLevel(e.target.value)}>
                  <option value="">Choose a level</option>
                  {EXPERIENCE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="onb-secondary" className={LABEL}>
                  Second role (optional)
                </label>
                <select id="onb-secondary" className={FIELD} value={secondaryRole} onChange={(e) => setSecondaryRole(e.target.value)}>
                  <option value="">None</option>
                  {ROLE_OPTIONS.filter((o) => o.value !== primaryRole).map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <FieldError id="onb-roles-error" message={errors.roles ?? errors["roles.0.role"]} />
          </fieldset>
        ) : null}

        {step === 2 ? (
          <fieldset className="flex min-w-0 flex-col gap-5">
            <legend className="mb-1 text-xl font-extrabold text-foreground">Your tools and style</legend>
            <div className="flex flex-col gap-2">
              <span className={LABEL} id="onb-engine-label">
                Preferred engine
              </span>
              <div role="radiogroup" aria-labelledby="onb-engine-label" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {ENGINE_OPTIONS.map((o) => (
                  <button
                    key={o.value}
                    type="button"
                    role="radio"
                    aria-checked={engine === o.value}
                    onClick={() => setEngine(engine === o.value ? "" : o.value)}
                    className={optionClass(engine === o.value)}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-3">
                <span className={LABEL} id="onb-prog-label">
                  Programming languages (optional)
                </span>
                <span className="text-base tabular-nums text-muted-foreground">
                  {progLangs.length}/{PROG_LANG_MAX}
                </span>
              </div>
              <div role="group" aria-labelledby="onb-prog-label" className="flex flex-wrap gap-2">
                {PROGRAMMING_LANGUAGE_OPTIONS.map((o) => (
                  <button
                    key={o.value}
                    type="button"
                    aria-pressed={progLangs.includes(o.value)}
                    onClick={() => toggleProgLang(o.value)}
                    className={optionClass(progLangs.includes(o.value))}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor="onb-style" className={LABEL}>
                Jam style
              </label>
              <select id="onb-style" className={FIELD} value={jamStyle} onChange={(e) => setJamStyle(e.target.value)}>
                <option value="">No preference</option>
                {JAM_STYLE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <FieldError id="onb-skills-error" message={errors.defaultEngine ?? errors.programmingLanguages ?? errors.jamStyle} />
          </fieldset>
        ) : null}

        {step === 3 ? (
          <fieldset className="flex min-w-0 flex-col gap-4">
            <legend className="mb-1 text-xl font-extrabold text-foreground">When and how to reach you</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <label htmlFor="onb-lang" className={LABEL}>
                  Team language
                </label>
                <select id="onb-lang" className={FIELD} value={language} onChange={(e) => setLanguage(e.target.value)}>
                  <option value="">No preference</option>
                  {LANGUAGE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-2">
                <div className="flex items-baseline justify-between gap-3">
                  <label htmlFor="onb-discord" className={LABEL}>
                    Discord (optional)
                  </label>
                  <CharCount id="onb-discord-count" value={discord} max={DISCORD_MAX} />
                </div>
                <input
                  id="onb-discord"
                  className={FIELD}
                  value={discord}
                  onChange={(e) => setDiscord(e.target.value)}
                  aria-describedby="onb-discord-count"
                />
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-3">
                <label htmlFor="onb-avail" className={LABEL}>
                  Availability
                </label>
                <CharCount id="onb-avail-count" value={availability} max={AVAILABILITY_MAX} />
              </div>
              <input
                id="onb-avail"
                className={FIELD}
                value={availability}
                onChange={(e) => setAvailability(e.target.value)}
                placeholder="Evenings and weekends, CET"
                aria-describedby="onb-avail-count"
              />
            </div>
            <div className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-3">
                <label htmlFor="onb-bio" className={LABEL}>
                  Short bio (optional)
                </label>
                <CharCount id="onb-bio-count" value={bio} max={BIO_MAX} />
              </div>
              <textarea
                id="onb-bio"
                rows={3}
                className={cn(FIELD, "resize-none py-2")}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                aria-describedby="onb-bio-count"
              />
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor="onb-portfolio" className={LABEL}>
                Portfolio link (optional)
              </label>
              <input
                id="onb-portfolio"
                type="url"
                inputMode="url"
                className={FIELD}
                value={portfolio}
                onChange={(e) => setPortfolio(e.target.value)}
                placeholder="https://you.itch.io"
                aria-invalid={Boolean(errors.portfolioUrl)}
                aria-describedby="onb-portfolio-error"
              />
              <FieldError
                id="onb-portfolio-error"
                message={errors.portfolioUrl ?? errors.availability ?? errors.bio ?? errors.discordUsername}
              />
            </div>
          </fieldset>
        ) : null}

        {step === 4 ? (
          <div className="flex min-w-0 flex-col gap-5">
            <h2 className="text-xl font-extrabold text-foreground">Ready to jam</h2>
            <dl className="grid gap-3 text-base">
              {review.map(([term, value]) => (
                <div
                  key={term}
                  className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border/60 pb-3 last:border-b-0 dark:border-white/[0.07]"
                >
                  <dt className="font-bold text-muted-foreground">{term}</dt>
                  <dd className="min-w-0 font-extrabold text-foreground [overflow-wrap:anywhere]">{value || "Not set"}</dd>
                </div>
              ))}
            </dl>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-base font-bold text-foreground">
              <input
                type="checkbox"
                className="size-5 accent-teal"
                checked={publishNow}
                onChange={(e) => setPublishNow(e.target.checked)}
              />
              Show me as available to squads now
            </label>
          </div>
        ) : null}

        {formError ? <p role="alert" className="mt-4 text-base font-bold text-destructive-text">{formError}</p> : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-5 dark:border-white/[0.07]">
        {step > 1 ? (
          <button type="button" className={BTN_SECONDARY} disabled={pending} onClick={() => goTo((step - 1) as StepNumber)}>
            <ArrowLeft className="size-4" aria-hidden />
            Back
          </button>
        ) : (
          <span />
        )}
        <button type="submit" className={BTN_PRIMARY} disabled={pending} aria-busy={pending}>
          {pending ? <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : null}
          {step === 4 ? "Finish setup" : "Save and continue"}
          {pending ? null : step === 4 ? <Check className="size-4" aria-hidden /> : <ArrowRight className="size-4" aria-hidden />}
        </button>
      </div>
      <p className="text-base text-muted-foreground">Each step is saved, so you can come back and pick up where you left off.</p>
    </form>
  )
}
