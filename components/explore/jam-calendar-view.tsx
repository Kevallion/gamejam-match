"use client"

import { useMemo, useState, useSyncExternalStore } from "react"
import Link from "next/link"
import { Bookmark, ChevronLeft, ChevronRight } from "lucide-react"
import { jamDetailHref, type JamRow } from "@/components/explore/jams-list"
import { cn } from "@/lib/utils"

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const
const MONTH_FMT = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" })
const DAY_FMT = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric" })

const NAV_BTN =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl border border-border/70 bg-background px-3 text-base font-bold text-foreground transition-colors hover:border-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal dark:border-white/[0.1]"

function formatLocalTimezoneLabel(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
    const offsetMin = -new Date().getTimezoneOffset()
    const sign = offsetMin >= 0 ? "+" : "-"
    const abs = Math.abs(offsetMin)
    const hours = Math.floor(abs / 60)
    const mins = abs % 60
    const offset = mins === 0 ? `UTC${sign}${hours}` : `UTC${sign}${hours}:${String(mins).padStart(2, "0")}`
    return `${tz} (${offset})`
  } catch {
    return "UTC"
  }
}

function dayKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

function monthStartOf(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

export type JamCalendarViewProps = {
  jams: JamRow[]
  savedSlugs?: ReadonlySet<string>
  initialMonthIso?: string
}

export function JamCalendarView({ jams, savedSlugs, initialMonthIso }: JamCalendarViewProps) {
  const [monthStart, setMonthStart] = useState<Date>(() => {
    if (initialMonthIso) {
      const parsed = new Date(initialMonthIso)
      if (Number.isFinite(parsed.getTime())) return monthStartOf(parsed)
    }
    return monthStartOf(new Date())
  })
  const tzLabel = useSyncExternalStore(
    () => () => {},
    formatLocalTimezoneLabel,
    () => "UTC",
  )

  const year = monthStart.getFullYear()
  const month = monthStart.getMonth()
  const monthLabel = MONTH_FMT.format(monthStart)
  const todayKey = dayKey(new Date())

  const { cells, monthAgenda, nextJamMonth } = useMemo(() => {
    const firstDay = new Date(year, month, 1)
    const daysInMonth = new Date(year, month + 1, 0).getDate()
    // Monday = 0 ... Sunday = 6
    const leadingEmpty = (firstDay.getDay() + 6) % 7

    const jamsByDay = new Map<string, JamRow[]>()
    const agendaItems: { date: Date; jam: JamRow }[] = []
    let earliestOther: Date | null = null

    for (const jam of jams) {
      if (!jam.starts_at) continue
      const start = new Date(jam.starts_at)
      if (!Number.isFinite(start.getTime())) continue
      if (start.getFullYear() === year && start.getMonth() === month) {
        const key = dayKey(start)
        const list = jamsByDay.get(key) ?? []
        list.push(jam)
        jamsByDay.set(key, list)
        agendaItems.push({ date: start, jam })
      } else if (!earliestOther || start.getTime() < earliestOther.getTime()) {
        earliestOther = start
      }
    }

    agendaItems.sort((a, b) => a.date.getTime() - b.date.getTime())

    const gridCells: { key: string; day: number | null; jams: JamRow[] }[] = []
    for (let i = 0; i < leadingEmpty; i++) {
      gridCells.push({ key: `empty-start-${i}`, day: null, jams: [] })
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const date = new Date(year, month, d)
      const k = dayKey(date)
      gridCells.push({ key: k, day: d, jams: jamsByDay.get(k) ?? [] })
    }
    while (gridCells.length % 7 !== 0) {
      gridCells.push({ key: `empty-end-${gridCells.length}`, day: null, jams: [] })
    }

    return {
      cells: gridCells,
      monthAgenda: agendaItems,
      nextJamMonth: earliestOther ? monthStartOf(earliestOther) : null,
    }
  }, [jams, month, year])

  const stepMonth = (delta: number) => {
    setMonthStart((prev) => new Date(prev.getFullYear(), prev.getMonth() + delta, 1))
  }

  return (
    <div className="flex min-w-0 flex-col gap-4" data-jam-calendar="">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-3 dark:border-white/[0.07]">
        <div className="min-w-0">
          <h3 className="text-xl font-extrabold tabular-nums text-foreground">{monthLabel}</h3>
          <p className="text-base text-muted-foreground" data-calendar-tz="">
            Start dates shown in {tzLabel}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            aria-label="Previous month"
            onClick={() => stepMonth(-1)}
            className={NAV_BTN}
          >
            <ChevronLeft className="size-4" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => setMonthStart(monthStartOf(new Date()))}
            className={NAV_BTN}
          >
            Today
          </button>
          <button
            type="button"
            aria-label="Next month"
            onClick={() => stepMonth(1)}
            className={NAV_BTN}
          >
            <ChevronRight className="size-4" aria-hidden />
          </button>
        </div>
      </div>

      {/* Desktop 7-column month grid */}
      <div className="hidden min-w-0 md:block">
        <div className="grid grid-cols-7 border-b border-border/60 pb-2 text-left text-base font-bold text-muted-foreground dark:border-white/[0.07]">
          {WEEKDAYS.map((day) => (
            <div key={day} className="px-2">
              {day}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 divide-x divide-y divide-border/60 border-b border-x border-border/60 dark:divide-white/[0.07] dark:border-white/[0.07]">
          {cells.map((cell) => {
            const isToday = cell.key === todayKey
            return (
              <div
                key={cell.key}
                className={cn(
                  "flex min-h-28 min-w-0 flex-col gap-1.5 p-2",
                  cell.day === null && "bg-muted/20",
                )}
              >
                {cell.day !== null ? (
                  <span
                    className={cn(
                      "inline-flex size-7 items-center justify-center rounded-full text-base font-bold tabular-nums",
                      isToday ? "bg-teal text-teal-foreground" : "text-muted-foreground",
                    )}
                  >
                    {cell.day}
                  </span>
                ) : null}
                {cell.jams.slice(0, 3).map((jam) => {
                  const slugKey = (jam.slug ?? jam.id).toLowerCase()
                  const isSaved = savedSlugs?.has(slugKey) ?? false
                  return (
                    <Link
                      key={jam.id}
                      href={jamDetailHref(jam)}
                      className="flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-sm font-bold text-foreground transition-colors hover:bg-muted/60 hover:text-teal focus-visible:outline-2 focus-visible:outline-teal"
                    >
                      {jam.is_live ? (
                        <span aria-hidden className="size-2 shrink-0 rounded-full bg-destructive" />
                      ) : (
                        <span aria-hidden className="size-2 shrink-0 rounded-full bg-teal" />
                      )}
                      <span className="truncate">{jam.title}</span>
                      {isSaved ? (
                        <Bookmark className="ml-auto size-3.5 shrink-0 fill-current text-teal" aria-label="Saved" />
                      ) : null}
                    </Link>
                  )
                })}
                {cell.jams.length > 3 ? (
                  <span className="px-1.5 text-sm font-bold tabular-nums text-muted-foreground">
                    +{cell.jams.length - 3} more
                  </span>
                ) : null}
              </div>
            )
          })}
        </div>
      </div>

      {/* Mobile agenda list (< md) for zero horizontal overflow at 390 px */}
      <div className="min-w-0 md:hidden">
        {monthAgenda.length === 0 ? null : (
          <ul className="divide-y divide-border/60 border-y border-border/60 dark:divide-white/[0.07] dark:border-white/[0.07]">
            {monthAgenda.map(({ date, jam }) => {
              const slugKey = (jam.slug ?? jam.id).toLowerCase()
              const isSaved = savedSlugs?.has(slugKey) ?? false
              return (
                <li key={jam.id} className="min-w-0">
                  <Link
                    href={jamDetailHref(jam)}
                    className="flex min-h-12 items-center justify-between gap-3 py-3 transition-colors hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-teal"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-base font-extrabold text-foreground">{jam.title}</p>
                      <p className="text-base tabular-nums text-muted-foreground">
                        {DAY_FMT.format(date)}
                        {jam.is_live ? " · Live now" : ""}
                      </p>
                    </div>
                    {isSaved ? (
                      <Bookmark className="size-4 shrink-0 fill-current text-teal" aria-label="Saved" />
                    ) : null}
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {monthAgenda.length === 0 ? (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 py-4">
          <p className="text-base text-muted-foreground">
            No jams scheduled to start in {monthLabel}.
          </p>
          {nextJamMonth ? (
            <button
              type="button"
              onClick={() => setMonthStart(nextJamMonth)}
              className={NAV_BTN}
            >
              Jump to {MONTH_FMT.format(nextJamMonth)}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
