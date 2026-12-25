"use client"

import type { ReactNode } from "react"
import { ChevronDown } from "lucide-react"
import { cn } from "@/lib/utils"

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"

export function SquadMobileAccordion({
  id,
  title,
  meta,
  open,
  onToggle,
  children,
}: {
  id: string
  title: string
  meta?: ReactNode
  open: boolean
  onToggle: () => void
  children: ReactNode
}) {
  const panelId = `${id}-panel`
  return (
    <section className="min-w-0 border-b border-border/60 dark:border-white/[0.07]">
      <button
        type="button"
        id={id}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        className={cn(
          "flex min-h-11 w-full items-center gap-2 py-2 text-left text-base font-extrabold text-foreground",
          FOCUS,
        )}
      >
        <ChevronDown
          className={cn(
            "size-5 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none",
            open && "rotate-180 text-teal",
          )}
          aria-hidden
        />
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{title}</span>
        {meta ? (
          <span className="shrink-0 text-base font-bold tabular-nums text-muted-foreground">{meta}</span>
        ) : null}
      </button>
      <div id={panelId} hidden={!open} className="min-w-0 pb-4">
        {children}
      </div>
    </section>
  )
}

export function SquadMobileTabSummary({
  summary,
  extra,
  allOpen,
  onToggleAll,
}: {
  summary: ReactNode
  extra?: ReactNode
  allOpen: boolean
  onToggleAll: () => void
}) {
  return (
    <div className="flex min-h-11 min-w-0 flex-wrap items-center gap-x-3 gap-y-1 py-1">
      <p className="min-w-0 flex-1 text-base font-bold text-muted-foreground">{summary}</p>
      {extra}
      <button
        type="button"
        onClick={onToggleAll}
        className={cn(
          "inline-flex min-h-11 shrink-0 items-center text-base font-bold text-teal underline-offset-4 hover:underline",
          FOCUS,
        )}
      >
        {allOpen ? "Collapse all" : "Expand all"}
      </button>
    </div>
  )
}

export function SquadMobileShowMore({
  expanded,
  onToggle,
  hiddenCount,
}: {
  expanded: boolean
  onToggle: () => void
  hiddenCount: number
}) {
  if (hiddenCount <= 0 && !expanded) return null
  return (
    <button
      type="button"
      aria-expanded={expanded}
      onClick={onToggle}
      className={cn(
        "inline-flex min-h-11 items-center text-base font-bold text-teal underline-offset-4 hover:underline",
        FOCUS,
      )}
    >
      {expanded ? "Show less" : "Show more"}
    </button>
  )
}
