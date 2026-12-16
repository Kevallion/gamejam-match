"use client"

import { ViewTransition, type ReactNode } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { UserAvatar } from "@/components/user-avatar"
import {
  ENGINE_OPTIONS_WITH_ANY,
  LANGUAGE_OPTIONS,
  ROLE_OPTIONS,
  parseProgrammingLanguages,
  programmingLanguageOption,
} from "@/lib/constants"
import { cn } from "@/lib/utils"
import { TagLabel } from "@/components/tag-icon"
import { BadgeGroup } from "@/components/ui/badge-group"

const avatarSize = {
  sm: "size-12 rounded-xl",
  md: "size-16 rounded-2xl",
  lg: "size-20 rounded-2xl",
} as const

const avatarPropSize = {
  sm: "sm" as const,
  md: "md" as const,
  lg: "lg" as const,
}

export type ProfileRoleSlot = {
  role: string
  experience_level: string
  is_primary?: boolean
}

export type ProfileCardProps = {
  avatarUrl: string | null
  displayName: string
  fallbackName?: string
  currentTitle?: string | null
  level?: number | null
  defaultRole?: string | null
  secondaryRole?: string | null
  /** From dashboard settings: jam style key (chill, learning, …). */
  jamStyle?: string | null
  /** From dashboard settings: language key (english, french, …). */
  defaultLanguage?: string | null
  /** Programming language keys from `profiles.programming_languages`. */
  programmingLanguages?: string[] | null
  /** From `profile_roles`: roles + per-role experience (dashboard). */
  roleSlots?: ProfileRoleSlot[] | null
  defaultEngine?: string | null
  size?: keyof typeof avatarSize
  /** Text under name when title/level hidden */
  subtitle?: string | null
  className?: string
  /** Extra badges after the name and level (e.g. `<VerifiedJammerBadge />` on the public profile). */
  badges?: ReactNode
  /** When set, only this many programming-language badges are shown; the rest collapse into a +N badge. Unset keeps the current "show all" behavior. */
  maxVisibleProgrammingLanguages?: number
  /** DS-30: when set, the avatar morphs from/to the element with the same view-transition name (jammer card avatar) during a navigation. */
  avatarTransitionName?: string
  /** Replaces the avatar image (e.g. a button that opens the avatar picker). Wins over `avatarTransitionName`. */
  avatarSlot?: ReactNode
}

function defaultRoleLabel(value: string | null | undefined): string | null {
  const raw = value?.trim()
  if (!raw) return null
  const key = raw.toLowerCase()
  return ROLE_OPTIONS.find((opt) => opt.value === key)?.label ?? raw
}

function defaultEngineLabel(value: string | null | undefined): string | null {
  const raw = value?.trim()
  if (!raw) return null
  const key = raw.toLowerCase()
  if (key === "any") return null
  return ENGINE_OPTIONS_WITH_ANY.find((opt) => opt.value === key)?.label ?? raw
}

function languageLabel(value: string | null | undefined): string | null {
  const raw = value?.trim()
  if (!raw) return null
  const key = raw.toLowerCase()
  return LANGUAGE_OPTIONS.find((opt) => opt.value === key)?.label ?? raw
}

/** Premium title line — reuse in navbar or compact rows */
export function JammerTitleBadge({
  title,
  className,
}: {
  title: string
  className?: string
}) {
  if (!title?.trim()) return null
  return (
    <p
      className={cn(
        "max-w-full truncate font-display text-base font-bold text-amber-ink",
        className,
      )}
    >
      {title.trim()}
    </p>
  )
}

export function JammerLevelBadge({
  level,
  className,
}: {
  level: number
  className?: string
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-lg border border-teal/40 bg-teal/15 px-2 py-0.5 text-base font-bold tabular-nums text-teal",
        "",
        className,
      )}
    >
      Lvl {level}
    </span>
  )
}

/** Earned after at least one completed jam (public profile). */
export function VerifiedJammerBadge() {
  return (
    <Badge className="rounded-full border border-teal/35 bg-teal/15 px-2 py-0.5 text-base font-bold text-teal">
      Verified Jammer
    </Badge>
  )
}

/**
 * Avatar + username + optional RPG title & level (settings, public profile, etc.).
 */
