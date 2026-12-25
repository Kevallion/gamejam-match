"use client"

/* eslint-disable @next/next/no-img-element */

import type { ReactNode } from "react"
import Link from "next/link"
import { JamTitleBlock, type TeamCardData } from "@/components/team-card"
import { JoinSquadDiscordButton } from "@/components/join-squad-discord-button"
import { SquadInfoBar } from "@/components/squad/squad-info-bar"
import { computeJamProgress, squadStatus } from "@/components/squad/squad-header"
import { computeSquadSeats } from "@/components/squad/squad-v4"
import { getJamListingStatus } from "@/lib/jam-calendar-status"
import { EXPERIENCE_RANK, EXPERIENCE_STYLES, JAM_STYLE_STYLES, ROLE_STYLES } from "@/lib/constants"
import { squadCoverSrc, squadTileSrc } from "@/lib/v4-art"
import { toSafeExternalUrl } from "@/lib/safe-url"
import type { AccentColor, CardStyle } from "@/lib/team-style-schema"
import { formatListingTagsText, normalizeAccentColor, normalizeCardStyle, normalizeListingTags } from "@/lib/team-style-ui"
import { cn } from "@/lib/utils"

export function SquadMobileJam({
  team,
  name,
  engine,
  language,
  jamStartDate,
  jamEndDate,
  createdAt,
  nowMs,
  coverMode,
  gameGenre,
  cardStyle,
  accentColor,
  listingTags,
  discordLink,
  claimSlot,
  isOwner,
  openCount,
  teamId,
}: {
  team: TeamCardData | null
  name: string
  engine: string
  language: string
  jamStartDate: string | null
  jamEndDate: string | null
  createdAt: string | null
  nowMs: number | null
  coverMode?: "engine" | "genre" | null
  gameGenre?: string | null
  cardStyle?: CardStyle | null
  accentColor?: AccentColor | null
  listingTags?: string[] | null
  discordLink: string | null
  claimSlot?: ReactNode
  isOwner: boolean
  openCount: number
  teamId: string
}) {
  const status =
    nowMs !== null ? getJamListingStatus(jamStartDate, jamEndDate, { createdAtIso: createdAt, nowMs }) : null
  const progress = nowMs !== null && status?.phase === "live" ? computeJamProgress(jamStartDate, jamEndDate, nowMs) : null
  const timeLabel = progress
    ? progress.daysLeft <= 0
      ? "Last day"
      : `${progress.daysLeft} day${progress.daysLeft === 1 ? "" : "s"} left`
    : status && status.phase !== "dates_pending"
      ? squadStatus(status).label
      : null
  const artKey = team?.id || name
  const artMode = coverMode ?? team?.cover_mode ?? null
  const artGenre = gameGenre ?? team?.game_genre ?? null
  const coverSrc = squadCoverSrc(artKey, engine, artMode, artGenre)
  const tileSrc = squadTileSrc(artKey, engine, artMode, artGenre)
  const resolvedStyle = normalizeCardStyle(cardStyle ?? team?.card_style)
  const resolvedAccent = normalizeAccentColor(accentColor ?? team?.accent_color)
  const resolvedTagsText = formatListingTagsText(normalizeListingTags(listingTags ?? team?.listing_tags))
  const seats = team ? computeSquadSeats(team) : []
  const openRoles = seats.filter((seat) => !seat.filled)
  const rawLevel = team?.level.key?.trim().toLowerCase() ?? ""
  const levelKey = rawLevel === "all" || EXPERIENCE_STYLES[rawLevel] || EXPERIENCE_RANK[rawLevel] ? rawLevel : ""
  const styleKey = team?.teamVibe?.key?.trim().toLowerCase() ?? ""
  const styleLabel = styleKey ? (JAM_STYLE_STYLES[styleKey]?.label ?? team?.teamVibe?.label ?? styleKey) : ""
  const levelLabel = levelKey === "all" ? "Any level" : levelKey ? (EXPERIENCE_STYLES[levelKey]?.label ?? levelKey) : ""
  const safeDiscord = toSafeExternalUrl(discordLink)

  const rows: { label: string; value: ReactNode }[] = [
    {
      label: "Event",
      value: team ? (
        <JamTitleBlock team={team} className="inline-flex min-h-11 items-center text-base font-extrabold" />
      ) : (
        "Open project"
      ),
    },
  ]
  if (timeLabel) rows.push({ label: "Time left", value: timeLabel })
  rows.push({
    label: "Roles",
    value:
      openRoles.length === 0
        ? "Squad complete"
        : openRoles.map((seat) => ROLE_STYLES[seat.key]?.label ?? seat.label).join(", "),
  })
  if (styleLabel) rows.push({ label: "Style", value: styleLabel })
  if (levelLabel) rows.push({ label: "Level", value: levelLabel })

  return (
    <div data-squad-accent={resolvedAccent} className="flex min-w-0 flex-col gap-4">
      {resolvedStyle === "minimal" ? (
        <div className="h-1 w-full rounded-full bg-[var(--squad-accent)]" aria-hidden="true" />
      ) : (
        <div className="flex min-w-0 flex-col">
          <div className="relative h-32 w-full overflow-hidden rounded-2xl bg-muted/30">
            <img src={coverSrc} alt="" aria-hidden="true" className="size-full object-cover" />
          </div>
          <div className="relative z-10 -mt-8 ml-3 size-16 overflow-hidden rounded-2xl border-2 border-background bg-card">
            <img src={tileSrc} alt="" aria-hidden="true" className="size-full object-cover" />
          </div>
        </div>
      )}
      {resolvedTagsText ? (
        <p className="text-base text-muted-foreground [overflow-wrap:anywhere]">{resolvedTagsText}</p>
      ) : null}
      <SquadInfoBar
        team={team}
        engine={engine}
        language={language}
        jamStartDate={jamStartDate}
        jamEndDate={jamEndDate}
        createdAt={createdAt}
      />
      <dl className="flex min-w-0 flex-col divide-y divide-border/60 dark:divide-white/[0.07]">
        {rows.map((row) => (
          <div key={row.label} className="grid min-h-11 grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-3 py-2">
            <dt className="text-base text-muted-foreground">{row.label}</dt>
            <dd className="min-w-0 text-base font-bold text-foreground [overflow-wrap:anywhere]">{row.value}</dd>
          </div>
        ))}
      </dl>
      <div className="flex min-w-0 flex-col items-start gap-2">
        {safeDiscord ? <JoinSquadDiscordButton href={safeDiscord} label="Open Discord" className="w-full" /> : null}
        {claimSlot}
        {openCount > 0 && isOwner ? (
          <p className="text-base text-muted-foreground">
            {openCount} open seat{openCount === 1 ? "" : "s"}. Review applications in{" "}
            <Link
              prefetch={false}
              href={`/teams/${teamId}/manage`}
              className={cn(
                "inline-flex min-h-11 items-center font-bold text-teal underline-offset-4 hover:underline",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal",
              )}
            >
              Manage
            </Link>
            .
          </p>
        ) : null}
      </div>
    </div>
  )
}
