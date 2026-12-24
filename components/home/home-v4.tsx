"use client"

/* eslint-disable @next/next/no-img-element -- decorative static art from /public */

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight, ExternalLink, Hand, Inbox, UsersRound } from "lucide-react"
import { supabase } from "@/lib/supabase"
import { TeamGrid } from "@/components/team-grid"
import { COMPOSE_AVAILABILITY_HREF, dashboardHref } from "@/components/app-shell/nav-config"
import { PagerA } from "@/components/ui/pager-a"
import { Skeleton } from "@/components/ui/skeleton"
import { usePaged } from "@/components/explore/use-paged"
import {
  JamRows,
  JamsStateBlock,
  formatRecruitingSquads,
  jamCreateSquadHref,
  jamDetailHref,
  useJams,
  type JamRow,
} from "@/components/explore/jams-list"
import { toSafeExternalUrl } from "@/lib/safe-url"
import { JammerGrid, JammersStateBlock, useAvailableJammers, useMySquadOptions } from "@/components/explore/jammers-panel"
import { useNotificationsContext } from "@/hooks/use-notifications"
import { useMyActiveSquads } from "@/hooks/use-my-squads"
import { useSquadUnread } from "@/hooks/use-squad-unread"
import { squadTileSrc } from "@/lib/v4-art"
import { cn } from "@/lib/utils"
import { selectFeaturedJams } from "@/components/home/featured-jams"

/**
 * INT-10: signed-in home on `/` (v4 mockup home.html), inside the signed-in shell.
 * Restores the v4 layout: featured jam + "Your availability" + "Inbox" at the top,
 * then the left "My squads" sidebar column beside three stacked capped sections
 * (Squads recruiting now, Jammers available this week, Jams), each with Pager A.
 * Read-only: existing tables and hooks only.
 */

const BTN =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-4 text-base font-extrabold transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
const BTN_PRIMARY = cn(BTN, "border-teal bg-teal text-teal-foreground hover:bg-teal/90 active:opacity-90")
const BTN_SECONDARY = cn(BTN, "border-control-border bg-card text-foreground hover:border-teal active:opacity-90")
const LINK_MORE =
  "inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-1 text-base font-bold text-teal hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"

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

function jamPill(jam: JamRow, now: number): { label: string; live: boolean } {
  if (jam.is_live) return { label: "Live now", live: true }
  const s = jam.starts_at ? Date.parse(jam.starts_at) : NaN
  const e = jam.ends_at ? Date.parse(jam.ends_at) : NaN
  if (Number.isFinite(s) && s <= now && (!Number.isFinite(e) || e > now)) return { label: "Live now", live: true }
  if (Number.isFinite(s) && s > now) {
    const d = Math.max(1, Math.ceil((s - now) / 86400000))
    return { label: d === 1 ? "Starts in 1 day" : `Starts in ${d} days`, live: false }
  }
  return { label: "Upcoming", live: false }
}

/** Render-stable "now" (captured once per mount, keeps render pure). */
function useNow() {
  const [now] = useState(() => Date.now())
  return now
}

const AUTO_ADVANCE_MS = 6000
const SWIPE_MIN_PX = 48

/** Live-listens to prefers-reduced-motion and tab visibility. */
function useAutoPlayBlockers() {
  const [reduced, setReduced] = useState(false)
  const [hidden, setHidden] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)")
    const onMq = () => setReduced(mq.matches)
    const onVis = () => setHidden(document.visibilityState === "hidden")
    onMq()
    onVis()
    mq.addEventListener("change", onMq)
    document.addEventListener("visibilitychange", onVis)
    return () => {
      mq.removeEventListener("change", onMq)
      document.removeEventListener("visibilitychange", onVis)
    }
  }, [])
  return reduced || hidden
}

