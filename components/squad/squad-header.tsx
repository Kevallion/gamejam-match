"use client"

import type { ReactNode } from "react"
import { Globe, UsersRound } from "lucide-react"
import { Card } from "@/components/ui/card"
import { AppIcon } from "@/components/ui/app-icon"
import { ICON } from "@/lib/icons"
import { FLEXIBLE_DATES_LABEL, formatListingDatesLabel, listingHasRealJamDates } from "@/lib/listing-dates"
import { JamTitleBlock, type TeamCardData } from "@/components/team-card"
import { JamStatusBadge } from "@/components/jam-status-badge"
import { JamDatesChip } from "@/components/jam-dates-chip"
import { TagLabel } from "@/components/tag-icon"
import { getJamListingStatus, type JamListingStatus } from "@/lib/jam-calendar-status"
import { formatJamCalendarDate, utcCalendarDayEndMs, utcCalendarDayStartMs } from "@/lib/jam-date-utc"
import { languageOptionLabel } from "@/lib/constants"
import { cn } from "@/lib/utils"

const DAY_MS = 86_400_000

export type SquadJamProgress = { day: number; totalDays: number; daysLeft: number }

/** "Day N of M" for a live jam, on the same UTC calendar days as getJamListingStatus. */
export function computeJamProgress(
  startIso: string | null | undefined,
  endIso: string | null | undefined,
  nowMs: number,
): SquadJamProgress | null {
  if (!startIso || !endIso) return null
  const start = utcCalendarDayStartMs(startIso)
  const end = utcCalendarDayEndMs(endIso)
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null
  if (nowMs < start || nowMs > end) return null
  const totalDays = Math.max(1, Math.round((end - start) / DAY_MS))
  const day = Math.min(totalDays, Math.floor((nowMs - start) / DAY_MS) + 1)
  return { day, totalDays, daysLeft: totalDays - day }
}

/** Squad space copy is sentence case; the shared card labels stay as they are. */
export function squadStatus(status: JamListingStatus): JamListingStatus {
  if (status.phase === "live") return { ...status, label: "Live now" }
  if (status.phase === "ended") return { ...status, label: "Jam ended" }
  return status
}

function countdownLabel(progress: SquadJamProgress | null): string | null {
  if (!progress) return null
  if (progress.daysLeft <= 0) return "Last day"
  return progress.daysLeft === 1 ? "1 day left" : `${progress.daysLeft} days left`
}

type SquadHeaderProps = {
  squadName: string
  gameName: string
  team: TeamCardData | null
  engine: string
  language: string
  jamStartDate: string | null
  jamEndDate: string | null
  createdAt: string | null
  /** null until the client clock is read (no status before hydration). */
  nowMs: number | null
  /** Owner-only claim control, shown next to "Jam ended". */
  claimSlot?: ReactNode
  actions: ReactNode
  /** lg+ only: back link at the start of the hero band. */
  backSlot?: ReactNode
  /** Mobile-only tab bar, rendered at the bottom of the sticky hero (below lg). */
  mobileTabs?: ReactNode
}

