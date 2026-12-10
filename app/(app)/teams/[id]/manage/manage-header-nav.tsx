"use client"

import { useRef, type KeyboardEvent, type ReactNode } from "react"
import Link from "next/link"
import { MessageCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { UnreadPill } from "@/components/squad/squad-tabs"
import { useSquadUnread } from "@/hooks/use-squad-unread"
import { squadChatHref } from "@/lib/squad-links"
import { cn } from "@/lib/utils"

/**
 * Manage page header, same shape as the squad space hero: back links, status, squad name, jam facts.
 * Flat, no card: a rule closes it.
 */
export function ManageHeader({
  teamId,
  name,
  status,
  meta,
}: {
  teamId: string
  name: string
  status?: ReactNode
  meta?: ReactNode
}) {
  // Unread badge on the primary button; no badge while loading or when the count fails.
  const unread = useSquadUnread([teamId])?.get(teamId.toLowerCase())
  return (
    <header className="border-b border-border pb-6">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Button
          asChild
          variant="ghost"
          className="-ml-3 min-h-11 gap-2 text-base text-muted-foreground hover:text-foreground max-sm:order-2"
        >
          <Link href="/dashboard">Back to dashboard</Link>
        </Button>
        {/* Primary way out of Manage: the squad space, chat first (it opens on the Chat tab below lg). */}
        <Button asChild className="min-h-11 gap-2 rounded-xl px-5 text-base font-bold max-sm:order-1 max-sm:w-full">
          <Link prefetch={false} href={squadChatHref(teamId)}>
            <MessageCircle className="size-5" aria-hidden />
            Open squad chat
            {unread ? <UnreadPill count={unread.unread} capped={unread.capped} /> : null}
          </Link>
        </Button>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        {status}
        <span className="text-base text-muted-foreground">Squad management</span>
      </div>
      <h1 className="mt-2 text-balance break-words text-3xl font-extrabold tracking-tight text-foreground [overflow-wrap:anywhere] max-lg:line-clamp-3 lg:line-clamp-2">
        {name}
      </h1>
      {meta ? <div className="mt-3 flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">{meta}</div> : null}
    </header>
  )
}

export type ManageSection = { id: string; label: string; tone?: "danger"; /** Small count shown after the label (pending applications). */ count?: number }

export const manageTabId = (id: string) => `manage-tab-${id}`
export const managePanelId = (id: string) => `manage-panel-${id}`

/**
 * SQUAD-MANAGE-V2: real tabs (WAI-ARIA tabs pattern). One panel is visible at a time; the parent owns
 * the active section and syncs it with ?section=. Arrow keys, Home and End move between tabs.
 * Desktop (lg+): a horizontal tab bar with an underline on the active tab.
 * Below lg: a segmented control (each tab is a pill in a shared track).
 */
export function ManageSectionTabs({
  sections,
  value,
  onChange,
}: {
  sections: readonly ManageSection[]
  value: string
  onChange: (id: string) => void
}) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({})

  const focusTab = (index: number) => {
    const next = sections[(index + sections.length) % sections.length]
    if (!next) return
    onChange(next.id)
    refs.current[next.id]?.focus()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      event.preventDefault()
      focusTab(index + 1)
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      event.preventDefault()
      focusTab(index - 1)
    } else if (event.key === "Home") {
      event.preventDefault()
      focusTab(0)
    } else if (event.key === "End") {
      event.preventDefault()
      focusTab(sections.length - 1)
    }
  }

  return (
    <div
      role="tablist"
      aria-label="Manage sections"
      className={cn(
        "relative flex min-w-0 gap-1",
        // Mobile: segmented control.
        "max-lg:scroll-hidden max-lg:overflow-x-auto max-lg:rounded-2xl max-lg:border max-lg:border-border max-lg:bg-card max-lg:p-1",
        // Desktop: tab bar closed by a rule.
        "lg:gap-2 lg:border-b lg:border-border",
      )}
    >
      {sections.map((section, index) => {
        const selected = section.id === value
        return (
          <button
            key={section.id}
            ref={(node) => {
              refs.current[section.id] = node
            }}
            type="button"
            role="tab"
            id={manageTabId(section.id)}
            aria-selected={selected}
            aria-controls={managePanelId(section.id)}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(section.id)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={cn(
              "inline-flex min-h-11 flex-auto shrink-0 items-center justify-center gap-2 whitespace-nowrap px-3 text-base font-semibold transition-colors",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
              "max-lg:rounded-xl",
              "lg:-mb-px lg:flex-none lg:border-b-2 lg:px-4",
              selected
                ? "max-lg:bg-muted max-lg:text-foreground lg:border-primary lg:text-foreground"
                : "text-muted-foreground hover:text-foreground lg:border-transparent",
              section.tone === "danger" && (selected ? "text-destructive" : "text-destructive/80 hover:text-destructive"),
            )}
          >
            <span>{section.label}</span>
            {section.count ? (
              <span className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-full bg-pink px-2 text-base font-bold leading-none text-pink-foreground">
                <span aria-hidden>{section.count > 99 ? "99+" : section.count}</span>
                <span className="sr-only">{section.count === 1 ? "pending application" : "pending applications"}</span>
              </span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}
