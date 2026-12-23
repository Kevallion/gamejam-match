"use client"

import { useMemo, useState, type ReactNode } from "react"
import Link from "next/link"
import type { ApplicationData } from "@/components/dashboard-incoming-applications"
import type { InvitationData } from "@/components/dashboard-squad-invitations"
import type { SentApplicationOutboxItem, SentInvitationOutboxItem } from "@/components/dashboard-sent-outbox"
import type { NormalizedNotificationFeedItem } from "@/lib/notifications-enriched"
import { UserAvatar } from "@/components/user-avatar"
import { TagLabel } from "@/components/tag-icon"
import { StickyPageTabs, stickyPagePanelId, stickyPageTabId } from "@/components/app-shell/sticky-page-tabs"
import { PagerA } from "@/components/ui/pager-a"
import { usePaged } from "@/components/explore/use-paged"
import { PushNotificationBanner } from "@/components/push-notification-banner"
import { cn } from "@/lib/utils"
import {
  ACC_BTN,
  ACC_BTN_PRIMARY,
  ACC_LINK,
  ACC_TABS_CLASS,
  AccountPageHead,
  AccountSkeleton,
  AccountState,
  useViewParam,
} from "@/components/account/account-v4"

/** INT-5: Inbox v4 — tabs Applications / Invitations / Sent / Activity, list + detail, pager A (4 per page). */

const INBOX_TABS = ["applications", "invitations", "sent", "activity"] as const
type InboxTab = (typeof INBOX_TABS)[number]
const PREFIX = "inbox"

function shortAge(dateIso?: string | null): string {
  if (!dateIso) return ""
  const diffMs = Date.now() - new Date(dateIso).getTime()
  if (!Number.isFinite(diffMs)) return ""
  const min = Math.floor(diffMs / 60000)
  if (min < 1) return "now"
  if (min < 60) return `${min}m`
  const h = Math.floor(min / 60)
  if (h < 24) return `${h}h`
  return `${Math.floor(h / 24)}d`
}

function statusLabel(status: string): { label: string; tone: string } {
  const s = status.toLowerCase()
  if (s === "accepted") return { label: "Accepted", tone: "border-success/50 text-success" }
  if (s === "rejected" || s === "declined") return { label: "Declined", tone: "border-destructive/50 text-destructive" }
  if (s === "cancelled" || s === "canceled") return { label: "Cancelled", tone: "border-border text-muted-foreground" }
  return { label: "Pending", tone: "border-border text-muted-foreground" }
}

type SentRow =
  | { kind: "application"; id: string; item: SentApplicationOutboxItem }
  | { kind: "invitation"; id: string; item: SentInvitationOutboxItem }

export type InboxV4Props = {
  loading: boolean
  loadError: boolean
  onRetry: () => void
  applications: ApplicationData[]
  invitations: InvitationData[]
  sentApplications: SentApplicationOutboxItem[]
  sentInvitations: SentInvitationOutboxItem[]
  activity: NormalizedNotificationFeedItem[]
  busyRequestId: string | null
  cancellingSentRequestId: string | null
  highlightRequestId?: string | null
  onAcceptApplication: (id: string) => void
  onDeclineApplication: (id: string) => void
  onAcceptInvitation: (invitation: InvitationData) => void
  onDeclineInvitation: (id: string) => void
  onCancelPendingSentRequest: (id: string) => void
}

