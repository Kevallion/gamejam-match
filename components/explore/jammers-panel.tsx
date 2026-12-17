"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { UserRoundSearch } from "lucide-react"
import { JammerCard, type SquadOption } from "@/components/player-card"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { PagerA } from "@/components/ui/pager-a"
import { usePaged } from "@/components/explore/use-paged"
import { supabase } from "@/lib/supabase"
import { loadMoreAvailablePlayers } from "@/app/actions/find-members-actions"
import type { AvailablePlayerListItem } from "@/lib/queries"

type LoadState = "loading" | "ready" | "error"

const STEP = 48

/** Loads every available jammer through the existing public read action (no new data). */
export function useAvailableJammers() {
  const [players, setPlayers] = useState<AvailablePlayerListItem[]>([])
  const [state, setState] = useState<LoadState>("loading")
  const load = useCallback(async () => {
    setState("loading")
    const all: AvailablePlayerListItem[] = []
    let offset = 0
    try {
      for (let i = 0; i < 40; i++) {
        const result = await loadMoreAvailablePlayers({ offset, limit: STEP })
        if (result.error) {
          setState("error")
          return
        }
        all.push(...result.players)
        if (!result.hasMore) break
        offset = result.nextOffset
      }
    } catch {
      setState("error")
      return
    }
    setPlayers(all)
    setState("ready")
  }, [])
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
  }, [load])
  return { players, state, reload: load }
}

/** Squads of the signed-in user, for the invite action on jammer cards (same read as the jammers grid). */
export function useMySquadOptions() {
  const [squads, setSquads] = useState<SquadOption[]>([])
  useEffect(() => {
    let cancelled = false
    const run = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      const uid = session?.user?.id
      if (!uid) return
      const { data } = await supabase
        .from("teams")
        .select("id, team_name, game_name")
        .eq("user_id", uid)
        .gt("expires_at", new Date().toISOString())
      if (!cancelled && data) {
        setSquads(data.map((t) => ({ id: t.id as string, team_name: (t.team_name as string | null) ?? "Untitled Squad", game_name: (t.game_name as string | null) ?? undefined })))
      }
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [])
  return squads
}

export function JammerGrid({ players, mySquads }: { players: AvailablePlayerListItem[]; mySquads: SquadOption[] }) {
  return (
    <ul className="app-card-grid grid w-full list-none grid-cols-1 items-stretch gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {players.map((player) => (
        <li key={player.id} className="h-full min-h-0 min-w-0">
          <JammerCard player={player} mySquads={mySquads} />
        </li>
      ))}
    </ul>
  )
}

export function JammersStateBlock({ state, onRetry }: { state: LoadState; onRetry: () => void }) {
  if (state === "loading") {
    return (
      <div className="grid gap-5 md:grid-cols-2 min-[70rem]:grid-cols-3" aria-busy="true" aria-label="Loading jammers">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-44 rounded-2xl" />
        ))}
      </div>
    )
  }
  const error = state === "error"
  return (
    <Empty className="rounded-2xl border border-border bg-card">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <UserRoundSearch />
        </EmptyMedia>
        <EmptyTitle>{error ? "We couldn't load jammers right now" : "No jammers are available right now"}</EmptyTitle>
        <EmptyDescription>
          {error ? "Check your connection and try again." : "Post your availability so squads can find you."}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        {error ? (
          <Button type="button" className="min-h-11 rounded-xl" onClick={onRetry}>
            Try again
          </Button>
        ) : (
          <Button asChild className="min-h-11 rounded-xl">
            <Link href="/dashboard?tab=availability">Post availability</Link>
          </Button>
        )}
      </EmptyContent>
    </Empty>
  )
}

/** Explore › Jammers: all available jammers, pager A (8 per page on desktop, 4 on mobile). */
export function JammersPanel() {
  const { players, state, reload } = useAvailableJammers()
  const mySquads = useMySquadOptions()
  const paged = usePaged(players, 8, 4)
  return (
    <section
      role="tabpanel"
      id="explore-panel-jammers"
      aria-labelledby="explore-tab-jammers"
      className="mx-auto w-full max-w-7xl px-4 pb-16 pt-6 lg:px-6"
    >
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h2 className="text-2xl font-extrabold text-foreground">Jammers looking for a squad</h2>
        {state === "ready" ? <span className="text-base font-bold text-muted-foreground">{players.length}</span> : null}
        <Link href="/find-members?view=directory" className="ml-auto inline-flex min-h-11 items-center text-base font-bold text-teal underline-offset-4 hover:underline">
          Directory
        </Link>
      </div>
      {state !== "ready" || players.length === 0 ? (
        <JammersStateBlock state={state} onRetry={reload} />
      ) : (
        <>
          <JammerGrid players={paged.slice} mySquads={mySquads} />
          <PagerA page={paged.page} pageCount={paged.pageCount} onPageChange={paged.setPage} label="Jammers" />
        </>
      )}
    </section>
  )
}
