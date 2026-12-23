"use client"

import { Suspense, type ComponentType } from "react"
import Link from "next/link"
import { Navbar } from "@/components/navbar"
import { MainRegion } from "@/components/main-region"
import { BrowserFrame } from "@/components/showcase/browser-frame"
import { MockTeamGrid } from "@/components/showcase/mock-team-grid"
import { MockInviteModal } from "@/components/showcase/mock-invite-modal"
import { MockDashboard } from "@/components/showcase/mock-dashboard"
import { StickyPageTabs, stickyPagePanelId, stickyPageTabId } from "@/components/app-shell/sticky-page-tabs"
import { useViewParam } from "@/components/account/account-v4"
import { COMPOSE_AVAILABILITY_HREF, dashboardHref } from "@/components/app-shell/nav-config"
import { cn } from "@/lib/utils"

/**
 * INT-6 / UI-ANTI-AI-P4: "How it works" on canvas with whisper-thin hairlines,
 * flat tabular step numbers, and 1 solid accent color (teal). Tab is kept in `?view=`.
 */

type ViewId = "find" | "team" | "jam"

const BTN =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-4 text-base font-bold transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"

type Panel = {
  id: ViewId
  label: string
  intro: string
  steps: { title: string; body: string }[]
  actions: { href: string; label: string; primary?: boolean }[]
  preview: { url: string; component: ComponentType; cursor: { x: string; y: string }; cursorLabel: string; accent: string }
}

const PANELS: Panel[] = [
  {
    id: "find",
    label: "Find",
    intro: "Start from a squad that needs you, or let captains find you.",
    steps: [
      { title: "Browse squads", body: "Filter squads by jam, role, engine, experience and language." },
      { title: "Browse jammers", body: "Captains look through available jammers for the roles they need." },
      { title: "Post availability", body: "Say which jam you want to join and what you can do." },
    ],
    actions: [
      { href: "/teams", label: "Explore squads", primary: true },
      { href: COMPOSE_AVAILABILITY_HREF, label: "Post availability" },
    ],
    preview: { url: "gamejamcrew.com/teams", component: MockTeamGrid, cursor: { x: "70%", y: "18%" }, cursorLabel: "Viewing Neon Runners", accent: "border-border/60 dark:border-white/[0.08]" },
  },
  {
    id: "team",
    label: "Team up",
    intro: "Apply, get invited, or form your own squad.",
    steps: [
      { title: "Apply to a squad", body: "Send a short message to the captain. They accept or decline from their inbox." },
      { title: "Get invited", body: "Captains invite jammers to a specific seat. Answer from your inbox." },
      { title: "Form a squad", body: "Pick a jam, name your squad and list the open seats." },
    ],
    actions: [
      { href: "/create-team", label: "Form a squad", primary: true },
      { href: dashboardHref("inbox"), label: "Open inbox" },
    ],
    preview: { url: "gamejamcrew.com/teams?tab=jammers", component: MockInviteModal, cursor: { x: "70%", y: "86%" }, cursorLabel: "Sending invite", accent: "border-border/60 dark:border-white/[0.08]" },
  },
  {
    id: "jam",
    label: "Jam",
    intro: "Keep the squad together until you ship.",
    steps: [
      { title: "Squad chat", body: "Coordinate with your squad in the squad chat during the jam." },
      { title: "Submit together", body: "Submit your game on the jam page before the jam ends." },
      { title: "Earn rewards", body: "Claim jam XP, level up and collect badges." },
    ],
    actions: [
      { href: dashboardHref(), label: "Open dashboard", primary: true },
      { href: dashboardHref("achievements"), label: "See rewards" },
    ],
    preview: { url: "gamejamcrew.com/dashboard", component: MockDashboard, cursor: { x: "30%", y: "85%" }, cursorLabel: "Accepting SynthWave_Alex", accent: "border-border/60 dark:border-white/[0.08]" },
  },
]

const VIEW_IDS = PANELS.map((p) => p.id)
const PREFIX = "showcase"

function PanelBody({ panel }: { panel: Panel }) {
  const Preview = panel.preview.component
  return (
    <div className="flex min-w-0 flex-col gap-8">
      <p className="max-w-2xl text-lg leading-relaxed text-muted-foreground">{panel.intro}</p>
      <ol className="grid min-w-0 grid-cols-1 divide-y divide-border/60 border-y border-border/60 dark:divide-white/[0.07] dark:border-white/[0.07] min-[901px]:grid-cols-3 min-[901px]:divide-x min-[901px]:divide-y-0">
        {panel.steps.map((step, i) => (
          <li key={step.title} className="flex min-w-0 flex-col gap-2 py-5 first:pt-4 last:pb-4 min-[901px]:px-6 min-[901px]:py-6 min-[901px]:first:pl-0 min-[901px]:last:pr-0">
            <span aria-hidden className="text-base font-extrabold text-teal tabular-nums">
              0{i + 1}
            </span>
            <h2 className="text-xl font-extrabold text-foreground">{step.title}</h2>
            <p className="text-base leading-relaxed text-muted-foreground">{step.body}</p>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-3">
        {panel.actions.map((a) => (
          <Link
            key={a.href}
            href={a.href}
            className={cn(
              BTN,
              a.primary
                ? "border-teal bg-teal font-extrabold text-teal-foreground hover:bg-teal/90"
                : "border-border/70 bg-background text-foreground hover:border-teal hover:bg-muted/40 dark:border-white/[0.12]",
            )}
          >
            {a.label}
          </Link>
        ))}
      </div>
      <div className="hidden min-w-0 min-[901px]:block" inert>
        <BrowserFrame
          variant="neo"
          accentClassName={panel.preview.accent}
          url={panel.preview.url}
          cursorPosition={panel.preview.cursor}
          cursorLabel={panel.preview.cursorLabel}
        >
          <Preview />
        </BrowserFrame>
      </div>
    </div>
  )
}

function ShowcaseTabsView({ view, onChange }: { view: ViewId; onChange: (id: ViewId) => void }) {
  return (
    <>
      <StickyPageTabs
        tabs={PANELS.map((p) => ({ id: p.id, label: p.label }))}
        value={view}
        onChange={onChange}
        label="How it works"
        idPrefix={PREFIX}
        className="mb-8"
      />
      {PANELS.map((panel) => (
        <div
          key={panel.id}
          role="tabpanel"
          id={stickyPagePanelId(PREFIX, panel.id)}
          aria-labelledby={stickyPageTabId(PREFIX, panel.id)}
          hidden={panel.id !== view}
          tabIndex={0}
          className="min-w-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-teal"
        >
          {panel.id === view ? <PanelBody panel={panel} /> : null}
        </div>
      ))}
    </>
  )
}

function ShowcaseTabs() {
  const [view, setView] = useViewParam(VIEW_IDS, "find")
  return <ShowcaseTabsView view={view} onChange={setView} />
}

export function ShowcaseShell() {
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <Navbar />
      <MainRegion className="flex-1 px-4 pb-16 pt-6 lg:px-6 min-[901px]:pt-10">
        <div className="mx-auto w-full max-w-6xl">
          <div className="mb-6 min-w-0 min-[901px]:mb-8">
            <h1 className="text-3xl font-extrabold tracking-tight text-foreground min-[901px]:text-4xl">How it works</h1>
            <p className="mt-2 text-base text-muted-foreground">From finding a squad to shipping a game, in three steps.</p>
          </div>
          <Suspense fallback={<ShowcaseTabsView view="find" onChange={() => {}} />}>
            <ShowcaseTabs />
          </Suspense>
        </div>
      </MainRegion>
    </div>
  )
}
