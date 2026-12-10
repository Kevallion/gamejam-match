"use client"

import Link from "next/link"
import { useState, type ReactNode } from "react"
import { usePathname } from "next/navigation"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { UnreadPill } from "@/components/squad/squad-tabs"
import { useMyActiveSquads, type MySquad } from "@/hooks/use-my-squads"
import { useSquadUnread, type SquadUnreadMap } from "@/hooks/use-squad-unread"
import { squadChatHref, squadSpaceHref } from "@/lib/squad-links"

/**
 * Dock Squad tab (SQUAD-CHAT-ACCESS): one active squad -> its space; several -> a list of them with
 * unread badges; none (or data not loaded / failed) -> the squads page as before. Existing data only.
 */
export type SquadDockState = {
  squads: MySquad[]
  unread: SquadUnreadMap | null
  /** Sum of the unread counts, 0 while unknown. */
  total: number
  capped: boolean
}

export function useSquadDock(userId: string | undefined): SquadDockState {
  const squads = useMyActiveSquads(userId) ?? []
  const pathname = usePathname()
  const unread = useSquadUnread(
    squads.map((squad) => squad.id),
    pathname,
  )
  let total = 0
  let capped = false
  if (unread) {
    for (const squad of squads) {
      const entry = unread.get(squad.id.toLowerCase())
      if (!entry) continue
      total += entry.unread
      capped ||= entry.capped
    }
  }
  return { squads, unread, total, capped }
}

/** The chat when something is unread, the space otherwise. */
export function dockSquadHref(state: SquadDockState, squad: MySquad): string {
  return (state.unread?.get(squad.id.toLowerCase())?.unread ?? 0) > 0
    ? squadChatHref(squad.id)
    : squadSpaceHref(squad.id)
}

/** Href of the Squad tab when it is a plain link (no squad, or exactly one). */
export function squadDockHref(state: SquadDockState): string {
  return state.squads.length === 1 ? dockSquadHref(state, state.squads[0]) : "/teams"
}

export function SquadDockBadge({ state, className }: { state: SquadDockState; className?: string }) {
  if (state.total <= 0) return null
  const shown = state.capped || state.total > 99 ? "99+" : String(state.total)
  return (
    <span
      className={
        className ??
        "absolute -right-2 -top-2 flex min-h-[22px] min-w-[22px] items-center justify-center rounded-full border border-border bg-pink px-1 text-xs font-bold text-pink-foreground"
      }
    >
      <span aria-hidden>{shown}</span>
      <span className="sr-only">{`, ${shown} unread messages`}</span>
    </span>
  )
}

/** Wraps the Squad tab button when there are several squads: a popover list instead of a link. */
export function SquadDockMenu({
  state,
  children,
}: {
  state: SquadDockState
  /** The trigger button (rendered with asChild). */
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent side="top" align="center" sideOffset={14} className="w-[min(20rem,calc(100vw-1.5rem))] p-2">
        <p className="px-3 pb-1 pt-2 text-base font-bold text-foreground">Your squads</p>
        <ul className="flex flex-col">
          {state.squads.map((squad) => {
            const entry = state.unread?.get(squad.id.toLowerCase())
            return (
              <li key={squad.id}>
                <Link
                  prefetch={false}
                  href={dockSquadHref(state, squad)}
                  onClick={() => setOpen(false)}
                  className="flex min-h-11 items-center justify-between gap-3 rounded-lg px-3 text-base font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="min-w-0 truncate">{squad.name}</span>
                  {entry ? <UnreadPill count={entry.unread} capped={entry.capped} /> : null}
                </Link>
              </li>
            )
          })}
        </ul>
        <Link
          href="/teams"
          onClick={() => setOpen(false)}
          className="mt-1 flex min-h-11 items-center rounded-lg border-t border-border px-3 text-base font-semibold text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Explore all squads
        </Link>
      </PopoverContent>
    </Popover>
  )
}