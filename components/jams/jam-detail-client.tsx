"use client"

/* eslint-disable @next/next/no-img-element */

import { useMemo, useState, type KeyboardEvent } from "react"
import Link from "next/link"
import { ArrowLeft, CalendarDays, ExternalLink, Search, User, Users, UsersRound, X } from "lucide-react"
import { TeamCard } from "@/components/team-card"
import { JammerGrid, useMySquadOptions } from "@/components/explore/jammers-panel"
import { formatRecruitingSquads, jamCreateSquadHref } from "@/components/explore/jams-list"
import { usePaged } from "@/components/explore/use-paged"
import { PagerA } from "@/components/ui/pager-a"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import type { JamDetailData } from "@/lib/jams/jam-detail-helpers"
import { toSafeExternalUrl } from "@/lib/safe-url"
import { cn } from "@/lib/utils"

type ActiveTab = "squads" | "jammers"

const DATE_FMT = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" })
const NUM_FMT = new Intl.NumberFormat("en-US")

const BTN_BASE =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-4 text-base font-extrabold transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
const BTN_PRIMARY = cn(BTN_BASE, "border-teal bg-teal text-teal-foreground hover:bg-teal/90 active:opacity-90")
const BTN_SECONDARY = cn(BTN_BASE, "border-control-border bg-card text-foreground hover:border-teal active:opacity-90")
const LINK_ITCH =
  "inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg px-2 text-base font-bold text-muted-foreground transition-colors hover:text-foreground motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"

function formatJamDateRange(startsAt: string, endsAt: string): string | null {
  const start = new Date(startsAt)
  const end = new Date(endsAt)
  const validStart = Number.isFinite(start.getTime())
  const validEnd = Number.isFinite(end.getTime())
  if (validStart && validEnd) {
    return `${DATE_FMT.format(start)} – ${DATE_FMT.format(end)}`
  }
  if (validStart) return `Starts ${DATE_FMT.format(start)}`
  if (validEnd) return `Ends ${DATE_FMT.format(end)}`
  return null
}

