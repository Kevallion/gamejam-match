"use client"

import Link from "next/link"
import { PagerA } from "@/components/ui/pager-a"
import { usePaged, useIsMobileLayout } from "@/components/explore/use-paged"
import { JammerGrid, JammersStateBlock, useAvailableJammers, useMySquadOptions } from "@/components/explore/jammers-panel"

/**
 * INT-2: "Jammers looking for a squad" under the squad grid on desktop Explore › Squads (v4 mockup).
 * On mobile the Jammers tab shows them instead.
 */
export function TeamGridPreview() {
  const isMobile = useIsMobileLayout()
  const { players, state, reload } = useAvailableJammers()
  const mySquads = useMySquadOptions()
  const paged = usePaged(players, 8, 4)
  if (isMobile) return null
  return (
    <section aria-labelledby="explore-jammers-preview-title" className="mx-auto w-full max-w-6xl px-4 pb-16 lg:px-6">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h2 id="explore-jammers-preview-title" className="text-2xl font-extrabold text-foreground">
          Jammers looking for a squad
        </h2>
        {state === "ready" ? <span className="text-base font-bold text-muted-foreground">{players.length}</span> : null}
        <Link href="/teams?tab=jammers" className="ml-auto inline-flex min-h-11 items-center text-base font-bold text-teal underline-offset-4 hover:underline">
          Browse all
        </Link>
      </div>
      {state !== "ready" || players.length === 0 ? (
        <JammersStateBlock state={state} onRetry={reload} />
      ) : (
        <>
          <JammerGrid players={paged.slice} mySquads={mySquads} />
          <PagerA page={paged.page} pageCount={paged.pageCount} onPageChange={paged.setPage} label="Jammers looking for a squad" />
        </>
      )}
    </section>
  )
}
