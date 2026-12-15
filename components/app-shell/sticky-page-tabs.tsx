"use client"

import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from "react"
import { cn } from "@/lib/utils"

export type StickyPageTab<Id extends string = string> = {
  id: Id
  label: string
  /** Optional count pill (e.g. pending applications). */
  count?: number
  /** id of the panel this tab controls. Defaults to `${idPrefix}-panel-${id}`. */
  panelId?: string
  disabled?: boolean
}

export type StickyPageTabsProps<Id extends string = string> = {
  tabs: readonly StickyPageTab<Id>[]
  value: Id
  onChange: (id: Id) => void
  /** Accessible name of the tab list. */
  label: string
  /** Prefix for tab ids. Defaults to a generated id. */
  idPrefix?: string
  /**
   * Stick under the app header on mobile (below 901 px). Default true.
   * From 901 px the strip stays in the flow.
   */
  sticky?: boolean
  /** Extra content rendered after the tabs, inside the strip. */
  end?: ReactNode
  className?: string
}

export const stickyPageTabId = (prefix: string, id: string) => `${prefix}-tab-${id}`
export const stickyPagePanelId = (prefix: string, id: string) => `${prefix}-panel-${id}`

/**
 * INT-1: reusable in-page tabs, v4 style.
 * Flat text-only tabs, the selected one in the text colour with a teal underline, on a thin bottom border.
 * Sticky under the header below 901 px. Horizontal scroll when the tabs do not fit: the bar is hidden,
 * vertical swipes still scroll the page (touch-action pan-x pan-y), and overscroll stays inside the strip.
 * WAI-ARIA tabs with roving tabindex: Left / Right move and select, Home / End jump to the first / last tab.
 */
export function StickyPageTabs<Id extends string = string>({
  tabs,
  value,
  onChange,
  label,
  idPrefix,
  sticky = true,
  end,
  className,
}: StickyPageTabsProps<Id>) {
  const autoId = useId()
  const prefix = idPrefix ?? `spt${autoId.replace(/:/g, "")}`
  const refs = useRef(new Map<Id, HTMLButtonElement>())
  const stripRef = useRef<HTMLDivElement>(null)

  // Keep the selected tab visible inside a scrolled strip, without moving the page vertically.
  useEffect(() => {
    const el = refs.current.get(value)
    const strip = stripRef.current
    if (!el || !strip || strip.scrollWidth <= strip.clientWidth) return
    const left = el.offsetLeft
    const right = left + el.offsetWidth
    if (left < strip.scrollLeft) strip.scrollLeft = left
    else if (right > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = right - strip.clientWidth
  }, [value])

  const enabled = tabs.filter((t) => !t.disabled)

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = enabled.findIndex((t) => t.id === value)
    if (index < 0 || enabled.length === 0) return
    let next: number | null = null
    if (event.key === "ArrowRight") next = (index + 1) % enabled.length
    else if (event.key === "ArrowLeft") next = (index - 1 + enabled.length) % enabled.length
    else if (event.key === "Home") next = 0
    else if (event.key === "End") next = enabled.length - 1
    if (next === null) return
    event.preventDefault()
    const tab = enabled[next]
    onChange(tab.id)
    refs.current.get(tab.id)?.focus({ preventScroll: true })
  }

  return (
    <div
      className={cn(
        "border-b border-border bg-background",
        sticky && "sticky top-[calc(4rem+env(safe-area-inset-top,0px))] z-20 -mx-4 px-4 min-[901px]:static min-[901px]:mx-0 min-[901px]:px-0",
        className,
      )}
      data-slot="sticky-page-tabs"
    >
      <div className="flex items-center gap-4">
        <div
          ref={stripRef}
          role="tablist"
          aria-label={label}
          aria-orientation="horizontal"
          onKeyDown={onKeyDown}
          className="scroll-hidden flex min-w-0 flex-1 gap-2 overflow-x-auto overflow-y-hidden overscroll-x-contain [touch-action:pan-x_pan-y]"
        >
          {tabs.map((tab) => {
            const selected = tab.id === value
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  if (el) refs.current.set(tab.id, el)
                  else refs.current.delete(tab.id)
                }}
                type="button"
                role="tab"
                id={stickyPageTabId(prefix, tab.id)}
                aria-selected={selected}
                aria-controls={tab.panelId ?? stickyPagePanelId(prefix, tab.id)}
                tabIndex={selected ? 0 : -1}
                disabled={tab.disabled}
                onClick={() => onChange(tab.id)}
                className={cn(
                  "-mb-px inline-flex min-h-12 shrink-0 items-center gap-2 whitespace-nowrap border-b-[3px] px-3 text-base font-extrabold transition-colors motion-reduce:transition-none",
                  "first:pl-0 disabled:cursor-not-allowed disabled:opacity-50",
                  selected
                    ? "border-teal text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.label}
                {tab.count && tab.count > 0 ? (
                  <span className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-full bg-peach px-2 text-base font-bold leading-none text-peach-foreground">
                    {tab.count > 99 ? "99+" : tab.count}
                  </span>
                ) : null}
              </button>
            )
          })}
        </div>
        {end ? <div className="shrink-0">{end}</div> : null}
      </div>
    </div>
  )
}
