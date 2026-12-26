"use client"

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react"
import Link from "next/link"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { ProfileCard } from "@/components/profile-card"
import { ProfileAvatarPicker } from "@/components/profile-avatar-picker"
import { ProfileStylePicker } from "@/components/profile/profile-style-picker"
import { levelFromTotalXp } from "@/lib/gamification-level"
import { PushNotificationManager } from "@/components/push-notification-manager"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { deleteUserAccount } from "@/app/actions/auth-actions"
import { saveProfileSettings, setDirectoryVisibility } from "@/app/actions/profile-settings-actions"
import {
  ROLE_OPTIONS,
  EXPERIENCE_OPTIONS,
  ENGINE_OPTIONS_WITH_ANY,
  LANGUAGE_OPTIONS,
  JAM_STYLE_OPTIONS,
  PROGRAMMING_LANGUAGE_OPTIONS,
  parseProgrammingLanguages,
  type ProgrammingLanguageValue,
} from "@/lib/constants"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { TagMark } from "@/components/tag-icon"
import { AppIcon, IconTile } from "@/components/ui/app-icon"
import { ICON } from "@/lib/icons"
import { EmailPreferencesRows } from "@/components/settings/email-preferences"
import { ItchConnectionSection } from "@/components/settings/itch-connection-section"
import { readEmailPreferences } from "@/lib/email-preferences"
import { openCookieSettings } from "@/lib/consent"
import { useSignOut } from "@/hooks/use-sign-out"
import { unsavedChangesSnapshot, useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard"
import { NameLengthHint, nameDescribedBy, nameLengthError } from "@/components/name-length-hint"
import { USERNAME_LIMITS, checkNameLength } from "@/lib/name-limits"
import { ACC_BTN, ACC_BTN_PRIMARY, AccountPageHead } from "@/components/account/account-v4"

/** Anchors of the Settings panels: `/dashboard?tab=settings#settings-notifications`. */
export const SETTINGS_SECTION_IDS = {
  profile: "settings-profile",
  public: "settings-public",
  preferences: "settings-preferences",
  notifications: "settings-notifications",
  account: "settings-account",
} as const

type SectionIcon = (typeof ICON)[keyof typeof ICON]
type SettingsPanel = keyof typeof SETTINGS_SECTION_IDS

const PANELS: { id: SettingsPanel; label: string; hint: string }[] = [
  { id: "profile", label: "Profile", hint: "Name and links" },
  { id: "public", label: "Public profile", hint: "Card and directory" },
  { id: "preferences", label: "Preferences", hint: "Post defaults" },
  { id: "notifications", label: "Notifications", hint: "Push and email" },
  { id: "account", label: "Account", hint: "Sessions, delete" },
]
/** Legacy anchors kept working (`#privacy` opens the account panel). */
const LEGACY_ANCHORS: Record<string, SettingsPanel> = { privacy: "account" }

function panelFromHash(hash: string): SettingsPanel | null {
  const target = hash.replace(/^#/, "")
  if (!target) return null
  const hit = PANELS.find((p) => SETTINGS_SECTION_IDS[p.id] === target)
  return hit?.id ?? LEGACY_ANCHORS[target] ?? null
}

const settingsTabId = (id: SettingsPanel) => `settings-tab-${id}`

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
const FIELD = "h-11 w-full rounded-xl border-border bg-background text-base"
const TRIGGER = "w-full rounded-xl border-border bg-background text-base data-[size=default]:h-11"
const ROW = "flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-4"

/**
 * INT-5: settings section nav (v4 "set-nav"). One tablist: a vertical list from 901 px, a flat sticky
 * strip with a teal underline below. Arrow keys move and select, Home / End jump.
 */
function SettingsNav({ active, onChange }: { active: SettingsPanel; onChange: (id: SettingsPanel) => void }) {
  const refs = useRef(new Map<SettingsPanel, HTMLButtonElement>())
  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const index = PANELS.findIndex((p) => p.id === active)
    let next: number | null = null
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (index + 1) % PANELS.length
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (index - 1 + PANELS.length) % PANELS.length
    else if (event.key === "Home") next = 0
    else if (event.key === "End") next = PANELS.length - 1
    if (next === null) return
    event.preventDefault()
    const id = PANELS[next].id
    onChange(id)
    refs.current.get(id)?.focus({ preventScroll: true })
  }
  useEffect(() => {
    const el = refs.current.get(active)
    const strip = el?.parentElement
    if (!el || !strip || strip.scrollWidth <= strip.clientWidth) return
    const left = el.offsetLeft
    const right = left + el.offsetWidth
    if (left < strip.scrollLeft) strip.scrollLeft = left
    else if (right > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = right - strip.clientWidth
  }, [active])
  return (
    <div className="sticky top-[calc(7rem+env(safe-area-inset-top,0px))] z-20 -mx-4 border-b border-border/60 bg-background px-4 dark:border-white/[0.07] min-[901px]:static min-[901px]:mx-0 min-[901px]:flex min-[901px]:flex-col min-[901px]:gap-3 min-[901px]:border-b-0 min-[901px]:px-0">
      <div
        role="tablist"
        aria-label="Settings sections"
        onKeyDown={onKeyDown}
        className="scroll-hidden flex min-w-0 gap-2 overflow-x-auto overflow-y-hidden overscroll-x-contain [touch-action:pan-x_pan-y] min-[901px]:flex-col min-[901px]:gap-1 min-[901px]:overflow-visible"
      >
        {PANELS.map((p) => {
          const selected = p.id === active
          return (
            <button
              key={p.id}
              ref={(el) => {
                if (el) refs.current.set(p.id, el)
                else refs.current.delete(p.id)
              }}
              type="button"
              role="tab"
              id={settingsTabId(p.id)}
              aria-selected={selected}
              aria-controls={SETTINGS_SECTION_IDS[p.id]}
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(p.id)}
              className={cn(
                "-mb-px inline-flex min-h-12 shrink-0 flex-col items-start justify-center whitespace-nowrap border-b-[3px] px-3 text-left text-base font-extrabold transition-colors motion-reduce:transition-none first:pl-0",
                "min-[901px]:mb-0 min-[901px]:w-full min-[901px]:rounded-xl min-[901px]:border-b-0 min-[901px]:px-4 min-[901px]:py-2 min-[901px]:first:pl-4",
                selected
                  ? "border-teal text-foreground min-[901px]:bg-teal/12"
                  : "border-transparent text-muted-foreground hover:text-foreground min-[901px]:hover:bg-muted/50",
                FOCUS,
              )}
            >
              {p.label}
              <span className="hidden text-base font-normal text-muted-foreground min-[901px]:block">{p.hint}</span>
            </button>
          )
        })}
      </div>
      <p className="hidden border-t border-border/60 px-4 pt-4 text-base text-muted-foreground dark:border-white/[0.07] min-[901px]:block">
        Profile and preferences apply when you save. Other settings save on their own.
      </p>
    </div>
  )
}

function SaveBar({ saving }: { saving: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 border-t border-border/60 pt-6 dark:border-white/[0.07]">
      <p className="text-base text-muted-foreground">Saves your profile and default preferences.</p>
      <button type="submit" disabled={saving} className={ACC_BTN_PRIMARY}>
        {saving ? (
          <>
            <AppIcon icon={ICON.loading} size="sm" className="animate-spin" />
            Saving…
          </>
        ) : (
          "Save changes"
        )}
      </button>
    </div>
  )
}

function SectionCard({
  id,
  panel,
  activePanel,
  icon,
  title,
  description,
  danger,
  className,
  children,
}: {
  id?: string
  /** Settings panel this section is (tabpanel, hidden unless selected). */
  panel?: SettingsPanel
  activePanel?: SettingsPanel
  icon: SectionIcon
  title: string
  description: string
  danger?: boolean
  className?: string
  children: ReactNode
}) {
  const titleId = id ? id + "-title" : undefined
  return (
    <section
      id={id}
      role={panel ? "tabpanel" : undefined}
      hidden={panel ? panel !== activePanel : undefined}
      aria-labelledby={panel ? settingsTabId(panel) : titleId}
      className={cn("flex min-w-0 flex-col gap-7", className)}
    >
      <header className="flex items-start gap-3 border-b border-border/60 pb-5 dark:border-white/[0.07]">
        <AppIcon icon={icon} size="md" tone={danger ? "destructive" : "teal"} className="mt-1 shrink-0" />
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className={cn("font-display text-2xl font-extrabold tracking-tight", danger ? "text-destructive" : "text-foreground")}>
            {title}
          </h2>
          <p className="mt-0.5 text-base text-muted-foreground">{description}</p>
        </div>
      </header>
      {children}
    </section>
  )
}

function SubLabel({ id, icon, children, aside }: { id?: string; icon?: SectionIcon; children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <h3 id={id} className="flex items-center gap-2 text-base font-bold text-muted-foreground">
        {icon ? <AppIcon icon={icon} size="sm" tone="muted" /> : null}
        {children}
      </h3>
      {aside}
    </div>
  )
}

function Field({ id, label, icon, hint, children }: { id: string; label: string; icon?: SectionIcon; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-2">
      <Label htmlFor={id} className="flex items-center gap-2 text-base font-semibold">
        {icon ? <AppIcon icon={icon} size="sm" tone="muted" /> : null}
        {label}
      </Label>
      {children}
      {hint}
    </div>
  )
}

function Hint({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p id={id} className="text-base text-muted-foreground">
      {children}
    </p>
  )
}

function RoleSelect({ id, value, onChange, noneLabel, invalid }: { id: string; value: string; onChange: (v: string) => void; noneLabel: string; invalid?: boolean }) {
  return (
    <Select value={value || "any"} onValueChange={(v) => onChange(v === "any" ? "" : v)}>
      <SelectTrigger id={id} className={cn(TRIGGER, invalid && "border-destructive/60 focus-visible:ring-destructive/20")}>
        <SelectValue placeholder={noneLabel} />
      </SelectTrigger>
      <SelectContent className="rounded-xl">
        <SelectItem value="any">{noneLabel}</SelectItem>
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
  )
}

function ExperienceSelect({ id, value, onChange, disabled }: { id: string; value: string; onChange: (v: string) => void; disabled?: boolean }) {
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger id={id} className={TRIGGER}>
        <SelectValue placeholder="Select your experience level" />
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
  )
}

