"use client"

import { Check } from "lucide-react"
import type {
  JamFacetCounts,
  JamFilterState,
  JamLengthFilter,
  JamStatusFilter,
  JamWhenFilter,
} from "@/components/explore/jams-filters"
import { cn } from "@/lib/utils"

export type JamsFilterRailProps = {
  filters: JamFilterState
  counts: JamFacetCounts | null
  hasActiveFilters: boolean
  onStatusChange: (value: JamStatusFilter) => void
  onRecruitingChange: (value: boolean) => void
  onWhenChange: (value: JamWhenFilter) => void
  onLengthChange: (value: JamLengthFilter) => void
  onReset: () => void
  onSelectDone?: () => void
}

const RAIL_ROW =
  "flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-base transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"

const STATUS_OPTIONS: readonly { value: JamStatusFilter; label: string; dot?: boolean }[] = [
  { value: "all", label: "All jams" },
  { value: "live", label: "Live now", dot: true },
  { value: "upcoming", label: "Upcoming" },
]

const WHEN_OPTIONS: readonly { value: JamWhenFilter; label: string }[] = [
  { value: "any", label: "Any time" },
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
  { value: "later", label: "Later" },
]

const LENGTH_OPTIONS: readonly { value: JamLengthFilter; label: string }[] = [
  { value: "any", label: "Any length" },
  { value: "weekend", label: "Weekend (≤ 3d)" },
  { value: "week", label: "1 week (4–9d)" },
  { value: "extended", label: "Extended (10d+)" },
]

function RailCount({ value }: { value: number | null | undefined }) {
  if (value == null) return null
  return (
    <span className="ml-auto shrink-0 text-base font-bold tabular-nums text-muted-foreground">
      {value}
    </span>
  )
}

/**
 * Unboxed filter rail (Option C) placed directly on the canvas with whisper-thin hairlines.
 * DS-1: >= 16 px text, >= 44 px targets, tabular-nums counts, zero outer card box.
 */
export function JamsFilterRail({
  filters,
  counts,
  hasActiveFilters,
  onStatusChange,
  onRecruitingChange,
  onWhenChange,
  onLengthChange,
  onReset,
  onSelectDone,
}: JamsFilterRailProps) {
  return (
    <div className="flex min-w-0 flex-col divide-y divide-border/60 dark:divide-white/[0.07]">
      {/* Status */}
      <div className="flex flex-col gap-1 pb-5" role="group" aria-label="Status">
        <div className="mb-1 flex items-center justify-between px-3">
          <p className="text-base font-extrabold text-foreground">Status</p>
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
        {STATUS_OPTIONS.map((opt) => {
          const active = filters.status === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={active}
              onClick={() => {
                onStatusChange(opt.value)
                onSelectDone?.()
              }}
              className={cn(
                RAIL_ROW,
                active
                  ? "bg-teal/15 font-extrabold text-foreground"
                  : "font-semibold text-muted-foreground hover:bg-muted/50 hover:text-foreground",
              )}
            >
              {opt.dot ? (
                <span aria-hidden className="size-2 shrink-0 rounded-full bg-destructive" />
              ) : null}
              <span className="min-w-0 flex-1 truncate">{opt.label}</span>
              <RailCount value={counts?.status[opt.value]} />
            </button>
          )
        })}
      </div>

      {/* Squads */}
      <div className="flex flex-col gap-1 py-5" role="group" aria-label="Squads">
        <p className="mb-1 px-3 text-base font-extrabold text-foreground">Squads</p>
        <button
          type="button"
          aria-pressed={filters.recruitingOnly}
          onClick={() => {
            onRecruitingChange(!filters.recruitingOnly)
            onSelectDone?.()
          }}
          className={cn(
            RAIL_ROW,
            filters.recruitingOnly
              ? "bg-teal/15 font-extrabold text-foreground"
              : "font-semibold text-muted-foreground hover:bg-muted/50 hover:text-foreground",
          )}
        >
          <span
            aria-hidden
            className={cn(
              "inline-flex size-5 shrink-0 items-center justify-center rounded-md border transition-colors",
              filters.recruitingOnly
                ? "border-teal bg-teal text-teal-foreground"
                : "border-border/80 bg-background dark:border-white/[0.15]",
            )}
          >
            {filters.recruitingOnly ? <Check className="size-3.5 stroke-[3]" /> : null}
          </span>
          <span className="min-w-0 flex-1 truncate">Recruiting now</span>
          <RailCount value={counts?.recruitingOnly} />
        </button>
      </div>

      {/* When */}
      <div className="flex flex-col gap-1 py-5" role="group" aria-label="When">
        <p className="mb-1 px-3 text-base font-extrabold text-foreground">When</p>
        {WHEN_OPTIONS.map((opt) => {
          const active = filters.when === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={active}
              onClick={() => {
                onWhenChange(opt.value)
                onSelectDone?.()
              }}
              className={cn(
                RAIL_ROW,
                active
                  ? "bg-teal/15 font-extrabold text-foreground"
                  : "font-semibold text-muted-foreground hover:bg-muted/50 hover:text-foreground",
              )}
            >
              <span className="min-w-0 flex-1 truncate">{opt.label}</span>
              <RailCount value={counts?.when[opt.value]} />
            </button>
          )
        })}
      </div>

      {/* Length */}
      <div className="flex flex-col gap-1 pt-5" role="group" aria-label="Length">
        <p className="mb-1 px-3 text-base font-extrabold text-foreground">Length</p>
        {LENGTH_OPTIONS.map((opt) => {
          const active = filters.length === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={active}
              onClick={() => {
                onLengthChange(opt.value)
                onSelectDone?.()
              }}
              className={cn(
                RAIL_ROW,
                active
                  ? "bg-teal/15 font-extrabold text-foreground"
                  : "font-semibold text-muted-foreground hover:bg-muted/50 hover:text-foreground",
              )}
            >
              <span className="min-w-0 flex-1 truncate">{opt.label}</span>
              <RailCount value={counts?.length[opt.value]} />
            </button>
          )
        })}
      </div>
    </div>
  )
}
