"use client"

/* eslint-disable @next/next/no-img-element */

import Link from "next/link"
import { useEffect, useState, type ReactNode } from "react"
import { Check, UsersRound, X } from "lucide-react"
import { StickyPageTabs, stickyPagePanelId, stickyPageTabId } from "@/components/app-shell/sticky-page-tabs"
import { BadgeMedallion } from "@/components/badge-medallion"
import type {
  BentoBadge,
  BentoDashboardData,
  BentoFeedItem,
  BentoKpis,
  BentoLevel,
  BentoLiveJam,
  BentoQuest,
  BentoSquad,
  BentoTone,
  BentoUpcomingJam,
} from "@/components/dashboard/bento-data"
import { badgeShelf, questXpLeft } from "@/components/dashboard/bento-filled"
import { formatNumber } from "@/lib/format-number"
import { jamCoverSrc, squadCoverSrc, squadTileSrc } from "@/lib/v4-art"
import type { BadgeProgressSnapshot } from "@/lib/gamification-badge-progress"
import type { ApplicationData } from "@/components/dashboard-incoming-applications"
import type { InvitationData } from "@/components/dashboard-squad-invitations"
import type { SentApplicationOutboxItem } from "@/components/dashboard-sent-outbox"
import type { AvailabilityPostRow } from "@/components/dashboard-client"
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

const HAIRLINE = "border-border/60 dark:border-white/[0.07]"
const DIVIDE_HAIRLINE = "divide-y divide-border/60 dark:divide-white/[0.07]"
const TINT_SURFACE = "bg-muted/40 dark:bg-white/[0.03]"

const SOLID_TONE: Record<BentoTone, string> = {
  teal: "bg-teal text-teal-foreground",
  pink: "bg-pink text-pink-foreground",
  lavender: "bg-lavender text-lavender-foreground",
  peach: "bg-peach text-peach-foreground",
  mint: "bg-mint text-mint-foreground",
}

const BTN =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-background px-4 text-base font-bold text-foreground transition-[color,background-color,border-color,transform] duration-150 hover:bg-muted/60 active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal disabled:cursor-not-allowed disabled:opacity-60"
const BTN_PRIMARY =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-teal bg-teal px-4 text-base font-extrabold text-teal-foreground transition-[opacity,transform] duration-150 hover:opacity-90 active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal disabled:cursor-not-allowed disabled:opacity-60"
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

function percent(value: number, total: number): number {
  if (total <= 0) return 0
  return Math.max(0, Math.min(100, Math.round((value / total) * 100)))
}

function SectionHead({
  id,
  title,
  meta,
  action,
  compact = false,
}: {
  id: string
  title: string
  meta?: ReactNode
  action?: ReactNode
  compact?: boolean
}) {
  return (
    <div className={cn("flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1", compact ? "mb-3" : "mb-4")}>
      <h2
        id={id}
        className={cn(
          "font-extrabold tracking-tight text-foreground",
          compact ? "text-xl" : "text-2xl",
        )}
      >
        {title}
      </h2>
      {meta ? <span className="text-base font-bold tabular-nums text-muted-foreground">{meta}</span> : null}
      {action ? <div className="ml-auto">{action}</div> : null}
    </div>
  )
}

function CanvasSkeleton({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div aria-hidden className={cn("flex flex-col gap-3 py-1", className)}>
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} className={cn("h-5 rounded", i === 0 ? "w-1/3" : "w-full")} />
      ))}
    </div>
  )
}

/* ——— Live jam spotlight (dominant focal point, subtle tinted surface, no heavy border) ——— */

