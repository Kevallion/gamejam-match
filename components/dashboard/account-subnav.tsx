"use client"

import Link from "next/link"
import { useEffect, useRef } from "react"
import { cn } from "@/lib/utils"

export type AccountTab = "squads" | "inbox" | "availability" | "achievements" | "settings"

const ITEMS: { id: AccountTab; label: string; href: string }[] = [
  { id: "squads", label: "Overview", href: "/dashboard" },
  { id: "inbox", label: "Inbox", href: "/dashboard?tab=inbox" },
  { id: "availability", label: "My posts", href: "/dashboard?tab=availability" },
  { id: "achievements", label: "Rewards", href: "/dashboard?tab=achievements" },
  { id: "settings", label: "Settings", href: "/dashboard?tab=settings" },
]

/**
 * INT-3: account sub-nav from the v4 mockup (Overview, Inbox, My posts, Rewards, Settings),
 * shared by the dashboard tabs. Flat text-only links, the current one with a teal underline.
 * Sticky under the header below 901 px, horizontally scrollable without blocking vertical scroll.
 */
export function AccountSubnav({ active, inboxCount = 0 }: { active: AccountTab; inboxCount?: number }) {
  const stripRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const strip = stripRef.current
    const el = strip?.querySelector<HTMLElement>('[aria-current="page"]')
    if (!strip || !el || strip.scrollWidth <= strip.clientWidth) return
    const left = el.offsetLeft
    const right = left + el.offsetWidth
    if (left < strip.scrollLeft) strip.scrollLeft = left
    else if (right > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = right - strip.clientWidth
  }, [active])
  return (
    <nav
      aria-label="Your account"
      data-slot="account-subnav"
      className="sticky top-[calc(4rem+env(safe-area-inset-top,0px))] z-30 -mx-4 mb-4 border-b border-border bg-background px-4 min-[901px]:static min-[901px]:mx-0 min-[901px]:mb-6 min-[901px]:px-0"
    >
      <div
        ref={stripRef}
        className="scroll-hidden mx-auto flex w-full max-w-7xl gap-2 overflow-x-auto overflow-y-hidden overscroll-x-contain [touch-action:pan-x_pan-y]"
      >
        {ITEMS.map((item) => {
          const current = item.id === active
          return (
            <Link
              key={item.id}
              href={item.href}
              aria-current={current ? "page" : undefined}
              className={cn(
                "-mb-px inline-flex min-h-12 shrink-0 items-center gap-2 whitespace-nowrap border-b-[3px] px-3 text-base font-extrabold transition-colors motion-reduce:transition-none first:pl-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal",
                current ? "border-teal text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {item.label}
              {item.id === "inbox" && inboxCount > 0 ? (
                <span className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-full bg-peach px-2 text-base font-bold leading-none text-peach-foreground">
                  {inboxCount > 99 ? "99+" : inboxCount}
                  <span className="sr-only"> to answer</span>
                </span>
              ) : null}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
