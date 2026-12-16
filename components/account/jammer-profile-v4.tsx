"use client"

import type { ComponentProps, ReactNode } from "react"
import Link from "next/link"
import { ProfileCard } from "@/components/profile-card"
import { StickyPageTabs, stickyPagePanelId, stickyPageTabId } from "@/components/app-shell/sticky-page-tabs"
import { PagerA } from "@/components/ui/pager-a"
import { usePaged } from "@/components/explore/use-paged"
import {
  ACC_BTN,
  ACC_BTN_PRIMARY,
  ACC_LINK,
  AccountCard,
  AccountState,
  useViewParam,
} from "@/components/account/account-v4"

/**
 * INT-5: jammer profile v4 (own and others'). Header card, then tabs About / Squads / Jam history.
 * Server data only: the page passes what it already read, plus the kudos / invite controls as slots.
 */

const VIEWS = ["about", "squads", "history"] as const
const PREFIX = "jammer"

export type JammerProfileV4Props = {
  isOwn: boolean
  displayName: string
  card: Omit<ComponentProps<typeof ProfileCard>, "size" | "className">
  bio: string
  portfolioUrl: string | null
  level: number
  currentTitle: string
  completedJamsCount: number
  currentRows: ReactNode[]
  historyRows: ReactNode[]
  badges: ReactNode
  kudosControl?: ReactNode
  inviteControl?: ReactNode
  /** True when the own profile has nothing filled in yet (no bio, roles, engine or squads). */
  emptyOwn?: boolean
}

function PagedRows({ rows, label, desktop, mobile }: { rows: ReactNode[]; label: string; desktop: number; mobile: number }) {
  const paged = usePaged(rows, desktop, mobile)
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <ul className="flex min-w-0 flex-col gap-2" aria-label={label}>
        {paged.slice.map((row, i) => (
          <li key={(paged.page - 1) * paged.size + i} className="min-w-0">
            {row}
          </li>
        ))}
      </ul>
      {paged.pageCount > 1 ? <PagerA page={paged.page} pageCount={paged.pageCount} onPageChange={paged.setPage} label={label} /> : null}
    </div>
  )
}

