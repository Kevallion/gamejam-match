"use client"

import { useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import { supabase } from "@/lib/supabase"
import { AVAILABILITY_POSTS_CHANGED_EVENT } from "@/lib/availability-count"

/** Read-only count of the user's active availability posts (expires_at >= now), as in the quota guard. */
async function fetchActiveAvailabilityCount(userId: string): Promise<number | null> {
  const { count, error } = await supabase
    .from("availability_posts")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .gte("expires_at", new Date().toISOString())
  return error ? null : (count ?? 0)
}

/**
 * The server passes the first value; this hook keeps it fresh after navigation, tab focus and
 * post changes (create, delete, renew). Read only: no write, no migration.
 */
export function useAvailabilityCount(userId: string | undefined, initialCount = 0) {
  const [count, setCount] = useState(initialCount)
  const pathname = usePathname()

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    const sync = () => {
      void fetchActiveAvailabilityCount(userId).then((next) => {
        if (!cancelled && next !== null) setCount(next)
      })
    }
    const onVisible = () => {
      if (document.visibilityState === "visible") sync()
    }
    sync()
    window.addEventListener(AVAILABILITY_POSTS_CHANGED_EVENT, sync)
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      cancelled = true
      window.removeEventListener(AVAILABILITY_POSTS_CHANGED_EVENT, sync)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [userId, pathname])

  return count
}