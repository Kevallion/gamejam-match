"use client"

/* eslint-disable @next/next/no-img-element */

import Link from "next/link"
import { useEffect, useState, type ReactNode } from "react"
import { Check, Inbox, UsersRound, X } from "lucide-react"
import { StickyPageTabs, stickyPagePanelId, stickyPageTabId } from "@/components/app-shell/sticky-page-tabs"
import { BentoPlaceholder } from "@/components/dashboard/bento-card"
import type { BentoDashboardData, BentoKpis, BentoLevel, BentoLiveJam, BentoSquad } from "@/components/dashboard/bento-data"
import { formatNumber } from "@/lib/format-number"
import { jamCoverSrc, squadCoverSrc, squadTileSrc } from "@/lib/v4-art"
import {
  BadgeShelfCard,
  CrewFeedCard,
  QuestsCard,
  UpNextCard,
} from "@/components/dashboard/bento-filled"
import type { ApplicationData } from "@/components/dashboard-incoming-applications"
import type { InvitationData } from "@/components/dashboard-squad-invitations"
import type { SentApplicationOutboxItem } from "@/components/dashboard-sent-outbox"
import type { AvailabilityPostRow } from "@/components/dashboard-client"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { PagerA } from "@/components/ui/pager-a"
import { Skeleton } from "@/components/ui/skeleton"
import { UserAvatar } from "@/components/user-avatar"
import { AppIcon } from "@/components/ui/app-icon"
import { usePaged } from "@/components/explore/use-paged"
import { useSquadUnread, type SquadUnreadMap } from "@/hooks/use-squad-unread"
import type { SmartRecommendedTeam } from "@/lib/queries"
import { ICON } from "@/lib/icons"
import { squadChatHref } from "@/lib/squad-links"
import { formatAvailabilityLabel } from "@/lib/listing-dates"
import { editAvailabilityHref } from "@/components/app-shell/nav-config"
import { cn } from "@/lib/utils"

type DashTab = "today" | "squads" | "progress" | "schedule"

const DASH_TABS: { id: DashTab; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "squads", label: "Squads" },
  { id: "progress", label: "Progress" },
  { id: "schedule", label: "Schedule" },
]

/** Needs you shows at most this many items; the rest is behind "See all". */
const NEEDS_YOU_CAP = 6

const BTN =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 text-base font-bold text-foreground transition-colors hover:bg-muted active:opacity-85 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal disabled:cursor-not-allowed disabled:opacity-60"
const BTN_PRIMARY =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-teal bg-teal px-4 text-base font-extrabold text-teal-foreground transition-opacity hover:opacity-90 active:opacity-80 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal disabled:cursor-not-allowed disabled:opacity-60"
const LINK_MORE =
  "inline-flex min-h-11 items-center rounded-lg text-base font-bold text-teal hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"

export type DashboardV4Props = {
  displayName: string
  /** Undefined while the dashboard is loading. */
  data?: BentoDashboardData
  onLeaveSquad?: (id: string) => void
  recommendedTeams?: SmartRecommendedTeam[]
  recommendedReady?: boolean
  applications?: ApplicationData[]
  invitations?: InvitationData[]
  sentApplications?: SentApplicationOutboxItem[]
  availabilityPosts?: AvailabilityPostRow[]
  onAcceptApplication?: (id: string) => void
  onDeclineApplication?: (id: string) => void
  onAcceptInvitation?: (invitation: InvitationData) => void
  onDeclineInvitation?: (id: string) => void
  busyRequestId?: string | null
  loadError?: boolean
  onRetry?: () => void
}

function greetingDateLabel(now = new Date()): string {
  return now.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })
}

function SectionHead({ id, title, meta, action }: { id: string; title: string; meta?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
      <h2 id={id} className="text-2xl font-extrabold tracking-tight text-foreground">
        {title}
      </h2>
      {meta ? <span className="text-base font-bold text-muted-foreground">{meta}</span> : null}
      {action ? <div className="ml-auto">{action}</div> : null}
    </div>
  )
}

function Panel({ title, id, children, className }: { title?: string; id?: string; children: ReactNode; className?: string }) {
  return (
    <section aria-labelledby={title ? id : undefined} className={cn("min-w-0 rounded-2xl border border-border bg-card p-4 min-[901px]:p-5", className)}>
      {title ? (
        <h2 id={id} className="mb-3 text-xl font-extrabold text-foreground">
          {title}
        </h2>
      ) : null}
      {children}
    </section>
  )
}

function CardSkeleton({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div aria-hidden className={cn("flex flex-col gap-3 rounded-2xl border border-border bg-card p-4", className)}>
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} className={cn("h-5 rounded", i === 0 ? "w-1/3" : "w-full")} />
      ))}
    </div>
  )
}