function FeaturedSlide({ jam, now, titleId }: { jam: JamRow | null; now: number; titleId?: string }) {
  const pill = jam ? jamPill(jam, now) : null
  const safeJamUrl = jam ? toSafeExternalUrl(jam.url) : null
  const recruitingLabel = jam ? formatRecruitingSquads(jam.recruiting_squads_count) : null
  return (
    <div className="grid justify-items-start gap-4 max-[900px]:gap-2">
      <span
        className={cn(
          "inline-flex items-center gap-2 text-base font-bold",
          pill?.live ? "text-foreground" : "text-teal",
        )}
      >
        {pill?.live ? (
          <span aria-hidden className="size-2 shrink-0 rounded-full bg-destructive" />
        ) : (
          <CalendarDays className="size-4 shrink-0" aria-hidden />
        )}
        {pill?.label ?? "Next jam"}
      </span>
      <h2 id={titleId} className="text-2xl font-extrabold leading-tight text-foreground sm:text-3xl [overflow-wrap:anywhere]">
        {jam ? (
          <Link
            href={jamDetailHref(jam)}
            className="rounded-md transition-colors hover:text-teal hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
          >
            {jam.title}
          </Link>
        ) : (
          "Ready for your next jam"
        )}
      </h2>
      <p className="inline-flex items-center gap-1.5 text-base tabular-nums text-muted-foreground [overflow-wrap:anywhere]">
        {jam && recruitingLabel ? (
          <>
            <UsersRound className="size-4 shrink-0" aria-hidden />
            <span>{recruitingLabel}</span>
          </>
        ) : (
          "Browse recruiting squads or post your availability so captains can find you."
        )}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Link href={jam ? jamDetailHref(jam) : "/teams"} className={BTN_PRIMARY}>
          {jam ? "View jam" : "Find a squad"}
        </Link>
        <Link href={jam ? jamCreateSquadHref(jam.title) : "/create-team"} className={BTN_SECONDARY}>
          Create a squad
        </Link>
        {jam && safeJamUrl ? (
          <a
            href={safeJamUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-base font-bold text-muted-foreground transition-colors hover:text-foreground motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
            aria-label={`${jam.title} on itch.io (opens in a new tab)`}
          >
            itch.io
            <ExternalLink className="size-4 shrink-0" aria-hidden />
          </a>
        ) : null}
      </div>
    </div>
  )
}

const CAROUSEL_ICON_BTN =
  "inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"

function FeaturedCarousel({
  jams,
  now,
  onActiveChange,
  swipeRef,
}: {
  jams: JamRow[]
  now: number
  onActiveChange?: (index: number) => void
  /** UX-POLISH-MOBILE: lets the parent card forward swipes started on the mobile cover banner. */
  swipeRef?: React.RefObject<((direction: 1 | -1) => void) | null>
}) {
  const count = jams.length
  const [index, setIndex] = useState(0)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [announce, setAnnounce] = useState("")
  const [timerKey, setTimerKey] = useState(0)
  const blocked = useAutoPlayBlockers()
  const swipeStart = useRef<{ x: number; y: number; id: number } | null>(null)
  const active = count > 0 ? index % count : 0
  const paused = hovered || focused || blocked

  useEffect(() => {
    onActiveChange?.(active)
  }, [active, onActiveChange])

  useEffect(() => {
    if (paused || count < 2) return
    const id = window.setTimeout(() => setIndex((i) => (i + 1) % count), AUTO_ADVANCE_MS)
    return () => window.clearTimeout(id)
  }, [paused, count, active, timerKey])

  const goTo = useCallback(
    (next: number) => {
      const target = ((next % count) + count) % count
      setIndex(target)
      setTimerKey((k) => k + 1)
      setAnnounce(`Jam ${target + 1} of ${count}: ${jams[target]?.title ?? ""}`)
    },
    [count, jams],
  )

  useEffect(() => {
    if (!swipeRef) return
    swipeRef.current = (direction) => goTo(active + direction)
    return () => {
      swipeRef.current = null
    }
  }, [swipeRef, goTo, active])

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label="Featured jams"
      className="grid min-w-0 gap-4 [touch-action:pan-y]"
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") setHovered(true)
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") setHovered(false)
      }}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false)
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") {
          e.preventDefault()
          goTo(active - 1)
        } else if (e.key === "ArrowRight") {
          e.preventDefault()
          goTo(active + 1)
        }
      }}
      onPointerDown={(e) => {
        if (e.pointerType === "mouse") return
        swipeStart.current = { x: e.clientX, y: e.clientY, id: e.pointerId }
      }}
      onPointerUp={(e) => {
        const start = swipeStart.current
        swipeStart.current = null
        if (!start || start.id !== e.pointerId) return
        const dx = e.clientX - start.x
        const dy = e.clientY - start.y
        if (Math.abs(dx) >= SWIPE_MIN_PX && Math.abs(dx) > Math.abs(dy) * 1.5) goTo(active + (dx < 0 ? 1 : -1))
      }}
      onPointerCancel={() => {
        swipeStart.current = null
      }}
    >
      <div aria-live="off" className="grid min-w-0 [grid-template-areas:'stack']">
        {jams.map((jam, i) => {
          const current = i === active
          return (
            <div
              key={jam.id}
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} of ${count}`}
              aria-hidden={current ? undefined : true}
              inert={!current}
              className={cn(
                "min-w-0 transition-[opacity,transform] duration-300 ease-out [grid-area:stack] motion-reduce:transition-none",
                current ? "translate-x-0 opacity-100" : "pointer-events-none invisible translate-x-2 opacity-0",
              )}
            >
              <FeaturedSlide jam={jam} now={now} titleId={current ? "home-featured-title" : undefined} />
            </div>
          )
        })}
      </div>
      {/* HOME-CAROUSEL-MOBILE-FIX: below md the dot row is replaced by a compact counter so prev, position and next stay inside the card from 320 px. */}
      <div className="flex w-full min-w-0 items-center justify-between gap-2 md:justify-start md:gap-1">
        <button type="button" aria-label="Previous jam" className={CAROUSEL_ICON_BTN} onClick={() => goTo(active - 1)}>
          <ChevronLeft className="size-5" strokeWidth={1.75} aria-hidden />
        </button>
        <p aria-hidden="true" className="min-w-0 text-center text-base font-bold tabular-nums text-muted-foreground md:hidden">
          {active + 1} / {count}
        </p>
        <div className="hidden items-center md:flex">
          {jams.map((jam, i) => (
            <button
              key={jam.id}
              type="button"
              aria-label={`Go to jam ${i + 1} of ${count}`}
              aria-current={i === active ? "true" : undefined}
              onClick={() => goTo(i)}
              className="group inline-flex size-11 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-teal"
            >
              <span
                aria-hidden
                className={cn(
                  "block h-2 rounded-full transition-[width,background-color] duration-200 motion-reduce:transition-none",
                  i === active ? "w-5 bg-teal" : "w-2 bg-muted-foreground/40 group-hover:bg-muted-foreground/70",
                )}
              />
            </button>
          ))}
        </div>
        <button type="button" aria-label="Next jam" className={CAROUSEL_ICON_BTN} onClick={() => goTo(active + 1)}>
          <ChevronRight className="size-5" strokeWidth={1.75} aria-hidden />
        </button>
      </div>
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {announce}
      </p>
    </div>
  )
}

const HERO_FALLBACK_SRC = "/art/hero.svg"

/**
 * HOME-CAROUSEL-ITCH-COVER: right panel of the featured jam block.
 * Shows the active jam's itch.io cover (decorative, the title sits on the left),
 * crossfading when the carousel moves. Falls back to /art/hero.svg when the jam
 * has no safe cover URL or the cover failed to load. Failures are tracked per URL,
 * so one broken cover never hides the covers of other slides.
 */
function FeaturedCover({ jams, activeIndex }: { jams: JamRow[]; activeIndex: number }) {
  const [failedSrcs, setFailedSrcs] = useState<ReadonlySet<string>>(() => new Set())
  const [loadedSrcs, setLoadedSrcs] = useState<ReadonlySet<string>>(() => new Set())
  const markLoaded = useCallback((src: string) => {
    setLoadedSrcs((prev) => {
      if (prev.has(src)) return prev
      const next = new Set(prev)
      next.add(src)
      return next
    })
  }, [])
  const markFailed = useCallback((src: string) => {
    setFailedSrcs((prev) => {
      if (prev.has(src)) return prev
      const next = new Set(prev)
      next.add(src)
      return next
    })
  }, [])

  const activeJam = jams[activeIndex] ?? null
  const activeSrc = activeJam ? toSafeExternalUrl(activeJam.image_url ?? null) : null
  // Loading covers keep the fallback visible until they have decoded (no blank panel).
  const showActive = activeSrc !== null && !failedSrcs.has(activeSrc) && loadedSrcs.has(activeSrc)

  // Unique, safe cover URLs across the featured jams (kept mounted so slide changes crossfade).
  const coverSrcs: string[] = []
  for (const jam of jams) {
    const src = toSafeExternalUrl(jam.image_url ?? null)
    if (src && !coverSrcs.includes(src)) coverSrcs.push(src)
  }

  return (
    <div
      aria-hidden="true"
      data-featured-cover={showActive ? "jam" : "fallback"}
      className="relative order-first h-36 w-full select-none overflow-hidden rounded-xl border border-border bg-muted/40 [touch-action:pan-y] sm:h-40 md:order-none md:aspect-[4/3] md:h-auto md:w-[220px]"
    >
      <img
        src={HERO_FALLBACK_SRC}
        alt=""
        aria-hidden="true"
        draggable={false}
        className={cn(
          "absolute inset-0 size-full object-cover transition-opacity duration-300 ease-out motion-reduce:transition-none",
          showActive ? "opacity-0" : "opacity-100",
        )}
      />
      {coverSrcs.map((src) => {
        if (failedSrcs.has(src)) return null
        const current = showActive && src === activeSrc
        return (
          <img
            key={src}
            src={src}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            decoding="async"
            draggable={false}
            onLoad={(e) => {
              if (e.currentTarget.naturalWidth === 0) markFailed(src)
              else markLoaded(src)
            }}
            onError={() => markFailed(src)}
            ref={(img) => {
              // Cached responses can finish (or fail) before React attaches the handlers.
              if (!img || !img.complete) return
              if (img.naturalWidth === 0) markFailed(src)
              else markLoaded(src)
            }}
            className={cn(
              "absolute inset-0 size-full object-cover object-center transition-opacity duration-300 ease-out motion-reduce:transition-none",
              current ? "opacity-100" : "opacity-0",
            )}
          />
        )
      })}
    </div>
  )
}

function FeaturedJam({ jams, state, reload }: { jams: JamRow[]; state: "loading" | "ready" | "error"; reload: () => void }) {
  const now = useNow()
  const featured = useMemo(() => (state === "ready" ? selectFeaturedJams(jams, now) : []), [jams, now, state])
  const isCarousel = featured.length >= 2
  const [carouselIndex, setCarouselIndex] = useState(0)
  const coverIndex = isCarousel && featured.length > 0 ? carouselIndex % featured.length : 0
  // UX-POLISH-MOBILE: on mobile the cover banner sits above the text as a sibling of the carousel,
  // so a swipe started on it never reached the carousel handlers. The card forwards it instead.
  const swipeByRef = useRef<((direction: 1 | -1) => void) | null>(null)
  const coverSwipeStart = useRef<{ x: number; y: number; id: number } | null>(null)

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
  } else if (isCarousel) {
    body = <FeaturedCarousel jams={featured} now={now} onActiveChange={setCarouselIndex} swipeRef={swipeByRef} />
  } else {
    body = <FeaturedSlide jam={featured[0] ?? null} now={now} titleId="home-featured-title" />
  }

  return (
    <section
      aria-labelledby={isCarousel ? undefined : "home-featured-title"}
      aria-label={isCarousel ? "Featured jams" : undefined}
      className="grid min-w-0 grid-cols-1 items-center gap-6 rounded-2xl border border-border bg-card p-6 max-[900px]:p-4 md:grid-cols-[minmax(0,1fr)_220px]"
      onPointerDown={(e) => {
        coverSwipeStart.current = null
        if (e.pointerType === "mouse" || !swipeByRef.current) return
        const cover = (e.target as HTMLElement | null)?.closest?.("[data-featured-cover]")
        if (!cover || !e.currentTarget.contains(cover)) return
        coverSwipeStart.current = { x: e.clientX, y: e.clientY, id: e.pointerId }
      }}
      onPointerUp={(e) => {
        const start = coverSwipeStart.current
        coverSwipeStart.current = null
        if (!start || start.id !== e.pointerId) return
        const dx = e.clientX - start.x
        const dy = e.clientY - start.y
        if (Math.abs(dx) >= SWIPE_MIN_PX && Math.abs(dx) > Math.abs(dy) * 1.5) swipeByRef.current?.(dx < 0 ? 1 : -1)
      }}
      onPointerCancel={() => {
        coverSwipeStart.current = null
      }}
    >
      <div className="min-w-0">{body}</div>
      <FeaturedCover jams={state === "ready" ? featured : []} activeIndex={coverIndex} />
    </section>
  )
}

function SidePanels({ uid }: { uid: string | null }) {
  const unreadCount = useNotificationsContext()?.unreadCount ?? 0
  const [postCount, setPostCount] = useState<number | null>(null)
  const [postState, setPostState] = useState<"loading" | "ready" | "error">("loading")

  useEffect(() => {
    if (!uid) return
    let cancelled = false
    const nowIso = new Date().toISOString()
    Promise.resolve(
      supabase
        .from("availability_posts")
        .select("id", { count: "exact", head: true })
        .eq("user_id", uid)
        .gt("expires_at", nowIso),
    )
      .then(({ count, error }) => {
        if (cancelled) return
        if (error) {
          setPostState("error")
          return
        }
        setPostCount(count ?? 0)
        setPostState("ready")
      })
      .catch(() => {
        if (!cancelled) setPostState("error")
      })
    return () => {
      cancelled = true
    }
  }, [uid])

  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-1">
      <section aria-label="Your availability" className="flex min-w-0 flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-4">
        <div className="flex items-start gap-2">
          <Hand className="mt-1 size-5 shrink-0 text-teal" aria-hidden />
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-foreground">Your availability</h2>
            {postState === "loading" ? (
              <Skeleton className="mt-1 h-5 w-44 rounded" />
            ) : postState === "error" ? (
              <p className="text-base text-muted-foreground">Could not check your posts.</p>
            ) : postCount && postCount > 0 ? (
              <p className="text-base text-muted-foreground">
                {postCount === 1 ? "1 active post — squads can invite you." : `${postCount} active posts — squads can invite you.`}
              </p>
            ) : (
              <p className="text-base text-muted-foreground">No active post. Let captains know your role and engine.</p>
            )}
          </div>
        </div>
        <Link href={postCount && postCount > 0 ? dashboardHref("availability") : COMPOSE_AVAILABILITY_HREF} className={cn(BTN_SECONDARY, "w-full")}>
          {postCount && postCount > 0 ? "Manage my posts" : "Post availability"}
        </Link>
      </section>

      <section aria-label="Inbox" className="flex min-w-0 flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-4">
        <div className="flex items-start gap-2">
          <Inbox className="mt-1 size-5 shrink-0 text-teal" aria-hidden />
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-foreground">Inbox</h2>
            <p className="text-base text-muted-foreground">
              {unreadCount > 0
                ? `${unreadCount > 99 ? "99+" : unreadCount} waiting for you — applications, invitations or squad updates.`
                : "You are all caught up."}
            </p>
          </div>
        </div>
        <Link href={dashboardHref("inbox")} className={cn(BTN_SECONDARY, "w-full")}>
          Open inbox
          {unreadCount > 0 ? (
            <span className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-full bg-pink px-2 text-base font-bold tabular-nums text-pink-foreground">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          ) : null}
        </Link>
      </section>
    </div>
  )
}

function MySquadsSidebar({ uid }: { uid: string | null }) {
  const squads = useMyActiveSquads(uid ?? undefined)
  const squadIds = useMemo(() => (squads ?? []).map((s) => s.id), [squads])
  const unread = useSquadUnread(squadIds)

  return (
    <aside aria-label="My squads" className="flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-background p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-extrabold text-foreground">
          <UsersRound className="size-4 shrink-0 text-teal" aria-hidden />
          <span>My squads</span>
        </h2>
        {squads && squads.length > 0 ? (
          <span className="text-base font-bold tabular-nums text-muted-foreground">{squads.length}</span>
        ) : null}
      </div>

      {uid && squads === null ? (
        <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading your squads">
          <Skeleton className="h-11 w-full rounded-xl" />
          <Skeleton className="h-11 w-full rounded-xl" />
        </div>
      ) : !squads || squads.length === 0 ? (
        <div className="flex flex-col gap-2">
          <p className="text-base text-muted-foreground">You&apos;re not in a squad yet.</p>
          <Link href="/teams" className={cn(BTN_SECONDARY, "w-full")}>
            Browse squads
          </Link>
        </div>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {squads.slice(0, 6).map((squad) => {
            const entry = unread?.get(squad.id.toLowerCase())
            const n = entry?.unread ?? 0
            return (
              <li key={squad.id} className="min-w-0">
                <Link
                  prefetch={false}
                  href={`/teams/${squad.id}`}
                  className="flex min-h-11 w-full items-center gap-2.5 rounded-xl border border-transparent px-2 py-1.5 text-base font-bold text-foreground transition-colors hover:border-border hover:bg-muted/40 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                >
                  <img
                    src={squadTileSrc(squad.id, squad.engine)}
                    alt=""
                    aria-hidden="true"
                    className="size-8 shrink-0 rounded-lg border border-border object-cover"
                  />
                  <span className="min-w-0 flex-1 truncate">{squad.name}</span>
                  {n > 0 ? (
                    <span
                      className="inline-flex min-h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-pink px-1.5 text-base font-bold leading-none text-pink-foreground tabular-nums"
                      aria-label={`${entry?.capped || n > 99 ? "99+" : n} unread`}
                    >
                      {entry?.capped || n > 99 ? "99+" : n}
                    </span>
                  ) : null}
                </Link>
              </li>
            )
          })}
        </ul>
      )}

      <Link href="/dashboard" className={cn(LINK_MORE, "justify-between border-t border-border pt-2")}>
        <span>All my squads</span>
        <ArrowRight className="size-4 shrink-0" aria-hidden />
      </Link>
    </aside>
  )
}

function HomeSectionHead({
  id,
  title,
  count,
  href,
  linkLabel = "See all",
}: {
  id: string
  title: string
  count?: number | null
  href: string
  linkLabel?: string
}) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
      <div className="flex min-w-0 items-baseline gap-2">
        <h2 id={id} className="text-xl font-extrabold text-foreground">
          {title}
        </h2>
        {count != null ? (
          <span className="text-base font-bold tabular-nums text-muted-foreground">{count}</span>
        ) : null}
      </div>
      <Link href={href} className={LINK_MORE}>
        <span>{linkLabel}</span>
        <ArrowRight className="size-4 shrink-0" aria-hidden />
      </Link>
    </div>
  )
}

function HomeV4Inner() {
  const uid = useSignedInUserId()
  const { jams, state: jamsState, reload: reloadJams } = useJams()
  const { players, state: jammersState, reload: reloadJammers } = useAvailableJammers()
  const mySquads = useMySquadOptions()
  const [squadsCount, setSquadsCount] = useState<number | null>(null)

  const jammersPaged = usePaged(players, 6, 4)
  const jamsPaged = usePaged(jams, 4, 4)

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-16 pt-6 max-[900px]:pb-10 max-[900px]:pt-4 lg:px-6">
      <h1 className="sr-only">Home</h1>

      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <FeaturedJam jams={jams} state={jamsState} reload={reloadJams} />
        <SidePanels uid={uid} />
      </div>

      {/* INT-10: v4 two-column body — left "My squads" sidebar + stacked capped sections with Pager A */}
      <div className="mt-8 grid min-w-0 items-start gap-8 lg:grid-cols-[220px_minmax(0,1fr)]">
        <MySquadsSidebar uid={uid} />

        <div className="flex min-w-0 flex-col gap-10">
          {/* 1. Squads recruiting now */}
          <section aria-labelledby="home-squads-title" className="min-w-0">
            <HomeSectionHead
              id="home-squads-title"
              title="Squads recruiting now"
              count={squadsCount}
              href="/teams"
            />
            <TeamGrid
              searchQuery=""
              engineFilter="all"
              roleFilter="all"
              levelFilter="all"
              languageFilter="all"
              styleFilter="all"
              sort="starting"
              scrollRestoreKey="home-squads"
              embedded
              columns={3}
              onResultsCountChange={setSquadsCount}
            />
          </section>

          {/* 2. Jammers available this week */}
          <section aria-labelledby="home-jammers-title" className="min-w-0">
            <HomeSectionHead
              id="home-jammers-title"
              title="Jammers available this week"
              count={jammersState === "ready" ? players.length : null}
              href="/teams?tab=jammers"
            />
            {jammersState === "ready" && players.length > 0 ? (
              <>
                <JammerGrid players={jammersPaged.slice} mySquads={mySquads} columns={3} />
                <PagerA
                  page={jammersPaged.page}
                  pageCount={jammersPaged.pageCount}
                  onPageChange={jammersPaged.setPage}
                  label="Available jammers pages"
                />
              </>
            ) : (
              <JammersStateBlock state={jammersState} hasFilters={false} onRetry={reloadJammers} />
            )}
          </section>

          {/* 3. Jams */}
          <section aria-labelledby="home-jams-title" className="min-w-0">
            <HomeSectionHead
              id="home-jams-title"
              title="Jams"
              count={jamsState === "ready" ? jams.length : null}
              href="/teams?tab=jams"
            />
            {jamsState === "ready" && jams.length > 0 ? (
              <>
                <JamRows jams={jamsPaged.slice} />
                <PagerA
                  page={jamsPaged.page}
                  pageCount={jamsPaged.pageCount}
                  onPageChange={jamsPaged.setPage}
                  label="Jams pages"
                />
              </>
            ) : (
              <JamsStateBlock state={jamsState} emptyText="No jams are scheduled right now." onRetry={reloadJams} />
            )}
          </section>
        </div>
      </div>
    </div>
  )
}

export function HomeV4() {
  return (
    <Suspense fallback={<div className="mx-auto w-full max-w-7xl px-4 py-8 lg:px-6" aria-busy="true" />}>
      <HomeV4Inner />
    </Suspense>
  )
}