/** One role slot (Primary / Secondary): equal panels side by side from sm. */
function RoleSlot({ title, role, children }: { title: string; role: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-4 border-t border-border/60 pt-4 dark:border-white/[0.07]">
      <div className="flex min-h-6 items-center justify-between gap-2">
        <span className="text-base font-extrabold text-foreground">{title}</span>
        {role ? <TagMark kind="role" value={role} size="xs" /> : <span className="text-base text-muted-foreground">Not set</span>}
      </div>
      {children}
    </div>
  )
}

type ProfileSettingsRole = {
  role: string
  experience_level: string
  is_primary: boolean
}

export type ProfileSettingsProfile = {
  id: string
  username?: string | null
  discord_username?: string | null
  avatar_url?: string | null
  default_role?: string | null
  jam_style?: string | null
  profile_roles?: ProfileSettingsRole[] | null
  default_engine?: string | null
  default_language?: string | null
  programming_languages?: string[] | null
  portfolio_url?: string | null
  xp?: number | null
  current_title?: string | null
  /** S3 email preferences (true = subscribed). */
  email_team_activity?: boolean | null
  email_matching_announcements?: boolean | null
  /** false when the S3 columns are missing in the database: switches are disabled. */
  email_preferences_available?: boolean
  /** DIR-2: false hides the profile from the member directory. Defaults to true. */
  directory_visible?: boolean | null
  /** S7 visual profile customization. */
  banner_preset?: string | null
  profile_accent?: string | null
  profile_section_order?: string[] | null
}

