"use client"

import { useRef, type KeyboardEvent, type ReactNode } from "react"
import Link from "next/link"
import { MessageCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useSquadUnread } from "@/hooks/use-squad-unread"
import { squadChatHref } from "@/lib/squad-links"
import { cn } from "@/lib/utils"

/**
 * Manage page header (SQUAD-MANAGE-V3): back link, status, squad name, jam facts and summary pills.
 * "Open squad chat" sits under the pills below lg (above the tabs) and at the right of the title at lg.
 */
export function ManageHeader({
  teamId,
  name,
  status,
  meta,
  summary,
}: {
  teamId: string
  name: string
  status?: ReactNode
  meta?: ReactNode
  /** Tappable summary pills (seats, to review, days left). */
  summary?: ReactNode
}) {
  // Unread badge on the primary button; no badge while loading or when the count fails.
  const unread = useSquadUnread([teamId])?.get(teamId.toLowerCase())
  const unreadShown = unread && unread.unread > 0 ? (unread.capped || unread.unread > 99 ? "99+" : String(unread.unread)) : null
  return (
    <header className="pb-2 lg:pb-6">
      <Button
        asChild
        variant="ghost"
        className="-ml-3 min-h-11 gap-2 text-base text-muted-foreground hover:text-foreground"
      >
        <Link href="/dashboard">Back to dashboard</Link>
      </Button>
      <div className="mt-1 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between lg:gap-8">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            {status}
            <span className="text-base text-muted-foreground">Squad management</span>
          </div>
          <h1 className="mt-2 text-balance break-words text-3xl font-extrabold tracking-tight text-foreground [overflow-wrap:anywhere] max-lg:line-clamp-3 lg:line-clamp-2 lg:text-4xl">
            {name}
          </h1>
          {meta ? <div className="mt-3 flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">{meta}</div> : null}
          {summary ? <div className="mt-3">{summary}</div> : null}
        </div>
        {/* Primary way out of Manage: the squad space, chat first (it opens on the Chat tab below lg). */}
        <Button asChild className="min-h-12 w-full shrink-0 gap-2 rounded-xl px-5 text-base font-bold lg:w-auto lg:px-6">
          <Link prefetch={false} href={squadChatHref(teamId)}>
            <MessageCircle className="size-5" aria-hidden />
            Open squad chat
            {unreadShown ? (
              <span className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-full bg-primary-foreground px-2 text-base font-bold leading-none tabular-nums text-[color:var(--primary)]">
                <span aria-hidden>{unreadShown}</span>
                <span className="sr-only">{`, ${unreadShown} unread messages`}</span>
              </span>
            ) : null}
          </Link>
        </Button>
      </div>
    </header>
  )
}

export type ManageSection = { id: string; label: string; tone?: "danger"; /** Small count shown after the label (pending applications). */ count?: number }

export const manageTabId = (id: string) => `manage-tab-${id}`
export const managePanelId = (id: string) => `manage-panel-${id}`

/**
 * Real tabs (WAI-ARIA tabs pattern); the parent owns the active section and syncs it with ?section=.
 * Arrow keys, Home and End move between tabs. Below lg: a segmented control (each tab is a pill in a
 * shared track). SQUAD-MANAGE-V3 only renders it below lg; the lg underline styles stay for reuse.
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
