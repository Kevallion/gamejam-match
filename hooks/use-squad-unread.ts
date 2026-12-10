"use client"

import { useEffect, useState } from "react"
import { getUnreadCounts } from "@/app/actions/team-chat-reads-actions"

export type SquadUnreadMap = ReadonlyMap<string, { unread: number; capped: boolean }>

/**
 * Unread chat messages for some squads, from Pixel's getUnreadCounts (one call for all ids).
 * Returns null while loading and when the call fails: callers show no badge then, never a wrong one.
 * Refreshes when the tab becomes visible again. Read only.
 */
export function useSquadUnread(teamIds: readonly string[], refreshKey?: string): SquadUnreadMap | null {
  const key = [...new Set(teamIds)].sort().join(",")
  const [state, setState] = useState<{ key: string; map: SquadUnreadMap | null }>({ key: "", map: null })

  useEffect(() => {
    if (!key) return
    const ids = key.split(",")
    let cancelled = false
    const sync = () => {
      getUnreadCounts(ids)
        .then((result) => {
          if (cancelled) return
          if (!result.success) {
            setState({ key, map: null })
            return
          }
          setState({
            key,
            map: new Map(result.counts.map((row) => [row.teamId, { unread: row.unread, capped: row.capped }])),
          })
        })
        .catch(() => {
          if (!cancelled) setState({ key, map: null })
        })
    }
    const onVisible = () => {
      if (document.visibilityState === "visible") sync()
    }
    sync()
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      cancelled = true
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [key, refreshKey])

  return key && state.key === key ? state.map : null
}