/** One list + detail pane. Below 901 px the detail replaces the list, with "Back to inbox". */
function ListDetail<T extends { id: string }>({
  tab,
  items,
  selectedId,
  onSelect,
  renderItem,
  renderDetail,
  label,
  emptyDetail,
}: {
  tab: InboxTab
  items: T[]
  selectedId: string | null
  onSelect: (id: string | null) => void
  renderItem: (item: T) => { title: ReactNode; sub: ReactNode; age?: string; avatar?: ReactNode; unread?: boolean }
  renderDetail: (item: T) => ReactNode
  label: string
  emptyDetail: string
}) {
  const paged = usePaged(items, 4, 4, tab)
  const selected = items.find((i) => i.id === selectedId) ?? null
  // Keep the selected item on the visible page (deep link to a request on page 2).
  const { setPage, size } = paged
  const [shownSelection, setShownSelection] = useState<string | null>(null)
  if (selectedId !== shownSelection) {
    setShownSelection(selectedId)
    const index = selectedId ? items.findIndex((i) => i.id === selectedId) : -1
    if (index >= 0) setPage(Math.floor(index / size) + 1)
  }

  return (
    <div className="grid min-w-0 gap-6 min-[901px]:grid-cols-12 min-[901px]:items-start min-[901px]:gap-8">
      <div className={cn("flex min-w-0 flex-col gap-4 min-[901px]:col-span-5", selected && "max-[900px]:hidden")}>
        <ul className="flex min-w-0 flex-col divide-y divide-border/60 border-y border-border/60 dark:divide-white/[0.07] dark:border-white/[0.07]" aria-label={label}>
          {paged.slice.map((item) => {
            const view = renderItem(item)
            const current = item.id === selectedId
            return (
              <li key={item.id} className="min-w-0">
                <button
                  type="button"
                  id={`inbox-request-${item.id}`}
                  aria-current={current ? "true" : undefined}
                  onClick={() => onSelect(item.id)}
                  className={cn(
                    "flex min-h-11 w-full min-w-0 items-center gap-3 border-l-2 px-3 py-4 text-left transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal",
                    current
                      ? "border-l-teal bg-muted/50"
                      : "border-l-transparent hover:bg-muted/40",
                  )}
                >
                  {view.avatar}
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="flex min-w-0 items-center gap-2 text-base font-extrabold text-foreground">
                      {view.unread ? <span aria-hidden className="size-2 shrink-0 rounded-full bg-peach" /> : null}
                      <span className="min-w-0 [overflow-wrap:anywhere]">{view.title}</span>
                    </span>
                    <span className="min-w-0 text-base text-muted-foreground [overflow-wrap:anywhere]">{view.sub}</span>
                  </span>
                  {view.age ? <span className="shrink-0 self-start text-base tabular-nums text-muted-foreground">{view.age}</span> : null}
                </button>
              </li>
            )
          })}
        </ul>
        {paged.pageCount > 1 ? <PagerA page={paged.page} pageCount={paged.pageCount} onPageChange={paged.setPage} label={label} /> : null}
      </div>
      <div className={cn("min-w-0 min-[901px]:col-span-7 min-[901px]:border-l min-[901px]:border-border/60 min-[901px]:pl-8 dark:min-[901px]:border-white/[0.07]", !selected && "max-[900px]:hidden")}>
        {selected ? (
          <div className="flex min-w-0 flex-col gap-4">
            <button type="button" className={cn(ACC_BTN, "self-start min-[901px]:hidden")} onClick={() => onSelect(null)}>
              Back to inbox
            </button>
            {renderDetail(selected)}
          </div>
        ) : (
          <p className="py-4 text-base text-muted-foreground">{emptyDetail}</p>
        )}
      </div>
    </div>
  )
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section aria-label={label} className="flex min-w-0 flex-col gap-5 py-1">
      {children}
    </section>
  )
}

function Quote({ text }: { text: string }) {
  return (
    <blockquote className="whitespace-pre-wrap border-l-2 border-teal/50 py-1 pl-4 text-base leading-relaxed text-foreground [overflow-wrap:anywhere]">
      “{text}”
    </blockquote>
  )
}

function KV({ rows }: { rows: { k: string; v: ReactNode }[] }) {
  return (
    <dl className="flex min-w-0 flex-col gap-2 text-base">
      {rows.map((r) => (
        <div key={r.k} className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <dt className="font-bold text-muted-foreground">{r.k}</dt>
          <dd className="min-w-0 text-right font-extrabold text-foreground [overflow-wrap:anywhere]">{r.v}</dd>
        </div>
      ))}
    </dl>
  )
}

