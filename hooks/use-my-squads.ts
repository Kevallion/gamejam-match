"use client"

import { useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import { supabase } from "@/lib/supabase"

export type MySquad = { id: string; name: string; isOwner: boolean; engine: string | null }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/** A squad is active until the end of its jam day; no end date means still active. */
function isActive(jamEndDate: string | null | undefined, now: number): boolean {
  if (!jamEndDate) return true
  const end = Date.parse(`${jamEndDate.slice(0, 10)}T23:59:59.999Z`)
  return Number.isNaN(end) ? true : end >= now
}

/**
 * Squads the signed-in user owns or has joined and whose jam is not over, for the dock Squad tab.
 * Same two reads the dashboard already does (teams.user_id, team_members.user_id), under the user's
 * own session. null while loading or on error: the dock then keeps its plain /teams link.
 */
export function useMyActiveSquads(userId: string | undefined): MySquad[] | null {
  const pathname = usePathname()
  const [squads, setSquads] = useState<MySquad[] | null>(null)

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    const load = async () => {
      const [owned, joined] = await Promise.all([
        supabase.from("teams").select("id, team_name, jam_end_date, engine").eq("user_id", userId),
        supabase.from("team_members").select("team_id").eq("user_id", userId),
      ])
      if (cancelled) return
      if (owned.error || joined.error) {
        setSquads(null)
        return
      }
      const ownedIds = new Set((owned.data ?? []).map((row) => String(row.id)))
      const joinedIds = (joined.data ?? []).map((row) => String(row.team_id)).filter((id) => !ownedIds.has(id))
      let joinedRows: { id: unknown; team_name: unknown; jam_end_date: unknown; engine: unknown }[] = []
      if (joinedIds.length > 0) {
        const res = await supabase.from("teams").select("id, team_name, jam_end_date, engine").in("id", joinedIds)
        if (cancelled) return
        if (res.error) {
          setSquads(null)
          return
        }
        joinedRows = res.data ?? []
      }
      const now = Date.now()
      const rows = [
        ...(owned.data ?? []).map((row) => ({ row, isOwner: true })),
        ...joinedRows.map((row) => ({ row, isOwner: false })),
      ]
      setSquads(
        rows
          .filter(({ row }) => UUID.test(String(row.id)) && isActive(row.jam_end_date as string | null, now))
          .map(({ row, isOwner }) => ({
            id: String(row.id),
            name: String(row.team_name ?? "").trim() || "Squad",
            isOwner,
            engine: typeof row.engine === "string" ? row.engine : null,
          }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      )
    }
    void load().catch(() => {
      if (!cancelled) setSquads(null)
    })
    return () => {
      cancelled = true
    }
  }, [userId, pathname])

  return squads
}