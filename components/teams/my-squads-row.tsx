"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { useMyActiveSquads } from "@/hooks/use-my-squads"
import { useSquadUnread } from "@/hooks/use-squad-unread"
import { UnreadPill } from "@/components/squad/squad-tabs"
import { squadChatHref } from "@/lib/squad-links"

/**
 * "My squads" row at the top of /teams (Wisllor's feedback on 6bee2c7): the dock Squad tab always
 * opens /teams, so a signed-in user with squads gets a compact row of chips here, each opening its
 * squad chat (/teams/[id]?tab=chat) with its unread badge. Nothing for signed-out users, users
 * without squads, or while the data loads or fails. Same client reads as the dock; no backend.
 */
export function MySquadsRow() {
  const [userId, setUserId] = useState<string | undefined>(undefined)

  useEffect(() => {
    let cancelled = false
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!cancelled) setUserId(data.session?.user.id)
      })
      .catch(() => {})
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!cancelled) setUserId(session?.user.id)
    })
    return () => {
      cancelled = true
      sub.subscription.unsubscribe()
    }
  }, [])

  const squads = useMyActiveSquads(userId)
  const unread = useSquadUnread(squads?.map((squad) => squad.id) ?? [])

  if (!userId || !squads || squads.length === 0) return null

  return (
    <section aria-labelledby="my-squads-row-title" className="mx-auto w-full max-w-6xl px-4 pt-4 lg:px-6">
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
        <h2 id="my-squads-row-title" className="shrink-0 text-base font-bold text-foreground">
          My squads
        </h2>
        <ul className="scroll-hidden relative -mx-1 flex min-w-0 flex-1 gap-2 overflow-x-auto px-1 py-1">
          {squads.map((squad) => {
            const entry = unread?.get(squad.id.toLowerCase())
            return (
              <li key={squad.id} className="shrink-0">
                <Link
                  prefetch={false}
                  href={squadChatHref(squad.id)}
                  className="inline-flex min-h-11 max-w-[16rem] items-center gap-2 rounded-full border border-border bg-card px-4 text-base font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  <span className="min-w-0 truncate">{squad.name}</span>
                  {entry ? <UnreadPill count={entry.unread} capped={entry.capped} /> : null}
                </Link>
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}