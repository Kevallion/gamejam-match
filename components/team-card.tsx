"use client"

/* eslint-disable @next/next/no-img-element */

import Link from "next/link"
import { Check, Clock, Target, UsersRound } from "lucide-react"
import { cn } from "@/lib/utils"
import { toSafeExternalUrl } from "@/lib/safe-url"
import { engineOptionKey, languageOptionLabel } from "@/lib/constants"
import { TagIconRow, TagMark } from "@/components/tag-icon"
import { getJamListingStatus, type JamListingStatus } from "@/lib/jam-calendar-status"
import { squadCoverSrc } from "@/lib/v4-art"
import type { AccentColor, CardStyle } from "@/lib/team-style-schema"
import { formatListingTagsText, normalizeAccentColor, normalizeCardStyle, normalizeListingTags } from "@/lib/team-style-ui"

type RoleBadge = {
  label: string
  color: string
  key?: string
  filled?: boolean
}

type LevelBadge = {
  label: string
  color: string
  key?: string
}

export type TeamCardData = {
  id: string
  user_id?: string
  ownerProfileExists?: boolean
  ownerUsername?: string
  ownerAvatarUrl?: string | null
  name: string
  jam: string
  engine: string
  language: string
  description: string
  members: number
  maxMembers: number
  roles: RoleBadge[]
  level: LevelBadge
  teamVibe?: { label: string; color: string; badgeColor?: string; key?: string }
  filledRoleKeys?: string[]
  jamStartDate?: string | null
  jamEndDate?: string | null
  /** Listing creation time — used to detect backfilled jam_start_date (= created_at). */
  createdAt?: string | null
  /** Linked row in external_jams — jam name links to itch.io when url is set */
  itchJam?: { title: string | null; url: string | null } | null
  /** Optional cover choice: "genre" uses the game style art, anything else the engine art. */
  cover_mode?: "engine" | "genre" | null
  game_genre?: string | null
  card_style?: CardStyle | null
  accent_color?: AccentColor | null
  listing_tags?: string[] | null
}

const LANG_CODE: Record<string, string> = {
  english: "EN",
  french: "FR",
  spanish: "ES",
  portuguese: "PT",
  german: "DE",
  japanese: "JA",
  korean: "KO",
  chinese: "ZH",
}

export function shortLanguageCode(raw: string): string {
  const key = (raw || "").trim().toLowerCase()
  if (LANG_CODE[key]) return LANG_CODE[key]
  const label = languageOptionLabel(raw)
  return label ? label.slice(0, 2).toUpperCase() : ""
}

export function JamTitleBlock({
  team,
  className,
}: {
  team: TeamCardData
  className: string
}) {
  const baseClassName = "block min-w-0 max-w-full break-words"
  const label = (team.itchJam?.title?.trim() || team.jam || "").trim()
  if (!label) return null
  const url = toSafeExternalUrl(team.itchJam?.url)
  if (url) {
    return (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(
          baseClassName,
          className,
          "relative z-10 cursor-pointer text-primary hover:underline",
        )}
      >
        {label}
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    )
  }
  return <p className={cn(baseClassName, className)}>{label}</p>
}

export 
const SHORT_MONTH_DAY = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" })
const SHORT_DAY = new Intl.DateTimeFormat("en", { day: "numeric", timeZone: "UTC" })

export type SquadCardTiming = {
  icon: "timer" | "clock" | "check"
  text: string
  live: boolean
}

/**
 * INT-9: v4 Squad card footer timing ("26h left", "2d 4h left", "Dec 18 – 21", "Jam ended", "Dates TBD").
 */
