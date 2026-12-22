"use client"

/* eslint-disable @next/next/no-img-element -- static renders in /public with art direction (<picture>), no resizing needed */

import { useState } from "react"
import Link from "next/link"
import { ArrowRight, Compass } from "lucide-react"
import { AuthModal } from "@/components/auth-modal"
import { AppIcon } from "@/components/ui/app-icon"
import { PagerA } from "@/components/ui/pager-a"
import { StickyPageTabs, stickyPagePanelId, stickyPageTabId } from "@/components/app-shell/sticky-page-tabs"
import { usePaged } from "@/components/explore/use-paged"
import { engineOptionKey, engineOptionLabel } from "@/lib/constants"
import { ICON } from "@/lib/icons"
import { cn } from "@/lib/utils"

/**
 * INT-7 / UI-ANTI-AI-P4: public page PUB-v4.1 shown on `/` to signed-out visitors.
 * Canvas-first layout on bg-background, whisper-thin hairline dividers, 1 solid accent (teal),
 * flat passive metadata, lightweight canvas empty states, earned clickable squad cards.
 * DS-1: Nunito, 16 px minimum text, 44 px targets, 8 px grid, 1 px borders, no shadows.
 */

export type PublicLandingSquad = {
  id: string
  name: string
  jam: string
  engine: string | null
  language: string | null
  openSeats: number
}

const BTN =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-4 text-base font-extrabold transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
const BTN_PRIMARY = cn(BTN, "border-teal bg-teal text-teal-foreground hover:bg-teal/90")
const BTN_SECONDARY = cn(BTN, "border-border/70 bg-background text-foreground hover:border-teal hover:bg-muted/40 dark:border-white/[0.12]")
const BTN_LG = "min-h-14 rounded-2xl px-6 text-lg max-[560px]:flex-auto max-[560px]:px-4"
const LINK_TEAL =
  "inline-flex min-h-11 items-center gap-2 rounded-lg font-extrabold text-teal transition-colors hover:text-foreground motion-reduce:transition-none"
const HAIRLINE = "border-border/60 dark:border-white/[0.07]"

/* ----------------------------------------------------------------------------------------------- */
/* Header                                                                                           */
/* ----------------------------------------------------------------------------------------------- */

function PublicHeader({ onSignIn }: { onSignIn: () => void }) {
  return (
    <header className={cn("sticky top-0 z-40 border-b bg-background/95 backdrop-blur-sm pt-[env(safe-area-inset-top,0px)]", HAIRLINE)}>
      <div className="mx-auto flex min-h-16 w-full max-w-7xl items-center gap-2 px-4 py-2 min-[901px]:gap-4 lg:px-6">
        <Link href="/" aria-label="GameJamCrew home" className="flex min-h-11 shrink-0 items-center gap-2 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground">
            <AppIcon icon={ICON.jam} size="xl" className="text-primary-foreground" />
          </span>
          <span className="font-display text-lg font-extrabold tracking-tight max-[560px]:hidden" translate="no">
            GameJamCrew
          </span>
        </Link>
        <nav aria-label="Main" className="flex min-w-0">
          <Link
            href="/teams"
            aria-label="Explore"
            className="inline-flex min-h-11 items-center justify-center rounded-xl px-3 text-base font-extrabold text-muted-foreground transition-colors hover:text-foreground active:opacity-85 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal max-[480px]:w-11 max-[480px]:px-0"
          >
            <Compass className="size-5 min-[481px]:hidden" aria-hidden />
            <span className="max-[480px]:hidden">Explore</span>
          </Link>
        </nav>
        <span className="flex-1" />
        <button type="button" data-auth-trigger="" onClick={onSignIn} className={cn(BTN_SECONDARY, "max-[560px]:px-3 min-[901px]:px-6")}>
          Sign in
        </button>
        <Link href="/signup" className={cn(BTN_PRIMARY, "max-[560px]:px-3 min-[901px]:px-6")}>
          Sign up
        </Link>
      </div>
    </header>
  )
}

