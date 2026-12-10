"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { usePathname, useSearchParams } from "next/navigation"
import { CreateSheet } from "@/components/app-shell/create-sheet"
import { MoreSheet } from "@/components/app-shell/more-sheet"
import {
  HOTBAR_SLOTS,
  MOBILE_TABS,
  hotbarActiveId,
  mobileHotbarActiveId,
  type HotbarSlotId,
} from "@/components/app-shell/nav-config"
import {
  SquadDockBadge,
  SquadDockMenu,
  squadDockHref,
  useSquadDock,
  type SquadDockState,
} from "@/components/app-shell/squad-dock"
import { AppIcon } from "@/components/ui/app-icon"
import { ICON } from "@/lib/icons"
import { cn } from "@/lib/utils"

type BentoHotbarProps = {
  inboxCount?: number
  availabilityCount?: number
  /** Signed-in user, for the Squad tab (one squad -> its space, several -> a list). */
  userId?: string
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true
  if (target.isContentEditable) return true
  return Boolean(target.closest("[contenteditable='true'], [role='textbox']"))
}

function SlotBadge({ count }: { count: number }) {
  if (count <= 0) return null
  return (
    <span className="absolute -right-2 -top-2 flex min-h-[22px] min-w-[22px] items-center justify-center rounded-full border border-border bg-peach px-1 text-xs font-bold text-peach-foreground">
      {count > 9 ? "9+" : count}
    </span>
  )
}

/**
 * Nav 2 — floating game-style hotbar (desktop numbered dock + mobile FAB bar).
 * Keyboard 1–5 switches slots when not typing in a field.
 */
