"use client"

/* eslint-disable @next/next/no-img-element -- decorative static art from /public */

import { Suspense, useEffect, useState } from "react"
import Link from "next/link"
import { ArrowRight, CalendarDays, Hand, Inbox } from "lucide-react"
import { supabase } from "@/lib/supabase"
import { TeamGrid } from "@/components/team-grid"
import { MySquadsRow } from "@/components/teams/my-squads-row"
import { StickyPageTabs, stickyPagePanelId, stickyPageTabId } from "@/components/app-shell/sticky-page-tabs"
import { COMPOSE_AVAILABILITY_HREF, dashboardHref } from "@/components/app-shell/nav-config"
import { useViewParam } from "@/components/account/account-v4"
import { PagerA } from "@/components/ui/pager-a"
import { Skeleton } from "@/components/ui/skeleton"
import { usePaged } from "@/components/explore/use-paged"
import { JamRows, JamsStateBlock, useJams, type JamRow } from "@/components/explore/jams-list"
import { JammerGrid, JammersStateBlock, useAvailableJammers, useMySquadOptions } from "@/components/explore/jammers-panel"
import { useNotificationsContext } from "@/hooks/use-notifications"
import { cn } from "@/lib/utils"

/**
 * INT-7: signed-in home on `/` (v4 mockup home.html), inside the signed-in shell.
 * Reworked from the INT-2 draft (.ds20-pw/int2-home-v4.patch) on top of INT-6:
 * featured jam + "Your availability" + "Inbox", then Squads / Jammers / Jams as tabs at every width
 * (one list at a time, no long scroll), each list with pager A and its loading, error and empty states.
 * Read-only: existing tables and hooks only. The tab is kept in `?view=`.
 */

type HomeTab = "squads" | "jammers" | "jams"
const HOME_TABS: readonly HomeTab[] = ["squads", "jammers", "jams"]

const BTN =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-4 text-base font-extrabold transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
const BTN_PRIMARY = cn(BTN, "border-teal bg-teal text-teal-foreground hover:bg-teal/90")
const BTN_SECONDARY = cn(BTN, "border-control-border bg-card text-foreground hover:border-teal")

const fmt = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" })

function useSignedInUserId() {
  const [uid, setUid] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    supabase.auth.getSession().then(({ data }) => {
      if (!cancelled) setUid(data.session?.user.id ?? null)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      if (!cancelled) setUid(session?.user.id ?? null)
    })
    return () => {
      cancelled = true
      sub.subscription.unsubscribe()
    }
  }, [])
  return uid
}

/** Featured jam: the live jam, otherwise the next one to start. */
function pickFeatured(jams: JamRow[], now: number): JamRow | null {
  const live = jams.find((j) => j.starts_at && j.ends_at && Date.parse(j.starts_at) <= now && Date.parse(j.ends_at) >= now)
  if (live) return live
  return jams.find((j) => j.starts_at && Date.parse(j.starts_at) > now) ?? null
}

function jamPill(jam: JamRow, now: number): { label: string; live: boolean } {
  const s = jam.starts_at ? Date.parse(jam.starts_at) : NaN
  const e = jam.ends_at ? Date.parse(jam.ends_at) : NaN
  if (Number.isFinite(s) && Number.isFinite(e) && s <= now && e >= now) return { label: "Live now", live: true }
  if (Number.isFinite(s) && s > now) {
    const d = Math.max(1, Math.ceil((s - now) / 86400000))
    return { label: d === 1 ? "Starts in 1 day" : `Starts in ${d} days`, live: false }
  }
  return { label: "On the calendar", live: false }
}

/** Render-stable "now" (captured once per mount, keeps render pure). */
function useNow() {
  const [now] = useState(() => Date.now())
  return now
}