/* ----------------------------------------------------------------------------------------------- */
/* Framed renders                                                                                   */
/* ----------------------------------------------------------------------------------------------- */

type Shot = { desktop: string; phone: string; url: string; alt: string; phoneHeight?: number }

/** Browser frame from 701 px, phone frame below (the 390 render). Single whisper-thin hairline, no nested borders. */
function ShotFrame({ shot, eager = false }: { shot: Shot; eager?: boolean }) {
  return (
    <figure className="m-0 min-w-0 overflow-hidden rounded-2xl border border-border/60 bg-card dark:border-white/[0.08] max-[700px]:mx-auto max-[700px]:w-full max-[700px]:max-w-[296px] max-[700px]:rounded-[28px] max-[700px]:bg-background max-[700px]:p-2 max-[560px]:max-w-[264px]">
      <div className={cn("flex min-h-11 items-center gap-2 border-b px-4 max-[700px]:hidden", HAIRLINE)} aria-hidden>
        <i className="size-2.5 shrink-0 rounded-full bg-muted-foreground/25" />
        <i className="size-2.5 shrink-0 rounded-full bg-muted-foreground/25" />
        <i className="size-2.5 shrink-0 rounded-full bg-muted-foreground/25" />
        <span className="ml-2 min-w-0 flex-1 truncate text-base font-bold text-muted-foreground">
          {shot.url}
        </span>
      </div>
      <picture>
        <source media="(max-width: 700px)" srcSet={shot.phone} width={390} height={shot.phoneHeight ?? 620} />
        <img
          src={shot.desktop}
          width={1200}
          height={675}
          alt={shot.alt}
          decoding="async"
          loading={eager ? "eager" : "lazy"}
          className="block h-auto w-full bg-background max-[700px]:rounded-[20px]"
        />
      </picture>
    </figure>
  )
}

/* ----------------------------------------------------------------------------------------------- */
/* Hero                                                                                             */
/* ----------------------------------------------------------------------------------------------- */

const HERO_SHOT: Shot = {
  desktop: "/landing/home-1440.webp",
  phone: "/landing/home-390-hero.webp",
  phoneHeight: 400,
  url: "gamejamcrew.com",
  alt: "GameJamCrew home page with the next jam, your availability and squads recruiting now",
}

function Hero({ onSignIn }: { onSignIn: () => void }) {
  return (
    <section
      aria-labelledby="landing-title"
      className="mx-auto grid w-full max-w-7xl items-center gap-12 px-6 pt-12 max-[900px]:grid-cols-1 max-[900px]:gap-6 max-[900px]:px-4 max-[900px]:pt-6 min-[901px]:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"
    >
      <div className="min-w-0">
        <h1 id="landing-title" className="text-balance text-[clamp(2rem,4vw,3.25rem)] font-extrabold leading-[1.1] tracking-tight text-foreground">
          Find your game jam squad in 3 clicks.
        </h1>
        <p className="mt-4 max-w-[48ch] text-lg leading-relaxed text-muted-foreground max-[560px]:text-base">
          Skip the scattered Discord servers. Meet developers, artists and audio creators for your next jam, whether
          you&apos;re earning XP or building a portfolio.
        </p>
        <div className="mt-6 flex flex-wrap gap-x-4 gap-y-2 max-[560px]:mt-4">
          <Link href="/signup" className={cn(BTN_PRIMARY, BTN_LG)}>
            Sign up free
          </Link>
          <button type="button" data-auth-trigger="" onClick={onSignIn} className={cn(BTN_SECONDARY, BTN_LG)}>
            Sign in
          </button>
        </div>
        <p className="mt-3 text-base text-muted-foreground max-[560px]:mt-1">
          <span className="max-[560px]:hidden">Free to use, no credit card. </span>
          <Link href="/teams" className={cn(LINK_TEAL, "underline underline-offset-4")}>
            Browse squads without an account
          </Link>
        </p>
      </div>
      <div className="min-w-0">
        <ShotFrame shot={HERO_SHOT} eager />
      </div>
    </section>
  )
}