export function InboxV4(props: InboxV4Props) {
  const {
    loading,
    loadError,
    onRetry,
    applications,
    invitations,
    sentApplications,
    sentInvitations,
    activity,
    busyRequestId,
    cancellingSentRequestId,
    highlightRequestId,
  } = props

  const highlightTab: InboxTab | null = highlightRequestId
    ? applications.some((a) => a.id === highlightRequestId)
      ? "applications"
      : invitations.some((i) => i.id === highlightRequestId)
        ? "invitations"
        : null
    : null
  const fallback: InboxTab = applications.length === 0 && invitations.length > 0 ? "invitations" : "applications"
  const [urlTab, setUrlTab, tabFromUrl] = useViewParam(INBOX_TABS, "applications")
  const [picked, setPicked] = useState(false)
  // Until the user picks a tab: a deep-linked request (?highlightRequest=) opens its tab, else
  // Invitations when there are no applications. A ?view= in the URL always wins.
  const tab: InboxTab = picked || tabFromUrl ? urlTab : (highlightTab ?? (loading ? urlTab : fallback))
  const setTab = (next: InboxTab) => {
    setPicked(true)
    setUrlTab(next)
  }
  const [selected, setSelected] = useState<Partial<Record<InboxTab, string | null>>>({})
  const selectedFor = (t: InboxTab): string | null =>
    t in selected ? (selected[t] ?? null) : t === highlightTab ? (highlightRequestId ?? null) : null

  const sentRows = useMemo<SentRow[]>(() => {
    const rows: (SentRow & { at: string })[] = [
      ...sentApplications.map((item) => ({ kind: "application" as const, id: item.id, item, at: item.createdAt ?? "" })),
      ...sentInvitations.map((item) => ({ kind: "invitation" as const, id: item.id, item, at: item.createdAt ?? "" })),
    ]
    return rows.sort((a, b) => b.at.localeCompare(a.at))
  }, [sentApplications, sentInvitations])
  const pendingSent = sentRows.filter((r) => r.item.status === "pending").length

  const tabs = [
    { id: "applications" as const, label: "Applications", count: applications.length },
    { id: "invitations" as const, label: "Invitations", count: invitations.length },
    { id: "sent" as const, label: "Sent", count: pendingSent },
    { id: "activity" as const, label: "Activity" },
  ]
  const total = applications.length + invitations.length + sentRows.length + activity.length
  const select = (t: InboxTab) => (id: string | null) => setSelected((s) => ({ ...s, [t]: id }))
  const panel = (t: InboxTab) => ({
    role: "tabpanel" as const,
    id: stickyPagePanelId(PREFIX, t),
    "aria-labelledby": stickyPageTabId(PREFIX, t),
    hidden: tab !== t,
  })

  return (
    <div className="mx-auto min-w-0 max-w-7xl">
      <AccountPageHead title="Inbox" sub="Applications, invitations and activity in one place." />
      <PushNotificationBanner />
      {loadError ? (
        <AccountState
          kind="error"
          title="Inbox unavailable"
          actions={
            <>
              <button type="button" className={ACC_BTN_PRIMARY} onClick={onRetry}>
                Try again
              </button>
              <Link href="/dashboard" className={ACC_BTN}>
                Back to dashboard
              </Link>
            </>
          }
        >
          We could not load your inbox. Check your connection and try again.
        </AccountState>
      ) : loading ? (
        <AccountSkeleton rows={4} label="Loading inbox" />
      ) : total === 0 ? (
        <AccountState
          kind="empty"
          title="Your inbox is clear"
          actions={
            <>
              <Link href="/teams" className={ACC_BTN_PRIMARY}>
                Explore squads
              </Link>
              <Link href="/dashboard?tab=availability&new=1" className={ACC_BTN}>
                Post availability
              </Link>
            </>
          }
        >
          Applications, invitations and squad updates show up here. Meanwhile, find a squad or post your availability.
        </AccountState>
      ) : (
        <>
          <StickyPageTabs tabs={tabs} value={tab} onChange={setTab} label="Inbox sections" idPrefix={PREFIX} className={ACC_TABS_CLASS} />

          <div {...panel("applications")}>
            {applications.length === 0 ? (
              <AccountState
                kind="empty"
                title="No applications to review"
                actions={<Link href="/create-team" className={ACC_BTN}>Form a squad</Link>}
              >
                When someone applies to a squad you captain, it shows up here.
              </AccountState>
            ) : (
              <ListDetail
                tab="applications"
                items={applications}
                selectedId={selectedFor("applications")}
                onSelect={select("applications")}
                label="Applications"
                emptyDetail="Select an application to review it."
                renderItem={(a) => ({
                  title: `${a.username} wants to join`,
                  sub: `${a.role.label} · ${a.teamName}`,
                  age: shortAge(a.createdAt),
                  unread: true,
                  avatar: <UserAvatar src={a.avatar_url} fallbackName={a.username} size="md" decorative className="size-11 shrink-0" />,
                })}
                renderDetail={(a) => (
                  <Detail label={`Application from ${a.username}`}>
                    <div className="flex min-w-0 items-center gap-3">
                      <UserAvatar src={a.avatar_url} fallbackName={a.username} size="lg" decorative className="size-14 shrink-0" />
                      <div className="min-w-0">
                        <h2 className="text-xl font-extrabold text-foreground [overflow-wrap:anywhere]">{a.username}</h2>
                        <p className="text-base text-muted-foreground [overflow-wrap:anywhere]">
                          Applied to {a.teamName}
                          {a.createdAt ? ` · ${shortAge(a.createdAt)} ago` : ""}
                        </p>
                      </div>
                    </div>
                    {a.role.key ? <TagLabel kind="role" value={a.role.key} size="sm" wrap /> : null}
                    {a.motivation?.trim() ? <Quote text={a.motivation.trim()} /> : null}
                    <KV rows={[{ k: "Squad", v: a.teamName }, { k: "Seat", v: a.role.label }]} />
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className={ACC_BTN_PRIMARY} disabled={busyRequestId === a.id} onClick={() => props.onAcceptApplication(a.id)}>
                        Accept
                      </button>
                      <button type="button" className={ACC_BTN} disabled={busyRequestId === a.id} onClick={() => props.onDeclineApplication(a.id)}>
                        Decline
                      </button>
                    </div>
                    <p className="text-base text-muted-foreground">Accepting adds {a.username} to the squad and opens the squad chat for them.</p>
                  </Detail>
                )}
              />
            )}
          </div>

          <div {...panel("invitations")}>
            {invitations.length === 0 ? (
              <AccountState
                kind="empty"
                title="No invitations"
                actions={<Link href="/dashboard?tab=availability&new=1" className={ACC_BTN}>Post availability</Link>}
              >
                When a captain invites you to a squad, it shows up here.
              </AccountState>
            ) : (
              <ListDetail
                tab="invitations"
                items={invitations}
                selectedId={selectedFor("invitations")}
                onSelect={select("invitations")}
                label="Invitations"
                emptyDetail="Select an invitation to see the squad."
                renderItem={(inv) => ({
                  title: `Invite to ${inv.squadName}`,
                  sub: [inv.targetRole ? `${inv.targetRole} seat` : null, inv.jamTitle || inv.gameName].filter(Boolean).join(" · ") || "Squad invitation",
                  unread: true,
                })}
                renderDetail={(inv) => (
                  <Detail label={`Invitation to ${inv.squadName}`}>
                    <div className="min-w-0">
                      <h2 className="text-xl font-extrabold text-foreground [overflow-wrap:anywhere]">{inv.squadName}</h2>
                      <p className="text-base text-muted-foreground">Squad invitation</p>
                    </div>
                    {inv.targetRole ? <TagLabel kind="role" value={inv.targetRole} size="sm" wrap /> : null}
                    {inv.captainMessage?.trim() ? <Quote text={inv.captainMessage.trim()} /> : null}
                    <KV
                      rows={[
                        ...(inv.jamTitle || inv.gameName ? [{ k: "Jam", v: inv.jamTitle || inv.gameName }] : []),
                        ...(inv.engineLabel ? [{ k: "Engine", v: inv.engineLabel }] : []),
                        ...(inv.teamVibe ? [{ k: "Style", v: inv.teamVibe }] : []),
                      ]}
                    />
                    {inv.description?.trim() ? (
                      <p className="line-clamp-4 whitespace-pre-wrap text-base text-foreground/90 [overflow-wrap:anywhere]">{inv.description.trim()}</p>
                    ) : null}
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className={ACC_BTN_PRIMARY} disabled={busyRequestId === inv.id} onClick={() => props.onAcceptInvitation(inv)}>
                        Accept invitation
                      </button>
                      <button type="button" className={ACC_BTN} disabled={busyRequestId === inv.id} onClick={() => props.onDeclineInvitation(inv.id)}>
                        Decline
                      </button>
                      <Link prefetch={false} href={`/teams/${inv.team_id}`} className={ACC_BTN}>
                        View squad
                      </Link>
                    </div>
                    <Link prefetch={false} href={`/invitation/${inv.id}`} className={ACC_LINK}>
                      Open the invitation page
                    </Link>
                  </Detail>
                )}
              />
            )}
          </div>

          <div {...panel("sent")}>
            {sentRows.length === 0 ? (
              <AccountState kind="empty" title="No sent requests yet" actions={<Link href="/teams" className={ACC_BTN_PRIMARY}>Explore squads</Link>}>
                Applications you send and invitations you make show up here with their status.
              </AccountState>
            ) : (
              <ListDetail
                tab="sent"
                items={sentRows}
                selectedId={selectedFor("sent")}
                onSelect={select("sent")}
                label="Sent"
                emptyDetail="Select a request to see its status."
                renderItem={(r) => {
                  const st = statusLabel(r.item.status)
                  return r.kind === "application"
                    ? { title: `Application to ${r.item.teamName}`, sub: [r.item.target_role, st.label].filter(Boolean).join(" · "), age: shortAge(r.item.createdAt) }
                    : {
                        title: `Invite to ${r.item.inviteeUsername}`,
                        sub: [r.item.teamName, st.label].join(" · "),
                        age: shortAge(r.item.createdAt),
                        avatar: <UserAvatar src={r.item.inviteeAvatarUrl} fallbackName={r.item.inviteeUsername} size="md" decorative className="size-11 shrink-0" />,
                      }
                }}
                renderDetail={(r) => {
                  const st = statusLabel(r.item.status)
                  return (
                    <Detail label={r.kind === "application" ? `Application to ${r.item.teamName}` : `Invitation to ${r.item.inviteeUsername}`}>
                      <div className="flex min-w-0 flex-wrap items-center gap-3">
                        <h2 className="min-w-0 text-xl font-extrabold text-foreground [overflow-wrap:anywhere]">
                          {r.kind === "application" ? `Application to ${r.item.teamName}` : `Invitation to ${r.item.inviteeUsername}`}
                        </h2>
                        <span className={cn("inline-flex min-h-8 items-center rounded-full border px-3 text-base font-bold", st.tone)}>{st.label}</span>
                      </div>
                      <KV
                        rows={[
                          { k: "Squad", v: r.item.teamName },
                          ...(r.item.target_role ? [{ k: "Seat", v: <TagLabel kind="role" value={r.item.target_role} size="sm" wrap /> }] : []),
                          ...(r.item.createdAt ? [{ k: "Sent", v: `${shortAge(r.item.createdAt)} ago` }] : []),
                        ]}
                      />
                      {r.kind === "invitation" ? (
                        <Link prefetch={false} href={`/jammer/${r.item.inviteeUserId}`} className={ACC_LINK}>
                          View {r.item.inviteeUsername}&apos;s profile
                        </Link>
                      ) : null}
                      {r.item.status === "pending" ? (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            className={ACC_BTN}
                            disabled={cancellingSentRequestId === r.id}
                            onClick={() => props.onCancelPendingSentRequest(r.id)}
                          >
                            {cancellingSentRequestId === r.id ? "Cancelling…" : r.kind === "application" ? "Withdraw application" : "Cancel invitation"}
                          </button>
                        </div>
                      ) : null}
                    </Detail>
                  )
                }}
              />
            )}
          </div>

          <div {...panel("activity")}>
            <ActivityList items={activity} />
          </div>
        </>
      )}
    </div>
  )
}

function ActivityList({ items }: { items: NormalizedNotificationFeedItem[] }) {
  const paged = usePaged(items, 6, 4)
  if (items.length === 0) {
    return (
      <AccountState
        kind="empty"
        title="No recent activity"
        actions={<Link href="/teams" className={ACC_BTN}>Explore squads</Link>}
      >
        Squad updates and replies to your requests show up here.
      </AccountState>
    )
  }
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ul className="flex min-w-0 flex-col divide-y divide-border/60 border-y border-border/60 dark:divide-white/[0.07] dark:border-white/[0.07]" aria-label="Recent activity">
        {paged.slice.map((item) => (
          <li key={item.id} className="flex min-w-0 items-start justify-between gap-4 px-2 py-4 transition-colors hover:bg-muted/40 motion-reduce:transition-none">
            <p className="min-w-0 text-base text-foreground [overflow-wrap:anywhere]">{item.message}</p>
            <span className="shrink-0 text-base tabular-nums text-muted-foreground">{shortAge(item.created_at)}</span>
          </li>
        ))}
      </ul>
      {paged.pageCount > 1 ? <PagerA page={paged.page} pageCount={paged.pageCount} onPageChange={paged.setPage} label="Recent activity" /> : null}
    </div>
  )
}
