"use client"

import Link from "next/link"
import { useEffect, useRef, type KeyboardEvent } from "react"
import { cn } from "@/lib/utils"

export type ExploreTabId = "squads" | "jammers" | "jams"

export const EXPLORE_TABS: { id: ExploreTabId; label: string; href: string }[] = [
  { id: "squads", label: "Squads", href: "/teams" },
  { id: "jammers", label: "Jammers", href: "/teams?tab=jammers" },
  { id: "jams", label: "Jams", href: "/teams?tab=jams" },
]

/**
 * INT-2: Explore tabs Squads / Jammers / Jams from the v4 mockup.
 * Links (each tab is a URL), styled as the flat text-only tabs with a teal underline.
 * Sticky under the header below 901 px, in the flow from 901 px.
 * Left / Right / Home / End move focus between the tabs.
 */
export function ExploreTabs({ value, className }: { value: ExploreTabId; className?: string }) {
  const refs = useRef(new Map<ExploreTabId, HTMLAnchorElement>())
  const stripRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = refs.current.get(value)
    const strip = stripRef.current
    if (!el || !strip || strip.scrollWidth <= strip.clientWidth) return
    const left = el.offsetLeft
    const right = left + el.offsetWidth
    if (left < strip.scrollLeft) strip.scrollLeft = left
    else if (right > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = right - strip.clientWidth
  }, [value])

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    // Start from the focused tab (arrows only move focus; the selection follows the URL).
    const focused = EXPLORE_TABS.findIndex((t) => refs.current.get(t.id) === document.activeElement)
    const index = focused >= 0 ? focused : EXPLORE_TABS.findIndex((t) => t.id === value)
    let next: number | null = null
    if (event.key === "ArrowRight") next = (index + 1) % EXPLORE_TABS.length
    else if (event.key === "ArrowLeft") next = (index - 1 + EXPLORE_TABS.length) % EXPLORE_TABS.length
    else if (event.key === "Home") next = 0
    else if (event.key === "End") next = EXPLORE_TABS.length - 1
    if (next === null) return
    event.preventDefault()
    refs.current.get(EXPLORE_TABS[next].id)?.focus({ preventScroll: true })
  }

  return (
    <div
      data-slot="explore-tabs"
      className={cn(
        "sticky top-[calc(4rem+env(safe-area-inset-top,0px))] z-20 border-b border-border bg-background min-[901px]:static",
        className,
      )}
    >
      <div
        ref={stripRef}
        role="tablist"
        aria-label="Explore"
        aria-orientation="horizontal"
        onKeyDown={onKeyDown}
        className="scroll-hidden flex min-w-0 gap-2 overflow-x-auto overflow-y-hidden overscroll-x-contain [touch-action:pan-x_pan-y]"
      >
        {EXPLORE_TABS.map((tab) => {
          const selected = tab.id === value
          return (
            <Link
              key={tab.id}
              ref={(el) => {
                if (el) refs.current.set(tab.id, el)
                else refs.current.delete(tab.id)
              }}
              href={tab.href}
              role="tab"
              id={`explore-tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={`explore-panel-${tab.id}`}
              aria-current={selected ? "page" : undefined}
              tabIndex={selected ? 0 : -1}
              scroll={false}
              className={cn(
                "-mb-px inline-flex min-h-12 shrink-0 items-center whitespace-nowrap border-b-[3px] px-3 text-base font-extrabold transition-colors motion-reduce:transition-none first:pl-0",
                selected ? "border-teal text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {tab.label}
            </Link>
          )
        })}
      </div>
    </div>
  )
}

/** Page heading + tabs shared by the Explore views. */
export function ExploreHeader({ value, asH2 = false }: { value: ExploreTabId; asH2?: boolean }) {
  const Heading = asH2 ? "h2" : "h1"
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pt-6 lg:px-6">
      <Heading className="text-balance text-3xl font-extrabold tracking-tight text-foreground min-[901px]:text-4xl">Explore</Heading>
      <p className="mt-2 text-base text-muted-foreground">
        Squads with open seats, jammers looking for one, and jams on the calendar.
      </p>
      <ExploreTabs value={value} className="mt-4" />
    </div>
  )
}