/* ----------------------------------------------------------------------------------------------- */
/* Product tour (6 tabs)                                                                            */
/* ----------------------------------------------------------------------------------------------- */

type TourId = "dashboard" | "squad" | "explore" | "profile" | "messages" | "badges"

const TOUR: { id: TourId; label: string; title: string; body: string; tags: [string, string, string]; shot: Shot }[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    title: "Your command center.",
    body: "Applications, invitations, your live jam and your next quests in one view, with your level and streak always in sight.",
    tags: ["Needs you", "Level and XP", "Live jam"],
    shot: { desktop: "/landing/dashboard-1440.webp", phone: "/landing/dashboard-390.webp", url: "gamejamcrew.com/dashboard", alt: "Dashboard with the live jam, things that need you, level, XP and quests" },
  },
  {
    id: "squad",
    label: "Squad",
    title: "The squad hideout.",
    body: "A private space to share ideas, assets and progress from kickoff to submission. Overview, members and chat get their own tabs, so nothing gets lost.",
    tags: ["Overview", "Members", "Squad chat"],
    shot: { desktop: "/landing/squad-1440.webp", phone: "/landing/squad-overview-390.webp", url: "gamejamcrew.com/teams/cozy-crabs", alt: "Squad page on desktop" },
  },
  {
    id: "explore",
    label: "Explore",
    title: "Assemble your party.",
    body: "Browse squads with open seats, jammers looking for one and jams on the calendar. Filter by engine, role and language.",
    tags: ["By engine", "By role", "By language"],
    shot: { desktop: "/landing/explore-1440.webp", phone: "/landing/explore-390.webp", url: "gamejamcrew.com/teams", alt: "Explore page with filters and a grid of squads" },
  },
  {
    id: "profile",
    label: "Profile",
    title: "A profile with real jam history.",
    body: "Skills, engines, languages, portfolio and the jams you shipped, with a clear Invite to squad action for captains.",
    tags: ["Portfolio", "Jam history", "Availability"],
    shot: { desktop: "/landing/jammer-1440.webp", phone: "/landing/jammer-390.webp", url: "gamejamcrew.com/jammer/artistkira", alt: "Jammer profile with portfolio, stats and badges" },
  },
  {
    id: "messages",
    label: "Messages",
    title: "One inbox for your squad life.",
    body: "Reply to applicants, answer invitations and chat with teammates without leaving GameJamCrew.",
    tags: ["Applications", "Invitations", "Messages"],
    shot: { desktop: "/landing/messages-1440.webp", phone: "/landing/messages-390.webp", url: "gamejamcrew.com/dashboard?tab=inbox", alt: "Inbox on the Messages tab with a conversation open" },
  },
  {
    id: "badges",
    label: "Badges",
    title: "Earn your badges.",
    body: "Get kudos from teammates, level up and unlock badges. Your track record speaks louder than any portfolio.",
    tags: ["Kudos", "Level badges", "XP history"],
    shot: { desktop: "/landing/badges-1440.webp", phone: "/landing/badges-390.webp", url: "gamejamcrew.com/dashboard?tab=achievements", alt: "Rewards page on the Badges tab, earned and locked badges" },
  },
]

type PhoneView = "overview" | "members" | "chat"
const PHONE_VIEWS: { id: PhoneView; label: string; src: string; alt: string }[] = [
  { id: "overview", label: "Overview", src: "/landing/squad-overview-390.webp", alt: "Squad page on the Overview tab, phone layout" },
  { id: "members", label: "Members", src: "/landing/squad-members-390.webp", alt: "Squad page on the Members tab, phone layout" },
  { id: "chat", label: "Chat", src: "/landing/squad-chat-390.webp", alt: "Squad page on the Chat tab, phone layout" },
]

