"use client"

import { useEffect, useRef, type ReactNode } from "react"
import { AppIcon } from "@/components/ui/app-icon"
import { pagerASlots, type PagerSlot } from "@/components/ui/pager-a-slots"
import { ICON } from "@/lib/icons"
import { cn } from "@/lib/utils"

export { pagerASlots, type PagerSlot }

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
  "relative inline-flex h-11 min-w-11 shrink-0 items-center justify-center rounded-lg px-1 text-base font-bold tabular-nums transition-[color,transform] duration-150 active:scale-[0.96] motion-reduce:transition-none motion-reduce:active:scale-100 min-[901px]:px-2"

const GAP =
  "inline-flex h-11 min-w-3 items-center justify-center px-0.5 font-bold text-muted-foreground min-[901px]:min-w-6 min-[901px]:px-1"

/**
 * INT-1: pager A from the v3.4 / v4 mockup.
 * Muted grey numbers without boxes, light arrows, ellipsis when pages are skipped.
 * The current page is teal, heavier, with a thin teal underline, and carries aria-current="page".
 * Every target is 44 x 44 px. The nav keeps a 44 px height even when there is a single page
 * (rendered empty) so the layout does not shift. A polite live region announces "Page X of Y".
 * Keyboard: Tab reaches each enabled control; Left / Right on the pager move to the previous / next page.
 * Compact and desktop slot rows are both in the DOM; CSS shows one, so the first paint never uses desktop slots on a narrow viewport.
 */
export function PagerA({ page, pageCount, onPageChange, label, compact, className }: PagerAProps) {
  const pages = Math.max(1, Math.floor(pageCount))
  const current = Math.min(Math.max(1, Math.floor(page)), pages)
  const navRef = useRef<HTMLElement>(null)
  const pendingFocus = useRef<"prev" | "next" | "page" | null>(null)

  // After a page change, keep focus on the control that was used; if it became disabled, focus the current page.
  useEffect(() => {
    const want = pendingFocus.current
    pendingFocus.current = null
    const nav = navRef.current
    if (!want || !nav) return
    const target =
      want === "page"
        ? firstVisible(nav.querySelectorAll<HTMLElement>('[data-pager-page][aria-current="page"]'))
        : firstVisible(nav.querySelectorAll<HTMLButtonElement>(`[data-pager-${want}]`))
    if (target && !(target as HTMLButtonElement).disabled) target.focus({ preventScroll: true })
    else firstVisible(nav.querySelectorAll<HTMLElement>('[aria-current="page"]'))?.focus({ preventScroll: true })
  }, [current])

  const go = (to: number, from: "prev" | "next" | "page") => {
    if (to < 1 || to > pages || to === current) return
    pendingFocus.current = from
    onPageChange(to)
  }

  const single = pages < 2
  const compactSlots = pagerASlots(current, pages, true)
  const desktopSlots = pagerASlots(current, pages, false)
  const showCompact = compact !== false
  const showDesktop = compact !== true

  return (
    <nav
      ref={navRef}
      aria-label={`${label} pages`}
      data-slot="pager-a"
      className={cn(
        "mt-6 flex min-h-11 w-full max-w-full min-w-0 flex-nowrap items-center justify-center gap-0 max-[900px]:mt-4",
        className,
      )}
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
          {showCompact ? (
            <span className={cn(compact === true ? "contents" : "contents min-[901px]:hidden")}>
              <PagerSlotRow slots={compactSlots} current={current} onGo={go} />
            </span>
          ) : null}
          {showDesktop ? (
            <span className={cn(compact === false ? "contents" : "hidden min-[901px]:contents")}>
              <PagerSlotRow slots={desktopSlots} current={current} onGo={go} />
            </span>
          ) : null}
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

function PagerSlotRow({
  slots,
  current,
  onGo,
}: {
  slots: PagerSlot[]
  current: number
  onGo: (to: number, from: "prev" | "next" | "page") => void
}) {
  return slots.map((slot, i) =>
    slot === "gap" ? (
      <span key={`gap-${i}`} aria-hidden className={GAP}>
        …
      </span>
    ) : (
      <button
        key={slot}
        type="button"
        data-pager-page={slot}
        aria-label={`Page ${slot}`}
        aria-current={slot === current ? "page" : undefined}
        onClick={() => onGo(slot, "page")}
        className={cn(
          CELL,
          "transition-colors motion-reduce:transition-none",
          slot === current
            ? "font-extrabold text-teal after:absolute after:bottom-1.5 after:left-2 after:right-2 after:h-0.5 after:rounded-full after:bg-teal after:content-[''] min-[901px]:after:left-3 min-[901px]:after:right-3"
            : "text-muted-foreground hover:text-foreground",
        )}
      >
        {slot}
      </button>
    ),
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

function firstVisible<T extends HTMLElement>(nodes: NodeListOf<T>): T | null {
  for (const node of nodes) {
    if (node.getClientRects().length > 0) return node
  }
  return null
}
