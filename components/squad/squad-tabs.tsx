"use client"

import { useRef, type KeyboardEvent } from "react"
import { cn } from "@/lib/utils"

export const SQUAD_TABS = ["squad", "chat", "members"] as const
export type SquadTab = (typeof SQUAD_TABS)[number]

const LABELS: Record<SquadTab, string> = { squad: "Squad", chat: "Chat", members: "Members" }

export function isSquadTab(value: string | null | undefined): value is SquadTab {
  return !!value && (SQUAD_TABS as readonly string[]).includes(value)
}

export const squadTabId = (tab: SquadTab) => `squad-tab-${tab}`
export const squadPanelId = (tab: SquadTab) => `squad-panel-${tab}`

/** "3" / "99+" pill. Renders nothing for 0 or no data. */
export function UnreadPill({ count, capped }: { count: number; capped?: boolean }) {
  if (!Number.isFinite(count) || count <= 0) return null
  const shown = capped || count > 99 ? "99+" : String(count)
  return (
    <span className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-full bg-pink px-2 text-base font-bold leading-none text-pink-foreground">
      <span aria-hidden>{shown}</span>
      <span className="sr-only">{`, ${shown} unread messages`}</span>
    </span>
  )
}

type SquadTabsProps = {
  value: SquadTab
  onChange: (tab: SquadTab) => void
  unreadCount?: number
  unreadCapped?: boolean
}

/** Mobile segmented control (WAI-ARIA tabs, automatic activation, arrows / Home / End). */
export function SquadTabs({ value, onChange, unreadCount = 0, unreadCapped }: SquadTabsProps) {
  const refs = useRef<Record<SquadTab, HTMLButtonElement | null>>({ squad: null, chat: null, members: null })

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = SQUAD_TABS.indexOf(value)
    let next: number | null = null
    if (event.key === "ArrowRight") next = (index + 1) % SQUAD_TABS.length
    else if (event.key === "ArrowLeft") next = (index - 1 + SQUAD_TABS.length) % SQUAD_TABS.length
    else if (event.key === "Home") next = 0
    else if (event.key === "End") next = SQUAD_TABS.length - 1
    if (next === null) return
    event.preventDefault()
    const tab = SQUAD_TABS[next]
    onChange(tab)
    refs.current[tab]?.focus()
  }

  return (
    <div
      role="tablist"
      aria-label="Squad space"
      onKeyDown={onKeyDown}
      className="grid grid-cols-3 gap-1 rounded-xl border border-border bg-muted/40 p-1"
    >
      {SQUAD_TABS.map((tab) => {
        const selected = tab === value
        return (
          <button
            key={tab}
            ref={(el) => {
              refs.current[tab] = el
            }}
            type="button"
            role="tab"
            id={squadTabId(tab)}
            aria-selected={selected}
            aria-controls={squadPanelId(tab)}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab)}
            className={cn(
              "inline-flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-lg px-2 text-base font-semibold transition-colors",
              "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
              selected
                ? "border border-primary/40 bg-background text-foreground"
                : "border border-transparent text-muted-foreground hover:bg-background/60 hover:text-foreground",
            )}
          >
            {LABELS[tab]}
            {tab === "chat" ? <UnreadPill count={unreadCount} capped={unreadCapped} /> : null}
          </button>
        )
      })}
    </div>
  )
}