export function formatSquadCardTiming(
  jamStartIso: string | null | undefined,
  jamEndIso: string | null | undefined,
  status: JamListingStatus | null,
  nowMs: number = Date.now(),
): SquadCardTiming {
  if (status?.phase === "ended") {
    return { icon: "check", text: "Jam ended", live: false }
  }
  if (status?.phase === "live" && jamEndIso) {
    const endMs = Date.parse(jamEndIso)
    if (Number.isFinite(endMs)) {
      const remMs = Math.max(0, endMs - nowMs)
      const totalHours = Math.max(1, Math.ceil(remMs / 3600000))
      if (totalHours < 48) {
        return { icon: "timer", text: `${totalHours}h left`, live: true }
      }
      const days = Math.floor(totalHours / 24)
      const hours = totalHours % 24
      return {
        icon: "timer",
        text: hours > 0 ? `${days}d ${hours}h left` : `${days}d left`,
        live: true,
      }
    }
    return { icon: "timer", text: "Live now", live: true }
  }
  const start = jamStartIso ? new Date(jamStartIso) : null
  const end = jamEndIso ? new Date(jamEndIso) : null
  const validStart = start && Number.isFinite(start.getTime()) ? start : null
  const validEnd = end && Number.isFinite(end.getTime()) ? end : null
  if (validStart && validEnd && status?.phase !== "dates_pending") {
    const sameMonth =
      validStart.getUTCFullYear() === validEnd.getUTCFullYear() &&
      validStart.getUTCMonth() === validEnd.getUTCMonth()
    const range = sameMonth
      ? `${SHORT_MONTH_DAY.format(validStart)} – ${SHORT_DAY.format(validEnd)}`
      : `${SHORT_MONTH_DAY.format(validStart)} – ${SHORT_MONTH_DAY.format(validEnd)}`
    return { icon: "clock", text: range, live: false }
  }
  if (validStart && status?.phase !== "dates_pending") {
    return { icon: "clock", text: `Starts ${SHORT_MONTH_DAY.format(validStart)}`, live: false }
  }
  return { icon: "clock", text: "Dates TBD", live: false }
}

/**
 * INT-8: Illustrated v4 Squad Card (notes/itch-mockup/v4/explore.html).
 * Vertical card with 16:9 SVG cover from 640 px; horizontal card with left SVG cover below 640 px.
 * DS-1: Nunito, >= 16 px text, thin border, no shadows, deterministic SVG cover by squad id.
 */