function JamCoverFallback() {
  return (
    <svg
      viewBox="0 0 640 240"
      className="size-full"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <rect width="640" height="240" className="fill-muted" />
      <circle cx="520" cy="60" r="110" className="fill-teal/20" />
      <circle cx="130" cy="200" r="95" className="fill-pink/25" />
      <rect
        x="44"
        y="44"
        width="72"
        height="72"
        rx="16"
        className="fill-card stroke-border"
        strokeWidth="2"
      />
      <path
        d="M68 80h24M80 68v24"
        className="stroke-teal"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <line
        x1="140"
        y1="68"
        x2="320"
        y2="68"
        className="stroke-border"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <line
        x1="140"
        y1="92"
        x2="250"
        y2="92"
        className="stroke-border/60"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function JamDetailClient({ data }: { data: JamDetailData }) {
  const { jam, squads, jammers, jammersCount } = data
  const mySquads = useMySquadOptions()

  const [activeTab, setActiveTab] = useState<ActiveTab>("squads")
  const [squadQuery, setSquadQuery] = useState("")
  const [jammerQuery, setJammerQuery] = useState("")
  const [imageFailed, setImageFailed] = useState(false)

  const safeJamUrl = toSafeExternalUrl(jam.url)
  const safeImageUrl = toSafeExternalUrl(jam.imageUrl)
  const dateRangeLabel = formatJamDateRange(jam.starts_at, jam.ends_at)
  const recruitingLabel = formatRecruitingSquads(jam.recruiting_squads_count)
  const createSquadHref = jamCreateSquadHref(jam.title)

  const filteredSquads = useMemo(() => {
    const q = squadQuery.trim().toLowerCase()
    if (!q) return squads
    return squads.filter((team) => {
      const hay = [
        team.name,
        team.engine,
        team.language,
        team.description,
        ...team.roles.map((r) => r.label),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
      return hay.includes(q)
    })
  }, [squads, squadQuery])

  const filteredJammers = useMemo(() => {
    const q = jammerQuery.trim().toLowerCase()
    if (!q) return jammers
    return jammers.filter((player) => {
      const hay = [
        player.username,
        player.role,
        player.engine,
        player.language,
        player.bio,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
      return hay.includes(q)
    })
  }, [jammers, jammerQuery])

  const squadsPaged = usePaged(filteredSquads, 6, 4)
  const jammersPaged = usePaged(filteredJammers, 6, 4)

  function handleTabKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight" && event.key !== "Home" && event.key !== "End") {
      return
    }
    event.preventDefault()
    const next: ActiveTab =
      event.key === "Home"
        ? "squads"
        : event.key === "End"
          ? "jammers"
          : activeTab === "squads"
            ? "jammers"
            : "squads"
    setActiveTab(next)
    document.getElementById(`jam-tab-${next}`)?.focus()
  }

  return (
    <div className="mx-auto w-full max-w-[1160px] px-4 pb-16 pt-6 lg:px-6">
      <div className="grid min-w-0 grid-cols-1 items-start gap-6 lg:grid-cols-[340px_minmax(0,1fr)] lg:gap-8">
        {/* Left sticky dossier rail (Maquette B — Bureau de jam) */}
        <aside className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-24" aria-labelledby="jam-detail-title">
          <div>
            <Link
              href="/teams?tab=jams"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg px-1 text-base font-bold text-muted-foreground transition-colors hover:text-foreground motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
            >
              <ArrowLeft className="size-4 shrink-0" aria-hidden />
              <span>Jams</span>
            </Link>
          </div>

          <section className="overflow-hidden rounded-2xl border border-border bg-card">
            <div className="h-24 w-full border-b border-border bg-muted/40 lg:h-28">
              {safeImageUrl && !imageFailed ? (
                <img
                  src={safeImageUrl}
                  alt=""
                  className="size-full object-cover"
                  onError={() => setImageFailed(true)}
                />
              ) : (
                <JamCoverFallback />
              )}
            </div>

            <div className="flex flex-col items-start gap-4 p-5 lg:p-6">
              {jam.is_live ? (
                <span className="inline-flex items-center gap-2 text-base font-bold text-foreground">
                  <span aria-hidden className="size-2 shrink-0 rounded-full bg-destructive" />
                  Live now
                </span>
              ) : jam.is_ended ? (
                <span className="text-base font-bold text-muted-foreground">Ended</span>
              ) : null}

              <h1
                id="jam-detail-title"
                className="text-balance text-2xl font-extrabold leading-tight tracking-tight text-foreground sm:text-[1.75rem] [overflow-wrap:anywhere]"
              >
                {jam.title}
              </h1>

              <div className="flex w-full flex-col gap-2.5 text-base text-muted-foreground">
                {dateRangeLabel ? (
                  <span className="inline-flex items-center gap-2 tabular-nums">
                    <CalendarDays className="size-4 shrink-0 text-teal" aria-hidden />
                    <span>{dateRangeLabel}</span>
                  </span>
                ) : null}
                {jam.host ? (
                  <span className="inline-flex items-center gap-2 [overflow-wrap:anywhere]">
                    <User className="size-4 shrink-0" aria-hidden />
                    <span>Hosted by {jam.host}</span>
                  </span>
                ) : null}
                <span className="inline-flex items-center gap-2 tabular-nums">
                  <UsersRound className="size-4 shrink-0" aria-hidden />
                  <span>{recruitingLabel}</span>
                </span>
                {jam.joinedCount > 0 ? (
                  <span className="inline-flex items-center gap-2 tabular-nums">
                    <Users className="size-4 shrink-0" aria-hidden />
                    <span>{NUM_FMT.format(jam.joinedCount)} joined on itch.io</span>
                  </span>
                ) : null}
              </div>

              <div className="flex w-full flex-col gap-2 border-t border-border pt-4">
                <Link href={createSquadHref} className={cn(BTN_PRIMARY, "w-full")}>
                  Create a squad
                </Link>
                {safeJamUrl ? (
                  <a
                    href={safeJamUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={LINK_ITCH}
                    aria-label={`View ${jam.title} on itch.io (opens in a new tab)`}
                  >
                    <span>View on itch.io</span>
                    <ExternalLink className="size-4 shrink-0" aria-hidden />
                  </a>
                ) : null}
              </div>
            </div>
          </section>
        </aside>

        {/* Right workspace: tabs + filters + v4 cards + discreet Pager A */}
        <section className="flex min-w-0 flex-col gap-5 lg:pt-14" aria-label="Squads and available jammers">
          <div
            role="tablist"
            aria-label="Jam participants"
            onKeyDown={handleTabKeyDown}
            className="flex items-center gap-2 border-b border-border"
          >
            <button
              id="jam-tab-squads"
              type="button"
              role="tab"
              aria-selected={activeTab === "squads"}
              aria-controls="jam-panel-squads"
              tabIndex={activeTab === "squads" ? 0 : -1}
              onClick={() => setActiveTab("squads")}
              className={cn(
                "relative inline-flex min-h-12 items-center gap-2 px-4 text-base font-extrabold transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal",
                activeTab === "squads" ? "text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <span>Squads</span>
              <span
                className={cn(
                  "tabular-nums font-bold",
                  activeTab === "squads" ? "text-teal" : "text-muted-foreground",
                )}
              >
                ({squads.length})
              </span>
              {activeTab === "squads" ? (
                <span aria-hidden className="absolute inset-x-0 -bottom-px h-[3px] rounded-t bg-teal" />
              ) : null}
            </button>

            <button
              id="jam-tab-jammers"
              type="button"
              role="tab"
              aria-selected={activeTab === "jammers"}
              aria-controls="jam-panel-jammers"
              tabIndex={activeTab === "jammers" ? 0 : -1}
              onClick={() => setActiveTab("jammers")}
              className={cn(
                "relative inline-flex min-h-12 items-center gap-2 px-4 text-base font-extrabold transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal",
                activeTab === "jammers" ? "text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <span>Available jammers</span>
              <span
                className={cn(
                  "tabular-nums font-bold",
                  activeTab === "jammers" ? "text-teal" : "text-muted-foreground",
                )}
              >
                ({jammersCount})
              </span>
              {activeTab === "jammers" ? (
                <span aria-hidden className="absolute inset-x-0 -bottom-px h-[3px] rounded-t bg-teal" />
              ) : null}
            </button>
          </div>

          {activeTab === "squads" ? (
            <div id="jam-panel-squads" role="tabpanel" aria-labelledby="jam-tab-squads" className="flex min-w-0 flex-col gap-4">
              {squads.length > 0 ? (
                <div className="relative flex items-center">
                  <Search className="pointer-events-none absolute left-3.5 size-4 text-muted-foreground" aria-hidden />
                  <Input
                    type="search"
                    value={squadQuery}
                    onChange={(e) => setSquadQuery(e.target.value)}
                    placeholder="Filter squads by name, engine, or role"
                    aria-label="Filter squads for this jam"
                    className="min-h-11 pl-10 pr-11 text-base"
                  />
                  {squadQuery ? (
                    <button
                      type="button"
                      onClick={() => setSquadQuery("")}
                      aria-label="Clear squad filter"
                      className="absolute right-1 inline-flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-teal"
                    >
                      <X className="size-4" aria-hidden />
                    </button>
                  ) : null}
                </div>
              ) : null}

              {squads.length === 0 ? (
                <Empty className="rounded-2xl border border-border bg-card">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <UsersRound />
                    </EmptyMedia>
                    <EmptyTitle>No squads recruiting for this jam yet</EmptyTitle>
                    <EmptyDescription>
                      Be the first to form a squad for {jam.title} and start inviting teammates.
                    </EmptyDescription>
                  </EmptyHeader>
                  <EmptyContent>
                    <Link href={createSquadHref} className={BTN_PRIMARY}>
                      Create the first squad
                    </Link>
                  </EmptyContent>
                </Empty>
              ) : filteredSquads.length === 0 ? (
                <Empty className="rounded-2xl border border-border bg-card">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <Search />
                    </EmptyMedia>
                    <EmptyTitle>No squads match your filter</EmptyTitle>
                    <EmptyDescription>Try a different keyword or clear the search to see all recruiting squads.</EmptyDescription>
                  </EmptyHeader>
                  <EmptyContent>
                    <Button type="button" variant="outline" className="min-h-11 rounded-xl text-base" onClick={() => setSquadQuery("")}>
                      Clear filter
                    </Button>
                  </EmptyContent>
                </Empty>
              ) : (
                <>
                  <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-2">
                    {squadsPaged.slice.map((team) => (
                      <TeamCard key={team.id} team={team} />
                    ))}
                  </div>
                  <PagerA
                    page={squadsPaged.page}
                    pageCount={squadsPaged.pageCount}
                    onPageChange={squadsPaged.setPage}
                    label="Recruiting squads"
                  />
                </>
              )}
            </div>
          ) : (
            <div id="jam-panel-jammers" role="tabpanel" aria-labelledby="jam-tab-jammers" className="flex min-w-0 flex-col gap-4">
              {jammers.length > 0 ? (
                <div className="relative flex items-center">
                  <Search className="pointer-events-none absolute left-3.5 size-4 text-muted-foreground" aria-hidden />
                  <Input
                    type="search"
                    value={jammerQuery}
                    onChange={(e) => setJammerQuery(e.target.value)}
                    placeholder="Filter jammers by name, role, or engine"
                    aria-label="Filter available jammers"
                    className="min-h-11 pl-10 pr-11 text-base"
                  />
                  {jammerQuery ? (
                    <button
                      type="button"
                      onClick={() => setJammerQuery("")}
                      aria-label="Clear jammer filter"
                      className="absolute right-1 inline-flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-teal"
                    >
                      <X className="size-4" aria-hidden />
                    </button>
                  ) : null}
                </div>
              ) : null}

              {jammers.length === 0 ? (
                <Empty className="rounded-2xl border border-border bg-card">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <Users />
                    </EmptyMedia>
                    <EmptyTitle>No available jammers right now</EmptyTitle>
                    <EmptyDescription>
                      Create a squad for {jam.title} so jammers browsing this jam can apply directly.
                    </EmptyDescription>
                  </EmptyHeader>
                  <EmptyContent>
                    <Link href={createSquadHref} className={BTN_SECONDARY}>
                      Create a squad
                    </Link>
                  </EmptyContent>
                </Empty>
              ) : filteredJammers.length === 0 ? (
                <Empty className="rounded-2xl border border-border bg-card">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <Search />
                    </EmptyMedia>
                    <EmptyTitle>No jammers match your filter</EmptyTitle>
                    <EmptyDescription>Clear your search to browse all available jammers.</EmptyDescription>
                  </EmptyHeader>
                  <EmptyContent>
                    <Button type="button" variant="outline" className="min-h-11 rounded-xl text-base" onClick={() => setJammerQuery("")}>
                      Clear filter
                    </Button>
                  </EmptyContent>
                </Empty>
              ) : (
                <>
                  <JammerGrid players={jammersPaged.slice} mySquads={mySquads} columns={3} />
                  <PagerA
                    page={jammersPaged.page}
                    pageCount={jammersPaged.pageCount}
                    onPageChange={jammersPaged.setPage}
                    label="Available jammers"
                  />
                </>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
