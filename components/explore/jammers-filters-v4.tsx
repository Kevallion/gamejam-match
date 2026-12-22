"use client"

import { Cpu, Hand, UsersRound } from "lucide-react"
import { TagMark } from "@/components/tag-icon"
import { shortLanguageCode } from "@/components/team-card"
import {
  ENGINE_OPTIONS,
  EXPERIENCE_OPTIONS,
  LANGUAGE_OPTIONS,
  PROGRAMMING_LANGUAGE_OPTIONS,
  ROLE_OPTIONS,
} from "@/lib/constants"
import { cn } from "@/lib/utils"

export type JammersBrowseMode = "available" | "directory"

export type JammersFiltersV4Props = {
  mode: JammersBrowseMode
  role: string
  engine: string
  level: string
  language: string
  programmingLanguage: string
  hasActiveFilters: boolean
  onModeChange: (mode: JammersBrowseMode) => void
  onRoleChange: (val: string) => void
  onEngineChange: (val: string) => void
  onLevelChange: (val: string) => void
  onLanguageChange: (val: string) => void
  onProgrammingLanguageChange: (val: string) => void
  onReset: () => void
  onSelectDone?: () => void
}

const RAIL_ROW =
  "flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-base transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"

/**
 * Unboxed left filter rail for /find-members (Available & Directory),
 * aligned with JamsFilterRail and ExploreFiltersV4 (Anti-AI UI + DS-1).
 */
export function JammersFiltersV4({
  mode,
  role,
  engine,
  level,
  language,
  programmingLanguage,
  hasActiveFilters,
  onModeChange,
  onRoleChange,
  onEngineChange,
  onLevelChange,
  onLanguageChange,
  onProgrammingLanguageChange,
  onReset,
  onSelectDone,
}: JammersFiltersV4Props) {
  const toggle = (current: string, value: string, apply: (v: string) => void) => {
    apply(current === value ? "all" : value)
    onSelectDone?.()
  }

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
          aria-pressed={mode === "available"}
          onClick={() => {
            onModeChange("available")
            onSelectDone?.()
          }}
          className={cn(
            RAIL_ROW,
            mode === "available"
              ? "bg-teal/15 font-extrabold text-foreground"
              : "font-semibold text-muted-foreground hover:bg-muted/50 hover:text-foreground",
          )}
        >
          <Hand className="size-4 shrink-0 text-teal" aria-hidden />
          <span className="min-w-0 flex-1 truncate">Available jammers</span>
        </button>
        <button
          type="button"
          aria-pressed={mode === "directory"}
          onClick={() => {
            onModeChange("directory")
            onSelectDone?.()
          }}
          className={cn(
            RAIL_ROW,
            mode === "directory"
              ? "bg-teal/15 font-extrabold text-foreground"
              : "font-semibold text-muted-foreground hover:bg-muted/50 hover:text-foreground",
          )}
        >
          <UsersRound className="size-4 shrink-0 text-teal" aria-hidden />
          <span className="min-w-0 flex-1 truncate">Full directory</span>
        </button>
      </div>

      {/* Role */}
      <div className="flex flex-col gap-1 py-5" role="group" aria-label="Role">
        <p className="mb-1 px-3 text-base font-extrabold text-foreground">Role</p>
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
            </button>
          )
        })}
      </div>

      {/* Experience */}
      <div className="flex flex-col gap-1 py-5" role="group" aria-label="Experience">
        <p className="mb-1 px-3 text-base font-extrabold text-foreground">Experience</p>
        {EXPERIENCE_OPTIONS.map((opt) => {
          const active = level === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={active}
              onClick={() => toggle(level, opt.value, onLevelChange)}
              className={cn(
                RAIL_ROW,
                active
                  ? "bg-teal/15 font-extrabold text-foreground"
                  : "font-semibold text-muted-foreground hover:bg-muted/50 hover:text-foreground",
              )}
            >
              <span className="min-w-0 flex-1 truncate">{opt.label}</span>
            </button>
          )
        })}
      </div>

      {/* Language */}
      <div className="flex flex-col gap-1 py-5" role="group" aria-label="Language">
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
                {code || opt.value.slice(0, 2).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1 truncate">{opt.label}</span>
            </button>
          )
        })}
      </div>

      {/* Code language */}
      <div className="flex flex-col gap-1 pt-5" role="group" aria-label="Code">
        <p className="mb-1 px-3 text-base font-extrabold text-foreground">Code</p>
        {PROGRAMMING_LANGUAGE_OPTIONS.map((opt) => {
          const active = programmingLanguage === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={active}
              onClick={() => toggle(programmingLanguage, opt.value, onProgrammingLanguageChange)}
              className={cn(
                RAIL_ROW,
                active
                  ? "bg-teal/15 font-extrabold text-foreground"
                  : "font-semibold text-muted-foreground hover:bg-muted/50 hover:text-foreground",
              )}
            >
              <span className="min-w-0 flex-1 truncate">{opt.label}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