export function SquadHeader({
  squadName,
  gameName,
  team,
  jamStartDate,
  jamEndDate,
  createdAt,
  nowMs,
  claimSlot,
  actions,
  backSlot,
  mobileTabs,
}: SquadHeaderProps) {
  const status =
    nowMs !== null ? getJamListingStatus(jamStartDate, jamEndDate, { createdAtIso: createdAt, nowMs }) : null
  const progress = nowMs !== null && status?.phase === "live" ? computeJamProgress(jamStartDate, jamEndDate, nowMs) : null
  const countdown = countdownLabel(progress)
  const endLabel = progress ? formatJamCalendarDate(jamEndDate) : null
  const percent = progress ? Math.round((progress.day / progress.totalDays) * 100) : 0

  return (
    <Card
      className={cn(
        "gap-4 rounded-2xl border-border/50 p-4 sm:p-6",
        // Below lg: a compact, flat sticky hero (no frame), name first, then one status line.
        "max-lg:gap-2 max-lg:rounded-none max-lg:border-0 max-lg:bg-transparent max-lg:px-0 max-lg:pb-0 max-lg:pt-2",
        // lg+: a full-width hero band, no frame, closed by a rule. Row 1: back, name, actions.
        // Row 2: status, countdown, jam, progress (or the owner's claim once the jam has ended).
        "lg:grid lg:grid-cols-[auto_minmax(0,1fr)_auto] lg:items-center lg:gap-x-4 lg:gap-y-2 lg:rounded-none lg:border-0 lg:border-b lg:border-border lg:bg-transparent lg:px-0 lg:pb-4 lg:pt-2",
      )}
    >
      {backSlot ? <div className="max-lg:hidden lg:col-start-1 lg:row-start-1">{backSlot}</div> : null}

      {status ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2 max-lg:order-2 lg:col-span-2 lg:col-start-2 lg:row-start-2 lg:gap-x-4">
          <JamStatusBadge status={squadStatus(status)} />
          {countdown ? <span className="text-base font-semibold text-foreground">{countdown}</span> : null}
          {status.phase === "ended" ? claimSlot : null}
          <span className="min-w-0 max-lg:hidden">
            {team ? (
              <JamTitleBlock
                team={team}
                className="inline-flex min-h-11 items-center text-base font-semibold [overflow-wrap:anywhere]"
              />
            ) : (
              <span className="text-base text-muted-foreground [overflow-wrap:anywhere]">{gameName}</span>
            )}
          </span>
          {progress ? (
            <div
              role="progressbar"
              aria-label={`Jam progress, day ${progress.day} of ${progress.totalDays}`}
              aria-valuemin={1}
              aria-valuemax={progress.totalDays}
              aria-valuenow={progress.day}
              className="h-2 min-w-16 flex-1 overflow-hidden rounded-full border border-border/60 bg-muted lg:max-w-64"
            >
              <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
            </div>
          ) : null}
          {progress ? (
            <span className="text-base text-muted-foreground tabular-nums max-lg:hidden">
              Day {progress.day} of {progress.totalDays}
              {endLabel ? ` \u00b7 ends ${endLabel}` : ""}
            </span>
          ) : null}
        </div>
      ) : null}

      <div className="min-w-0 max-lg:order-1 lg:col-start-2 lg:row-start-1">
        <h1 className="text-balance break-words text-3xl font-extrabold tracking-tight text-foreground [overflow-wrap:anywhere] max-lg:line-clamp-2 max-lg:text-2xl md:text-4xl lg:line-clamp-2 lg:text-3xl">
          {squadName}
        </h1>
      </div>

      <div className="min-w-0 max-lg:hidden lg:col-start-3 lg:row-start-1 lg:max-w-[32rem]">{actions}</div>

      {mobileTabs ? <div className="max-lg:order-3 lg:hidden">{mobileTabs}</div> : null}
    </Card>
  )
}

type SquadInfoRowsProps = Pick<
  SquadHeaderProps,
  "gameName" | "team" | "engine" | "language" | "jamStartDate" | "jamEndDate" | "createdAt" | "nowMs"
>

/** Mobile "Squad" tab: the jam facts as divided rows instead of chips in a card. */
export function SquadInfoRows({
  gameName,
  team,
  engine,
  language,
  jamStartDate,
  jamEndDate,
  createdAt,
  nowMs,
}: SquadInfoRowsProps) {
  const status =
    nowMs !== null ? getJamListingStatus(jamStartDate, jamEndDate, { createdAtIso: createdAt, nowMs }) : null
  const progress = nowMs !== null && status?.phase === "live" ? computeJamProgress(jamStartDate, jamEndDate, nowMs) : null
  const endLabel = progress ? formatJamCalendarDate(jamEndDate) : null
  const membersLabel =
    team && team.maxMembers >= team.members
      ? `${team.members} of ${team.maxMembers}`
      : team
        ? String(team.members)
        : null

  const rows: { label: string; value: ReactNode }[] = [
    {
      label: "Jam",
      value: team ? (
        <JamTitleBlock
          team={team}
          className="inline-flex min-h-11 items-center text-base font-semibold [overflow-wrap:anywhere]"
        />
      ) : (
        <span className="[overflow-wrap:anywhere]">{gameName}</span>
      ),
    },
    {
      label: "Dates",
      value: <JamDatesChip jamStartDate={jamStartDate} jamEndDate={jamEndDate} createdAt={createdAt} wrapLabel />,
    },
  ]
  if (progress) {
    rows.push({
      label: "Progress",
      value: `Day ${progress.day} of ${progress.totalDays}${endLabel ? ` \u00b7 ends ${endLabel}` : ""}`,
    })
  }
  if (engine) rows.push({ label: "Engine", value: <TagLabel kind="engine" value={engine} size="xs" wrap /> })
  if (language) rows.push({ label: "Language", value: languageOptionLabel(language) })
  if (membersLabel) rows.push({ label: "Members", value: membersLabel })

  return (
    <dl className="divide-y divide-border/60 border-b border-border/60">
      {rows.map((row) => (
        <div key={row.label} className="grid min-h-12 grid-cols-[6rem_minmax(0,1fr)] items-center gap-4 py-2">
          <dt className="text-base text-muted-foreground">{row.label}</dt>
          <dd className="min-w-0 text-base text-foreground [overflow-wrap:anywhere]">{row.value}</dd>
        </div>
      ))}
    </dl>
  )
}