function FeaturedJam({ jams, state, reload }: { jams: JamRow[]; state: "loading" | "ready" | "error"; reload: () => void }) {
  const now = useNow()
  const jam = state === "ready" ? pickFeatured(jams, now) : null
  const pill = jam ? jamPill(jam, now) : null
  const dates = jam?.starts_at && jam.ends_at ? `${fmt.format(new Date(jam.starts_at))} – ${fmt.format(new Date(jam.ends_at))}` : null

  let body: React.ReactNode
  if (state === "loading") {
    body = (
      <div aria-busy="true" aria-label="Loading the next jam" className="grid gap-4">
        <Skeleton className="h-8 w-40 rounded-full" />
        <Skeleton className="h-10 w-4/5 rounded-xl" />
        <Skeleton className="h-6 w-3/5 rounded-xl" />
        <div className="flex gap-2">
          <Skeleton className="h-11 w-32 rounded-xl" />
          <Skeleton className="h-11 w-32 rounded-xl" />
        </div>
      </div>
    )
  } else if (state === "error") {
    body = (
      <div role="alert" className="grid justify-items-start gap-4">
        <h2 id="home-featured-title" className="text-2xl font-extrabold text-foreground">
          The jam calendar did not load
        </h2>
        <p className="text-base text-muted-foreground">Check your connection and try again. Squads still load below.</p>
        <button type="button" onClick={reload} className={BTN_SECONDARY}>
          Retry
        </button>
      </div>
    )
  } else {
    body = (
      <div className="grid justify-items-start gap-4 max-[900px]:gap-2">
        <span
          className={cn(
            "inline-flex min-h-8 items-center gap-2 rounded-full border px-3 text-base font-bold",
            pill?.live ? "border-pink/60 text-pink-text" : "border-teal/60 text-teal",
          )}
        >
          <CalendarDays className="size-4" aria-hidden />
          {pill?.label ?? "No jam scheduled"}
        </span>
        <h2
          id="home-featured-title"
          className="text-balance text-[clamp(1.75rem,3vw,2.5rem)] font-extrabold leading-tight tracking-tight text-foreground"
        >
          {jam?.title?.trim() || "Find your squad for the next jam"}
        </h2>
        <p className="max-w-prose text-base text-muted-foreground min-[901px]:text-lg">
          {jam
            ? "Find your squad before it starts, or post your availability so squads can find you."
            : "No jam is on the calendar right now. Form a squad for your own project or browse the squads recruiting."}
        </p>
        {dates ? <p className="text-base font-bold text-foreground">{dates}</p> : null}
        <div className="mt-2 flex flex-wrap gap-2">
          <Link href="/teams" className={BTN_PRIMARY}>
            Find a squad
          </Link>
          {jam?.url ? (
            <a href={jam.url} target="_blank" rel="noopener noreferrer" className={BTN_SECONDARY}>
              See the jam
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : (
            <Link href="/teams?tab=jams" className={BTN_SECONDARY}>
              See the jams
            </Link>
          )}
        </div>
      </div>
    )
  }

  return (
    <section
      aria-labelledby={state === "loading" ? undefined : "home-featured-title"}
      aria-label={state === "loading" ? "Featured jam" : undefined}
      className="grid min-w-0 overflow-hidden rounded-3xl border border-border bg-card min-[701px]:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)]"
    >
      <div className="min-w-0 p-6 max-[900px]:p-4">{body}</div>
      <img src="/landing/hero-art.svg" alt="" width={760} height={520} className="h-full min-h-56 w-full object-cover max-[700px]:hidden" />
    </section>
  )
}

type AvailabilityState = { status: "loading" } | { status: "error" } | { status: "ready"; text: string | null }

/** The user's newest active availability post (read only). */
function useMyAvailability(uid: string | null) {
  const [state, setState] = useState<AvailabilityState>({ status: "loading" })
  useEffect(() => {
    if (!uid) return
    let cancelled = false
    supabase
      .from("availability_posts")
      .select("id, availability, expires_at")
      .eq("user_id", uid)
      .gte("expires_at", new Date().toISOString())
      .order("updated_at", { ascending: false })
      .limit(1)
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) setState({ status: "error" })
        else setState({ status: "ready", text: ((data?.[0]?.availability as string | null | undefined) ?? "").trim() || null })
      })
    return () => {
      cancelled = true
    }
  }, [uid])
  return state
}

function SideCard({ title, icon, tone, children }: { title: string; icon: React.ReactNode; tone: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="grid min-w-0 content-start justify-items-start gap-2 rounded-2xl border border-border bg-card p-4 min-[901px]:p-6">
      <h2 className="flex items-center gap-2 text-lg font-extrabold text-foreground">
        <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg border", tone)} aria-hidden>
          {icon}
        </span>
        {title}
      </h2>
      {children}
    </section>
  )
}

function SidePanels({ uid }: { uid: string | null }) {
  const availability = useMyAvailability(uid)
  const notifications = useNotificationsContext()
  const unread = notifications?.unreadCount ?? 0
  const inboxLoading = notifications ? notifications.loading && notifications.notifications.length === 0 : false

  return (
    <div className="grid min-w-0 content-start gap-4 min-[561px]:max-[900px]:grid-cols-2">
      <SideCard title="Your availability" icon={<Hand className="size-4" />} tone="border-teal/60 text-teal">
        <p className="text-base text-muted-foreground" aria-live="polite">
          {availability.status === "loading"
            ? "Loading your posts…"
            : availability.status === "error"
              ? "Your availability did not load. Open My posts to check it."
              : availability.text
                ? availability.text
                : "You have no active availability post."}
        </p>
        <Link
          href={availability.status === "ready" && !availability.text ? COMPOSE_AVAILABILITY_HREF : dashboardHref("availability")}
          className={cn(BTN_SECONDARY, "mt-2")}
        >
          {availability.status === "ready" && !availability.text ? "Post availability" : "Edit availability"}
        </Link>
      </SideCard>
      <SideCard title="Inbox" icon={<Inbox className="size-4" />} tone="border-pink/60 text-pink-text">
        <p className="text-base text-muted-foreground" aria-live="polite">
          {inboxLoading
            ? "Loading your inbox…"
            : unread > 0
              ? `${unread > 99 ? "99+" : unread} unread ${unread === 1 ? "notification" : "notifications"}.`
              : "You're all caught up."}
        </p>
        <Link href={dashboardHref("inbox")} className={cn(BTN_SECONDARY, "mt-2")}>
          Open inbox
        </Link>
      </SideCard>
    </div>
  )
}

