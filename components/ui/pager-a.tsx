"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import { AppIcon } from "@/components/ui/app-icon"
import { ICON } from "@/lib/icons"
import { cn } from "@/lib/utils"

export type PagerSlot = number | "gap"

/**
 * Pages shown by pager A (same rules as the v4 mockup).
 * `compact` (mobile, up to 3 number slots) shows only the current page between the gaps.
 * Desktop shows the current page and its neighbours.
 */
export function pagerASlots(page: number, pages: number, compact: boolean): PagerSlot[] {
  const all: PagerSlot[] = []
  const slots = compact ? 3 : 5
  if (pages <= slots + 2) {
    for (let i = 1; i <= pages; i++) all.push(i)
    return all
  }
  const edge = compact ? 3 : 4
  if (page <= edge) {
    for (let i = 1; i <= edge; i++) all.push(i)
    return [...all, "gap", pages]
  }
  if (page >= pages - edge + 1) {
    for (let i = pages - edge + 1; i <= pages; i++) all.push(i)
    return [1, "gap", ...all]
  }
  if (compact) return [1, "gap", page, "gap", pages]
  return [1, "gap", page - 1, page, page + 1, "gap", pages]
}

export type PagerAProps = {
  /** Current page, 1-based. */
  page: number
  /** Total number of pages. */
  pageCount: number
  onPageChange: (page: number) => void
  /** Name of the list, used in the navigation label and the live announcement ("Squads"). */
  label: string
  /** Use the compact (mobile) slot rules at every width. By default compact applies below 901 px. */
  compact?: boolean
  className?: string
}

const CELL =
  "relative inline-flex h-11 min-w-11 shrink-0 items-center justify-center rounded-lg px-2 text-base font-bold tabular-nums transition-[color,transform] duration-150 active:scale-[0.96] motion-reduce:transition-none motion-reduce:active:scale-100"

/**
 * INT-1: pager A from the v3.4 / v4 mockup.
 * Muted grey numbers without boxes, light arrows, ellipsis when pages are skipped.
 * The current page is teal, heavier, with a thin teal underline, and carries aria-current="page".
 * Every target is 44 x 44 px. The nav keeps a 44 px height even when there is a single page
 * (rendered empty) so the layout does not shift. A polite live region announces "Page X of Y".
 * Keyboard: Tab reaches each enabled control; Left / Right on the pager move to the previous / next page.
 */
export function PagerA({ page, pageCount, onPageChange, label, compact, className }: PagerAProps) {
  const pages = Math.max(1, Math.floor(pageCount))
  const current = Math.min(Math.max(1, Math.floor(page)), pages)
  const navRef = useRef<HTMLElement>(null)
  const narrow = useNarrow()
  const isCompact = compact ?? narrow
  const pendingFocus = useRef<"prev" | "next" | "page" | null>(null)

  // After a page change, keep focus on the control that was used; if it became disabled, focus the current page.
  useEffect(() => {
    const want = pendingFocus.current
    pendingFocus.current = null
    const nav = navRef.current
    if (!want || !nav) return
    const target =
      want === "page"
        ? nav.querySelector<HTMLElement>('[data-pager-page][aria-current="page"]')
        : nav.querySelector<HTMLButtonElement>(`[data-pager-${want}]`)
    if (target && !(target as HTMLButtonElement).disabled) target.focus({ preventScroll: true })
    else nav.querySelector<HTMLElement>('[aria-current="page"]')?.focus({ preventScroll: true })
  }, [current])

  const go = (to: number, from: "prev" | "next" | "page") => {
    if (to < 1 || to > pages || to === current) return
    pendingFocus.current = from
    onPageChange(to)
  }

  const single = pages < 2

  return (
    <nav
      ref={navRef}
      aria-label={`${label} pages`}
      data-slot="pager-a"
      className={cn("mt-6 flex min-h-11 items-center justify-center gap-0 max-[900px]:mt-4", className)}
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft" && current > 1) {
          event.preventDefault()
          go(current - 1, "prev")
        } else if (event.key === "ArrowRight" && current < pages) {
          event.preventDefault()
          go(current + 1, "next")
        }
      }}
    >
      {single ? null : (
        <>
          <PagerButton
            kind="prev"
            disabled={current === 1}
            label="Previous page"
            onClick={() => go(current - 1, "prev")}
          >
            <AppIcon icon={ICON.navLeft} size="lg" />
          </PagerButton>
          {pagerASlots(current, pages, isCompact).map((slot, i) =>
            slot === "gap" ? (
              <span key={`gap-${i}`} aria-hidden className="inline-flex h-11 min-w-4 items-center justify-center px-1 font-bold text-muted-foreground min-[901px]:min-w-6">
                …
              </span>
            ) : (
              <button
                key={slot}
                type="button"
                data-pager-page={slot}
                aria-label={`Page ${slot}`}
                aria-current={slot === current ? "page" : undefined}
                onClick={() => go(slot, "page")}
                className={cn(
                  CELL,
                  "transition-colors motion-reduce:transition-none",
                  slot === current
                    ? "font-extrabold text-teal after:absolute after:bottom-1.5 after:left-3 after:right-3 after:h-0.5 after:rounded-full after:bg-teal after:content-['']"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {slot}
              </button>
            ),
          )}
          <PagerButton
            kind="next"
            disabled={current === pages}
            label="Next page"
            onClick={() => go(current + 1, "next")}
          >
            <AppIcon icon={ICON.navRight} size="lg" />
          </PagerButton>
          <span className="sr-only" aria-live="polite">
            {`Page ${current} of ${pages}, ${label}`}
          </span>
        </>
      )}
    </nav>
  )
}

function PagerButton({
  kind,
  disabled,
  label,
  onClick,
  children,
}: {
  kind: "prev" | "next"
  disabled: boolean
  label: string
  onClick: () => void
  children: ReactNode
}) {
  const props = kind === "prev" ? { "data-pager-prev": "" } : { "data-pager-next": "" }
  return (
    <button
      type="button"
      {...props}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(CELL, "text-muted-foreground transition-colors hover:text-foreground motion-reduce:transition-none disabled:opacity-35 disabled:hover:text-muted-foreground")}
    >
      {children}
    </button>
  )
}

/** True below 901 px. False on the server and on first paint. */
function useNarrow() {
  const [narrow, setNarrow] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 900px)")
    const update = () => setNarrow(mq.matches)
    update()
    mq.addEventListener("change", update)
    return () => mq.removeEventListener("change", update)
  }, [])
  return narrow
}