function LiveJamV4({ jam, unread }: { jam: BentoLiveJam; unread?: SquadUnreadMap | null }) {
  const pct = Math.max(0, Math.min(100, Math.round(jam.elapsedPercent)))
  const entry = jam.squadId ? unread?.get(jam.squadId.toLowerCase()) : undefined
  const unreadCount = entry?.unread ?? 0

  return (
    <section
      aria-label="Live jam"
      className={cn("grid min-w-0 overflow-hidden rounded-2xl md:grid-cols-[minmax(0,1fr)_220px]", TINT_SURFACE)}
    >
      <div className="flex min-w-0 flex-col gap-3.5 p-5 min-[901px]:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-2 text-base font-extrabold text-foreground">
            <span aria-hidden className="size-2 shrink-0 rounded-full bg-destructive" />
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
            className="h-2 w-full overflow-hidden rounded-full bg-background/80 dark:bg-white/[0.08]"
          >
            <div className="h-full rounded-full bg-teal" style={{ width: `${pct}%` }} />
          </div>
          <p className="text-base font-bold tabular-nums text-muted-foreground">
            {jam.endsIn} · {pct}% elapsed
          </p>
        </div>
        <div className="flex min-w-0 items-center gap-3 pt-1">
          <img
            src={squadTileSrc(jam.squadId ?? jam.squadName, jam.engine)}
            alt=""
            aria-hidden="true"
            className="size-11 shrink-0 rounded-xl object-cover"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-extrabold text-foreground">{jam.squadName}</p>
            <p className="truncate text-base tabular-nums text-muted-foreground">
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
                <span className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-full bg-pink px-1.5 text-base font-bold leading-none tabular-nums text-pink-foreground" aria-hidden>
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
      <div aria-hidden="true" className="relative hidden overflow-hidden bg-muted/30 md:block">
        <img src={jamCoverSrc(jam.name)} alt="" className="size-full object-cover" />
      </div>
    </section>
  )
}

function LiveJamEmptyV4() {
  return (
    <section
      aria-label="Live jam"
      className={cn("flex min-w-0 flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-2xl px-5 py-4", TINT_SURFACE)}
    >
      <div className="min-w-0">
        <h2 className="text-lg font-extrabold text-foreground">No live jam right now</h2>
        <p className="text-base text-muted-foreground">Join a squad to jump into the next one on the calendar.</p>
      </div>
      <Link href="/teams" className={LINK_MORE}>
        Browse squads
      </Link>
    </section>
  )
}