function SectionHead({ id, title, href, more }: { id: string; title: string; href: string; more: string }) {
  return (
    <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-0">
      <h2 id={id} className="text-2xl font-extrabold text-foreground">
        {title}
      </h2>
      <Link href={href} className="ml-auto inline-flex min-h-11 items-center gap-2 rounded-lg text-base font-extrabold text-teal hover:text-foreground">
        {more}
        <ArrowRight className="size-4" aria-hidden />
      </Link>
    </div>
  )
}

function HomeSquads() {
  return (
    <>
      <SectionHead id="home-squads-title" title="Squads recruiting now" href="/teams" more="Browse all" />
      <MySquadsRow />
      <div className="mt-2 [&>section]:px-0 [&>section]:pb-0 [&>section]:pt-0 lg:[&>section]:px-0 lg:[&>section]:pb-0">
        <TeamGrid searchQuery="" engineFilter="all" roleFilter="all" levelFilter="all" languageFilter="all" scrollRestoreKey="home-squads" columns={4} embedded />
      </div>
    </>
  )
}

function HomeJammers() {
  const { players, state, reload } = useAvailableJammers()
  const mySquads = useMySquadOptions()
  const paged = usePaged(players, 8, 4)
  return (
    <>
      <SectionHead id="home-jammers-title" title="Jammers available this week" href="/teams?tab=jammers" more="Browse all" />
      {state !== "ready" || players.length === 0 ? (
        <JammersStateBlock state={state} onRetry={reload} />
      ) : (
        <>
          <JammerGrid players={paged.slice} mySquads={mySquads} />
          <PagerA className="mt-4" page={paged.page} pageCount={paged.pageCount} onPageChange={paged.setPage} label="Jammers available this week" />
        </>
      )}
    </>
  )
}

function HomeJams({ jams, state, reload }: { jams: JamRow[]; state: "loading" | "ready" | "error"; reload: () => void }) {
  const now = useNow()
  const upcoming = jams.filter((j) => !j.ends_at || Date.parse(j.ends_at) >= now)
  const paged = usePaged(upcoming, 4, 4)
  return (
    <>
      <SectionHead id="home-jams-title" title="Jams" href="/teams?tab=jams" more="Calendar" />
      {state !== "ready" || upcoming.length === 0 ? (
        <JamsStateBlock state={state} onRetry={reload} emptyText="No jams on the calendar yet" />
      ) : (
        <>
          <JamRows jams={paged.slice} />
          <PagerA className="mt-4" page={paged.page} pageCount={paged.pageCount} onPageChange={paged.setPage} label="Jams" />
        </>
      )}
    </>
  )
}

function HomeV4Inner() {
  const uid = useSignedInUserId()
  const [tab, setTab] = useViewParam(HOME_TABS, "squads")
  const { jams, state: jamsState, reload } = useJams()

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-8 pt-6 lg:px-6">
      <h1 className="sr-only">Home</h1>
      <div className="grid gap-4 min-[901px]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] min-[901px]:gap-6">
        <FeaturedJam jams={jams} state={jamsState} reload={reload} />
        <SidePanels uid={uid} />
      </div>

      <StickyPageTabs
        className="mt-6"
        label="Home sections"
        idPrefix="home"
        tabs={[
          { id: "squads", label: "Squads" },
          { id: "jammers", label: "Jammers" },
          { id: "jams", label: "Jams" },
        ]}
        value={tab}
        onChange={setTab}
      />

      {HOME_TABS.map((id) => (
        <section
          key={id}
          role="tabpanel"
          id={stickyPagePanelId("home", id)}
          aria-labelledby={stickyPageTabId("home", id)}
          hidden={id !== tab}
          className="min-w-0 pt-4"
        >
          {id !== tab ? null : id === "squads" ? (
            <HomeSquads />
          ) : id === "jammers" ? (
            <HomeJammers />
          ) : (
            <HomeJams jams={jams} state={jamsState} reload={reload} />
          )}
        </section>
      ))}
    </div>
  )
}

function HomeV4Fallback() {
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-8 pt-6 lg:px-6" aria-busy="true" aria-label="Loading home">
      <h1 className="sr-only">Home</h1>
      <div className="grid gap-4 min-[901px]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] min-[901px]:gap-6">
        <Skeleton className="h-72 rounded-3xl" />
        <div className="grid gap-4">
          <Skeleton className="h-32 rounded-2xl" />
          <Skeleton className="h-32 rounded-2xl" />
        </div>
      </div>
    </div>
  )
}

/** INT-7: v4 signed-in home. */
export function HomeV4() {
  return (
    <Suspense fallback={<HomeV4Fallback />}>
      <HomeV4Inner />
    </Suspense>
  )
}
