"use client"

import Link from "next/link"
import { Cpu, Flame, Hand, Radio, UsersRound } from "lucide-react"
import { TagMark } from "@/components/tag-icon"
import { shortLanguageCode } from "@/components/team-card"
import { ENGINE_OPTIONS, LANGUAGE_OPTIONS, ROLE_OPTIONS } from "@/lib/constants"
import type { ExploreFilterCounts, TeamSort } from "@/components/team-grid"
import { cn } from "@/lib/utils"

export type ExploreFiltersV4Props = {
  role: string
  engine: string
  language: string
  sort: TeamSort
  hasActiveFilters: boolean
  counts?: ExploreFilterCounts | null
  jammersCount?: number | null
  jamsCount?: number | null
  onRoleChange: (val: string) => void
  onEngineChange: (val: string) => void
  onLanguageChange: (val: string) => void
  onSortChange: (val: TeamSort) => void
  onReset: () => void
  onSelectDone?: () => void
}

const RAIL_ROW =
  "flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-base transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"

function FilterCount({ value }: { value: number | null | undefined }) {
  if (value == null) return null
  return (
    <span className="ml-auto shrink-0 text-base font-bold tabular-nums text-muted-foreground">
      {value}
    </span>
  )
}

/**
 * Unboxed Explore left filter rail aligned with JamsFilterRail (Anti-AI UI + DS-1).
 * Used in the desktop sidebar (>= 1024 px) and inside the mobile filter drawer (< 1024 px).
 */
