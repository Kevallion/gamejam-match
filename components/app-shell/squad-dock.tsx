"use client"

import { usePathname } from "next/navigation"
import { useMyActiveSquads, type MySquad } from "@/hooks/use-my-squads"
import { useSquadUnread, type SquadUnreadMap } from "@/hooks/use-squad-unread"

/**
 * Dock Squad tab unread badge (SQUAD-CHAT-ACCESS, revised after Wisllor's feedback on 6bee2c7):
 * The tab itself always opens the squad listings page (/teams); the user's squads are listed in the
 * "My squads" row at the top of /teams. Total unread from existing data; no badge while loading or on error.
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