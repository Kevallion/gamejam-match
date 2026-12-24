"use client"

import { useMemo, useState } from "react"
import { ArrowDown, ArrowUp, Check, Eye, EyeOff, RotateCcw } from "lucide-react"
import { toast } from "sonner"
import { updateProfileCustomization } from "@/app/actions/profile-style-actions"
import { ProfileBanner } from "@/components/profile/profile-banner"
import { UserAvatar } from "@/components/user-avatar"
import {
  BANNER_PRESETS,
  BANNER_PRESET_META,
  DEFAULT_BANNER_PRESET,
  DEFAULT_PROFILE_ACCENT,
  DEFAULT_PROFILE_SECTION_ORDER,
  PROFILE_ACCENTS,
  PROFILE_ACCENT_TOKENS,
  PROFILE_SECTIONS,
  PROFILE_SECTION_META,
  profileAccentStyle,
  resolveBannerPreset,
  resolveProfileAccent,
  resolveProfileSectionOrder,
  type BannerPreset,
  type ProfileAccent,
  type ProfileSection,
} from "@/lib/profile-style-ui"
import { cn } from "@/lib/utils"

export type ProfileStylePickerProps = {
  initialBannerPreset?: string | null
  initialProfileAccent?: string | null
  initialSectionOrder?: readonly string[] | null
  displayName: string
  avatarUrl?: string | null
  currentTitle?: string | null
  level?: number
  onSaved?: (next: {
    banner_preset: BannerPreset
    profile_accent: ProfileAccent
    profile_section_order: ProfileSection[]
  }) => void
  /** Optional custom save handler for local visual verification fixtures. */
  onSaveOverride?: (input: {
    bannerPreset: BannerPreset
    profileAccent: ProfileAccent
    profileSectionOrder: ProfileSection[]
  }) => Promise<{ success: true } | { success: false; error: string }>
}

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"