/* ——— Live jam (INT-8 v4 illustrated card) ——— */

function LiveJamV4({ jam, unread }: { jam: BentoLiveJam; unread?: SquadUnreadMap | null }) {
  const pct = Math.max(0, Math.min(100, Math.round(jam.elapsedPercent)))
  const entry = jam.squadId ? unread?.get(jam.squadId.toLowerCase()) : undefined
  const unreadCount = entry?.unread ?? 0
  return (
    <section
      aria-label="Live jam"
      className="grid min-w-0 overflow-hidden rounded-2xl border border-border bg-card md:grid-cols-[minmax(0,1fr)_220px]"
    >
      <div className="flex min-w-0 flex-col gap-3 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-destructive/50 bg-destructive/15 px-3 py-0.5 text-base font-extrabold text-foreground">
            <span aria-hidden className="size-2 rounded-full bg-destructive" />
            Live now
          </span>
        </div>
        <div className="min-w-0">
          <h2 className="text-2xl font-extrabold tracking-tight text-foreground [overflow-wrap:anywhere]">{jam.name}</h2>
          {jam.theme ? (
            <p className="mt-1 text-base text-muted-foreground [overflow-wrap:anywhere]">
              Theme: <span className="font-bold text-foreground">{jam.theme}</span>
            </p>
          ) : null}
        </div>
        <div className="flex flex-col gap-1.5">
          <div
            role="progressbar"
            aria-label="Jam time elapsed"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            className="h-2.5 w-full overflow-hidden rounded-full bg-muted"
          >
            <div className="h-full rounded-full bg-pink" style={{ width: `${pct}%` }} />
          </div>
          <p className="text-base font-bold text-muted-foreground">
            {jam.endsIn} · {pct}% elapsed
          </p>
        </div>
        <div className="flex min-w-0 items-center gap-3 pt-1">
          <img
            src={squadTileSrc(jam.squadId ?? jam.squadName)}
            alt=""
            aria-hidden="true"
            className="size-11 shrink-0 rounded-xl border border-border object-cover"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-extrabold text-foreground">{jam.squadName}</p>
            <p className="truncate text-base text-muted-foreground">
              {jam.squadMembers}/{jam.squadMax} members
              {jam.entries != null ? ` · ${jam.entries} entries so far` : ""}
            </p>
          </div>
        </div>
        {jam.squadId ? (
          <div className="flex flex-wrap gap-2 pt-1">
            <Link
              prefetch={false}
              href={squadChatHref(jam.squadId)}
              aria-label={`Open squad chat of ${jam.squadName}${unreadCount > 0 ? `, ${entry?.capped || unreadCount > 99 ? "99+" : unreadCount} unread` : ""}`}
              className={BTN_PRIMARY}
            >
              <AppIcon icon={ICON.chat} size="sm" />
              Open chat
              {unreadCount > 0 ? (
                <span className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-full bg-pink px-1.5 text-base font-bold leading-none text-pink-foreground" aria-hidden>
                  {entry?.capped || unreadCount > 99 ? "99+" : unreadCount}
                </span>
              ) : null}
            </Link>
            <Link prefetch={false} href={`/teams/${jam.squadId}`} className={BTN}>
              Squad page
            </Link>
          </div>
        ) : null}
      </div>
      <div aria-hidden="true" className="relative hidden overflow-hidden border-l border-border bg-muted/30 md:block">
        <img src={jamCoverSrc(jam.name)} alt="" className="size-full object-cover" />
      </div>
    </section>
  )
}

function LiveJamEmptyV4() {
  return (
    <section
      aria-label="Live jam"
      className="grid min-w-0 overflow-hidden rounded-2xl border border-border bg-card md:grid-cols-[minmax(0,1fr)_180px]"
    >
      <div className="flex min-w-0 flex-col items-start gap-3 p-5">
        <h2 className="text-xl font-extrabold text-foreground">Live jam</h2>
        <p className="text-base text-muted-foreground">No live jam right now. Join a squad to jump into the next one.</p>
        <Link href="/teams" className={BTN}>
          Browse squads
        </Link>
      </div>
      <div aria-hidden="true" className="relative hidden overflow-hidden border-l border-border bg-muted/30 md:block">
        <img src="/art/jam-gmtk.svg" alt="" className="size-full object-cover opacity-80" />
      </div>
    </section>
  )
}

/* ——— Progress & Stats (INT-8 v4 unified card, replaces pastel tiles) ——— */