export function BentoHotbar({ inboxCount = 0, availabilityCount = 0, userId }: BentoHotbarProps) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const router = useRouter()
  const [createOpen, setCreateOpen] = useState(false)
  const createTriggerRef = useRef<HTMLButtonElement>(null)
  const moreTriggerRef = useRef<HTMLButtonElement>(null)
  const [moreOpen, setMoreOpen] = useState(false)
  const openCreate = (event: { currentTarget: HTMLButtonElement }) => {
    createTriggerRef.current = event.currentTarget
    setCreateOpen(true)
  }
  const activeId = hotbarActiveId(pathname, searchParams.toString())
  const mobileActiveId = mobileHotbarActiveId(pathname, searchParams.toString())
  const squadDock = useSquadDock(userId)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (isTypingTarget(event.target)) return
      const key = event.key
      if (!/^[1-5]$/.test(key)) return
      const slot = HOTBAR_SLOTS.find((item) => item.key === key)
      if (!slot) return
      event.preventDefault()
      if (slot.id === "squads") {
        if (squadDock.squads.length >= 2) {
          // Several squads: open the list on whichever Squad button is on screen (dock or tab bar).
          const trigger = Array.from(document.querySelectorAll<HTMLElement>("[data-squad-dock-trigger]")).find(
            (el) => el.offsetParent !== null,
          )
          trigger?.click()
          return
        }
        router.push(squadDockHref(squadDock))
        return
      }
      router.push(slot.href)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [router, squadDock])

  const leftDesktop = HOTBAR_SLOTS.filter((s) => s.key === "1" || s.key === "2" || s.key === "3")
  const rightDesktop = HOTBAR_SLOTS.filter((s) => s.key === "4" || s.key === "5")
  const mobileSlots = MOBILE_TABS.filter((item) => !item.create && !item.more)
  const moreActive = mobileActiveId === "more"

  return (
    <>
      {/* Desktop dock (xl, 1280+) */}
      <nav
        className="pointer-events-none fixed inset-x-0 bottom-0 z-40 hidden justify-center pb-[max(var(--app-hotbar-inset),env(safe-area-inset-bottom,0px))] app-desktop:flex"
        aria-label="Main"
      >
        <div
          className={cn(
            "pointer-events-auto flex items-end gap-2 rounded-2xl border border-border bg-card px-3 py-3",
            "",
          )}
        >
          {leftDesktop.map((item) => (
            <HotbarSlot
              key={item.id}
              item={item}
              active={activeId === item.id}
              inboxCount={inboxCount}
              squadDock={squadDock}
              showLabel
            />
          ))}

          <button
            type="button"
            onClick={openCreate}
            aria-label="Create"
            className={cn(
              "mx-2 mb-0.5 grid size-[74px] place-items-center rounded-[22px] border-2 border-[var(--neo-shadow)]",
              "bg-pink text-pink-foreground",
              "-translate-y-4 -rotate-[4deg] jam-motion transition-opacity duration-200 motion-reduce:transition-none hover:opacity-90 focus-visible:outline-none",
              "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
            )}
          >
            <AppIcon icon={ICON.create} size="xl" className="text-pink-foreground" />
          </button>

          {rightDesktop.map((item) => (
            <div key={item.id} className="flex items-end gap-2">
              {item.id === "explore" ? (
                <span
                  className="mb-4 hidden h-11 w-0.5 self-center rounded-full bg-border lg:block"
                  aria-hidden
                />
              ) : null}
              <HotbarSlot
                item={item}
                active={activeId === item.id}
                inboxCount={inboxCount}
                showLabel
              />
            </div>
          ))}
        </div>
      </nav>

      {/* Mobile floating tab bar */}
      <nav
        className={cn(
          "app-hotbar-mobile fixed z-40 flex items-center justify-between app-desktop:hidden",
          "left-3 right-3 rounded-2xl border border-border bg-card",
          "",
          "h-[68px] px-2",
        )}
        style={{
          bottom: "max(var(--app-hotbar-inset), env(safe-area-inset-bottom, 0px))",
        }}
        aria-label="Main"
      >
        {mobileSlots.slice(0, 2).map((item) => (
          <MobileHotbarLink
            key={item.id}
            item={item}
            active={mobileActiveId === item.id}
            inboxCount={inboxCount}
            squadDock={squadDock}
          />
        ))}

        <button
          type="button"
          onClick={openCreate}
          aria-label="Create"
          className={cn(
            "mb-7 grid size-[60px] place-items-center rounded-[20px] border-2 border-[var(--neo-shadow)]",
            "bg-pink text-pink-foreground",
            "-rotate-[4deg] transition-transform active:scale-95 motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-none",
            "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
          )}
        >
          <AppIcon icon={ICON.create} size="xl" className="text-pink-foreground" />
        </button>

        {mobileSlots.slice(2).map((item) => (
          <MobileHotbarLink
            key={item.id}
            item={item}
            active={mobileActiveId === item.id}
            inboxCount={inboxCount}
            squadDock={squadDock}
          />
        ))}

        <button
          ref={moreTriggerRef}
          type="button"
          onClick={() => setMoreOpen(true)}
          aria-label="More"
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          aria-controls="app-more-sheet"
          className={cn(
            "relative flex min-h-11 min-w-0 flex-1 flex-col items-center gap-0.5 px-0 text-center text-base font-bold leading-tight tracking-tight transition-colors",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
            moreActive ? "text-primary" : "text-muted-foreground",
          )}
        >
          <span className="relative inline-flex size-6 shrink-0 items-center justify-center">
            <AppIcon icon={ICON.more} size="lg" tone={moreActive ? "primary" : "muted"} />
          </span>
          <span className="max-w-full text-center leading-tight tracking-tight">More</span>
          {moreActive ? (
            <span className="mt-0.5 h-1 w-[18px] rounded-full bg-primary" aria-hidden />
          ) : (
            <span className="mt-0.5 h-1 w-[18px]" aria-hidden />
          )}
        </button>
      </nav>

      <CreateSheet
        open={createOpen}
        onOpenChange={setCreateOpen}
        availabilityCount={availabilityCount}
        triggerRef={createTriggerRef}
      />
      <MoreSheet open={moreOpen} onOpenChange={setMoreOpen} returnFocusRef={moreTriggerRef} />
    </>
  )
}