/** Squad panel: desktop render next to a phone frame with an Overview / Members / Chat toggle. */
function SquadDuo({ shot }: { shot: Shot }) {
  const [view, setView] = useState<PhoneView>("overview")
  const current = PHONE_VIEWS.find((v) => v.id === view) ?? PHONE_VIEWS[0]
  return (
    <div className="grid min-w-0 items-center gap-4 min-[701px]:grid-cols-[minmax(0,1fr)_264px]">
      <div className="min-w-0 max-[700px]:hidden">
        <figure className="m-0 min-w-0 overflow-hidden rounded-2xl border border-border/60 bg-card dark:border-white/[0.08]">
          <div className={cn("flex min-h-11 items-center gap-2 border-b px-4", HAIRLINE)} aria-hidden>
            <i className="size-2.5 shrink-0 rounded-full bg-muted-foreground/25" />
            <i className="size-2.5 shrink-0 rounded-full bg-muted-foreground/25" />
            <i className="size-2.5 shrink-0 rounded-full bg-muted-foreground/25" />
            <span className="ml-2 min-w-0 flex-1 truncate text-base font-bold text-muted-foreground">
              {shot.url}
            </span>
          </div>
          <img src={shot.desktop} width={1200} height={675} alt={shot.alt} loading="lazy" decoding="async" className="block h-auto w-full bg-background" />
        </figure>
      </div>
      <div className="grid min-w-0 justify-items-center gap-2">
        <div role="group" aria-label="Squad page tab on a phone" className="inline-grid grid-flow-col gap-1 rounded-xl bg-muted/50 p-1 dark:bg-white/[0.04]">
          {PHONE_VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              aria-pressed={v.id === view}
              onClick={() => setView(v.id)}
              className={cn(
                "min-h-11 rounded-lg border px-3 text-base font-extrabold transition-colors active:opacity-85 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal",
                v.id === view ? "border-teal bg-background text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {v.label}
            </button>
          ))}
        </div>
        <figure className="m-0 w-full max-w-[296px] overflow-hidden rounded-[28px] border border-border/60 bg-background p-2 dark:border-white/[0.08] max-[560px]:max-w-[264px]">
          <img
            key={current.id}
            src={current.src}
            width={390}
            height={620}
            alt={current.alt}
            loading="lazy"
            decoding="async"
            className="block h-auto w-full rounded-[20px] bg-background"
          />
        </figure>
      </div>
    </div>
  )
}