export function JammerProfileV4({
  isOwn,
  displayName,
  card,
  bio,
  portfolioUrl,
  level,
  currentTitle,
  completedJamsCount,
  currentRows,
  historyRows,
  badges,
  kudosControl,
  inviteControl,
  emptyOwn,
}: JammerProfileV4Props) {
  const [view, setView] = useViewParam(VIEWS, "about")
  const tabs = [
    { id: "about" as const, label: "About" },
    { id: "squads" as const, label: "Squads", count: currentRows.length },
    { id: "history" as const, label: "Jam history", count: historyRows.length },
  ]
  const panel = (t: (typeof VIEWS)[number]) => ({
    role: "tabpanel" as const,
    id: stickyPagePanelId(PREFIX, t),
    "aria-labelledby": stickyPageTabId(PREFIX, t),
    hidden: view !== t,
  })

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl">
      {isOwn ? (
        <div className="mb-4 flex min-w-0 flex-wrap items-end justify-between gap-4 min-[901px]:mb-6">
          <div className="min-w-0">
            <h1 className="text-3xl font-extrabold tracking-tight text-foreground min-[901px]:text-4xl">My profile</h1>
            <p className="mt-1 text-base text-muted-foreground">What other jammers see, plus what only you can edit.</p>
          </div>
        </div>
      ) : (
        <>
          <nav aria-label="Breadcrumb" className="mb-2">
            <ol className="flex min-w-0 flex-wrap items-center gap-x-2 text-base text-muted-foreground">
              <li>
                <Link href="/teams" className={ACC_LINK}>
                  Explore
                </Link>
              </li>
              <li aria-hidden>/</li>
              <li>
                <Link href="/teams?tab=jammers" className={ACC_LINK}>
                  Jammers
                </Link>
              </li>
              <li aria-hidden>/</li>
              <li aria-current="page" className="min-w-0 font-bold text-foreground [overflow-wrap:anywhere]">
                {displayName}
              </li>
            </ol>
          </nav>
          <h1 className="sr-only">{displayName}</h1>
        </>
      )}

      <section aria-label={`${displayName}'s profile`} className="mb-4 flex min-w-0 flex-col gap-4 rounded-2xl border border-border bg-card p-4 min-[901px]:mb-6 min-[901px]:p-6">
        <ProfileCard {...card} size="lg" className="w-full justify-start" />
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {isOwn ? (
            <>
              <Link href="/dashboard?tab=settings" className={ACC_BTN_PRIMARY}>
                Edit profile
              </Link>
              <Link href="/dashboard?tab=settings#settings-public" className={ACC_BTN}>
                Directory visibility
              </Link>
            </>
          ) : (
            <>
              {inviteControl ? <div className="w-full sm:w-auto">{inviteControl}</div> : null}
              {kudosControl ? <div className="w-full sm:w-auto">{kudosControl}</div> : null}
            </>
          )}
          {portfolioUrl ? (
            <a href={portfolioUrl} target="_blank" rel="noopener noreferrer" className={ACC_BTN}>
              Portfolio
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : null}
        </div>
      </section>

      {isOwn && emptyOwn ? (
        <AccountState
          kind="empty"
          title="Your profile is empty"
          className="mb-4 min-[901px]:mb-6"
          actions={
            <Link href="/dashboard?tab=settings" className={ACC_BTN_PRIMARY}>
              Complete profile
            </Link>
          }
        >
          Add your roles, engine and a short bio so captains know what you bring.
        </AccountState>
      ) : null}

      <StickyPageTabs tabs={tabs} value={view} onChange={setView} label="Profile sections" idPrefix={PREFIX} className="mb-4 min-[901px]:mb-6" />

      <div {...panel("about")}>
        <div className="grid min-w-0 gap-6 min-[901px]:grid-cols-12 min-[901px]:items-start">
          <AccountCard title="About" headingId="jammer-about-heading" className="min-[901px]:col-span-8">
            {bio ? (
              <p className="whitespace-pre-line text-base leading-relaxed text-foreground/90 [overflow-wrap:anywhere]">{bio}</p>
            ) : isOwn ? (
              <p className="text-base text-muted-foreground">
                No bio yet.{" "}
                <Link href="/dashboard?tab=settings" className={ACC_LINK}>
                  Add one in Settings
                </Link>
              </p>
            ) : (
              <p className="text-base text-muted-foreground">{displayName} has not written a bio yet.</p>
            )}
          </AccountCard>
          <div className="flex min-w-0 flex-col gap-4 min-[901px]:col-span-4">
            <AccountCard as="aside" title="At a glance" headingId="jammer-glance">
              <dl className="flex min-w-0 flex-col gap-2 text-base">
                {[
                  { k: "Level", v: String(level) },
                  { k: "Title", v: currentTitle },
                  { k: "Jams completed", v: String(completedJamsCount) },
                  { k: "Current squads", v: String(currentRows.length) },
                ].map((r) => (
                  <div key={r.k} className="flex min-w-0 flex-wrap items-center justify-between gap-x-4">
                    <dt className="font-bold text-muted-foreground">{r.k}</dt>
                    <dd className="min-w-0 text-right font-extrabold text-foreground [overflow-wrap:anywhere]">{r.v}</dd>
                  </div>
                ))}
              </dl>
            </AccountCard>
            <AccountCard title="Badges" headingId="jammer-badges">
              {/* PublicProfileBadges renders nothing when there are no badges: show a line instead. */}
              <div className="peer min-w-0 empty:hidden [&:has(>div:empty)]:hidden">{badges}</div>
              <p className="hidden text-base text-muted-foreground peer-empty:block peer-[:has(>div:empty)]:block">No badges earned yet.</p>
            </AccountCard>
          </div>
        </div>
      </div>

      <div {...panel("squads")}>
        {currentRows.length === 0 ? (
          <AccountState
            kind="empty"
            title="No current squads"
            actions={
              isOwn ? (
                <Link href="/teams" className={ACC_BTN_PRIMARY}>
                  Find a squad
                </Link>
              ) : null
            }
          >
            {isOwn ? "Squads you create or join show up here." : `${displayName} is not in a squad right now.`}
          </AccountState>
        ) : (
          <PagedRows rows={currentRows} label="Current squads" desktop={4} mobile={4} />
        )}
      </div>

      <div {...panel("history")}>
        {historyRows.length === 0 ? (
          <AccountState kind="empty" title="No completed jams yet">
            Squads show up here once their jam has ended.
          </AccountState>
        ) : (
          <PagedRows rows={historyRows} label="Jam history" desktop={4} mobile={4} />
        )}
      </div>
    </div>
  )
}