type ProfileSettingsProps = {
  profile: ProfileSettingsProfile | null
  onProfileUpdated?: (patch?: { discord_username?: string | null }) => void
  /** Fallback when profile.username is empty (e.g. OAuth name before profile is saved) */
  displayNameFallback?: string | null
  /** True when the profile read failed: the form is not shown (saving would overwrite with blanks). */
  loadError?: boolean
  /** Retry loading the dashboard data when the profile could not be read. */
  onRetry?: () => void
}

function directoryVisibilityError(
  result: Extract<Awaited<ReturnType<typeof setDirectoryVisibility>>, { success: false }>,
): string {
  if (result.code === "UNAUTHORIZED") return "You must be signed in to change this."
  if (result.code === "INVALID_INPUT") return "That visibility setting is not valid."
  return result.error?.trim() || "Could not update directory visibility. Please try again."
}

function DirectoryVisibilityRow({ initialVisible }: { initialVisible: boolean }) {
  const [visible, setVisible] = useState(initialVisible)
  const [pending, setPending] = useState(false)
  const requestId = useRef(0)
  const switchId = useId()
  const descId = `${switchId}-desc`

  const update = async (next: boolean) => {
    const previous = visible
    setVisible(next)
    setPending(true)
    const id = ++requestId.current
    try {
      const result = await setDirectoryVisibility(next)
      if (id !== requestId.current) return
      if (result.success) {
        setVisible(result.visible)
        return
      }
      setVisible(previous)
      toast.error("Could not update directory visibility.", {
        description: directoryVisibilityError(result),
      })
    } catch (err) {
      if (id !== requestId.current) return
      setVisible(previous)
      toast.error("Could not update directory visibility.", {
        description: err instanceof Error ? err.message : "Could not update directory visibility. Please try again.",
      })
    } finally {
      if (id === requestId.current) setPending(false)
    }
  }

  return (
    <li className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 py-4">
      <div className="min-w-0 flex-1 basis-48">
        <label htmlFor={switchId} className="text-base font-bold text-foreground">
          Show me in the member directory
        </label>
        <p id={descId} className="text-base text-muted-foreground">
          Other signed-in members can see your username, avatar, title, roles, engine, languages, and bio in the member directory.
        </p>
      </div>
      <Switch
        id={switchId}
        checked={visible}
        disabled={pending}
        aria-describedby={descId}
        aria-busy={pending}
        onCheckedChange={(value) => void update(value)}
        className="shrink-0"
      />
    </li>
  )
}

