"use client"

import Link from "next/link"
import { Bookmark, CalendarDays, Clock, ExternalLink, UsersRound } from "lucide-react"
import {
  formatRecruitingSquads,
  jamCreateSquadHref,
  jamDetailHref,
  type JamRow,
} from "@/components/explore/jams-list"
import { formatJamDateRange, formatJamDuration, isJamLive } from "@/components/explore/jams-filters"
import { toSafeExternalUrl } from "@/lib/safe-url"
import { cn } from "@/lib/utils"

const BTN_BASE =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-4 text-base font-extrabold transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
const BTN_PRIMARY = cn(BTN_BASE, "border-teal bg-teal text-teal-foreground hover:bg-teal/90 active:opacity-90")
const BTN_SECONDARY = cn(
  BTN_BASE,
  "border-border/70 bg-background text-foreground hover:border-teal active:opacity-90 dark:border-white/[0.1]",
)
const LINK_ITCH =
  "inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-base font-bold text-muted-foreground transition-colors hover:text-foreground motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"

export function JamCard({
  jam,
  nowMs,
  saved = false,
  bookmarkPending = false,
  onToggleBookmark,
}: {
  jam: JamRow
  nowMs: number
  saved?: boolean
  bookmarkPending?: boolean
  onToggleBookmark?: (jam: JamRow) => void
}) {
  const live = isJamLive(jam, nowMs)
  const title = jam.title.trim() || "Untitled jam"
  const host = jam.host?.trim() || null
  const dateRange = formatJamDateRange(jam)
  const duration = formatJamDuration(jam)
  const safeUrl = toSafeExternalUrl(jam.url)
  const detailHref = jamDetailHref(jam)
  const recruitingLabel = formatRecruitingSquads(jam.recruiting_squads_count)
  const joinedCount = jam.joined_count ?? 0

  return (
    <article className="flex h-full min-w-0 flex-col justify-between gap-4 rounded-2xl border border-border/60 bg-card p-5 transition-colors hover:border-teal/50 dark:border-white/[0.08] dark:hover:border-teal/50">
      <div className="flex min-w-0 flex-col gap-2.5">
        {/* Flat status / date line — zero bordered pills, no redundant countdowns */}
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-base">
          {live ? (
            <>
              <span className="inline-flex items-center gap-2 font-extrabold text-foreground">
                <span aria-hidden className="size-2 shrink-0 rounded-full bg-destructive" />
                Live now
              </span>
              {dateRange !== "Dates TBA" ? (
                <>
                  <span aria-hidden className="text-muted-foreground/60">·</span>
                  <span className="font-semibold tabular-nums text-muted-foreground">{dateRange}</span>
                </>
              ) : null}
            </>
          ) : (
            <span className="inline-flex items-center gap-1.5 font-bold tabular-nums text-teal">
              <CalendarDays className="size-4 shrink-0" aria-hidden />
              {dateRange}
            </span>
          )}
        </div>

        {/* Jam title + optional host */}
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="text-balance text-lg font-extrabold leading-snug text-foreground [overflow-wrap:anywhere]">
            <Link
              href={detailHref}
              className="rounded-md transition-colors hover:text-teal hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
            >
              {title}
            </Link>
          </h3>
          {host ? (
            <p className="truncate text-base text-muted-foreground">
              Hosted by {host}
            </p>
          ) : null}
        </div>

        {/* Flat inline passive metadata */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-base text-muted-foreground">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 tabular-nums",
              jam.recruiting_squads_count > 0 ? "font-bold text-foreground" : "text-muted-foreground",
            )}
          >
            <UsersRound className="size-4 shrink-0 text-teal" aria-hidden />
            {recruitingLabel}
          </span>
          {duration ? (
            <>
              <span aria-hidden className="text-muted-foreground/60">·</span>
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <Clock className="size-4 shrink-0" aria-hidden />
                {duration}
              </span>
            </>
          ) : null}
          {joinedCount > 0 ? (
            <>
              <span aria-hidden className="text-muted-foreground/60">·</span>
              <span className="tabular-nums">{joinedCount.toLocaleString("en")} joined</span>
            </>
          ) : null}
        </div>
      </div>

      {/* Action row — all targets >= 44 px */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Link href={detailHref} className={BTN_PRIMARY}>
          View jam
        </Link>
        <Link href={jamCreateSquadHref(title)} className={BTN_SECONDARY}>
          Create a squad
        </Link>
        {onToggleBookmark ? (
          <button
            type="button"
            aria-pressed={saved}
            aria-label={saved ? `Remove ${title} from saved jams` : `Save ${title}`}
            disabled={bookmarkPending}
            onClick={() => onToggleBookmark(jam)}
            className={cn(
              BTN_SECONDARY,
              "px-3",
              saved && "border-teal bg-teal/10 text-foreground",
            )}
          >
            <Bookmark className={cn("size-4 shrink-0", saved && "fill-current text-teal")} aria-hidden />
            <span>{saved ? "Saved" : "Save"}</span>
          </button>
        ) : null}
        {safeUrl ? (
          <a
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(LINK_ITCH, "ml-auto")}
            aria-label={`${title} on itch.io (opens in a new tab)`}
          >
            itch.io
            <ExternalLink className="size-4 shrink-0" aria-hidden />
          </a>
        ) : null}
      </div>
    </article>
  )
}