export function ProfileStylePicker({
  initialBannerPreset,
  initialProfileAccent,
  initialSectionOrder,
  displayName,
  avatarUrl,
  currentTitle = "Rookie Jammer",
  level = 1,
  onSaved,
  onSaveOverride,
}: ProfileStylePickerProps) {
  const [bannerPreset, setBannerPreset] = useState<BannerPreset>(() =>
    resolveBannerPreset(initialBannerPreset),
  )
  const [profileAccent, setProfileAccent] = useState<ProfileAccent>(() =>
    resolveProfileAccent(initialProfileAccent),
  )
  const [sectionOrder, setSectionOrder] = useState<ProfileSection[]>(() =>
    resolveProfileSectionOrder(initialSectionOrder),
  )
  const [saving, setSaving] = useState(false)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const orderedRows = useMemo(() => {
    const hidden = PROFILE_SECTIONS.filter((s) => !sectionOrder.includes(s))
    return [...sectionOrder, ...hidden]
  }, [sectionOrder])

  const moveSection = (section: ProfileSection, direction: -1 | 1) => {
    setSectionOrder((prev) => {
      const idx = prev.indexOf(section)
      if (idx === -1) return prev
      const target = idx + direction
      if (target < 0 || target >= prev.length) return prev
      const next = [...prev]
      const [moved] = next.splice(idx, 1)
      next.splice(target, 0, moved)
      return next
    })
    setStatusMessage(null)
    setErrorMessage(null)
  }

  const toggleSectionVisibility = (section: ProfileSection) => {
    setSectionOrder((prev) =>
      prev.includes(section) ? prev.filter((item) => item !== section) : [...prev, section],
    )
    setStatusMessage(null)
    setErrorMessage(null)
  }

  const handleReset = () => {
    setBannerPreset(DEFAULT_BANNER_PRESET)
    setProfileAccent(DEFAULT_PROFILE_ACCENT)
    setSectionOrder([...DEFAULT_PROFILE_SECTION_ORDER])
    setStatusMessage(null)
    setErrorMessage(null)
  }

  const handleSave = async () => {
    setSaving(true)
    setStatusMessage(null)
    setErrorMessage(null)
    try {
      const payload = {
        bannerPreset,
        profileAccent,
        profileSectionOrder: sectionOrder,
      }
      const res = onSaveOverride
        ? await onSaveOverride(payload)
        : await updateProfileCustomization(payload)

      if (!res.success) {
        setErrorMessage(res.error)
        toast.error(res.error)
        return
      }
      setStatusMessage("Profile appearance saved.")
      toast.success("Profile appearance saved")
      onSaved?.({
        banner_preset: bannerPreset,
        profile_accent: profileAccent,
        profile_section_order: sectionOrder,
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-6 border-t border-border/60 pt-6 dark:border-white/[0.07]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h3 className="text-lg font-extrabold text-foreground">Profile appearance</h3>
          <p className="text-base text-muted-foreground">
            Pick a subtle banner, a DS-1 accent color, and the order of sections on your jammer profile.
          </p>
        </div>
        <button
          type="button"
          onClick={handleReset}
          className={cn(
            "inline-flex min-h-11 items-center gap-2 rounded-xl border border-border/70 bg-background px-3.5 text-base font-bold text-foreground transition-colors hover:border-teal dark:border-white/[0.1]",
            FOCUS,
          )}
        >
          <RotateCcw className="size-4 shrink-0" aria-hidden />
          <span>Reset to defaults</span>
        </button>
      </div>

      {/* 1. Banner preset selector */}
      <fieldset className="min-w-0 space-y-3">
        <legend className="text-base font-extrabold text-foreground">Banner preset</legend>
        <div className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {BANNER_PRESETS.map((preset) => {
            const meta = BANNER_PRESET_META[preset]
            const selected = bannerPreset === preset
            return (
              <button
                key={preset}
                type="button"
                aria-pressed={selected}
                onClick={() => {
                  setBannerPreset(preset)
                  setStatusMessage(null)
                }}
                className={cn(
                  "flex min-h-11 flex-col items-start gap-2 rounded-xl border p-2.5 text-left text-base font-bold transition-colors",
                  selected
                    ? "border-teal bg-teal/10 text-foreground"
                    : "border-border/70 bg-background text-muted-foreground hover:border-teal/60 hover:text-foreground dark:border-white/[0.1]",
                  FOCUS,
                )}
              >
                {preset === "none" ? (
                  <div className="flex h-8 w-full items-center justify-center rounded-lg border border-dashed border-border/70 text-sm font-semibold text-muted-foreground dark:border-white/[0.12]">
                    Plain
                  </div>
                ) : (
                  <ProfileBanner preset={preset} compact className="h-8 rounded-lg" />
                )}
                <span className="inline-flex w-full items-center justify-between gap-1 text-base">
                  <span className="truncate">{meta.label}</span>
                  {selected ? <Check className="size-4 shrink-0 text-teal" aria-hidden /> : null}
                </span>
              </button>
            )
          })}
        </div>
      </fieldset>

      {/* 2. Accent color selector (6 curated DS-1 swatches) */}
      <fieldset className="min-w-0 space-y-3">
        <legend className="text-base font-extrabold text-foreground">Accent color</legend>
        <div className="flex flex-wrap gap-2">
          {PROFILE_ACCENTS.map((accent) => {
            const token = PROFILE_ACCENT_TOKENS[accent]
            const selected = profileAccent === accent
            return (
              <button
                key={accent}
                type="button"
                aria-pressed={selected}
                style={profileAccentStyle(accent)}
                onClick={() => {
                  setProfileAccent(accent)
                  setStatusMessage(null)
                }}
                className={cn(
                  "profile-accent-scope inline-flex min-h-11 items-center gap-2.5 rounded-xl border px-3.5 text-base font-bold transition-colors",
                  selected
                    ? "border-foreground bg-muted/60 text-foreground"
                    : "border-border/70 bg-background text-muted-foreground hover:border-foreground/50 hover:text-foreground dark:border-white/[0.1]",
                  FOCUS,
                )}
              >
                <span
                  aria-hidden="true"
                  className="size-3.5 shrink-0 rounded-full"
                  style={{ backgroundColor: "var(--profile-accent)" }}
                />
                <span>{token.label}</span>
              </button>
            )
          })}
        </div>
      </fieldset>

      {/* 3. Section order + show/hide */}
      <fieldset className="min-w-0 space-y-3">
        <legend className="text-base font-extrabold text-foreground">Section order</legend>
        <p className="text-base text-muted-foreground">
          Reorder or hide sections shown on your profile page.
        </p>
        <ul className="divide-y divide-border/60 border-y border-border/60 dark:divide-white/[0.07] dark:border-white/[0.07]">
          {orderedRows.map((section) => {
            const meta = PROFILE_SECTION_META[section]
            const visibleIdx = sectionOrder.indexOf(section)
            const isVisible = visibleIdx !== -1
            const canMoveUp = isVisible && visibleIdx > 0
            const canMoveDown = isVisible && visibleIdx < sectionOrder.length - 1
            return (
              <li
                key={section}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0 flex-1">
                  <p className={cn("text-base font-extrabold", isVisible ? "text-foreground" : "text-muted-foreground line-through")}>
                    {meta.label}
                  </p>
                  <p className="text-base text-muted-foreground">{meta.description}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    aria-label={`Move ${meta.label} up`}
                    disabled={!canMoveUp}
                    onClick={() => moveSection(section, -1)}
                    className={cn(
                      "inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-border/70 bg-background text-foreground transition-colors hover:border-teal disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/[0.1]",
                      FOCUS,
                    )}
                  >
                    <ArrowUp className="size-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${meta.label} down`}
                    disabled={!canMoveDown}
                    onClick={() => moveSection(section, 1)}
                    className={cn(
                      "inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-border/70 bg-background text-foreground transition-colors hover:border-teal disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/[0.1]",
                      FOCUS,
                    )}
                  >
                    <ArrowDown className="size-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    aria-pressed={isVisible}
                    aria-label={`${isVisible ? "Hide" : "Show"} ${meta.label} section`}
                    onClick={() => toggleSectionVisibility(section)}
                    className={cn(
                      "inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-base font-bold transition-colors",
                      isVisible
                        ? "border-border/70 bg-background text-foreground hover:border-teal dark:border-white/[0.1]"
                        : "border-border/60 bg-muted/40 text-muted-foreground hover:text-foreground dark:border-white/[0.08]",
                      FOCUS,
                    )}
                  >
                    {isVisible ? (
                      <>
                        <Eye className="size-4 shrink-0" aria-hidden />
                        <span>Shown</span>
                      </>
                    ) : (
                      <>
                        <EyeOff className="size-4 shrink-0" aria-hidden />
                        <span>Hidden</span>
                      </>
                    )}
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      </fieldset>

      {/* 4. Compact Live preview */}
      <div className="min-w-0 space-y-2">
        <p className="text-base font-extrabold text-foreground">Live preview</p>
        <div
          style={profileAccentStyle(profileAccent)}
          className="profile-accent-scope min-w-0 space-y-4 rounded-xl bg-muted/30 p-4"
        >
          <ProfileBanner preset={bannerPreset} compact />
          <div className="flex min-w-0 items-center gap-3">
            <UserAvatar
              src={avatarUrl ?? null}
              fallbackName={displayName}
              size="md"
              className="size-12 shrink-0 ring-2"
            />
            <div className="min-w-0">
              <p className="truncate text-lg font-extrabold text-foreground">{displayName}</p>
              <p className="truncate text-base font-bold tabular-nums" style={{ color: "var(--profile-accent)" }}>
                {currentTitle || "Rookie Jammer"} · Level {level}
              </p>
            </div>
          </div>
          {sectionOrder.length > 0 ? (
            <ol className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-border/60 pt-3 text-base text-muted-foreground dark:border-white/[0.07]">
              {sectionOrder.map((sec, idx) => (
                <li key={sec} className="inline-flex items-center gap-1.5 font-bold tabular-nums">
                  <span style={{ color: "var(--profile-accent)" }}>{idx + 1}.</span>
                  <span className="text-foreground">{PROFILE_SECTION_META[sec].label}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="border-t border-border/60 pt-3 text-base text-muted-foreground dark:border-white/[0.07]">
              All profile sections are currently hidden.
            </p>
          )}
        </div>
      </div>

      {/* Save bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 text-base">
          {errorMessage ? (
            <p role="alert" className="font-bold text-destructive">{errorMessage}</p>
          ) : statusMessage ? (
            <p role="status" className="font-bold text-teal">{statusMessage}</p>
          ) : null}
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className={cn(
            "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-teal bg-teal px-5 text-base font-extrabold text-teal-foreground transition-colors hover:bg-teal/90 disabled:opacity-50",
            FOCUS,
          )}
        >
          {saving ? "Saving..." : "Save appearance"}
        </button>
      </div>
    </div>
  )
}