/* ——— Needs you (flat hairline list on canvas) ——— */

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
        <CanvasSkeleton lines={3} />
      ) : items.length === 0 ? (
        <p className="text-base text-muted-foreground">
          Nothing needs your attention right now. Applications, invitations, and unread squad messages will show up here.
        </p>
      ) : (
        <div className="flex flex-col gap-6">
          {groups.map((g) => {
            const groupItems = shown.filter((it) => it.kind === g.key)
            if (groupItems.length === 0) return null
            return (
              <div key={g.key} className="flex flex-col">
                <p className="mb-1 flex items-center gap-2 text-base font-extrabold text-muted-foreground">
                  {g.label}
                  <span className="font-bold tabular-nums text-foreground">
                    {g.key === "message" && messages.some((m) => m.entry?.capped) ? "99+" : g.count}
                  </span>
                </p>
                <ul className={cn("flex flex-col", DIVIDE_HAIRLINE)}>
                  {groupItems.map((it) => (
                    <li
                      key={it.id}
                      className="-mx-2 flex min-w-0 flex-col gap-3 rounded-xl px-2 py-3.5 transition-colors hover:bg-muted/35 motion-reduce:transition-none min-[901px]:flex-row min-[901px]:items-center"
                    >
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
          {items.length > NEEDS_YOU_CAP ? (
            <div>
              <Link href="/dashboard?tab=inbox" className={LINK_MORE}>
                See all {items.length} in inbox
              </Link>
            </div>
          ) : null}
        </div>
      )}
    </section>
  )
}

/* ——— My squads (flat hairline rows on canvas) ——— */

function SquadRowDash({ squad, unread, onLeave }: { squad: BentoSquad; unread: SquadUnreadMap | null; onLeave?: (id: string) => void }) {
  const entry = unread?.get(squad.id.toLowerCase())
  const n = entry?.unread ?? 0
  const totalSeats = Math.max(squad.maxMembers, squad.members, 1)
  const tileSrc = squadTileSrc(squad.id, squad.engine)

  return (
    <li className="-mx-2 flex min-w-0 flex-col gap-3 rounded-xl px-2 py-4 transition-colors hover:bg-muted/35 motion-reduce:transition-none sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-1 items-center gap-3.5">
        <img
          src={tileSrc}
          alt=""
          aria-hidden="true"
          className="size-12 shrink-0 rounded-xl object-cover"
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
              <>
                <span aria-hidden className="text-muted-foreground">·</span>
                <span className="text-base font-bold text-muted-foreground">{squad.status}</span>
              </>
            ) : null}
            {squad.isOwner ? (
              <>
                <span aria-hidden className="text-muted-foreground">·</span>
                <span className="text-base font-extrabold text-teal">Captain</span>
              </>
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
            <span className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-full bg-pink px-1.5 text-base font-bold leading-none tabular-nums text-pink-foreground" aria-hidden>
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

function SquadsEmptyConsolidated() {
  return (
    <section aria-labelledby="dash-squads-title" className={cn("min-w-0 border-t pt-8", HAIRLINE)}>
      <SectionHead id="dash-squads-title" title="Squads" />
      <p className="max-w-xl text-base text-muted-foreground">
        You aren&apos;t in a squad yet, and there are no tailored recommendations right now. Browse open squads for your next jam or start one of your own.
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <Link href="/teams" className={BTN_PRIMARY}>
          Browse squads
        </Link>
        <Link href="/create-team" className={BTN}>
          Create a squad
        </Link>
      </div>
    </section>
  )
}

function MySquads({ loading, squads, unread, onLeave }: { loading: boolean; squads: BentoSquad[]; unread: SquadUnreadMap | null; onLeave?: (id: string) => void }) {
  const paged = usePaged(squads, 5, 4)
  return (
    <section aria-labelledby="dash-squads-title" aria-busy={loading || undefined} className={cn("min-w-0 border-t pt-8", HAIRLINE)}>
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
        <CanvasSkeleton lines={3} />
      ) : squads.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="text-base text-muted-foreground">No active squads yet. Join a squad below or start one of your own.</p>
          <Link href="/create-team" className={BTN}>
            Create a squad
          </Link>
        </div>
      ) : (
        <>
          <ul className={cn("flex flex-col", DIVIDE_HAIRLINE)}>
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

/* ——— Recommended squads (earned clickable cards when data exists; light canvas line when empty) ——— */

function Recommended({ ready, teams }: { ready: boolean; teams: SmartRecommendedTeam[] }) {
  const paged = usePaged(teams, 3, 4)
  return (
    <section aria-labelledby="dash-recommended-title" aria-busy={!ready || undefined} className={cn("min-w-0 border-t pt-8", HAIRLINE)}>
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
          <CanvasSkeleton lines={3} />
          <CanvasSkeleton lines={3} className="hidden sm:flex" />
          <CanvasSkeleton lines={3} className="hidden min-[901px]:flex" />
        </div>
      ) : teams.length === 0 ? (
        <p className="text-base text-muted-foreground">No tailored squad recommendations right now.</p>
      ) : (
        <>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {paged.slice.map((team) => (
              <li key={team.id} className="min-w-0">
                <Link
                  prefetch={false}
                  href={`/teams/${team.id}`}
                  className={cn(
                    "flex h-full min-h-11 min-w-0 flex-row overflow-hidden rounded-2xl border bg-card transition-colors hover:border-teal motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal sm:flex-col",
                    HAIRLINE,
                  )}
                >
                  <div className={cn("relative w-24 shrink-0 overflow-hidden border-r bg-muted/30 min-[380px]:w-28 sm:aspect-[16/9] sm:w-full sm:border-b sm:border-r-0", HAIRLINE)}>
                    <img src={squadCoverSrc(team.id, team.engine)} alt="" aria-hidden="true" className="size-full object-cover" />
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

/* ——— Right rail sections (canvas-first with internal hairlines, zero stacked cards) ——— */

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
    <section aria-label="Progress and stats" className="flex min-w-0 flex-col gap-4">
      <div className="flex min-w-0 items-center gap-4">
        <div className="flex size-16 shrink-0 flex-col items-center justify-center rounded-full border-2 border-teal/50 bg-background">
          <span className="text-base font-bold leading-none text-muted-foreground">Lvl</span>
          <span className="text-2xl font-black leading-tight tabular-nums text-foreground">{level.level}</span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xl font-extrabold text-foreground">{level.title}</p>
          <p className="text-base font-bold tabular-nums text-muted-foreground">{formatNumber(toNext)} XP to Level {level.level + 1}</p>
          <p className="text-base tabular-nums text-muted-foreground">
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
        className="h-2 w-full overflow-hidden rounded-full bg-muted"
      >
        <div className="h-full rounded-full bg-teal" style={{ width: `${pct}%` }} />
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-base font-bold text-foreground">
        <span className="inline-flex items-center gap-1.5 tabular-nums">
          <AppIcon icon={ICON.dates} size="sm" tone="peach" />
          <span>{level.streakDays}-day streak</span>
        </span>
        {level.xpThisWeek != null ? (
          <span className="inline-flex items-center gap-1.5 tabular-nums text-teal">
            <AppIcon icon={ICON.xp} size="sm" tone="teal" />
            <span>+{formatNumber(level.xpThisWeek)} XP this week</span>
          </span>
        ) : null}
        <span className="inline-flex items-center gap-1.5 tabular-nums">
          <AppIcon icon={ICON.kudos} size="sm" tone="pink" />
          <span>{level.kudos} kudos</span>
        </span>
      </div>

      <dl className={cn("grid grid-cols-2 gap-x-4 gap-y-3 border-t pt-4", HAIRLINE)}>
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

function QuestsSection({ quests }: { quests: BentoQuest[] }) {
  return (
    <section aria-labelledby="dash-quests-title" className={cn("min-w-0 border-t pt-7", HAIRLINE)}>
      <SectionHead
        id="dash-quests-title"
        title="Next quests"
        compact
        action={
          quests.length > 0 ? (
            <span className="text-base font-extrabold tabular-nums text-peach">+{questXpLeft(quests)} XP left</span>
          ) : null
        }
      />
      {quests.length === 0 ? (
        <p className="text-base text-muted-foreground">All quests done for today.</p>
      ) : (
        <ul className={cn("flex flex-col", DIVIDE_HAIRLINE)}>
          {quests.map((quest) => {
            const pct = percent(quest.progress, quest.total)
            return (
              <li key={quest.id} className="flex min-w-0 items-start gap-3 py-3 first:pt-0 last:pb-0">
                <span className="mt-1 size-4 shrink-0 rounded-[4px] border-2 border-warning" aria-hidden />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="min-w-0 flex-1 break-normal text-base font-extrabold text-foreground">{quest.title}</p>
                    <span className="shrink-0 text-base font-extrabold tabular-nums text-peach">+{quest.xp} XP</span>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-peach" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="shrink-0 text-base font-bold tabular-nums text-muted-foreground">
                      {quest.progress}/{quest.total}
                    </span>
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function BadgeShelfSection({ badges, progress }: { badges: BentoBadge[]; progress: BadgeProgressSnapshot }) {
  const shelf = badgeShelf(badges, progress)
  return (
    <section aria-labelledby="dash-badges-title" className={cn("min-w-0 border-t pt-7", HAIRLINE)}>
      <SectionHead
        id="dash-badges-title"
        title="Badge shelf"
        compact
        action={
          <span className="text-base font-extrabold tabular-nums text-muted-foreground">
            {shelf.earned} / {shelf.total}
          </span>
        }
      />
      <ul className="grid grid-cols-4 gap-x-2 gap-y-3 sm:grid-cols-5">
        {shelf.items.map((item) => (
          <li
            key={item.id}
            className="flex min-w-0 flex-col items-center gap-1 text-center"
            title={item.earned ? item.meta.label : `${item.meta.label} (locked)`}
          >
            <BadgeMedallion badgeId={item.id} rarity={item.meta.rarity} size="md" locked={!item.earned} />
            <span
              className={cn(
                "w-full text-balance break-normal text-base font-extrabold leading-tight",
                !item.earned && "text-muted-foreground",
              )}
            >
              {item.meta.label}
              {item.earned ? null : <span className="sr-only"> (locked)</span>}
            </span>
          </li>
        ))}
      </ul>
      {shelf.next ? (
        <div className={cn("mt-5 flex min-w-0 items-center gap-3 border-t pt-4", HAIRLINE)}>
          <BadgeMedallion badgeId={shelf.next.badgeId} rarity={shelf.next.meta.rarity} size="sm" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="min-w-0 flex-1 break-normal text-base font-extrabold text-foreground">
                Almost there: {shelf.next.meta.label}
              </p>
              <span className="shrink-0 text-base font-extrabold tabular-nums text-peach">
                {shelf.next.progress.current}/{shelf.next.progress.target}
              </span>
            </div>
            <p className="break-normal text-base font-semibold text-muted-foreground">{shelf.next.meta.blurb}</p>
            <div
              className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-label={`${shelf.next.meta.label}: ${shelf.next.progress.label}`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={shelf.next.percent}
            >
              <div className="h-full rounded-full bg-peach" style={{ width: `${shelf.next.percent}%` }} />
            </div>
          </div>
        </div>
      ) : null}
    </section>
  )
}

function UpNextSection({ jams }: { jams: BentoUpcomingJam[] }) {
  return (
    <section aria-labelledby="dash-upnext-title" className="min-w-0">
      <SectionHead id="dash-upnext-title" title="Up next" compact />
      {jams.length === 0 ? (
        <p className="text-base text-muted-foreground">No upcoming jams.</p>
      ) : (
        <ul className={cn("flex flex-col", DIVIDE_HAIRLINE)}>
          {jams.map((jam) => (
            <li key={jam.id} className="flex min-w-0 items-center gap-3 py-3 first:pt-0 last:pb-0">
              <div className={cn("flex w-12 shrink-0 flex-col items-center justify-center rounded-xl py-1.5 text-center tabular-nums", TINT_SURFACE)}>
                <span className="text-base font-bold uppercase leading-none text-muted-foreground">{jam.month}</span>
                <span className="mt-0.5 text-lg font-black leading-none text-foreground">{jam.day}</span>
              </div>
              <div className="min-w-0">
                <p className="break-normal text-base font-extrabold text-foreground">{jam.name}</p>
                <p className="break-normal text-base font-semibold text-muted-foreground">
                  {jam.startsIn} · {jam.duration}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/* ——— My availability (canvas-first, no card wrapper) ——— */

function daysUntil(iso: string): number | null {
  const t = new Date(iso).getTime()
  return Number.isNaN(t) ? null : Math.max(0, Math.ceil((t - Date.now()) / 86400000))
}

function MyAvailability({ loading, posts }: { loading: boolean; posts: AvailabilityPostRow[] }) {
  const post = posts[0]
  return (
    <section aria-labelledby="dash-availability-title" className={cn("min-w-0 border-t pt-7", HAIRLINE)}>
      <SectionHead id="dash-availability-title" title="My availability" compact />
      {loading ? (
        <CanvasSkeleton lines={2} />
      ) : !post ? (
        <div className="flex flex-col items-start gap-2">
          <p className="text-base text-muted-foreground">No availability post yet. Post when you are free so squads can find you.</p>
          <Link href="/dashboard?tab=availability&new=1" className={LINK_MORE}>
            Post availability
          </Link>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {[post.role, post.engine, post.language].some((v) => !!v && !!v.trim()) ? (
            <p className="text-base font-bold text-foreground">
              {[post.role, post.engine, post.language].filter((v): v is string => !!v && !!v.trim()).join(" · ")}
            </p>
          ) : null}
          <p className="text-base text-muted-foreground">
            {[formatAvailabilityLabel(post.availability), post.jam?.title, daysUntil(post.expires_at) != null ? `expires in ${daysUntil(post.expires_at)} ${daysUntil(post.expires_at) === 1 ? "day" : "days"}` : null]
              .filter(Boolean)
              .join(" · ") || "Open to squads"}
          </p>
          {posts.length > 1 ? <p className="text-base tabular-nums text-muted-foreground">{posts.length} active posts.</p> : null}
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
    </section>
  )
}

function CrewFeedSection({ items }: { items: BentoFeedItem[] }) {
  return (
    <section aria-labelledby="dash-feed-title" className={cn("min-w-0 border-t pt-7", HAIRLINE)}>
      <SectionHead id="dash-feed-title" title="Crew feed" compact />
      {items.length === 0 ? (
        <p className="text-base text-muted-foreground">Activity will show up here.</p>
      ) : (
        <ul className={cn("flex flex-col", DIVIDE_HAIRLINE)}>
          {items.map((item) => (
            <li key={item.id} className="flex min-w-0 items-center gap-3 py-3 first:pt-0 last:pb-0">
              <span
                className={cn(
                  "grid size-8 shrink-0 place-items-center rounded-full text-base font-extrabold",
                  SOLID_TONE[item.tone],
                )}
                aria-hidden
              >
                {item.initials}
              </span>
              <p className="min-w-0 flex-1 break-normal text-base font-semibold text-foreground">
                <span className="font-extrabold">{item.actor}</span>{" "}
                <span className="text-muted-foreground">{item.text}</span>
              </p>
              <span className="shrink-0 text-base font-semibold tabular-nums text-muted-foreground">{item.time}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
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
  const squads = data?.squads ?? []
  const consolidateEmptySquads = !loading && recommendedReady && squads.length === 0 && recommendedTeams.length === 0

  return (
    <div className="mx-auto min-w-0 max-w-7xl">
      <header className={cn("mb-6 flex min-w-0 flex-wrap items-end justify-between gap-4 border-b pb-6 min-[901px]:mb-8", HAIRLINE)}>
        <div className="min-w-0">
          <p className="min-h-6 text-base font-bold text-muted-foreground">{dateLabel}</p>
          <h1 className="text-balance text-3xl font-extrabold tracking-tight text-foreground min-[901px]:text-4xl">
            Hey {firstName}, ready to jam?
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {data && data.level.streakDays > 0 ? (
            <span className="inline-flex items-center gap-1.5 px-1 text-base font-bold tabular-nums text-foreground">
              <AppIcon icon={ICON.xp} size="sm" tone="peach" />
              <span>{data.level.streakDays}-day streak</span>
            </span>
          ) : null}
          <Link href="/dashboard?tab=availability&new=1" className={BTN_PRIMARY}>
            Post availability
          </Link>
        </div>
      </header>

      {loadError ? (
        <section role="alert" className="flex flex-col items-start gap-3 py-4">
          <h2 className="text-xl font-extrabold text-foreground">We couldn&apos;t load your dashboard right now</h2>
          <p className="text-base text-muted-foreground">Check your connection and try again.</p>
          <button type="button" className={BTN_PRIMARY} onClick={onRetry}>
            Try again
          </button>
        </section>
      ) : (
        <>
          <StickyPageTabs
            tabs={DASH_TABS.map((t) => (t.id === "today" && toAnswer > 0 ? { ...t, count: toAnswer } : t))}
            value={tab}
            onChange={setTab}
            label="Dashboard sections"
            idPrefix="dash"
            className="mb-6 max-[900px]:top-[calc(7rem+env(safe-area-inset-top,0px))] min-[901px]:hidden"
          />

          <div className="grid min-w-0 gap-10 min-[901px]:grid-cols-12 min-[901px]:items-start">
            <div className="flex min-w-0 flex-col gap-10 min-[901px]:col-span-8">
              {/* Today */}
              <div
                role="tabpanel"
                id={stickyPagePanelId("dash", "today")}
                aria-labelledby={stickyPageTabId("dash", "today")}
                className={cn("flex min-w-0 flex-col gap-10", show("today"))}
              >
                {loading ? (
                  <CanvasSkeleton lines={4} className="min-h-[140px]" />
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
                  squads={squads}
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
                className={cn("flex min-w-0 flex-col gap-10", show("squads"))}
              >
                {consolidateEmptySquads ? (
                  <SquadsEmptyConsolidated />
                ) : (
                  <>
                    <MySquads loading={loading} squads={squads} unread={unread} onLeave={onLeaveSquad} />
                    <Recommended ready={recommendedReady && !loading} teams={recommendedTeams} />
                  </>
                )}
              </div>
            </div>

            <aside
              aria-label="Progress and schedule"
              className={cn(
                "flex min-w-0 flex-col gap-8 min-[901px]:col-span-4 min-[901px]:border-l min-[901px]:pl-8",
                HAIRLINE,
              )}
            >
              {/* Progress */}
              <div
                role="tabpanel"
                id={stickyPagePanelId("dash", "progress")}
                aria-labelledby={stickyPageTabId("dash", "progress")}
                className={cn("flex min-w-0 flex-col gap-7", show("progress"))}
              >
                {loading ? (
                  <>
                    <CanvasSkeleton lines={4} />
                    <CanvasSkeleton lines={3} />
                  </>
                ) : data ? (
                  <>
                    <ProgressStatsV4 level={data.level} kpis={data.kpis} />
                    <QuestsSection quests={data.quests} />
                    <BadgeShelfSection badges={data.badges} progress={data.badgeProgress} />
                  </>
                ) : null}
              </div>

              {/* Schedule */}
              <div
                role="tabpanel"
                id={stickyPagePanelId("dash", "schedule")}
                aria-labelledby={stickyPageTabId("dash", "schedule")}
                className={cn("flex min-w-0 flex-col gap-7 min-[901px]:border-t min-[901px]:pt-7", HAIRLINE, show("schedule"))}
              >
                {loading ? (
                  <CanvasSkeleton lines={3} />
                ) : data ? (
                  <UpNextSection jams={data.upcoming} />
                ) : null}
                <MyAvailability loading={loading} posts={availabilityPosts} />
                {loading ? null : data ? <CrewFeedSection items={data.feed} /> : null}
              </div>
            </aside>
          </div>
        </>
      )}
    </div>
  )
}