function Tour() {
  const [tab, setTab] = useState<TourId>("dashboard")
  return (
    <section id="tour" aria-labelledby="tour-title" className="mx-auto mt-14 w-full max-w-7xl px-6 max-[900px]:mt-10 max-[900px]:px-4">
      <div className={cn("border-t pt-12 max-[900px]:pt-8", HAIRLINE)}>
        <h2 id="tour-title" className="mb-4 text-[2rem] font-extrabold leading-tight tracking-tight text-foreground max-[900px]:text-[1.625rem]">
          From the party board to the victory screen.
        </h2>
        <StickyPageTabs
          sticky={false}
          label="Tour of the app"
          idPrefix="tour"
          tabs={TOUR.map((t) => ({ id: t.id, label: t.label }))}
          value={tab}
          onChange={setTab}
        />
        {TOUR.map((t) => (
          <div
            key={t.id}
            role="tabpanel"
            id={stickyPagePanelId("tour", t.id)}
            aria-labelledby={stickyPageTabId("tour", t.id)}
            tabIndex={0}
            hidden={t.id !== tab}
            className="grid items-center gap-10 pt-6 outline-offset-4 max-[900px]:grid-cols-1 max-[900px]:gap-4 max-[900px]:pt-4 min-[901px]:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]"
          >
            <div className="grid min-w-0 content-center justify-items-start gap-4 max-[900px]:gap-2">
              <h3 className="text-[1.75rem] font-extrabold leading-tight tracking-tight text-foreground max-[900px]:text-2xl">{t.title}</h3>
              <p className="max-w-[44ch] text-lg leading-relaxed text-muted-foreground max-[900px]:text-base">{t.body}</p>
              <ul aria-label="Highlights" className="flex list-none flex-wrap items-center gap-x-4 gap-y-2 p-0 max-[560px]:hidden">
                {t.tags.map((tag) => (
                  <li
                    key={tag}
                    className="inline-flex items-center gap-2 text-base font-bold text-foreground"
                  >
                    <span className="size-1.5 shrink-0 rounded-full bg-teal" aria-hidden />
                    {tag}
                  </li>
                ))}
              </ul>
              <Link href="/signup" className={cn(BTN_PRIMARY, "max-[560px]:hidden")}>
                <AppIcon icon={ICON.jammer} size="sm" />
                Sign up free
              </Link>
            </div>
            <div className="min-w-0">{t.id === "squad" ? <SquadDuo shot={t.shot} /> : <ShotFrame shot={t.shot} />}</div>
          </div>
        ))}
      </div>
    </section>
  )
}

/* ----------------------------------------------------------------------------------------------- */
/* Squads recruiting now (pager A)                                                                  */
/* ----------------------------------------------------------------------------------------------- */

const TILES = [
  "pixel-orchard",
  "neon-koi",
  "cozy-crabs",
  "lantern-drift",
  "moss-mirrors",
  "quiet-arcade",
  "salt-signal",
  "tide-ledger",
] as const

/** Stable decorative tile per squad (the v4 mockup art), picked from the squad id. */
function tileFor(id: string): string {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  return `/landing/tiles/tile-${TILES[h % TILES.length]}.svg`
}

const LANGUAGE_CODES: Record<string, string> = {
  english: "EN",
  french: "FR",
  spanish: "ES",
  portuguese: "PT",
  german: "DE",
  japanese: "JA",
  korean: "KO",
  chinese: "ZH",
}

function languageCode(value: string | null): string {
  const raw = (value ?? "").trim().toLowerCase()
  if (!raw) return ""
  return LANGUAGE_CODES[raw] ?? raw.slice(0, 2).toUpperCase()
}

const ENGINE_VARS = new Set(["godot", "unity", "unreal", "gamemaker", "pico8", "defold", "construct", "gdevelop", "custom"])

function SquadRow({ squad }: { squad: PublicLandingSquad }) {
  const engineKey = engineOptionKey(squad.engine)
  const engine = engineOptionLabel(squad.engine)
  const lang = languageCode(squad.language)
  const jam = squad.jam || "Open project"
  const spots = `${squad.openSeats} ${squad.openSeats === 1 ? "spot" : "spots"} left`
  const dot = ENGINE_VARS.has(engineKey) ? `var(--engine-${engineKey})` : "var(--engine-custom)"
  return (
    <li className="min-w-0">
      <Link
        prefetch={false}
        href={`/teams/${squad.id}`}
        aria-label={`${squad.name}, ${jam}, ${spots}`}
        className="grid h-full grid-cols-[48px_minmax(0,1fr)] items-center gap-x-4 gap-y-2 rounded-2xl border border-border/60 bg-card p-4 transition-colors hover:border-teal active:opacity-90 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal dark:border-white/[0.08] max-[560px]:px-4 max-[560px]:py-3"
      >
        <img src={tileFor(squad.id)} alt="" width={48} height={48} className="size-12 rounded-xl" />
        <span className="grid min-w-0">
          <b className="truncate font-extrabold text-foreground">{squad.name}</b>
          <span className="truncate font-bold text-teal">{jam}</span>
        </span>
        <span className="col-span-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border/50 pt-2 text-base font-bold dark:border-white/[0.06] max-[560px]:col-span-1 max-[560px]:col-start-2 max-[560px]:border-t-0 max-[560px]:pt-0">
          {engine ? (
            <span className="inline-flex items-center gap-2 text-foreground">
              <span className="size-2 shrink-0 rounded-full" style={{ background: dot }} aria-hidden />
              {engine}
            </span>
          ) : null}
          {lang ? <span className="text-muted-foreground">{lang}</span> : null}
          <span className="ml-auto tabular-nums text-amber-ink">{spots}</span>
        </span>
      </Link>
    </li>
  )
}