export function TeamCard({
  team,
  isRecommended = false,
}: {
  team: TeamCardData
  /** Highlighted match (recommended list). */
  isRecommended?: boolean
}) {
  const filledKeys = team.filledRoleKeys ?? []
  const jamStatus = getJamListingStatus(team.jamStartDate, team.jamEndDate, {
    createdAtIso: team.createdAt,
  })

  const filledCountByKey: Record<string, number> = {}
  for (const key of filledKeys) {
    filledCountByKey[key] = (filledCountByKey[key] ?? 0) + 1
  }

  const consumedByKey: Record<string, number> = {}
  const availableRoles = team.roles.map((role) => {
    const key = role.key ?? role.label.toLowerCase().replace(/\s+/g, "-")
    const filledForRole = filledCountByKey[key] ?? 0
    const consumed = consumedByKey[key] ?? 0
    const filled = consumed < filledForRole
    consumedByKey[key] = consumed + 1
    return { key, label: role.label, color: role.color, filled }
  })

  const openRoles = availableRoles.filter((r) => !r.filled)
  const totalSeats = Math.max(team.maxMembers, team.members, 1)
  const isSquadFull =
    (availableRoles.length > 0 && openRoles.length === 0) || team.members >= totalSeats
  const fillPct = Math.max(0, Math.min(100, Math.round((team.members / totalSeats) * 100)))

  const jamLabel = (team.itchJam?.title?.trim() || team.jam || "").trim() || "Open project"
  const engineKey = engineOptionKey(team.engine)
  const hasEngineIcon = ["godot", "unity", "unreal", "gamemaker", "construct", "defold", "gdevelop"].includes(engineKey)
  const coverSrc = squadCoverSrc(team.id, team.engine, team.cover_mode, team.game_genre)
  const timing = formatSquadCardTiming(team.jamStartDate, team.jamEndDate, jamStatus)
  const cardStyle = normalizeCardStyle(team.card_style)
  const accentColor = normalizeAccentColor(team.accent_color)
  const listingTagsText = formatListingTagsText(normalizeListingTags(team.listing_tags))

  return (
    <article
      data-squad-accent={accentColor}
      className={cn(
        "group relative flex h-full min-w-0 overflow-hidden rounded-2xl border border-border/70 bg-card transition-colors hover:border-[var(--squad-accent)] motion-reduce:transition-none dark:border-white/[0.08]",
        cardStyle === "minimal" ? "flex-col" : "flex-row sm:flex-col",
        "has-[h3_a:focus-visible]:ring-2 has-[h3_a:focus-visible]:ring-ring has-[h3_a:focus-visible]:ring-offset-2 has-[h3_a:focus-visible]:ring-offset-background",
        isRecommended && "border-teal",
      )}
    >
      {cardStyle === "minimal" ? (
        <div className="h-1 w-full shrink-0 bg-[var(--squad-accent)]" aria-hidden="true" />
      ) : (
        /* Illustrated SVG cover: left column on mobile (<640px), 16:9 top banner on desktop (>=640px) */
        <div className="relative w-[104px] shrink-0 overflow-hidden border-r-2 border-r-[var(--squad-accent)] bg-muted/30 min-[380px]:w-28 sm:aspect-[16/9] sm:w-full sm:border-b-2 sm:border-r-0 sm:border-b-[var(--squad-accent)]">
          <img
            src={coverSrc}
            alt=""
            aria-hidden="true"
            className="size-full object-cover"
          />
          {isRecommended ? (
            <span
              aria-label="Perfect match for your profile"
              className="pointer-events-none absolute right-2.5 top-2.5 hidden items-center gap-1 rounded-full border border-teal/50 bg-background/90 px-2.5 py-0.5 text-base font-extrabold text-teal sm:inline-flex"
            >
              <Target className="size-4" aria-hidden />
              Match
            </span>
          ) : null}
          <span
            className="pointer-events-none absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-lg bg-background/85 px-2 py-0.5 text-base font-extrabold tabular-nums text-foreground backdrop-blur-[2px] sm:bottom-2.5 sm:left-auto sm:right-2.5 sm:px-2.5"
          >
            <UsersRound className="size-4 text-[var(--squad-accent)]" aria-hidden />
            <span>
              {team.members}/{totalSeats}
            </span>
            <span className="sr-only"> seats filled</span>
          </span>
        </div>
      )}

      {/* Body */}
      <div className="flex min-w-0 flex-1 flex-col gap-2 p-3.5 sm:p-4">
        <div className="min-w-0">
          {cardStyle === "minimal" ? (
            <div className="mb-1 flex min-w-0 items-center justify-between gap-2 text-base font-extrabold tabular-nums text-foreground">
              <span className="inline-flex items-center gap-1.5">
                <UsersRound className="size-4 text-[var(--squad-accent)]" aria-hidden />
                <span>
                  {team.members}/{totalSeats}
                </span>
                <span className="sr-only"> seats filled</span>
              </span>
              {isRecommended ? (
                <span
                  aria-label="Perfect match for your profile"
                  className="inline-flex items-center gap-1 text-base font-extrabold text-teal"
                >
                  <Target className="size-4" aria-hidden />
                  Match
                </span>
              ) : null}
            </div>
          ) : null}
          <h3 className="min-w-0 text-lg font-extrabold leading-snug text-foreground">
            <Link
              prefetch={false}
              href={`/teams/${team.id}`}
              title={team.name}
              className="inline-flex min-h-11 max-w-full items-center rounded-sm outline-none after:absolute after:inset-0 after:z-0 after:rounded-2xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <span className="line-clamp-2 [overflow-wrap:anywhere]">{team.name}</span>
            </Link>
          </h3>

          <p className="mt-1 flex min-w-0 items-center gap-2 text-base font-semibold text-muted-foreground">
            {hasEngineIcon ? <TagMark kind="engine" value={team.engine} size="xs" /> : null}
            <span className="min-w-0 truncate">{jamLabel}</span>
          </p>
          {listingTagsText ? (
            <p className="mt-1 min-w-0 truncate text-base text-muted-foreground">
              {listingTagsText}
            </p>
          ) : null}
        </div>

        {/* Open roles */}
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-base text-muted-foreground">
          <span className="font-bold">Needs</span>
          {isSquadFull || openRoles.length === 0 ? (
            <span className="font-semibold text-muted-foreground">Squad complete</span>
          ) : (
            <TagIconRow
              size="compact"
              max={4}
              items={openRoles.map((role, index) => ({
                kind: "role" as const,
                value: role.key ?? role.label,
                key: `${role.key}-${index}`,
              }))}
            />
          )}
        </div>

        {/* Seats gauge + footer meta */}
        <div className="mt-auto flex flex-col gap-2 pt-2">
          <div
            aria-hidden="true"
            className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
          >
            <div
              className={cn(
                "h-full rounded-full",
                jamStatus?.phase === "live" ? "bg-pink" : isSquadFull ? "bg-muted-foreground/60" : "bg-teal",
              )}
              style={{ width: `${fillPct}%` }}
            />
          </div>
          <p
            className={cn(
              "flex min-w-0 items-center gap-2 text-base tabular-nums",
              timing.live ? "font-extrabold text-foreground" : "font-semibold text-muted-foreground",
            )}
          >
            {timing.live ? (
              <span aria-hidden className="size-2 shrink-0 rounded-full bg-destructive" />
            ) : timing.icon === "check" ? (
              <Check className="size-4 shrink-0" aria-hidden />
            ) : (
              <Clock className="size-4 shrink-0" aria-hidden />
            )}
            <span className="min-w-0 truncate">{timing.text}</span>
          </p>
        </div>
      </div>
    </article>
  )
}