function HotbarSlot({
  item,
  active,
  inboxCount,
  showLabel,
  squadDock,
}: {
  item: (typeof HOTBAR_SLOTS)[number]
  active: boolean
  inboxCount: number
  showLabel?: boolean
  squadDock?: SquadDockState
}) {
  const isSquad = item.id === "squads" && squadDock !== undefined
  const multi = isSquad && squadDock.squads.length >= 2
  const href = isSquad && !multi ? squadDockHref(squadDock) : item.href
  const className = cn(
    "relative flex h-[62px] min-w-[62px] flex-col items-center justify-center gap-0.5 rounded-xl border px-1",
    "text-xs font-bold transition-transform motion-reduce:transition-none focus-visible:outline-none",
    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
    active
      ? "-translate-y-2 border-border bg-primary text-primary-foreground"
      : "border-border bg-background text-muted-foreground hover:text-foreground",
  )
  const content = (
    <>
      <span
        className={cn(
          "absolute left-2 top-1 text-xs font-bold opacity-80",
          active ? "text-primary-foreground" : "text-muted-foreground",
        )}
        aria-hidden
      >
        {item.key}
      </span>
      {active && showLabel ? (
        <span
          className={cn(
            "absolute -top-10 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-md",
            "border border-border bg-foreground px-3 py-1 text-xs font-extrabold text-background",
            "after:absolute after:left-1/2 after:top-full after:-ml-2 after:border-[6px] after:border-transparent",
            "after:border-t-foreground after:content-['']",
          )}
        >
          {item.label}
        </span>
      ) : null}
      <span className="relative inline-flex size-6 shrink-0 items-center justify-center">
        <AppIcon
          icon={item.icon}
          size="lg"
          className={active ? "text-primary-foreground" : undefined}
        />
        {item.badge === "inbox" ? <SlotBadge count={inboxCount} /> : null}
        {isSquad ? <SquadDockBadge state={squadDock} /> : null}
      </span>
      {!active ? <span className="leading-none">{item.label}</span> : null}
    </>
  )

  if (multi) {
    return (
      <SquadDockMenu state={squadDock}>
        <button
          type="button"
          data-squad-dock-trigger=""
          aria-label="Squad: choose a squad"
          aria-haspopup="dialog"
          title={`${item.label} (${item.key})`}
          className={className}
        >
          {content}
        </button>
      </SquadDockMenu>
    )
  }

  return (
    <Link
      href={href}
      aria-label={item.label}
      aria-current={active ? "page" : undefined}
      title={`${item.label} (${item.key})`}
      className={className}
    >
      {content}
    </Link>
  )
}

function MobileHotbarLink({
  item,
  active,
  inboxCount,
  squadDock,
}: {
  item: (typeof MOBILE_TABS)[number]
  active: boolean
  inboxCount: number
  squadDock?: SquadDockState
}) {
  if (!item.href) return null
  const isSquad = item.id === "squads" && squadDock !== undefined
  const multi = isSquad && squadDock.squads.length >= 2
  const href = isSquad && !multi ? squadDockHref(squadDock) : item.href
  const className = cn(
    "relative flex min-h-11 min-w-0 flex-1 flex-col items-center gap-0.5 px-0 text-center text-base font-bold leading-tight tracking-tight transition-colors",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
    active ? "text-primary" : "text-muted-foreground",
  )
  const content = (
    <>
      <span className="relative inline-flex size-6 shrink-0 items-center justify-center">
        <AppIcon icon={item.icon} size="lg" tone={active ? "primary" : "muted"} />
        {item.badge === "inbox" ? (
          <span className="absolute -right-3 -top-2 flex min-h-[18px] min-w-[18px] items-center justify-center rounded-full border border-border bg-peach px-0.5 text-xs font-bold text-peach-foreground">
            {inboxCount > 9 ? "9+" : inboxCount}
          </span>
        ) : null}
        {isSquad ? (
          <SquadDockBadge
            state={squadDock}
            className="absolute -right-3 -top-2 flex min-h-[18px] min-w-[18px] items-center justify-center rounded-full border border-border bg-pink px-0.5 text-xs font-bold text-pink-foreground"
          />
        ) : null}
      </span>
      <span className="max-w-full text-center leading-tight tracking-tight">{item.label}</span>
      {active ? (
        <span className="mt-0.5 h-1 w-[18px] rounded-full bg-primary" aria-hidden />
      ) : (
        <span className="mt-0.5 h-1 w-[18px]" aria-hidden />
      )}
    </>
  )

  if (multi) {
    return (
      <SquadDockMenu state={squadDock}>
        <button
          type="button"
          data-squad-dock-trigger=""
          aria-label="Squad: choose a squad"
          aria-haspopup="dialog"
          className={className}
        >
          {content}
        </button>
      </SquadDockMenu>
    )
  }

  return (
    <Link
      href={href}
      aria-label={item.label}
      aria-current={active ? "page" : undefined}
      className={className}
    >
      {content}
    </Link>
  )
}
/** Bottom padding so page content clears the floating hotbar (safe-area aware). */
export const BENTO_HOTBAR_OFFSET_CLASS = "app-shell-main"

export type { HotbarSlotId }