function SquadsState({ kind }: { kind: "empty" | "error" }) {
  return (
    <div role="status" className="grid justify-items-start gap-3 py-4">
      <p className="text-lg font-extrabold text-foreground">
        {kind === "error" ? "Squads could not load right now." : "No squad is recruiting right now."}
      </p>
      <p className="max-w-[52ch] text-base text-muted-foreground">
        {kind === "error"
          ? "The full list is still on Explore."
          : "Form your own squad and list the seats you need, or check Explore later."}
      </p>
      <div className="mt-1 flex flex-wrap gap-3">
        {kind === "empty" ? (
          <Link href="/create-team" className={BTN_PRIMARY}>
            Form a squad
          </Link>
        ) : null}
        <Link href="/teams" className={BTN_SECONDARY}>
          Browse all squads
        </Link>
      </div>
    </div>
  )
}

function Squads({ squads }: { squads: PublicLandingSquad[] | null }) {
  const list = squads ?? []
  const paged = usePaged(list, 8, 4)
  return (
    <section id="squads" aria-labelledby="squads-title" className="mx-auto mt-14 w-full max-w-7xl px-6 max-[900px]:mt-10 max-[900px]:px-4">
      <div className={cn("border-t pt-12 max-[900px]:pt-8", HAIRLINE)}>
        <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-2 max-[560px]:mb-4">
          <div>
            <h2 id="squads-title" className="text-[2rem] font-extrabold leading-tight tracking-tight text-foreground max-[900px]:text-[1.625rem]">
              Squads recruiting now
            </h2>
            <p className="mt-1 text-base text-muted-foreground max-[560px]:hidden">Open one to see the roles it still needs.</p>
          </div>
          <Link href="/teams" className={LINK_TEAL}>
            Browse all squads
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
        {squads === null ? (
          <SquadsState kind="error" />
        ) : list.length === 0 ? (
          <SquadsState kind="empty" />
        ) : (
          <>
            <ul
              aria-label="Squads recruiting now"
              className="grid list-none grid-cols-4 gap-4 p-0 max-[1100px]:grid-cols-3 max-[900px]:grid-cols-2 max-[560px]:grid-cols-1 max-[560px]:gap-3"
            >
              {paged.slice.map((squad) => (
                <SquadRow key={squad.id} squad={squad} />
              ))}
            </ul>
            <PagerA className="mt-6" page={paged.page} pageCount={paged.pageCount} onPageChange={paged.setPage} label="Squads recruiting now" />
          </>
        )}
      </div>
    </section>
  )
}

/* ----------------------------------------------------------------------------------------------- */
/* How it works + founder (4 tabs)                                                                  */
/* ----------------------------------------------------------------------------------------------- */

type HowId = "profile" | "squad" | "jam" | "founder"
const HOW: { id: HowId; label: string; title: string; body: string }[] = [
  {
    id: "profile",
    label: "1 Profile",
    title: "Create your profile",
    body: "Set up your jammer profile with your skills, preferred engines, experience level and the roles you want to play.",
  },
  {
    id: "squad",
    label: "2 Squad",
    title: "Find your squad",
    body: "Browse squads looking for members or post your own. Use filters to find the perfect match for your playstyle.",
  },
  {
    id: "jam",
    label: "3 Jam",
    title: "Jam together",
    body: "Connect with your teammates, coordinate your jam strategy and ship an amazing game. Level up and earn XP!",
  },
  {
    id: "founder",
    label: "Founder",
    title: "Hello, I'm Wisllor, the founder.",
    body: "I've taken part in several game jams and found that building a team online isn't simple: everything is scattered across forums and Discord servers. So I created GameJamCrew to centralize the search and help matching profiles connect faster. No VC money, no hidden agenda, just a passion for game dev.",
  },
]

