"use client"

import { useState, type ReactNode } from "react"
import { CalendarDays, UsersRound } from "lucide-react"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { TagMark, engineHasMark } from "@/components/tag-icon"
import { LANGUAGE_ISO, LANGUAGE_OPTION_VALUE_ALIASES, engineOptionLabel, languageOptionLabel } from "@/lib/constants"
import { FLEXIBLE_DATES_LABEL, formatListingDatesLabel, listingHasRealJamDates } from "@/lib/listing-dates"
import type { TeamCardData } from "@/components/team-card"
import { cn } from "@/lib/utils"

/**
 * Tooltip that also opens on tap (Radix tooltips ignore touch) and on keyboard focus.
 * The trigger is a real button, so it is in the tab order and carries the aria-label.
 */
function TouchTooltip({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          onPointerEnter={(event) => {
            if (event.pointerType === "mouse") setOpen(true)
          }}
          onPointerLeave={(event) => {
            if (event.pointerType === "mouse") setOpen(false)
          }}
          onFocus={(event) => {
            if (event.currentTarget.matches(":focus-visible")) setOpen(true)
          }}
          onBlur={() => setOpen(false)}
          className={cn(
            "inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-full",
            "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
            className,
          )}
        >
          {children}
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="bottom"
        align="center"
        role="tooltip"
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
        className="w-auto max-w-64 rounded-md border-0 bg-foreground px-3 py-1.5 text-base text-background [overflow-wrap:anywhere]"
      >
        {label}
      </PopoverContent>
    </Popover>
  )
}

function engineInitials(label: string): string {
  const words = label.replace(/[^\p{L}\p{N} ]+/gu, " ").split(/\s+/).filter(Boolean)
  if (words.length === 0) return "?"
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return words
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase()
}

function languageCode(value: string): string {
  const key = value.trim().toLowerCase()
  const canonical = LANGUAGE_OPTION_VALUE_ALIASES[key] ?? key
  return LANGUAGE_ISO[canonical] ?? canonical.slice(0, 2).toUpperCase()
}

const FACT = "inline-flex shrink-0 items-center gap-1.5 text-base font-semibold text-foreground"

export type SquadInfoBarProps = {
  team: TeamCardData | null
  engine: string
  language: string
  jamStartDate: string | null
  jamEndDate: string | null
  createdAt: string | null
  className?: string
}

/**
 * SQUAD-INFOBAR: the squad facts (dates, engine logo, language code, seats) as ONE horizontal row
 * in the hero, under the Live now / days left / progress row. Wraps on small screens.
 */
export function SquadInfoBar({ team, engine, language, jamStartDate, jamEndDate, createdAt, className }: SquadInfoBarProps) {
  const datesLabel = listingHasRealJamDates(jamStartDate, jamEndDate, createdAt)
    ? formatListingDatesLabel(jamStartDate, jamEndDate, createdAt)
    : FLEXIBLE_DATES_LABEL
  const seatsTotal = team && team.maxMembers >= team.members ? team.maxMembers : null
  const filled = team?.members ?? 0
  const engineLabel = engine ? engineOptionLabel(engine) || engine : ""
  const languageLabel = language ? languageOptionLabel(language) || language : ""

  return (
    <ul
      aria-label="Squad facts"
      className={cn("flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2", className)}
    >
      <li className={FACT}>
        <CalendarDays className="size-4 shrink-0 text-teal" aria-hidden />
        <span className="sr-only">Dates: </span>
        <span className="min-w-0 [overflow-wrap:anywhere]">{datesLabel}</span>
      </li>
      {engine ? (
        <li className={FACT}>
          <TouchTooltip label={`Engine: ${engineLabel}`} className="min-h-11 min-w-0 gap-1.5 rounded-lg px-1">
            {engineHasMark(engine) ? (
              <TagMark kind="engine" value={engine} size="xs" />
            ) : (
              <span aria-hidden className="text-base font-extrabold text-muted-foreground">
                {engineInitials(engineLabel)}
              </span>
            )}
            <span className="text-base font-semibold text-foreground">{engineLabel}</span>
          </TouchTooltip>
        </li>
      ) : null}
      {language ? (
        <li className={FACT}>
          <TouchTooltip label={`Language: ${languageLabel}`} className="min-h-11 min-w-0 gap-1.5 rounded-lg px-1 text-base font-semibold text-foreground">
            <span aria-hidden className="font-extrabold text-teal">{languageCode(language)}</span>
            <span>{languageLabel}</span>
          </TouchTooltip>
        </li>
      ) : null}
      {team ? (
        <li className={FACT}>
          <UsersRound className="size-4 shrink-0 text-teal" aria-hidden />
          <span className="tabular-nums">
            {seatsTotal !== null ? `${filled}/${seatsTotal}` : filled}
            <span className="sr-only"> {filled === 1 ? "member" : "members"}</span>
          </span>
          {seatsTotal !== null && seatsTotal <= 12 ? (
            <span role="img" aria-label={`${filled} of ${seatsTotal} seats filled`} className="flex w-16 gap-0.5">
              {Array.from({ length: seatsTotal }, (_, i) => (
                <span
                  key={i}
                  className={cn("h-2 min-w-0 flex-1 rounded-full", i < filled ? "bg-primary" : "border border-border bg-transparent")}
                />
              ))}
            </span>
          ) : null}
        </li>
      ) : null}
    </ul>
  )
}