export function ExploreFiltersV4({
  role,
  engine,
  language,
  sort,
  hasActiveFilters,
  counts,
  jammersCount,
  jamsCount,
  onRoleChange,
  onEngineChange,
  onLanguageChange,
  onSortChange,
  onReset,
  onSelectDone,
}: ExploreFiltersV4Props) {
  const toggle = (current: string, value: string, onChange: (v: string) => void) => {
    onChange(current === value ? "all" : value)
    onSelectDone?.()
  }

  const allSquadsActive = !hasActiveFilters && sort !== "spots"
  const recruitingActive = !hasActiveFilters && sort === "spots"

  return (
    <div className="flex min-w-0 flex-col divide-y divide-border/60 dark:divide-white/[0.07]">
      {/* Browse */}
      <div className="flex flex-col gap-1 pb-5" role="group" aria-label="Browse">
        <div className="mb-1 flex items-center justify-between px-3">
          <p className="text-base font-extrabold text-foreground">Browse</p>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={() => {
                onReset()
                onSelectDone?.()
              }}
              className="inline-flex min-h-11 items-center rounded-lg px-2 text-base font-bold text-teal underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
            >
              Reset
            </button>
          ) : null}
        </div>
        <button
          type="button"
          aria-pressed={allSquadsActive}
          onClick={() => {
            onReset()
            onSortChange("starting")
            onSelectDone?.()
          }}
          className={cn(
            RAIL_ROW,
            allSquadsActive
              ? "bg-teal/15 font-extrabold text-foreground"
              : "font-semibold text-muted-foreground hover:bg-muted/50 hover:text-foreground",
          )}
        >
          <UsersRound className="size-4 shrink-0 text-teal" aria-hidden />
          <span className="min-w-0 flex-1 truncate">All squads</span>
          <FilterCount value={counts?.all} />
        </button>
        <button
          type="button"
          aria-pressed={recruitingActive}
          onClick={() => {
            onReset()
            onSortChange("spots")
            onSelectDone?.()
          }}
          className={cn(
            RAIL_ROW,
            recruitingActive
              ? "bg-teal/15 font-extrabold text-foreground"
              : "font-semibold text-muted-foreground hover:bg-muted/50 hover:text-foreground",
          )}
        >
          <Flame className="size-4 shrink-0 text-amber-ink" aria-hidden />
          <span className="min-w-0 flex-1 truncate">Recruiting now</span>
          <FilterCount value={counts?.recruiting} />
        </button>
        <Link
          href="/teams?tab=jams"
          onClick={() => onSelectDone?.()}
          className={cn(
            RAIL_ROW,
            "font-semibold text-muted-foreground hover:bg-muted/50 hover:text-foreground",
          )}
        >
          <Radio className="size-4 shrink-0 text-pink" aria-hidden />
          <span className="min-w-0 flex-1 truncate">Live jams</span>
          <FilterCount value={jamsCount} />
        </Link>
        <Link
          href="/teams?tab=jammers"
          onClick={() => onSelectDone?.()}
          className={cn(
            RAIL_ROW,
            "font-semibold text-muted-foreground hover:bg-muted/50 hover:text-foreground",
          )}
        >
          <Hand className="size-4 shrink-0 text-lavender" aria-hidden />
          <span className="min-w-0 flex-1 truncate">Available jammers</span>
          <FilterCount value={jammersCount} />
        </Link>
      </div>

      {/* Role needed */}
      <div className="flex flex-col gap-1 py-5" role="group" aria-label="Role needed">
        <p className="mb-1 px-3 text-base font-extrabold text-foreground">Role needed</p>
        {ROLE_OPTIONS.map((opt) => {
          const active = role === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={active}
              onClick={() => toggle(role, opt.value, onRoleChange)}
              className={cn(
                RAIL_ROW,
                active
                  ? "bg-teal/15 font-extrabold text-foreground"
                  : "font-semibold text-muted-foreground hover:bg-muted/50 hover:text-foreground",
              )}
            >
              <TagMark kind="role" value={opt.value} size="xs" />
              <span className="min-w-0 flex-1 truncate">{opt.label}</span>
              <FilterCount value={counts ? (counts.roles[opt.value] ?? 0) : null} />
            </button>
          )
        })}
      </div>

      {/* Engine */}
      <div className="flex flex-col gap-1 py-5" role="group" aria-label="Engine">
        <p className="mb-1 px-3 text-base font-extrabold text-foreground">Engine</p>
        {ENGINE_OPTIONS.map((opt) => {
          const active = engine === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={active}
              onClick={() => toggle(engine, opt.value, onEngineChange)}
              className={cn(
                RAIL_ROW,
                active
                  ? "bg-teal/15 font-extrabold text-foreground"
                  : "font-semibold text-muted-foreground hover:bg-muted/50 hover:text-foreground",
              )}
            >
              {opt.value === "pico8" || opt.value === "custom" ? (
                <span aria-hidden="true" className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-muted/40 text-muted-foreground">
                  <Cpu className="size-3.5" />
                </span>
              ) : (
                <TagMark kind="engine" value={opt.value} size="xs" />
              )}
              <span className="min-w-0 flex-1 truncate">{opt.label}</span>
              <FilterCount value={counts ? (counts.engines[opt.value] ?? 0) : null} />
            </button>
          )
        })}
      </div>

      {/* Language */}
      <div className="flex flex-col gap-1 pt-5" role="group" aria-label="Language">
        <p className="mb-1 px-3 text-base font-extrabold text-foreground">Language</p>
        {LANGUAGE_OPTIONS.map((opt) => {
          const active = language === opt.value
          const code = shortLanguageCode(opt.value)
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={active}
              onClick={() => toggle(language, opt.value, onLanguageChange)}
              className={cn(
                RAIL_ROW,
                active
                  ? "bg-teal/15 font-extrabold text-foreground"
                  : "font-semibold text-muted-foreground hover:bg-muted/50 hover:text-foreground",
              )}
            >
              <span className="inline-flex w-7 shrink-0 items-center justify-center text-base font-extrabold text-teal">
                {code}
              </span>
              <span className="min-w-0 flex-1 truncate">{opt.label}</span>
              <FilterCount value={counts ? (counts.languages[opt.value] ?? 0) : null} />
            </button>
          )
        })}
      </div>
    </div>
  )
}
