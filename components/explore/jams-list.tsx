"use client"

/* eslint-disable @next/next/no-img-element, react-hooks/set-state-in-effect, react-hooks/purity */

import { useCallback, useEffect, useState } from "react"
import { CalendarDays, ExternalLink } from "lucide-react"
import { supabase } from "@/lib/supabase"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { PagerA } from "@/components/ui/pager-a"
import { usePaged } from "@/components/explore/use-paged"
import { cn } from "@/lib/utils"
import { toSafeExternalUrl } from "@/lib/safe-url"
import { jamCoverSrc } from "@/lib/v4-art"

type JamRow = {
  id: string
  title: string | null
  url: string | null
  starts_at: string | null
  ends_at: string | null
}

type LoadState = "loading" | "ready" | "error"

const fmt = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" })

function jamStatus(jam: JamRow, now: number): { label: string; tone: "live" | "soon" | "ended" } {
  const start = jam.starts_at ? Date.parse(jam.starts_at) : NaN
  const end = jam.ends_at ? Date.parse(jam.ends_at) : NaN
  if (Number.isFinite(end) && end < now) return { label: "Ended", tone: "ended" }
  if (Number.isFinite(start) && start <= now) return { label: "Live now", tone: "live" }
  if (Number.isFinite(start)) {
    const days = Math.max(1, Math.ceil((start - now) / 86400000))
    return { label: days === 1 ? "Starts in 1 day" : `Starts in ${days} days`, tone: "soon" }
  }
  return { label: "Dates to be announced", tone: "soon" }
}

function jamDates(jam: JamRow): string | null {
  const start = jam.starts_at ? new Date(jam.starts_at) : null
  const end = jam.ends_at ? new Date(jam.ends_at) : null
  if (start && end && Number.isFinite(start.getTime()) && Number.isFinite(end.getTime())) {
    return `${fmt.format(start)} – ${fmt.format(end)}`
  }
  if (start && Number.isFinite(start.getTime())) return `Starts ${fmt.format(start)}`
  return null
}

/** Public read of external_jams (readable by everyone): jams that have not ended, soonest first. */
export function useJams() {
  const [jams, setJams] = useState<JamRow[]>([])
  const [state, setState] = useState<LoadState>("loading")
  const load = useCallback(async () => {
    setState("loading")
    const { data, error } = await supabase
      .from("external_jams")
      .select("id, title, url, starts_at, ends_at")
      .order("starts_at", { ascending: true, nullsFirst: false })
      .limit(120)
    if (error) {
      setState("error")
      return
    }
    setJams((data ?? []) as JamRow[])
    setState("ready")
  }, [])
  useEffect(() => {
    void load()
  }, [load])
  return { jams, state, reload: load }
}

export function JamRows({ jams, now = Date.now() }: { jams: JamRow[]; now?: number }) {
  return (
    <ul className="flex list-none flex-col gap-3 p-0">
      {jams.map((jam) => {
        const status = jamStatus(jam, now)
        const dates = jamDates(jam)
        const title = jam.title?.trim() || "Untitled jam"
        const body = (
          <>
            <span className="relative h-14 w-24 shrink-0 overflow-hidden rounded-xl border border-border bg-muted/30 sm:h-16 sm:w-28" aria-hidden="true">
              <img src={jamCoverSrc(jam.id || title)} alt="" className="size-full object-cover" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="truncate text-lg font-extrabold text-foreground">{title}</span>
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-base text-muted-foreground">
                <span
                  className={cn(
                    "inline-flex items-center font-bold",
                    status.tone === "live"
                      ? "min-h-7 rounded-full border border-pink/60 px-2.5 text-pink"
                      : status.tone === "soon"
                        ? "text-teal"
                        : "text-muted-foreground",
                  )}
                >
                  {status.label}
                </span>
                {dates ? <span>{dates}</span> : null}
              </span>
            </span>
            {jam.url ? <ExternalLink className="size-5 shrink-0 text-muted-foreground" aria-hidden /> : null}
          </>
        )
        const cls = "flex min-h-16 w-full items-center gap-3 rounded-2xl border border-border bg-card p-3 text-left transition-colors hover:border-teal/60 motion-reduce:transition-none"
        return (
          <li key={jam.id} className="min-w-0">
            {toSafeExternalUrl(jam.url) ? (
              <a href={toSafeExternalUrl(jam.url) ?? undefined} target="_blank" rel="noopener noreferrer" className={cls} aria-label={`${title} (opens itch.io in a new tab)`}>
                {body}
              </a>
            ) : (
              <div className={cls}>{body}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

export function JamsStateBlock({ state, onRetry, emptyText }: { state: LoadState; onRetry: () => void; emptyText: string }) {
  if (state === "loading") {
    return (
      <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading jams">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-20 rounded-2xl" />
        ))}
      </div>
    )
  }
  if (state === "error") {
    return (
      <Empty className="rounded-2xl border border-border bg-card">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <CalendarDays />
          </EmptyMedia>
          <EmptyTitle>We couldn&apos;t load jams right now</EmptyTitle>
          <EmptyDescription>Check your connection and try again.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button type="button" className="min-h-11 rounded-xl" onClick={onRetry}>
            Try again
          </Button>
        </EmptyContent>
      </Empty>
    )
  }
  return (
    <Empty className="rounded-2xl border border-border bg-card">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <CalendarDays />
        </EmptyMedia>
        <EmptyTitle>{emptyText}</EmptyTitle>
        <EmptyDescription>New jams show up here as soon as they are listed.</EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}

/** Jams list with pager A: 3 rows per page on desktop (single-row sections), 4 on mobile. */
export function JamsPaged({ heading = "Jams" }: { heading?: string }) {
  const { jams, state, reload } = useJams()
  const paged = usePaged(jams, 3, 4)
  return (
    <section aria-labelledby="explore-jams-title" className="min-w-0">
      <div className="mb-4 flex items-center gap-3">
        <h2 id="explore-jams-title" className="text-2xl font-extrabold text-foreground">
          {heading}
        </h2>
        {state === "ready" ? <span className="text-base font-bold text-muted-foreground">{jams.length}</span> : null}
      </div>
      {state !== "ready" || jams.length === 0 ? (
        <JamsStateBlock state={state} onRetry={reload} emptyText="No jams on the calendar yet" />
      ) : (
        <>
          <JamRows jams={paged.slice} />
          <PagerA page={paged.page} pageCount={paged.pageCount} onPageChange={paged.setPage} label={heading} />
        </>
      )}
    </section>
  )
}

export type { JamRow }
