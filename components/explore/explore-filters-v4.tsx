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

const ITEM =
  "flex min-h-11 w-full items-center gap-3 rounded-xl border px-3 text-left text-base font-bold transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"

function FilterCount({ value }: { value: number | null | undefined }) {
  if (value == null) return null
  return (
    <span className="ml-auto shrink-0 text-base font-bold tabular-nums text-muted-foreground">
      {value}
    </span>
  )
}

/**
 * INT-8 / INT-10: v4 Explore left filter column (notes/itch-mockup/v4/explore.html).
 * Used in the desktop sidebar (>= 1024 px) and inside the mobile filter drawer (< 1024 px).
 * Includes live dataset counts on every filter item.
 * DS-1: >= 16 px text, >= 44 px targets, thin borders, no shadows.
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
    <div className="flex min-w-0 flex-col gap-6">
      {/* Browse */}
      <div className="flex flex-col gap-1">
        <p className="px-1 text-base font-extrabold text-muted-foreground">Browse</p>
        <button
          type="button"
          aria-pressed={allSquadsActive}
          onClick={() => {
            onReset()
            onSortChange("starting")
            onSelectDone?.()
          }}
          className={cn(
            ITEM,
            allSquadsActive
              ? "border-teal bg-teal/15 text-foreground"
              : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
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
            ITEM,
            recruitingActive
              ? "border-teal bg-teal/15 text-foreground"
              : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
          )}
        >
          <Flame className="size-4 shrink-0 text-amber-ink" aria-hidden />
          <span className="min-w-0 flex-1 truncate">Recruiting now</span>
          <FilterCount value={counts?.recruiting} />
        </button>
        <Link
          href="/teams?tab=jams"
          onClick={() => onSelectDone?.()}
          className={cn(ITEM, "border-transparent text-muted-foreground hover:border-border hover:text-foreground")}
        >
          <Radio className="size-4 shrink-0 text-pink" aria-hidden />
          <span className="min-w-0 flex-1 truncate">Live jams</span>
          <FilterCount value={jamsCount} />
        </Link>
        <Link
          href="/teams?tab=jammers"
          onClick={() => onSelectDone?.()}
          className={cn(ITEM, "border-transparent text-muted-foreground hover:border-border hover:text-foreground")}
        >
          <Hand className="size-4 shrink-0 text-lavender" aria-hidden />
          <span className="min-w-0 flex-1 truncate">Available jammers</span>
          <FilterCount value={jammersCount} />
        </Link>
      </div>

      {/* Role needed */}
      <div className="flex flex-col gap-1" role="group" aria-label="Role needed">
        <p className="px-1 text-base font-extrabold text-muted-foreground">Role needed</p>
        {ROLE_OPTIONS.map((opt) => {
          const active = role === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={active}
              onClick={() => toggle(role, opt.value, onRoleChange)}
              className={cn(
                ITEM,
                active
                  ? "border-teal bg-teal/15 text-foreground"
                  : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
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
      <div className="flex flex-col gap-1" role="group" aria-label="Engine">
        <p className="px-1 text-base font-extrabold text-muted-foreground">Engine</p>
        {ENGINE_OPTIONS.map((opt) => {
          const active = engine === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={active}
              onClick={() => toggle(engine, opt.value, onEngineChange)}
              className={cn(
                ITEM,
                active
                  ? "border-teal bg-teal/15 text-foreground"
                  : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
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
      <div className="flex flex-col gap-1" role="group" aria-label="Language">
        <p className="px-1 text-base font-extrabold text-muted-foreground">Language</p>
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
                ITEM,
                active
                  ? "border-teal bg-teal/15 text-foreground"
                  : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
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