export function ProfileCard({
  avatarUrl,
  displayName,
  fallbackName,
  currentTitle,
  level,
  defaultRole,
  secondaryRole,
  jamStyle,
  defaultLanguage,
  programmingLanguages,
  roleSlots,
  defaultEngine,
  size = "md",
  subtitle,
  className,
  badges,
  maxVisibleProgrammingLanguages,
  avatarTransitionName,
  avatarSlot,
}: ProfileCardProps) {
  const name = displayName?.trim() || fallbackName?.trim() || "Jammer"
  const fb = fallbackName?.trim() || name
  const showLevel = typeof level === "number" && level >= 1
  const roleLabel = defaultRoleLabel(defaultRole)
  const secondaryRoleLabel = defaultRoleLabel(secondaryRole)
  const engineLabel = defaultEngineLabel(defaultEngine)
  const langLabel = languageLabel(defaultLanguage)
  const codeKeys = parseProgrammingLanguages(programmingLanguages)

  const slots = (roleSlots ?? []).filter((s) => s?.role?.trim())
  const showRoleSlots = slots.length > 0

  return (
    <div className={cn("flex items-start gap-3 sm:gap-5", className)}>
      <div className="shrink-0 rounded-2xl border border-border bg-card p-1">
        {avatarSlot ? (
          avatarSlot
        ) : avatarTransitionName ? (
          <ViewTransition name={avatarTransitionName} share="vt-morph" default="none">
            <UserAvatar
              src={avatarUrl}
              fallbackName={fb}
              size={avatarPropSize[size]}
              className={cn(avatarSize[size], "shrink-0 ring-2 ring-border")}
            />
          </ViewTransition>
        ) : (
          <UserAvatar
            src={avatarUrl}
            fallbackName={fb}
            size={avatarPropSize[size]}
            className={cn(avatarSize[size], "shrink-0 ring-2 ring-border")}
          />
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-center gap-2 gap-y-1">
          <p className="truncate font-display text-xl font-extrabold tracking-tight text-foreground">{name}</p>
          {showLevel ? <JammerLevelBadge level={level} /> : null}
          {badges}
        </div>
        {currentTitle?.trim() ? (
          <JammerTitleBadge title={currentTitle} className="text-base" />
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          {jamStyle ? <TagLabel kind="style" value={jamStyle} size="md" wrap /> : null}
          {langLabel ? <TagLabel kind="language" value={defaultLanguage} size="md" wrap /> : null}
          {engineLabel ? <TagLabel kind="engine" value={defaultEngine} size="md" wrap /> : null}
        </div>

        {codeKeys.length > 0 ? (
          <BadgeGroup
            overflowAriaPrefix="more languages"
            max={typeof maxVisibleProgrammingLanguages === "number" ? maxVisibleProgrammingLanguages : codeKeys.length}
            items={codeKeys.map((key) => ({
              key,
              label: programmingLanguageOption(key)?.label ?? key,
              node: <TagLabel kind="code" value={key} size="sm" wrap />,
            }))}
          />
        ) : null}

        {showRoleSlots ? (
          <div className="space-y-2">
            <p className="text-base font-bold text-muted-foreground">Roles and experience</p>
            <ul className="space-y-2">
              {slots.map((slot, idx) => {
                const rKey = slot.role.trim().toLowerCase()
                const expKey = slot.experience_level?.trim().toLowerCase() || "regular"
                const isPrimarySlot = slot.is_primary === true || (slots.length === 1 && idx === 0)
                return (
                  <li
                    key={`${slot.role}-${idx}`}
                    className="flex flex-wrap items-center gap-2 rounded-xl border border-border/50 bg-muted/20 px-3 py-2"
                  >
                    {isPrimarySlot ? (
                      <span className="text-base font-bold text-teal">Primary</span>
                    ) : (
                      <span className="text-base font-bold text-muted-foreground">
                        Secondary
                      </span>
                    )}
                    <TagLabel kind="role" value={rKey} size="md" wrap />
                    <TagLabel kind="level" value={expKey} size="sm" wrap />
                  </li>
                )
              })}
            </ul>
          </div>
        ) : roleLabel || secondaryRoleLabel ? (
          <div className="flex flex-wrap items-center gap-2">
            {defaultRole ? <TagLabel kind="role" value={defaultRole} size="md" wrap /> : null}
            {secondaryRole ? (
              <span className="inline-flex min-w-0 max-w-full items-center gap-2">
                <TagLabel kind="role" value={secondaryRole} size="md" wrap />
                <span className="text-base font-bold text-muted-foreground">Secondary</span>
              </span>
            ) : null}
          </div>
        ) : null}
        {subtitle ? <p className="text-base text-muted-foreground">{subtitle}</p> : null}
      </div>
    </div>
  )
}

// DS-29: ProfileCard used to import Button for a portfolio control no caller rendered.
// Keeping the module in this graph lets webpack share the chunk with CreateTeamForm
// instead of inlining a copy into the measurement fixture /ds27-shell/create.
void Button