function ProgressStatsV4({ level, kpis }: { level: BentoLevel; kpis: BentoKpis }) {
  const pct = level.xpForNextLevel > 0 ? Math.max(0, Math.min(100, Math.round((level.xp / level.xpForNextLevel) * 100))) : 0
  const toNext = Math.max(level.xpForNextLevel - level.xp, 0)
  const stats = [
    { label: "Active squads", value: kpis.activeSquads.value },
    { label: "Jams joined", value: kpis.jamsJoined.value },
    { label: "Games shipped", value: kpis.gamesShipped.value },
    { label: "Applications", value: kpis.applications.value },
  ]
  return (
    <section aria-label="Progress and stats" className="flex min-w-0 flex-col gap-4 rounded-2xl border border-border bg-card p-5">
      <div className="flex min-w-0 items-center gap-4">
        <div className="flex size-[72px] shrink-0 flex-col items-center justify-center rounded-full border-4 border-teal/40 bg-background">
          <span className="text-base font-bold leading-none text-muted-foreground">Lvl</span>
          <span className="text-2xl font-black leading-tight tabular-nums text-foreground">{level.level}</span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xl font-extrabold text-foreground">{level.title}</p>
          <p className="text-base font-bold text-muted-foreground">{formatNumber(toNext)} XP to Level {level.level + 1}</p>
          <p className="text-base text-muted-foreground tabular-nums">
            {formatNumber(level.xp)} / {formatNumber(level.xpForNextLevel)} XP
          </p>
        </div>
      </div>

      <div
        role="progressbar"
        aria-label="Progress to next level"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        className="h-2.5 w-full overflow-hidden rounded-full bg-muted"
      >
        <div className="h-full rounded-full bg-teal" style={{ width: `${pct}%` }} />
      </div>

      <div className="flex flex-wrap gap-2">
        <span className="inline-flex min-h-9 items-center gap-2 rounded-xl border border-border bg-background/60 px-3 text-base font-bold text-foreground">
          <AppIcon icon={ICON.dates} size="sm" tone="peach" />
          {level.streakDays}-day streak
        </span>
        {level.xpThisWeek != null ? (
          <span className="inline-flex min-h-9 items-center gap-2 rounded-xl border border-teal/40 bg-teal/10 px-3 text-base font-bold text-teal">
            <AppIcon icon={ICON.xp} size="sm" tone="teal" />
            +{formatNumber(level.xpThisWeek)} XP this week
          </span>
        ) : null}
        <span className="inline-flex min-h-9 items-center gap-2 rounded-xl border border-border bg-background/60 px-3 text-base font-bold text-foreground">
          <AppIcon icon={ICON.kudos} size="sm" tone="pink" />
          {level.kudos} kudos
        </span>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-border pt-3">
        {stats.map((st) => (
          <div key={st.label} className="min-w-0">
            <dd className="text-2xl font-black leading-tight tabular-nums text-foreground">{st.value ?? "—"}</dd>
            <dt className="mt-0.5 text-base font-bold text-muted-foreground">{st.label}</dt>
          </div>
        ))}
      </dl>

      {level.nextTitle && level.nextTitleLevel != null ? (
        <p className="text-base text-muted-foreground">
          Next title: <span className="font-bold text-foreground">{level.nextTitle}</span> at Level {level.nextTitleLevel}
        </p>
      ) : null}
    </section>
  )
}

/* ——— Needs you ——— */

type NeedsItem =
  | { kind: "application"; id: string; app: ApplicationData }
  | { kind: "invitation"; id: string; inv: InvitationData }
  | { kind: "message"; id: string; squad: BentoSquad; unread: number; capped: boolean }
  | { kind: "request"; id: string; req: SentApplicationOutboxItem }