function HowItWorks({ onSignIn }: { onSignIn: () => void }) {
  const [tab, setTab] = useState<HowId>("profile")
  return (
    <section
      id="how"
      aria-labelledby="how-title"
      className="mx-auto mt-14 w-full max-w-7xl px-6 max-[900px]:mt-10 max-[900px]:px-4"
    >
      <div className={cn("grid items-center gap-12 border-t pt-12 max-[900px]:grid-cols-1 max-[900px]:gap-6 max-[900px]:pt-8 min-[901px]:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]", HAIRLINE)}>
        <div className="min-w-0">
          <h2 id="how-title" className="mb-4 text-[2rem] font-extrabold leading-tight tracking-tight text-foreground max-[900px]:text-[1.625rem]">
            From solo to squad in three steps.
          </h2>
          <StickyPageTabs
            sticky={false}
            label="How it works and the founder"
            idPrefix="how"
            tabs={HOW.map((h) => ({ id: h.id, label: h.label }))}
            value={tab}
            onChange={setTab}
          />
          {HOW.map((h) => (
            <div
              key={h.id}
              role="tabpanel"
              id={stickyPagePanelId("how", h.id)}
              aria-labelledby={stickyPageTabId("how", h.id)}
              tabIndex={0}
              hidden={h.id !== tab}
              className="grid gap-2 pt-6 outline-offset-4 max-[900px]:pt-4"
            >
              <h3 className="text-2xl font-extrabold leading-tight text-foreground max-[900px]:text-xl">{h.title}</h3>
              <p className="max-w-[60ch] text-lg leading-relaxed text-muted-foreground max-[900px]:text-base">{h.body}</p>
            </div>
          ))}
        </div>
        <aside aria-label="Get started" className="grid gap-4 rounded-2xl bg-muted/40 p-6 dark:bg-white/[0.03] max-[900px]:p-5">
          <p className="text-base leading-relaxed text-muted-foreground">
            <b className="block text-xl font-extrabold text-foreground max-[900px]:inline max-[900px]:text-base">No endless forms.</b>{" "}
            Start building your dream team in minutes.
          </p>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            <Link href="/signup" className={cn(BTN_PRIMARY, BTN_LG, "flex-auto")}>
              Sign up free
            </Link>
            <button type="button" data-auth-trigger="" onClick={onSignIn} className={cn(BTN_SECONDARY, BTN_LG, "flex-auto")}>
              Sign in
            </button>
          </div>
        </aside>
      </div>
    </section>
  )
}

/* ----------------------------------------------------------------------------------------------- */
/* Page                                                                                             */
/* ----------------------------------------------------------------------------------------------- */

export function PublicLandingV4({ squads }: { squads: PublicLandingSquad[] | null }) {
  const [authOpen, setAuthOpen] = useState(false)
  const openSignIn = () => setAuthOpen(true)
  return (
    <div className="flex min-h-dvh flex-col bg-background" data-page="public-v4">
      <PublicHeader onSignIn={openSignIn} />
      <main id="main-content" tabIndex={-1} className="flex-1 pb-16 max-[900px]:pb-12">
        <Hero onSignIn={openSignIn} />
        <Tour />
        <Squads squads={squads} />
        <HowItWorks onSignIn={openSignIn} />
      </main>
      <AuthModal open={authOpen} onOpenChange={setAuthOpen} />
    </div>
  )
}