type SquadFactTilesProps = Pick<
  SquadHeaderProps,
  "team" | "engine" | "language" | "jamStartDate" | "jamEndDate" | "createdAt"
> & { className?: string }

const FACT_TILE = "flex min-h-12 min-w-0 items-center gap-3 rounded-xl bg-muted/50 px-3 py-2"

/**
 * Desktop side panel: the jam facts as small tiles read at a glance (dates, engine with its logo,
 * language, seats with a gauge) instead of label / value rows. Long values wrap inside their tile.
 */
export function SquadFactTiles({ team, engine, language, jamStartDate, jamEndDate, createdAt, className }: SquadFactTilesProps) {
  const datesLabel = listingHasRealJamDates(jamStartDate, jamEndDate, createdAt)
    ? formatListingDatesLabel(jamStartDate, jamEndDate, createdAt)
    : FLEXIBLE_DATES_LABEL
  const seatsTotal = team && team.maxMembers >= team.members ? team.maxMembers : null
  const filled = team?.members ?? 0
  const open = seatsTotal !== null ? Math.max(0, seatsTotal - filled) : 0
  const pair = Boolean(engine) && Boolean(language)

  return (
    <div className={cn("grid grid-cols-2 gap-2", className)}>
      <div className={cn(FACT_TILE, "col-span-2")}>
        <AppIcon icon={ICON.dates} size="md" tone="teal" />
        <p className="min-w-0 text-base font-semibold text-foreground [overflow-wrap:anywhere]">
          <span className="sr-only">Dates: </span>
          {datesLabel}
        </p>
      </div>
      {engine ? (
        <div className={cn(FACT_TILE, !pair && "col-span-2")}>
          <span className="sr-only">Engine: </span>
          <TagLabel kind="engine" value={engine} size="xs" wrap />
        </div>
      ) : null}
      {language ? (
        <div className={cn(FACT_TILE, !pair && "col-span-2")}>
          <Globe className="sr-only" aria-hidden />
          <span className="sr-only">Language: </span>
          <TagLabel kind="language" value={language} size="xs" wrap />
        </div>
      ) : null}
      {team ? (
        <div className={cn(FACT_TILE, "col-span-2 items-start")}>
          <UsersRound className="mt-0.5 size-5 shrink-0 text-teal" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold text-foreground">
              {seatsTotal !== null ? `${filled}/${seatsTotal}` : filled} {filled === 1 ? "member" : "members"}
              {seatsTotal !== null && open > 0 ? (
                <span className="font-normal text-muted-foreground">
                  {" \u00b7 "}
                  {open} open {open === 1 ? "seat" : "seats"}
                </span>
              ) : null}
            </p>
            {seatsTotal !== null && seatsTotal <= 12 ? (
              <div role="img" aria-label={`${filled} of ${seatsTotal} seats filled`} className="mt-2 flex gap-1">
                {Array.from({ length: seatsTotal }, (_, i) => (
                  <span
                    key={i}
                    className={cn("h-2 min-w-0 flex-1 rounded-full", i < filled ? "bg-primary" : "border border-border bg-transparent")}
                  />
                ))}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  )
}