function NeedsYou({
  loading,
  applications,
  invitations,
  sentApplications,
  squads,
  unread,
  onAcceptApplication,
  onDeclineApplication,
  onAcceptInvitation,
  onDeclineInvitation,
  busyRequestId,
}: {
  loading: boolean
  applications: ApplicationData[]
  invitations: InvitationData[]
  sentApplications: SentApplicationOutboxItem[]
  squads: BentoSquad[]
  unread: SquadUnreadMap | null
  onAcceptApplication?: (id: string) => void
  onDeclineApplication?: (id: string) => void
  onAcceptInvitation?: (invitation: InvitationData) => void
  onDeclineInvitation?: (id: string) => void
  busyRequestId?: string | null
}) {
  const messages = squads
    .map((squad) => ({ squad, entry: unread?.get(squad.id.toLowerCase()) }))
    .filter((x) => x.entry && x.entry.unread > 0)
    .sort((a, b) => (b.entry?.unread ?? 0) - (a.entry?.unread ?? 0))
  const actionableRequests = sentApplications.filter((r) => {
    const st = r.status?.toLowerCase()
    return st === "pending" || st === "accepted"
  })
  const appItems: NeedsItem[] = applications.map((app) => ({ kind: "application" as const, id: `a-${app.id}`, app }))
  const invItems: NeedsItem[] = invitations.map((inv) => ({ kind: "invitation" as const, id: `i-${inv.id}`, inv }))
  const msgItems: NeedsItem[] = messages.map((m) => ({
    kind: "message" as const,
    id: `m-${m.squad.id}`,
    squad: m.squad,
    unread: m.entry!.unread,
    capped: m.entry!.capped,
  }))
  const reqItems: NeedsItem[] = actionableRequests.map((req) => ({ kind: "request" as const, id: `r-${req.id}`, req }))
  const items: NeedsItem[] = [...appItems, ...invItems, ...msgItems, ...reqItems]

  // Balanced cap so pending applications, invitations, and unread chat messages are all visible when present.
  const pickedIds = new Set<string>()
  const shown: NeedsItem[] = []
  const pushUnique = (list: NeedsItem[], limit: number) => {
    let added = 0
    for (const item of list) {
      if (shown.length >= NEEDS_YOU_CAP || added >= limit) break
      if (pickedIds.has(item.id)) continue
      pickedIds.add(item.id)
      shown.push(item)
      added += 1
    }
  }
  pushUnique(appItems, 2)
  pushUnique(invItems, 2)
  pushUnique(msgItems, 2)
  pushUnique(items, NEEDS_YOU_CAP)

  const toAnswer = applications.length + invitations.length
  const pendingSent = actionableRequests.filter((r) => r.status?.toLowerCase() === "pending").length
  const unreadTotal = messages.reduce((n, m) => n + (m.entry?.unread ?? 0), 0)
  const meta = [
    toAnswer > 0 ? `${toAnswer} to answer` : null,
    pendingSent > 0 ? `${pendingSent} pending` : null,
    unreadTotal > 0 ? `${messages.some((m) => m.entry?.capped) || unreadTotal > 99 ? "99+" : unreadTotal} unread` : null,
  ]
    .filter(Boolean)
    .join(" · ")

  const groups: { key: NeedsItem["kind"]; label: string; count: number }[] = [
    { key: "application", label: "Applications to review", count: applications.length },
    { key: "invitation", label: "Invitations", count: invitations.length },
    { key: "message", label: "Unread messages", count: unreadTotal },
    { key: "request", label: "Your applications", count: actionableRequests.length },
  ]

  return (
    <section aria-labelledby="dash-needs-title" aria-busy={loading || undefined} className="min-w-0">
      <SectionHead
        id="dash-needs-title"
        title="Needs you"
        meta={loading ? undefined : meta || undefined}
        action={
          <Link href="/dashboard?tab=inbox" className={LINK_MORE}>
            Open inbox
          </Link>
        }
      />
      {loading ? (
        <div className="flex flex-col gap-3">
          <CardSkeleton lines={2} />
          <CardSkeleton lines={2} />
        </div>
      ) : items.length === 0 ? (
        <Empty className="rounded-2xl border-border bg-card">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Inbox />
            </EmptyMedia>
            <EmptyTitle>Nothing needs you right now</EmptyTitle>
            <EmptyDescription>New applications, invitations and squad messages will show up here.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="flex flex-col gap-4">
          {groups.map((g) => {
            const groupItems = shown.filter((it) => it.kind === g.key)
            if (groupItems.length === 0) return null
            return (
              <div key={g.key} className="flex flex-col gap-2">
                <p className="flex items-center gap-2 text-base font-extrabold text-muted-foreground">
                  {g.label}
                  <span className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-full border border-border px-2 text-base font-bold text-foreground">
                    {g.key === "message" && messages.some((m) => m.entry?.capped) ? "99+" : g.count}
                  </span>
                </p>
                <ul className="flex flex-col gap-2">
                  {groupItems.map((it) => (
                    <li key={it.id} className="flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-card p-4 min-[901px]:flex-row min-[901px]:items-center">
                      {it.kind === "application" ? (
                        <>
                          <div className="flex min-w-0 flex-1 items-start gap-3">
                            <UserAvatar src={it.app.avatar_url} fallbackName={it.app.username} size="md" decorative />
                            <div className="min-w-0">
                              <p className="text-base font-extrabold text-foreground [overflow-wrap:anywhere]">
                                {it.app.username} applied to {it.app.teamName}
                              </p>
                              <p className="text-base text-muted-foreground [overflow-wrap:anywhere]">
                                {it.app.role?.label}
                                {it.app.motivation ? ` · “${it.app.motivation}”` : ""}
                              </p>
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <button type="button" className={BTN_PRIMARY} disabled={busyRequestId === it.app.id} onClick={() => onAcceptApplication?.(it.app.id)}>
                              <Check className="size-4" aria-hidden /> Accept
                            </button>
                            <button type="button" className={BTN} disabled={busyRequestId === it.app.id} onClick={() => onDeclineApplication?.(it.app.id)}>
                              <X className="size-4" aria-hidden /> Decline
                            </button>
                          </div>
                        </>
                      ) : null}
                      {it.kind === "invitation" ? (
                        <>
                          <div className="min-w-0 flex-1">
                            <p className="text-base font-extrabold text-foreground [overflow-wrap:anywhere]">You are invited to {it.inv.squadName}</p>
                            <p className="text-base text-muted-foreground [overflow-wrap:anywhere]">
                              {[it.inv.targetRole ? `${it.inv.targetRole} seat` : null, it.inv.jamTitle].filter(Boolean).join(" · ") || "Squad invitation"}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <button type="button" className={BTN_PRIMARY} disabled={busyRequestId === it.inv.id} onClick={() => onAcceptInvitation?.(it.inv)}>
                              <Check className="size-4" aria-hidden /> Accept
                            </button>
                            <button type="button" className={BTN} disabled={busyRequestId === it.inv.id} onClick={() => onDeclineInvitation?.(it.inv.id)}>
                              <X className="size-4" aria-hidden /> Decline
                            </button>
                          </div>
                        </>
                      ) : null}
                      {it.kind === "message" ? (
                        <>
                          <div className="min-w-0 flex-1">
                            <p className="text-base font-extrabold text-foreground [overflow-wrap:anywhere]">
                              {it.squad.name} · {it.capped || it.unread > 99 ? "99+" : it.unread} new
                            </p>
                            <p className="text-base text-muted-foreground [overflow-wrap:anywhere]">{it.squad.jam}</p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <Link href={squadChatHref(it.squad.id)} className={BTN_PRIMARY}>
                              <AppIcon icon={ICON.chat} size="sm" /> Open chat
                            </Link>
                          </div>
                        </>
                      ) : null}
                      {it.kind === "request" ? (
                        <>
                          <div className="min-w-0 flex-1">
                            <p className="text-base font-extrabold text-foreground [overflow-wrap:anywhere]">
                              {it.req.status?.toLowerCase() === "pending"
                                ? `Pending application · ${it.req.teamName}`
                                : `${it.req.teamName} accepted your request`}
                            </p>
                            <p className="text-base text-muted-foreground">
                              {it.req.status?.toLowerCase() === "pending"
                                ? [it.req.target_role ? `${it.req.target_role} seat` : null, "Waiting for captain review"].filter(Boolean).join(" · ")
                                : it.req.target_role
                                  ? `${it.req.target_role} seat`
                                  : "Your application was accepted"}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <Link href="/dashboard?tab=inbox" className={BTN}>
                              View in inbox
                            </Link>
                          </div>
                        </>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
          <Link href="/dashboard?tab=inbox" className={cn(BTN, "w-full")}>
            {items.length > NEEDS_YOU_CAP ? `See all ${items.length} in inbox` : "See all in inbox"}
          </Link>
        </div>
      )}
    </section>
  )
}

/* ——— My squads (INT-10 v4 compact horizontal rows) ——— */

function SquadRowDash({ squad, unread, onLeave }: { squad: BentoSquad; unread: SquadUnreadMap | null; onLeave?: (id: string) => void }) {
  const entry = unread?.get(squad.id.toLowerCase())
  const n = entry?.unread ?? 0
  const totalSeats = Math.max(squad.maxMembers, squad.members, 1)
  const tileSrc = squadTileSrc(squad.id)

  return (
    <li className="flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-card p-4 transition-colors hover:border-teal motion-reduce:transition-none sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-1 items-center gap-3.5">
        <img
          src={tileSrc}
          alt=""
          aria-hidden="true"
          className="size-12 shrink-0 rounded-xl border border-border object-cover"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              prefetch={false}
              href={`/teams/${squad.id}`}
              className="inline-flex min-h-11 items-center rounded text-lg font-extrabold text-foreground [overflow-wrap:anywhere] hover:text-teal hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
            >
              {squad.name}
            </Link>
            {squad.status ? (
              <span className="inline-flex min-h-7 items-center rounded-full border border-border px-2.5 text-base font-bold text-muted-foreground">
                {squad.status}
              </span>
            ) : null}
            {squad.isOwner ? (
              <span className="inline-flex min-h-7 items-center rounded-full border border-teal/50 bg-teal/10 px-2.5 text-base font-bold text-teal">
                Captain
              </span>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-base text-muted-foreground">
            <span className="min-w-0 truncate">{squad.jam}</span>
            <span aria-hidden>·</span>
            <span className="inline-flex items-center gap-1.5 font-bold tabular-nums text-foreground">
              <UsersRound className="size-4 text-teal" aria-hidden />
              {squad.members}/{totalSeats}
            </span>
          </div>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Link
          prefetch={false}
          href={squadChatHref(squad.id)}
          className={BTN_PRIMARY}
          aria-label={`Open chat of ${squad.name}${n > 0 ? `, ${entry?.capped || n > 99 ? "99+" : n} unread` : ""}`}
        >
          <AppIcon icon={ICON.chat} size="sm" />
          <span>Open chat</span>
          {n > 0 ? (
            <span className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-full bg-pink px-1.5 text-base font-bold leading-none text-pink-foreground tabular-nums" aria-hidden>
              {entry?.capped || n > 99 ? "99+" : n}
            </span>
          ) : null}
        </Link>
        {squad.isOwner ? (
          <Link prefetch={false} href={`/teams/${squad.id}/manage`} className={BTN}>
            <AppIcon icon={ICON.settings} size="sm" />
            <span>Manage squad</span>
          </Link>
        ) : onLeave ? (
          <button type="button" className={cn(BTN, "text-destructive")} onClick={() => onLeave(squad.id)}>
            <AppIcon icon={ICON.removeMember} size="sm" />
            <span>Leave squad</span>
          </button>
        ) : null}
      </div>
    </li>
  )
}

function MySquads({ loading, squads, unread, onLeave }: { loading: boolean; squads: BentoSquad[]; unread: SquadUnreadMap | null; onLeave?: (id: string) => void }) {
  const paged = usePaged(squads, 5, 4)
  return (
    <section aria-labelledby="dash-squads-title" aria-busy={loading || undefined} className="min-w-0">
      <SectionHead
        id="dash-squads-title"
        title="My squads"
        meta={!loading && squads.length > 0 ? String(squads.length) : undefined}
        action={
          <Link href="/teams" className={LINK_MORE}>
            Browse squads
          </Link>
        }
      />
      {loading ? (
        <div className="flex flex-col gap-3">
          <CardSkeleton lines={2} />
          <CardSkeleton lines={2} />
        </div>
      ) : squads.length === 0 ? (
        <Empty className="rounded-2xl border-border bg-card">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <UsersRound />
            </EmptyMedia>
            <EmptyTitle>No active squads yet</EmptyTitle>
            <EmptyDescription>Join a squad for your next jam or start one of your own.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <div className="flex flex-wrap justify-center gap-2">
              <Link href="/teams" className={BTN_PRIMARY}>
                Browse squads
              </Link>
              <Link href="/create-team" className={BTN}>
                Create a squad
              </Link>
            </div>
          </EmptyContent>
        </Empty>
      ) : (
        <>
          <ul className="flex flex-col gap-3">
            {paged.slice.map((squad) => (
              <SquadRowDash key={squad.id} squad={squad} unread={unread} onLeave={onLeave} />
            ))}
          </ul>
          <PagerA page={paged.page} pageCount={paged.pageCount} onPageChange={paged.setPage} label="My squads pages" />
        </>
      )}
    </section>
  )
}

/* ——— Recommended squads (INT-8 v4 illustrated cards) ——— */

function Recommended({ ready, teams }: { ready: boolean; teams: SmartRecommendedTeam[] }) {
  const paged = usePaged(teams, 3, 4)
  return (
    <section aria-labelledby="dash-recommended-title" aria-busy={!ready || undefined} className="min-w-0">
      <SectionHead
        id="dash-recommended-title"
        title="Recommended squads"
        action={
          <Link href="/teams" className={LINK_MORE}>
            Browse all
          </Link>
        }
      />
      {!ready ? (
        <div className="grid gap-4 sm:grid-cols-2 min-[901px]:grid-cols-3">
          <CardSkeleton lines={3} />
          <CardSkeleton lines={3} className="hidden sm:flex" />
          <CardSkeleton lines={3} className="hidden min-[901px]:flex" />
        </div>
      ) : teams.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-2xl border border-border bg-card p-4">
          <p className="text-base text-muted-foreground">No recommended squads right now.</p>
          <Link href="/teams" className={BTN}>
            Browse squads
          </Link>
        </div>
      ) : (
        <>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {paged.slice.map((team) => (
              <li key={team.id} className="min-w-0">
                <Link
                  prefetch={false}
                  href={`/teams/${team.id}`}
                  className="flex h-full min-h-11 min-w-0 flex-row overflow-hidden rounded-2xl border border-border bg-card transition-colors hover:border-teal motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal sm:flex-col"
                >
                  <div className="relative w-24 shrink-0 overflow-hidden border-r border-border bg-muted/30 min-[380px]:w-28 sm:aspect-[16/9] sm:w-full sm:border-b sm:border-r-0">
                    <img src={squadCoverSrc(team.id)} alt="" aria-hidden="true" className="size-full object-cover" />
                    <span className="pointer-events-none absolute left-2.5 top-2.5 hidden rounded-full border border-teal/50 bg-background/90 px-2.5 py-0.5 text-base font-extrabold text-teal sm:inline-flex">
                      Match
                    </span>
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5 p-3.5 sm:p-4">
                    <span className="text-lg font-extrabold text-foreground [overflow-wrap:anywhere]">{team.team_name}</span>
                    <span className="text-base text-muted-foreground [overflow-wrap:anywhere]">
                      Needs <span className="font-bold text-foreground">{team.role_label}</span>
                    </span>
                    {team.team_engine_label ? (
                      <span className="mt-auto pt-1 text-base font-bold text-muted-foreground [overflow-wrap:anywhere]">
                        {team.team_engine_label}
                        {team.matches_your_engine ? " · matches yours" : ""}
                      </span>
                    ) : null}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          {paged.pageCount > 1 ? <PagerA page={paged.page} pageCount={paged.pageCount} onPageChange={paged.setPage} label="Recommended squads" /> : null}
        </>
      )}
    </section>
  )
}

/* ——— My availability ——— */

function daysUntil(iso: string): number | null {
  const t = new Date(iso).getTime()
  return Number.isNaN(t) ? null : Math.max(0, Math.ceil((t - Date.now()) / 86400000))
}

function MyAvailability({ loading, posts }: { loading: boolean; posts: AvailabilityPostRow[] }) {
  const post = posts[0]
  return (
    <Panel title="My availability" id="dash-availability-title">
      {loading ? (
        <Skeleton className="h-20 w-full rounded-xl" />
      ) : !post ? (
        <div className="flex flex-col items-start gap-3">
          <p className="text-base text-muted-foreground">No availability post yet. Post when you are free so squads can find you.</p>
          <Link href="/dashboard?tab=availability&new=1" className={BTN_PRIMARY}>
            Post availability
          </Link>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            {[post.role, post.engine, post.language].filter((v): v is string => !!v && !!v.trim()).map((v) => (
              <span key={v} className="inline-flex min-h-8 items-center rounded-full border border-border px-3 text-base font-bold text-foreground">
                {v}
              </span>
            ))}
          </div>
          <p className="text-base font-bold text-foreground">
            {[formatAvailabilityLabel(post.availability), post.jam?.title, daysUntil(post.expires_at) != null ? `expires in ${daysUntil(post.expires_at)} ${daysUntil(post.expires_at) === 1 ? "day" : "days"}` : null]
              .filter(Boolean)
              .join(" · ") || "Open to squads"}
          </p>
          {posts.length > 1 ? <p className="text-base text-muted-foreground">{posts.length} active posts.</p> : null}
          <div className="flex flex-wrap gap-2">
            <Link href={editAvailabilityHref(post.id)} className={BTN}>
              Edit post
            </Link>
            <Link href="/dashboard?tab=availability&new=1" className={BTN}>
              New post
            </Link>
          </div>
        </div>
      )}
    </Panel>
  )
}

/* ——— Page ——— */

export function DashboardV4({
  displayName,
  data,
  onLeaveSquad,
  recommendedTeams = [],
  recommendedReady = false,
  applications = [],
  invitations = [],
  sentApplications = [],
  availabilityPosts = [],
  onAcceptApplication,
  onDeclineApplication,
  onAcceptInvitation,
  onDeclineInvitation,
  busyRequestId,
  loadError = false,
  onRetry,
}: DashboardV4Props) {
  const loading = !data && !loadError
  const firstName = displayName.trim().split(/\s+/)[0] || "Jammer"
  const unread = useSquadUnread(data?.squads.map((s) => s.id) ?? [])
  const [tab, setTab] = useState<DashTab>("today")
  const [dateLabel, setDateLabel] = useState("")
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setDateLabel(greetingDateLabel()), [])

  const toAnswer = applications.length + invitations.length
  const show = (t: DashTab) => (tab === t ? "" : "max-[900px]:hidden")

  return (
    <div className="mx-auto min-w-0 max-w-7xl">
      <div className="mb-4 flex min-w-0 flex-wrap items-end justify-between gap-3 min-[901px]:mb-6">
        <div className="min-w-0">
          <p className="min-h-6 text-base font-bold text-muted-foreground">{dateLabel}</p>
          <h1 className="text-balance text-3xl font-extrabold tracking-tight text-foreground min-[901px]:text-4xl">Hey {firstName}, ready to jam?</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {data && data.level.streakDays > 0 ? (
            <span className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-4 text-base font-bold">
              <AppIcon icon={ICON.xp} size="sm" tone="peach" />
              {data.level.streakDays}-day streak
            </span>
          ) : null}
          <Link href="/dashboard?tab=availability&new=1" className={BTN_PRIMARY}>
            Post availability
          </Link>
        </div>
      </div>

      {loadError ? (
        <Empty role="alert" className="rounded-2xl border-border bg-card">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Inbox />
            </EmptyMedia>
            <EmptyTitle>We couldn&apos;t load your dashboard right now</EmptyTitle>
            <EmptyDescription>Check your connection and try again.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <button type="button" className={BTN_PRIMARY} onClick={onRetry}>
              Try again
            </button>
          </EmptyContent>
        </Empty>
      ) : (
        <>
          <StickyPageTabs
            tabs={DASH_TABS.map((t) => (t.id === "today" && toAnswer > 0 ? { ...t, count: toAnswer } : t))}
            value={tab}
            onChange={setTab}
            label="Dashboard sections"
            idPrefix="dash"
            className="mb-4 max-[900px]:top-[calc(7rem+env(safe-area-inset-top,0px))] min-[901px]:hidden"
          />

          <div className="grid min-w-0 gap-6 min-[901px]:grid-cols-12 min-[901px]:items-start">
            <div className="flex min-w-0 flex-col gap-6 min-[901px]:col-span-8 min-[901px]:gap-8">
              {/* Today */}
              <div
                role="tabpanel"
                id={stickyPagePanelId("dash", "today")}
                aria-labelledby={stickyPageTabId("dash", "today")}
                className={cn("flex min-w-0 flex-col gap-6 min-[901px]:gap-8", show("today"))}
              >
                {loading ? (
                  <CardSkeleton lines={4} className="min-h-[200px]" />
                ) : data?.liveJam ? (
                  <LiveJamV4 jam={data.liveJam} unread={unread} />
                ) : (
                  <LiveJamEmptyV4 />
                )}
                <NeedsYou
                  loading={loading}
                  applications={applications}
                  invitations={invitations}
                  sentApplications={sentApplications}
                  squads={data?.squads ?? []}
                  unread={unread}
                  onAcceptApplication={onAcceptApplication}
                  onDeclineApplication={onDeclineApplication}
                  onAcceptInvitation={onAcceptInvitation}
                  onDeclineInvitation={onDeclineInvitation}
                  busyRequestId={busyRequestId}
                />
              </div>

              {/* Squads */}
              <div
                role="tabpanel"
                id={stickyPagePanelId("dash", "squads")}
                aria-labelledby={stickyPageTabId("dash", "squads")}
                className={cn("flex min-w-0 flex-col gap-6 min-[901px]:gap-8", show("squads"))}
              >
                <MySquads loading={loading} squads={data?.squads ?? []} unread={unread} onLeave={onLeaveSquad} />
                <Recommended ready={recommendedReady && !loading} teams={recommendedTeams} />
              </div>
            </div>

            <aside aria-label="Progress and schedule" className="flex min-w-0 flex-col gap-4 min-[901px]:col-span-4">
              {/* Progress */}
              <div
                role="tabpanel"
                id={stickyPagePanelId("dash", "progress")}
                aria-labelledby={stickyPageTabId("dash", "progress")}
                className={cn("flex min-w-0 flex-col gap-4", show("progress"))}
              >
                {loading ? (
                  <>
                    <CardSkeleton lines={4} />
                    <CardSkeleton lines={4} />
                  </>
                ) : data ? (
                  <>
                    <ProgressStatsV4 level={data.level} kpis={data.kpis} />
                    {data.quests.length > 0 ? (
                      <QuestsCard quests={data.quests} />
                    ) : (
                      <BentoPlaceholder title="Next quests" icon={ICON.roleWanted} iconTone="peach" emptyLabel="All quests done for today" skeletonLines={0} />
                    )}
                    <BadgeShelfCard badges={data.badges} progress={data.badgeProgress} />
                  </>
                ) : null}
              </div>

              {/* Schedule */}
              <div
                role="tabpanel"
                id={stickyPagePanelId("dash", "schedule")}
                aria-labelledby={stickyPageTabId("dash", "schedule")}
                className={cn("flex min-w-0 flex-col gap-4", show("schedule"))}
              >
                {loading ? (
                  <CardSkeleton lines={3} />
                ) : data && data.upcoming.length > 0 ? (
                  <UpNextCard jams={data.upcoming} />
                ) : (
                  <BentoPlaceholder title="Up next" icon={ICON.dates} iconTone="mint" emptyLabel="No upcoming jams" skeletonLines={0} />
                )}
                <MyAvailability loading={loading} posts={availabilityPosts} />
                {loading ? null : data && data.feed.length > 0 ? (
                  <CrewFeedCard items={data.feed} />
                ) : (
                  <BentoPlaceholder title="Crew feed" icon={ICON.note} iconTone="pink" emptyLabel="Activity will show up here" skeletonLines={0} />
                )}
              </div>
            </aside>
          </div>
        </>
      )}
    </div>
  )
}