export function ProfileSettings({ profile, onProfileUpdated, displayNameFallback, loadError = false, onRetry }: ProfileSettingsProps) {
  const [username, setUsername] = useState(profile?.username?.trim() ?? "")
  const [discordUsername, setDiscordUsername] = useState(profile?.discord_username?.trim() ?? "")
  const initialRoles = (profile?.profile_roles ?? [])
    .filter((role) => role?.role?.trim())
    .sort((a, b) => Number(b.is_primary) - Number(a.is_primary))
  const [primaryRole, setPrimaryRole] = useState(initialRoles[0]?.role?.trim() ?? profile?.default_role?.trim() ?? "")
  const [primaryExperience, setPrimaryExperience] = useState(initialRoles[0]?.experience_level?.trim() ?? "regular")
  const [secondaryRole, setSecondaryRole] = useState(initialRoles[1]?.role?.trim() ?? "")
  const [secondaryExperience, setSecondaryExperience] = useState(initialRoles[1]?.experience_level?.trim() ?? "regular")
  const [jamStyle, setJamStyle] = useState(profile?.jam_style?.trim() ?? "")
  const [defaultEngine, setDefaultEngine] = useState(profile?.default_engine?.trim() ?? "")
  const [defaultLanguage, setDefaultLanguage] = useState(profile?.default_language?.trim() ?? "")
  const [programmingLanguages, setProgrammingLanguages] = useState<ProgrammingLanguageValue[]>(
    parseProgrammingLanguages(profile?.programming_languages),
  )
  const [portfolioUrl, setPortfolioUrl] = useState(profile?.portfolio_url?.trim() ?? "")
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatar_url?.trim() ?? "")
  const [usernameTouched, setUsernameTouched] = useState(false)
  // INT-5: one settings panel at a time; deep links (`#settings-notifications`, legacy `#privacy`) pick the panel.
  const [panel, setPanel] = useState<SettingsPanel>("profile")
  useEffect(() => {
    const sync = () => {
      const next = panelFromHash(window.location.hash)
      if (next) setPanel(next)
    }
    sync()
    window.addEventListener("hashchange", sync)
    return () => window.removeEventListener("hashchange", sync)
  }, [])
  const choosePanel = (next: SettingsPanel) => {
    setPanel(next)
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}#${SETTINGS_SECTION_IDS[next]}`)
  }
  const focusInPanel = (next: SettingsPanel, fieldId: string) => {
    if (panel !== next) choosePanel(next)
    requestAnimationFrame(() => document.getElementById(fieldId)?.focus())
  }

  useEffect(() => {
    setUsername(profile?.username?.trim() ?? "")
    setUsernameTouched(false)
    setDiscordUsername(profile?.discord_username?.trim() ?? "")
    const nextRoles = (profile?.profile_roles ?? [])
      .filter((role) => role?.role?.trim())
      .sort((a, b) => Number(b.is_primary) - Number(a.is_primary))
    setPrimaryRole(nextRoles[0]?.role?.trim() ?? profile?.default_role?.trim() ?? "")
    setPrimaryExperience(nextRoles[0]?.experience_level?.trim() ?? "regular")
    setSecondaryRole(nextRoles[1]?.role?.trim() ?? "")
    setSecondaryExperience(nextRoles[1]?.experience_level?.trim() ?? "regular")
    setJamStyle(profile?.jam_style?.trim() ?? "")
    setDefaultEngine(profile?.default_engine?.trim() ?? "")
    setDefaultLanguage(profile?.default_language?.trim() ?? "")
    setProgrammingLanguages(parseProgrammingLanguages(profile?.programming_languages))
    setPortfolioUrl(profile?.portfolio_url?.trim() ?? "")
    setAvatarUrl(profile?.avatar_url?.trim() ?? "")
  }, [
    profile?.username,
    profile?.discord_username,
    profile?.default_role,
    profile?.jam_style,
    profile?.profile_roles,
    profile?.default_engine,
    profile?.default_language,
    profile?.programming_languages,
    profile?.portfolio_url,
    profile?.avatar_url,
    profile?.xp,
    profile?.current_title,
  ])

  const profileSettingsSnapshot = unsavedChangesSnapshot({
    username,
    discordUsername,
    primaryRole,
    primaryExperience,
    secondaryRole,
    secondaryExperience,
    jamStyle,
    defaultEngine,
    defaultLanguage,
    programmingLanguages,
    portfolioUrl,
  })
  const [profileSettingsBaseline, setProfileSettingsBaseline] = useState(() => profileSettingsSnapshot)
  useEffect(() => {
    setProfileSettingsBaseline(
      unsavedChangesSnapshot({
        username: profile?.username?.trim() ?? "",
        discordUsername: profile?.discord_username?.trim() ?? "",
        primaryRole: (profile?.profile_roles ?? [])
          .filter((role) => role?.role?.trim())
          .sort((a, b) => Number(b.is_primary) - Number(a.is_primary))[0]?.role?.trim()
          ?? profile?.default_role?.trim()
          ?? "",
        primaryExperience: (profile?.profile_roles ?? [])
          .filter((role) => role?.role?.trim())
          .sort((a, b) => Number(b.is_primary) - Number(a.is_primary))[0]?.experience_level?.trim()
          ?? "regular",
        secondaryRole: (profile?.profile_roles ?? [])
          .filter((role) => role?.role?.trim())
          .sort((a, b) => Number(b.is_primary) - Number(a.is_primary))[1]?.role?.trim()
          ?? "",
        secondaryExperience: (profile?.profile_roles ?? [])
          .filter((role) => role?.role?.trim())
          .sort((a, b) => Number(b.is_primary) - Number(a.is_primary))[1]?.experience_level?.trim()
          ?? "regular",
        jamStyle: profile?.jam_style?.trim() ?? "",
        defaultEngine: profile?.default_engine?.trim() ?? "",
        defaultLanguage: profile?.default_language?.trim() ?? "",
        programmingLanguages: parseProgrammingLanguages(profile?.programming_languages),
        portfolioUrl: profile?.portfolio_url?.trim() ?? "",
      }),
    )
  }, [
    profile?.username,
    profile?.discord_username,
    profile?.default_role,
    profile?.jam_style,
    profile?.profile_roles,
    profile?.default_engine,
    profile?.default_language,
    profile?.programming_languages,
    profile?.portfolio_url,
    profile?.xp,
    profile?.current_title,
  ])
  useUnsavedChangesGuard(profileSettingsSnapshot !== profileSettingsBaseline)

  const trimmedUsername = username.trim()
  // NOM-1 tolerance: the 3-20 limit applies only when the username changes; a stored
  // out-of-limit username can still be saved as it is (the server checks the same way).
  const usernameChanged = trimmedUsername !== (profile?.username?.trim() ?? "")
  const usernameInvalid = usernameChanged && !checkNameLength(username, USERNAME_LIMITS).ok
  const usernameErrorMessage = usernameChanged ? nameLengthError(username, USERNAME_LIMITS, usernameTouched) : null
  const showUsernameError = usernameErrorMessage !== null
  const duplicateRoleSelected =
    primaryRole.trim().length > 0 &&
    secondaryRole.trim().length > 0 &&
    primaryRole.trim().toLowerCase() === secondaryRole.trim().toLowerCase()

  const [saving, setSaving] = useState(false)
  const [showDeleteAccountDialog, setShowDeleteAccountDialog] = useState(false)
  const [deletingAccount, setDeletingAccount] = useState(false)
  const [showSignOutAllDialog, setShowSignOutAllDialog] = useState(false)
  const { signOut, pending: signOutPending } = useSignOut()

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault()
    if (!profile?.id) return

    setUsernameTouched(true)
    if (usernameInvalid) {
      // The message is shown under the field: open its panel and move focus there instead of a toast.
      focusInPanel("profile", "profile-username")
      return
    }

    if (duplicateRoleSelected) {
      focusInPanel("preferences", "profile-secondary-role")
      return
    }

    setSaving(true)
    try {
      const roles = []
      if (primaryRole.trim()) {
        roles.push({
          role: primaryRole.trim(),
          experienceLevel: primaryExperience.trim() || "regular",
          isPrimary: true,
        })
      }
      if (secondaryRole.trim()) {
        roles.push({
          role: secondaryRole.trim(),
          experienceLevel: secondaryExperience.trim() || "regular",
          isPrimary: false,
        })
      }

      const result = await saveProfileSettings({
        username: trimmedUsername,
        discordUsername: discordUsername.trim() || null,
        defaultEngine: defaultEngine.trim() || null,
        defaultLanguage: defaultLanguage.trim() || null,
        programmingLanguages,
        portfolioUrl: portfolioUrl.trim() || null,
        jamStyle: jamStyle.trim() || null,
        roles,
      })

      if (!result.success) {
        toast.error("Could not update profile.", { description: result.error })
        return
      }
      setProfileSettingsBaseline(profileSettingsSnapshot)
      toast.success(
        result.programmingLanguagesSaved === false && programmingLanguages.length > 0
          ? "Profile updated. Programming languages will save after the database update."
          : "Profile updated.",
      )
      onProfileUpdated?.({ discord_username: discordUsername.trim() || null })
    } catch (err) {
      toast.error("An error occurred.", {
        description: err instanceof Error ? err.message : "Please try again.",
      })
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteAccount = async () => {
    setDeletingAccount(true)
    try {
      const result = await deleteUserAccount()
      if (!result.success) {
        toast.error("Could not delete your account.", { description: result.error })
      }
    } catch (err) {
      const digest = err && typeof err === "object" && "digest" in err ? String((err as { digest?: string }).digest) : ""
      if (digest.startsWith("NEXT_REDIRECT")) throw err
      toast.error("An error occurred.", { description: err instanceof Error ? err.message : "Please try again." })
    } finally {
      setDeletingAccount(false)
    }
  }

  const displayName =
    profile?.username?.trim() ||
    profile?.discord_username?.trim() ||
    displayNameFallback?.trim() ||
    "Jammer"



  return (
    <div className="mx-auto w-full min-w-0 max-w-7xl">
      <AccountPageHead
        title="Settings"
        sub="Profile, directory visibility, notifications and account."
        actions={
          profile?.id ? (
            <Link prefetch={false} href={`/jammer/${profile.id}`} className={ACC_BTN}>
              My profile
            </Link>
          ) : null
        }
      />
      {!profile || loadError ? (
        <div
          role="alert"
          className="flex min-w-0 flex-col items-start gap-3 border-t border-destructive/40 py-6"
        >
          <h2 className="text-xl font-extrabold text-foreground">Settings unavailable</h2>
          <p className="text-base text-muted-foreground">
            We could not load your settings. Check your connection and try again.
          </p>
          {onRetry ? (
            <button type="button" className={ACC_BTN_PRIMARY} onClick={onRetry}>
              Try again
            </button>
          ) : null}
        </div>
      ) : (
      <div className="grid min-w-0 gap-8 min-[901px]:grid-cols-12 min-[901px]:items-start min-[901px]:gap-10">
      <div className="min-w-0 min-[901px]:sticky min-[901px]:top-24 min-[901px]:col-span-3">
        <SettingsNav active={panel} onChange={choosePanel} />
      </div>

      <div className="grid min-w-0 gap-8 min-[901px]:col-span-9 min-[901px]:border-l min-[901px]:border-border/60 min-[901px]:pl-10 min-[901px]:dark:border-white/[0.07]">
        <form onSubmit={handleSaveProfile} className="grid min-w-0 gap-4" aria-label="Profile and preferences">
            <SectionCard
              id={SETTINGS_SECTION_IDS.profile}
              panel="profile"
              activePanel={panel}
              icon={ICON.jammer}
              title="Profile"
              description="Your name and links, shown on your profile and member cards."
            >
              <Field
                id="profile-username"
                label="Username"
                hint={
                  <>
                    <Hint id="profile-username-hint">Your unique display name across the platform. {USERNAME_LIMITS.min} to {USERNAME_LIMITS.max} characters.</Hint>
                    <NameLengthHint id="profile-username" value={username} limit={USERNAME_LIMITS} error={usernameErrorMessage} />
                  </>
                }
              >
                <Input
                  id="profile-username" name="username" type="text" spellCheck={false}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  onBlur={() => setUsernameTouched(true)}
                  maxLength={USERNAME_LIMITS.max}
                  placeholder="e.g. PixelWizard42…"
                  autoComplete="username"
                  aria-invalid={showUsernameError}
                  aria-describedby={`profile-username-hint ${nameDescribedBy("profile-username")}`}
                  className={cn(FIELD, showUsernameError && "border-destructive/60 focus-visible:ring-destructive/20")}
                />
              </Field>
              <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                <Field
                  id="profile-discord"
                  label="Discord Username"
                  icon={ICON.chat}
                  hint={<Hint>Visible to teammates for group chat invites</Hint>}
                >
                  <Input
                    id="profile-discord" name="discord_username" type="text" autoComplete="off" spellCheck={false}
                    value={discordUsername}
                    onChange={(e) => setDiscordUsername(e.target.value)}
                    placeholder="e.g. gamer123…"
                    className={FIELD}
                  />
                </Field>
                <Field
                  id="profile-portfolio-url"
                  label="Portfolio URL"
                  icon={ICON.link}
                  hint={<Hint>Showcase your work to potential teammates</Hint>}
                >
                  <Input
                    id="profile-portfolio-url" name="portfolio_url" autoComplete="off" spellCheck={false}
                    type="url"
                    value={portfolioUrl}
                    onChange={(e) => setPortfolioUrl(e.target.value)}
                    placeholder="https://yourname.itch.io or https://yourportfolio.com…"
                    className={FIELD}
                  />
                </Field>
              </div>
              <SaveBar saving={saving} />
            </SectionCard>

            <SectionCard
              id={SETTINGS_SECTION_IDS.public}
              panel="public"
              activePanel={panel}
              icon={ICON.findJammers}
              title="Public profile"
              description="What other jammers see, and whether you show up in the directory."
            >
              <div className="grid min-w-0 gap-8 min-[1100px]:grid-cols-[minmax(0,300px)_minmax(0,1fr)]">
                <div className="min-w-0 space-y-3">
                <h3 className="text-base font-bold text-muted-foreground">Your profile card</h3>
                <ProfileCard
                  avatarUrl={avatarUrl || null}
                  displayName={displayName}
                  fallbackName={displayNameFallback ?? undefined}
                  currentTitle={profile?.current_title?.trim() ? profile.current_title.trim() : "Rookie Jammer"}
                  level={levelFromTotalXp(typeof profile?.xp === "number" ? profile.xp : 0)}
                  programmingLanguages={programmingLanguages}
                  maxVisibleProgrammingLanguages={3}
                  size="lg"
                  subtitle="Select your photo to change it"
                  avatarSlot={
                    <ProfileAvatarPicker
                      currentAvatarUrl={avatarUrl || null}
                      displayName={displayName}
                      onSaved={setAvatarUrl}
                    />
                  }
                />
                </div>
                <div className="flex min-w-0 flex-col gap-4">
                  <ul className="divide-y divide-border/60 border-y border-border/60 dark:divide-white/[0.07] dark:border-white/[0.07]">
                  {profile ? (
                    <DirectoryVisibilityRow
                      key={`${profile.id}-${profile.directory_visible === false ? "hidden" : "visible"}`}
                      initialVisible={profile.directory_visible !== false}
                    />
                  ) : (
                    <li className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 py-4">
                      <div className="min-w-0 flex-1 basis-48">
                        <p className="text-base font-bold text-foreground">Show me in the member directory</p>
                        <p className="text-base text-muted-foreground">This setting could not be loaded. Refresh the page to try again.</p>
                      </div>
                      <Switch checked disabled aria-label="Show me in the member directory" className="shrink-0" />
                    </li>
                  )}
                  </ul>
                  {profile?.id ? (
                    <Link prefetch={false} href={`/jammer/${profile.id}`} className={cn(ACC_BTN, "self-start")}>
                      Preview my profile
                    </Link>
                  ) : null}
                </div>
              </div>
              {profile ? (
                <ProfileStylePicker
                  key={`${profile.id}-${profile.banner_preset ?? "none"}-${profile.profile_accent ?? "teal"}-${(profile.profile_section_order ?? []).join(",")}`}
                  initialBannerPreset={profile.banner_preset}
                  initialProfileAccent={profile.profile_accent}
                  initialSectionOrder={profile.profile_section_order}
                  displayName={displayName}
                  avatarUrl={avatarUrl || null}
                  currentTitle={profile.current_title}
                  level={levelFromTotalXp(typeof profile.xp === "number" ? profile.xp : 0)}
                />
              ) : null}
            </SectionCard>

          <SectionCard
            id={SETTINGS_SECTION_IDS.preferences}
            panel="preferences"
            activePanel={panel}
            icon={ICON.filters}
            title="Default preferences"
            description="Pre-fill your availability posts automatically."
          >
            <div className="space-y-2">
              <SubLabel>Roles</SubLabel>
              <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                <RoleSlot title="Primary" role={primaryRole}>
                  <Field id="profile-primary-role" label="Primary Role" hint={<Hint>Main role used as your default role</Hint>}>
                    <RoleSelect id="profile-primary-role" value={primaryRole} onChange={setPrimaryRole} noneLabel="None / No default" />
                  </Field>
                  <Field id="profile-primary-experience" label="Primary Role Experience" hint={<Hint>Your experience for this role</Hint>}>
                    <ExperienceSelect id="profile-primary-experience" value={primaryExperience} onChange={setPrimaryExperience} />
                  </Field>
                </RoleSlot>
                <RoleSlot title="Secondary (optional)" role={secondaryRole}>
                  <Field
                    id="profile-secondary-role"
                    label="Secondary Role"
                    hint={
                      <>
                        <Hint>Add a second role you can also contribute with</Hint>
                        {duplicateRoleSelected ? (
                          <p className="text-base font-medium text-destructive">Secondary role must be different from primary role.</p>
                        ) : null}
                      </>
                    }
                  >
                    <RoleSelect
                      id="profile-secondary-role"
                      value={secondaryRole}
                      onChange={setSecondaryRole}
                      noneLabel="None / No secondary role"
                      invalid={duplicateRoleSelected}
                    />
                  </Field>
                  <Field id="profile-secondary-experience" label="Secondary Role Experience" hint={<Hint>Only used when a secondary role is set</Hint>}>
                    <ExperienceSelect
                      id="profile-secondary-experience"
                      value={secondaryExperience}
                      onChange={setSecondaryExperience}
                      disabled={!secondaryRole.trim()}
                    />
                  </Field>
                </RoleSlot>
              </div>
            </div>

            <div className="space-y-3 border-t border-border/60 pt-6 dark:border-white/[0.07]">
              <SubLabel>Jam defaults</SubLabel>
              <div className="grid min-w-0 gap-3 sm:grid-cols-3">
                <Field id="profile-jam-style" label="Jam Style" hint={<Hint>The vibe you prefer during game jams</Hint>}>
                  <Select value={jamStyle || "any"} onValueChange={(v) => setJamStyle(v === "any" ? "" : v)}>
                    <SelectTrigger id="profile-jam-style" className={TRIGGER}>
                      <SelectValue placeholder="None / No preference" />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl">
                      <SelectItem value="any">None / No preference</SelectItem>
                      {JAM_STYLE_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          <span className="inline-flex min-w-0 items-center gap-2">
                            <TagMark kind="style" value={opt.value} size="xs" />
                            <span className="truncate">{opt.label}</span>
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field id="profile-default-engine" label="Default Engine" icon={ICON.engine} hint={<Hint>Preferred game engine</Hint>}>
                  <Select value={defaultEngine || "any"} onValueChange={(v) => setDefaultEngine(v === "any" ? "" : v)}>
                    <SelectTrigger id="profile-default-engine" className={TRIGGER}>
                      <SelectValue placeholder="Any / No Preference" />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl">
                      {ENGINE_OPTIONS_WITH_ANY.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field id="profile-default-language" label="Default Language" icon={ICON.language} hint={<Hint>Communication language</Hint>}>
                  <Select value={defaultLanguage || "any"} onValueChange={(v) => setDefaultLanguage(v === "any" ? "" : v)}>
                    <SelectTrigger id="profile-default-language" className={TRIGGER}>
                      <SelectValue placeholder="None / No default" />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl">
                      <SelectItem value="any">None / No default</SelectItem>
                      {LANGUAGE_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              </div>
            </div>

            <div className="space-y-3 border-t border-border/60 pt-6 dark:border-white/[0.07]">
              <SubLabel
                id="profile-programming-languages"
                icon={ICON.programmingLanguage}
                aside={<span className="text-base font-semibold tabular-nums text-muted-foreground">{programmingLanguages.length} selected</span>}
              >
                Programming languages
              </SubLabel>
              <div role="group" aria-labelledby="profile-programming-languages" className="flex min-w-0 flex-wrap gap-2">
                {PROGRAMMING_LANGUAGE_OPTIONS.map((option) => {
                  const selected = programmingLanguages.includes(option.value)
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() =>
                        setProgrammingLanguages((current) =>
                          current.includes(option.value)
                            ? current.filter((value) => value !== option.value)
                            : [...current, option.value],
                        )
                      }
                      className={cn(
                        "inline-flex min-h-11 max-w-full items-center gap-2 rounded-lg border px-3 text-base font-bold transition-colors",
                        selected
                          ? "border-teal bg-teal/12 text-foreground"
                          : "border-border/70 bg-background text-muted-foreground hover:text-foreground dark:border-white/[0.08]",
                        FOCUS,
                      )}
                    >
                      <span aria-hidden className="grid min-w-5 place-items-center rounded bg-secondary/80 px-1 text-base font-bold">
                        {option.short}
                      </span>
                      {option.label}
                      {selected ? <AppIcon icon={ICON.confirm} size="xs" tone="teal" /> : null}
                    </button>
                  )
                })}
              </div>
              <Hint>Languages you write in. Shown on your profile and member cards.</Hint>
            </div>

            <SaveBar saving={saving} />
          </SectionCard>
        </form>

        <SectionCard
          id={SETTINGS_SECTION_IDS.notifications}
          panel="notifications"
          activePanel={panel}
          icon={ICON.notifications}
          title="Notifications"
          description="Get notified about squad applications and invites"
        >
          <div className={cn(ROW, "border-b border-border/60 dark:border-white/[0.07]")}>
            <div className="min-w-0 flex-1 basis-48">
              <p className="text-base font-bold text-foreground">Push notifications</p>
              <p className="text-base text-muted-foreground">Alerts on this device for applications, invites and replies.</p>
            </div>
            <div className="shrink-0">
              <PushNotificationManager />
            </div>
          </div>
          <div>
            <EmailPreferencesRows
              key={`${profile?.email_preferences_available === true}-${profile?.email_team_activity !== false}-${profile?.email_matching_announcements !== false}`}
              initial={readEmailPreferences(profile)}
              available={profile?.email_preferences_available === true}
            />
          </div>
        </SectionCard>

        <SectionCard
          id={SETTINGS_SECTION_IDS.account}
          panel="account"
          activePanel={panel}
          icon={ICON.locked}
          title="Account"
          description="Connected accounts, cookies, sessions and account deletion"
        >
          <ItchConnectionSection />

          <div id="privacy" className="scroll-mt-32 space-y-3 lg:scroll-mt-24">
            <SubLabel>Privacy and sessions</SubLabel>
            <ul className="divide-y divide-border/60 border-y border-border/60 dark:divide-white/[0.07] dark:border-white/[0.07]">
              <li className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 py-4">
                <div className="min-w-0 flex-1 basis-48">
                  <p className="text-base font-bold text-foreground">Cookie settings</p>
                  <p className="text-base text-muted-foreground">Allow or refuse optional analytics on this browser.</p>
                </div>
                <Button type="button" variant="outline" className="min-h-11 shrink-0 gap-2 rounded-xl text-base" aria-haspopup="dialog" onClick={openCookieSettings}>
                  <AppIcon icon={ICON.cookies} size="sm" />
                  Cookie settings
                </Button>
              </li>
              <li className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 py-4">
                <div className="min-w-0 flex-1 basis-48">
                  <p className="text-base font-bold text-foreground">Log out of all devices</p>
                  <p className="text-base text-muted-foreground">Ends every session of your account, including this one.</p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 shrink-0 gap-2 rounded-xl text-base"
                  disabled={signOutPending !== null}
                  onClick={() => setShowSignOutAllDialog(true)}
                >
                  <AppIcon icon={ICON.signOutAll} size="sm" />
                  Log out of all devices
                </Button>
              </li>
            </ul>
          </div>

          <div className="space-y-2">
            <SubLabel>Danger zone</SubLabel>
            <div className={cn(ROW, "rounded-xl bg-destructive/[0.06] px-4")}>
              <div className="min-w-0 flex-1 basis-56">
                <p className="text-base font-bold text-foreground">Delete Account</p>
                <p className="text-base text-muted-foreground">Permanently delete your account and all associated data. This cannot be undone.</p>
              </div>
              <Button type="button" variant="destructive" onClick={() => setShowDeleteAccountDialog(true)} className="min-h-11 shrink-0 gap-2 rounded-xl text-base">
                <AppIcon icon={ICON.delete} size="sm" />
                Delete Account
              </Button>
            </div>
          </div>
        </SectionCard>
      </div>
      </div>
      )}

      <AlertDialog open={showSignOutAllDialog} onOpenChange={(open) => signOutPending === null && setShowSignOutAllDialog(open)}>
        <AlertDialogContent className="rounded-2xl border-border">
          <AlertDialogHeader>
            <AlertDialogTitle>Log out of all devices?</AlertDialogTitle>
            <AlertDialogDescription>
              You will be signed out everywhere: this browser, your phone and any other device. You can sign in again anytime.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-2">
            <AlertDialogCancel disabled={signOutPending !== null} className="min-h-11 rounded-xl text-base">
              Cancel
            </AlertDialogCancel>
            <Button type="button" onClick={() => void signOut("global")} disabled={signOutPending !== null} className="min-h-11 gap-2 rounded-xl text-base">
              {signOutPending === "global" ? (
                <>
                  <AppIcon icon={ICON.loading} className="animate-spin" />
                  Logging out…
                </>
              ) : (
                <>
                  <AppIcon icon={ICON.signOutAll} />
                  Log out everywhere
                </>
              )}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={showDeleteAccountDialog} onOpenChange={(open) => !deletingAccount && setShowDeleteAccountDialog(open)}>
        <AlertDialogContent className="rounded-2xl border-border">
          <AlertDialogHeader>
            <div className="flex items-center gap-4">
              <IconTile icon={ICON.danger} tone="destructive" />
              <div className="space-y-1">
                <AlertDialogTitle className="text-left">Delete your account?</AlertDialogTitle>
                <AlertDialogDescription className="text-left text-base">This action cannot be undone.</AlertDialogDescription>
              </div>
            </div>
          </AlertDialogHeader>
          <div className="rounded-xl bg-muted/50 p-4">
            <p className="text-base text-muted-foreground">
              This will permanently delete your account, your profile, your availability posts, and remove you from any teams.
            </p>
          </div>
          <AlertDialogFooter className="gap-2 sm:gap-2">
            <AlertDialogCancel disabled={deletingAccount} className="min-h-11 rounded-xl text-base">
              Cancel
            </AlertDialogCancel>
            <Button type="button" variant="destructive" onClick={handleDeleteAccount} disabled={deletingAccount} className="min-h-11 gap-2 rounded-xl text-base">
              {deletingAccount ? (
                <>
                  <AppIcon icon={ICON.loading} size="sm" className="animate-spin" />
                  Deleting…
                </>
              ) : (
                "Yes, delete my account"
              )}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
