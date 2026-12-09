"use client"

import type { ReactNode } from "react"
import { Globe, UsersRound } from "lucide-react"
import { Card } from "@/components/ui/card"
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
function squadStatus(status: JamListingStatus): JamListingStatus {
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
  /** Mobile-only tab bar, rendered at the bottom of the sticky hero (below lg). */
  mobileTabs?: ReactNode
}

export function SquadHeader({
  squadName,
  gameName,
  team,
  engine,
  language,
  jamStartDate,
  jamEndDate,
  createdAt,
  nowMs,
  claimSlot,
  actions,
  mobileTabs,
}: SquadHeaderProps) {
  const status =
    nowMs !== null ? getJamListingStatus(jamStartDate, jamEndDate, { createdAtIso: createdAt, nowMs }) : null
  const progress = nowMs !== null && status?.phase === "live" ? computeJamProgress(jamStartDate, jamEndDate, nowMs) : null
  const countdown = countdownLabel(progress)
  const endLabel = progress ? formatJamCalendarDate(jamEndDate) : null
  const membersLabel =
    team && team.maxMembers >= team.members
      ? `${team.members} of ${team.maxMembers} members`
      : team
        ? `${team.members} members`
        : null

  const percent = progress ? Math.round((progress.day / progress.totalDays) * 100) : 0

  return (
    <Card
      className={cn(
        "gap-4 rounded-2xl border-border/50 p-4 sm:p-6",
        // Below lg: a compact, flat sticky hero (no frame), name first, then one status line.
        "max-lg:gap-2 max-lg:rounded-none max-lg:border-0 max-lg:bg-transparent max-lg:px-0 max-lg:pb-0 max-lg:pt-2",
      )}
    >
      {status ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2 max-lg:order-2">
          <JamStatusBadge status={squadStatus(status)} />
          {countdown ? <span className="text-base font-semibold text-foreground">{countdown}</span> : null}
          {status.phase === "ended" ? claimSlot : null}
          {progress ? (
            <div
              role="progressbar"
              aria-label={`Jam progress, day ${progress.day} of ${progress.totalDays}`}
              aria-valuemin={1}
              aria-valuemax={progress.totalDays}
              aria-valuenow={progress.day}
              className="h-2 min-w-16 flex-1 overflow-hidden rounded-full border border-border/60 bg-muted lg:hidden"
            >
              <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="min-w-0 max-lg:order-1">
        <h1 className="text-balance break-words text-3xl font-extrabold tracking-tight text-foreground [overflow-wrap:anywhere] max-lg:line-clamp-2 max-lg:text-2xl md:text-4xl">
          {squadName}
        </h1>
        <div className="max-lg:hidden">
          {team ? (
            <JamTitleBlock
              team={team}
              className="inline-flex min-h-11 items-center text-base font-semibold [overflow-wrap:anywhere]"
            />
          ) : (
            <p className="text-base text-muted-foreground [overflow-wrap:anywhere]">{gameName}</p>
          )}
        </div>
      </div>

      {progress ? (
        <div className="space-y-2 max-lg:hidden">
          <div
            role="progressbar"
            aria-label="Jam progress"
            aria-valuemin={1}
            aria-valuemax={progress.totalDays}
            aria-valuenow={progress.day}
            className="h-2 overflow-hidden rounded-full border border-border/60 bg-muted"
          >
            <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
          </div>
          <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-base text-muted-foreground">
            <span>
              Day {progress.day} of {progress.totalDays}
            </span>
            {endLabel ? <span>Ends {endLabel}</span> : null}
          </div>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 max-lg:hidden">
        <JamDatesChip jamStartDate={jamStartDate} jamEndDate={jamEndDate} createdAt={createdAt} wrapLabel />
        {engine ? <TagLabel kind="engine" value={engine} size="xs" /> : null}
        <span className="inline-flex items-center gap-2 text-base text-muted-foreground">
          <Globe className="size-4 text-teal" aria-hidden />
          {languageOptionLabel(language)}
        </span>
        {membersLabel ? (
          <span className="inline-flex items-center gap-2 text-base text-muted-foreground">
            <UsersRound className="size-4" aria-hidden />
            {membersLabel}
          </span>
        ) : null}
      </div>

      <div className="max-lg:hidden">{actions}</div>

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
  if (engine) rows.push({ label: "Engine", value: <TagLabel kind="engine" value={engine} size="xs" /> })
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
