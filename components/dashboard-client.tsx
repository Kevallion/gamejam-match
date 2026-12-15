"use client"

import { useCallback, useEffect, useMemo, useRef, useState, ViewTransition, type ReactNode } from "react"
import dynamic from "next/dynamic"
import { usePathname, useSearchParams } from "next/navigation"
import { DashboardV4 } from "@/components/dashboard/dashboard-v4"
import { AccountSubnav, type AccountTab } from "@/components/dashboard/account-subnav"
// DS-3a: Bento home cards are built from real data only (bento-real.ts).
import { buildBentoDashboardData } from "@/components/dashboard/bento-real"
import type { GamificationSnapshot } from "@/lib/gamification-snapshot"
import { shouldShowDashboardSkeleton } from "@/lib/dashboard-tab-ready"
import type { TeamData } from "@/components/dashboard-my-teams"
import { DashboardRecommendedTeams } from "@/components/dashboard-recommended-teams"
import { DashboardAvailabilityCompact } from "@/components/dashboard-availability-compact"
import { DashboardInboxCompact } from "@/components/dashboard-inbox-compact"
import type { ApplicationData } from "@/components/dashboard-incoming-applications"
import type { InvitationData } from "@/components/dashboard-squad-invitations"
import type {
  SentApplicationOutboxItem,
  SentInvitationOutboxItem,
} from "@/components/dashboard-sent-outbox"
import { AppIcon } from "@/components/ui/app-icon"
import { ICON } from "@/lib/icons"
import { notifyAvailabilityPostsChanged } from "@/lib/availability-count"
import { Trash2 } from "lucide-react"
import { Tabs, TabsContent } from "@/components/ui/tabs"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { scrollBehavior } from "@/lib/motion"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer"
import { useIsMobile } from "@/hooks/use-mobile"
import { Button } from "@/components/ui/button"
import { supabase } from "@/lib/supabase"
import { cancelJoinRequest } from "@/app/actions/join-request-actions"
import {
  markNotificationsReadForJoinRequest,
  notifyApplicantDeclined,
  notifyOwnerInvitationDeclined,
} from "@/app/actions/team-actions"
import {
  acceptJoinApplication,
  acceptTeamInvitation,
  leaveTeam,
} from "@/app/actions/team-membership-actions"
import { readOwnDiscordUsername } from "@/lib/profile-discord"
import { getMyGamificationSnapshot } from "@/app/actions/gamification-actions"
import type { DashboardBootstrap } from "@/lib/dashboard-bootstrap"
import type { ProfileSettingsProfile } from "@/components/profile-settings"
import { getEmailPreferences, type EmailPreferencesResult } from "@/app/actions/email-preferences-actions"
import { useNotificationsContext } from "@/hooks/use-notifications"
import { PushNotificationBanner } from "@/components/push-notification-banner"
import type { Session } from "@supabase/supabase-js"
import { showGamificationRewards } from "@/components/gamification-reward-toasts"
import { gamificationRewardHasToast } from "@/lib/gamification-reward-types"
import { toast } from "sonner"
import { ENGINE_OPTIONS, EXPERIENCE_STYLES, ROLE_STYLES, parseProgrammingLanguages } from "@/lib/constants"
import { isMissingColumnError } from "@/lib/optional-column"
import {
  fetchDashboardJoinRequests,
  getRecommendedTeams,
  type SmartMatchRoleInput,
  type SmartRecommendedTeam,
} from "@/lib/queries"
import { discordLinkFromEmbed, TEAMS_READABLE_COLUMNS } from "@/lib/team-discord"
import { kudosCountsMapFromRpcRows, type KudosCounts } from "@/lib/kudos"
import type { NormalizedNotificationFeedItem } from "@/lib/notifications-enriched"

const EMPTY_ACTIVITY_NOTIFICATIONS: NormalizedNotificationFeedItem[] = []

const LEVEL_STYLES = EXPERIENCE_STYLES
const FALLBACK_ROLE = ROLE_STYLES.other
const FALLBACK_LEVEL = EXPERIENCE_STYLES["beginner"]

type TeamRow = {
  id: string
  user_id: string
  team_name: string | null
  game_name: string | null
  engine: string | null
  language: string | null
  description: string | null
  team_vibe?: string | null
  expires_at?: string | null
  looking_for: unknown
  discord_link?: string | null
  team_discord_links?:
    | { discord_link?: string | null }
    | { discord_link?: string | null }[]
    | null
  jam_start_date?: string | null
  jam_end_date?: string | null
  created_at?: string | null
  team_members?: { count?: number | null }[]
}

type ApplicationRow = {
  id: string
  sender_id: string | null
  sender_name: string | null
  target_role: string | null
  message: string | null
  created_at: string
  teams?: { team_name?: string | null; user_id?: string | null }
}

type InvitationRow = {
  id: string
  team_id: string
  target_role?: string | null
  message?: string | null
  teams?: {
    team_name?: string | null
    game_name?: string | null
    discord_link?: string | null
    engine?: string | null
    description?: string | null
    team_vibe?: string | null
    experience_required?: string | null
    external_jams?: { title?: string | null } | { title?: string | null }[] | null
  } | null
}

type MembershipRow = {
  team_id: string | null
}

export type JamInfo = { id: string; title: string | null; url: string | null }

export type AvailabilityPostRow = {
  id: string
  user_id: string
  availability: string
  expires_at: string
  username?: string | null
  role?: string | null
  experience?: string | null
  jam_style?: string | null
  engine?: string | null
  language?: string | null
  bio?: string | null
  portfolio_link?: string | null
  avatar_url?: string | null
  jam?: JamInfo | null
  kudosCounts?: KudosCounts | null
}

export type DashboardFixture = {
  displayName: string
  profile: ProfileSettingsProfile
  teams: TeamData[]
  availabilityPosts: AvailabilityPostRow[]
  applications: ApplicationData[]
  invitations: InvitationData[]
  sentApplications: SentApplicationOutboxItem[]
  sentInvitations: SentInvitationOutboxItem[]
  recommendedTeams: SmartRecommendedTeam[]
  activity?: Pick<NormalizedNotificationFeedItem, "id" | "message" | "created_at">[]
}

type DashboardClientProps = {
  defaultTab?: string | null
  /** Dev-only populated preview. Production dashboard never passes this. */
  fixture?: DashboardFixture | null
  /** Server first-paint payload (DS-3h): profile, snapshot, kudos. */
  bootstrap?: DashboardBootstrap | null
}

const VALID_TABS = ["squads", "inbox", "availability", "achievements", "settings"] as const

const LEGACY_TAB_TO_CURRENT: Record<string, (typeof VALID_TABS)[number]> = {
  requests: "inbox",
  overview: "squads",
  teams: "squads",
  profile: "settings",
  available: "availability",
}

const INBOX_UNDO_MS = 5000

type InboxPendingKind =
  | "accept-application"
  | "decline-application"
  | "accept-invitation"
  | "decline-invitation"

type PendingInboxAction = {
  id: string
  kind: InboxPendingKind
  application?: ApplicationData
  invitation?: InvitationData
  timerId: ReturnType<typeof setTimeout>
  toastId: string | number
  status: "pending" | "flushing" | "done" | "undone"
}

function resolveDashboardTab(raw: string | null | undefined): (typeof VALID_TABS)[number] {
  const key = (raw ?? "").trim().toLowerCase()
  const mapped = LEGACY_TAB_TO_CURRENT[key]
  if (mapped) return mapped
  if ((VALID_TABS as readonly string[]).includes(key)) {
    return key as (typeof VALID_TABS)[number]
  }
  return "squads"
}

function TabPanelLoading({ label }: { label: string }) {
  return (
    <div
      className="mx-auto w-full min-w-0 max-w-6xl space-y-4 py-2"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <span className="sr-only">{label}</span>
      <Skeleton className="h-8 w-40 rounded-lg" />
      <Skeleton className="h-40 w-full rounded-xl" />
      <Skeleton className="h-24 w-full rounded-xl" />
    </div>
  )
}

const ProfileSettings = dynamic(
  () => import("@/components/profile-settings").then((mod) => mod.ProfileSettings),
  { loading: () => <TabPanelLoading label="Loading settings…" />, ssr: false },
)

const DashboardAchievementsTab = dynamic(
  () => import("@/components/gamification-dashboard").then((mod) => mod.DashboardAchievementsTab),
  { loading: () => <TabPanelLoading label="Loading achievements…" />, ssr: false },
)

function DashboardLoadingSkeleton() {
  return (
    <div className="flex min-h-dvh min-w-0 flex-col overflow-x-clip bg-background">
      <div className="flex h-14 items-center gap-3 border-b border-border/40 px-4 md:h-16">
        <Skeleton className="h-6 w-28" />
        <div className="ml-auto flex gap-2">
          <Skeleton className="size-10 rounded-xl" />
          <Skeleton className="size-10 rounded-xl" />
        </div>
      </div>
      <div className="flex-1">
        <section className="px-4 py-6 pb-24 md:py-10 md:pb-10 lg:px-6 lg:py-12">
          <div className="mx-auto max-w-5xl space-y-6">
            <div className="grid grid-cols-3 gap-2 md:gap-4">
              <Skeleton className="h-[72px] rounded-xl" />
              <Skeleton className="h-[72px] rounded-xl" />
              <Skeleton className="h-[72px] rounded-xl" />
            </div>
            <Skeleton className="h-48 w-full rounded-xl" />
          </div>
        </section>
      </div>
    </div>
  )
}

// ─── Responsive Confirm Drawer/Dialog ────────────────────────────────────────
function ResponsiveConfirmDrawer({
  open,
  isMobile,
  icon,
  title,
  description,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  confirmClassName,
}: {
  open: boolean
  isMobile: boolean
  icon: ReactNode
  title: string
  description: string
  confirmLabel: string
  cancelLabel: string
  onConfirm: () => void
  onCancel: () => void
  confirmClassName?: string
}) {
  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={(o) => !o && onCancel()}>
        <DrawerContent aria-modal="true" className="app-drawer-above-dock rounded-t-3xl border-border/40 bg-card">
          <DrawerHeader className="text-left">
            <div className="flex items-center gap-3">
              {icon}
              <DrawerTitle>{title}</DrawerTitle>
            </div>
            <DrawerDescription className="mt-2">{description}</DrawerDescription>
          </DrawerHeader>
          <DrawerFooter className="flex-row gap-3 pb-8">
            <DrawerClose asChild>
              <Button variant="outline" className="flex-1 rounded-xl" onClick={onCancel}>
                {cancelLabel}
              </Button>
            </DrawerClose>
            <Button className={cn("flex-1 rounded-xl", confirmClassName)} onClick={onConfirm}>
              {confirmLabel}
            </Button>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    )
  }

  return (
    <AlertDialog open={open} onOpenChange={(o) => !o && onCancel()}>
      <AlertDialogContent className="glass-card rounded-2xl border-border/40">
        <AlertDialogHeader>
          <div className="flex items-center gap-3">
            {icon}
            <AlertDialogTitle className="text-left">{title}</AlertDialogTitle>
          </div>
          <AlertDialogDescription className="text-left">{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="flex-row gap-2 sm:justify-end">
          <AlertDialogCancel onClick={onCancel} className="rounded-xl">
            {cancelLabel}
          </AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm} className={cn("rounded-xl", confirmClassName)}>
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function relativeDateLabel(dateIso: string): string {
  const diffMs = Date.now() - new Date(dateIso).getTime()
  if (!Number.isFinite(diffMs)) return "now"
  const minutes = Math.floor(diffMs / 60000)
  if (minutes < 1) return "now"
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h`
  const days = Math.floor(hours / 24)
  return `${days}d`
}

function DashboardRecentActivityList({
  items,
}: {
  items: NormalizedNotificationFeedItem[]
}) {
  const latest = items.slice(0, 4)

  if (latest.length === 0) {
    return <p className="py-1 text-sm text-muted-foreground">No recent notifications</p>
  }

  return (
    <ul className="divide-y divide-border/40">
      {latest.map((item) => (
        <li key={item.id} className="flex items-start justify-between gap-3 py-2">
          <p className="line-clamp-2 min-w-0 text-sm text-foreground">{item.message}</p>
          <span className="shrink-0 text-sm text-muted-foreground">
            {relativeDateLabel(item.created_at)}
          </span>
        </li>
      ))}
    </ul>
  )
}

/** Standalone card — Inbox / My posts side columns. */
function DashboardRecentActivity({
  items,
}: {
  items: NormalizedNotificationFeedItem[]
}) {
  return (
    <Card className="border-border/40 bg-card">
      <CardContent className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-bold text-foreground">Recent activity</p>
          <AppIcon icon={ICON.time} size="sm" tone="muted" />
        </div>
        <DashboardRecentActivityList items={items} />
      </CardContent>
    </Card>
  )
}

/**
 * DS-3a perf: own email preferences straight from the browser through the
 * owner-only RPC (get_my_email_preferences, EXECUTE for authenticated). Falls back
 * to the server action (older schemas, errors).
 */
async function readOwnEmailPreferences(): Promise<EmailPreferencesResult> {
  try {
    const rpc = await supabase.rpc("get_my_email_preferences")
    if (!rpc.error) {
      const row = Array.isArray(rpc.data) ? (rpc.data[0] as Record<string, unknown> | undefined) : undefined
      if (row) {
        return {
          success: true,
          prefs: {
            emailTeamActivity: row.email_team_activity !== false,
            emailMatchingAnnouncements: row.email_matching_announcements !== false,
          },
        }
      }
    }
  } catch {
    // fall through to the server action
  }
  return getEmailPreferences().catch(() => ({ success: false as const, error: "UPDATE_FAILED" }))
}

export function DashboardClient({ defaultTab: defaultTabProp, fixture = null, bootstrap = null }: DashboardClientProps = {}) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const tabFromUrl = searchParams.get("tab")
    const highlightRequestId = searchParams.get("highlightRequest")
  const availabilityWizardOpen = searchParams.get("new") === "1" || Boolean(searchParams.get("edit")?.trim())

  const urlTab = useMemo(
    () => resolveDashboardTab(tabFromUrl ?? defaultTabProp),
    [tabFromUrl, defaultTabProp],
  )
  const [activeTab, setActiveTab] = useState(urlTab)
  // DS-30: follow the URL tab during render (not in an effect), so a sidebar tab link switches the tab
  // inside the same navigation transition and <ViewTransition> below can cross-fade it.
  const [syncedUrlTab, setSyncedUrlTab] = useState(urlTab)
  if (syncedUrlTab !== urlTab) {
    setSyncedUrlTab(urlTab)
    setActiveTab(urlTab)
  }

  useEffect(() => {
    const raw = (tabFromUrl ?? "").trim().toLowerCase()
    const mapped = LEGACY_TAB_TO_CURRENT[raw]
    if (!mapped || typeof window === "undefined") return
    const params = new URLSearchParams(window.location.search)
    if (mapped === "squads") {
      params.delete("tab")
    } else {
      params.set("tab", mapped)
    }
    const qs = params.toString()
    const nextUrl = qs ? `${pathname}?${qs}` : pathname
    const currentUrl = `${window.location.pathname}${window.location.search}`
    if (nextUrl === currentUrl || nextUrl === `${window.location.pathname}${window.location.search}`) return
    window.history.replaceState(window.history.state, "", nextUrl)
    setActiveTab(mapped)
  }, [tabFromUrl, pathname])

  useEffect(() => {
    const onPopState = () => {
      const params = new URLSearchParams(window.location.search)
      setActiveTab(resolveDashboardTab(params.get("tab")))
    }
    window.addEventListener("popstate", onPopState)
    return () => window.removeEventListener("popstate", onPopState)
  }, [])

  const handleTabChange = useCallback(
    (value: string) => {
      const next = resolveDashboardTab(value)
      setActiveTab(next)
      const params = new URLSearchParams(typeof window !== "undefined" ? window.location.search : searchParams.toString())
      if (next === "squads") {
        params.delete("tab")
      } else {
        params.set("tab", next)
      }
      const qs = params.toString()
      const nextUrl = qs ? `${pathname}?${qs}` : pathname
      window.history.pushState(window.history.state, "", nextUrl)
    },
    [pathname, searchParams],
  )

  const [session, setSession] = useState<Session | null>(
    fixture
      ? ({ user: { id: fixture.profile.id, user_metadata: { username: fixture.displayName } } } as unknown as Session)
      : null,
  )
  const [teams, setTeams] = useState<TeamData[]>(fixture?.teams ?? [])
  const [availabilityPosts, setAvailabilityPosts] = useState<AvailabilityPostRow[]>(fixture?.availabilityPosts ?? [])
  const [applications, setApplications] = useState<ApplicationData[]>(fixture?.applications ?? [])
  const [invitations, setInvitations] = useState<InvitationData[]>(fixture?.invitations ?? [])
  const [sentApplications, setSentApplications] = useState<SentApplicationOutboxItem[]>(fixture?.sentApplications ?? [])
  const [busyInboxRequestId, setBusyInboxRequestId] = useState<string | null>(null)
  const [leaveTeamId, setLeaveTeamId] = useState<string | null>(null)
  const [leavingTeam, setLeavingTeam] = useState(false)
  const [sentInvitationsOutbox, setSentInvitationsOutbox] = useState<SentInvitationOutboxItem[]>(fixture?.sentInvitations ?? [])
  const [cancellingSentRequestId, setCancellingSentRequestId] = useState<string | null>(null)
  const sharedNotifications = useNotificationsContext()
  const fixtureNotifications = useMemo(
    () =>
      (fixture?.activity ?? []).map(
        (item) =>
          ({
            id: item.id,
            type: "system",
            message: item.message,
            link: null,
            is_read: true,
            created_at: item.created_at,
            sender_id: null,
            team_id: null,
            join_request_id: null,
            sender: null,
            team: null,
            join_request: null,
            senderResolved: null,
            teamResolved: null,
            actorUserId: null,
          }) satisfies NormalizedNotificationFeedItem,
      ),
    [fixture],
  )
  const activityNotifications = fixture
    ? fixtureNotifications
    : (sharedNotifications?.notifications ?? EMPTY_ACTIVITY_NOTIFICATIONS)
  const [loading, setLoading] = useState(!fixture)
  const [loadError, setLoadError] = useState(false)
  const [showAvailabilityModal, setShowAvailabilityModal] = useState(false)
  const [availabilityModalContext, setAvailabilityModalContext] = useState<string | null>(null)
  const [hasShownAvailabilityPrompt, setHasShownAvailabilityPrompt] = useState(false)
  const [availabilityPostIdToDelete, setAvailabilityPostIdToDelete] = useState<string | null>(null)
  const [renewingAvailabilityPostId, setRenewingAvailabilityPostId] = useState<string | null>(null)
  const [recommendedTeams, setRecommendedTeams] = useState<SmartRecommendedTeam[]>(fixture?.recommendedTeams ?? [])
  const [recommendedReady, setRecommendedReady] = useState(Boolean(fixture))
  const [profile, setProfile] = useState<ProfileSettingsProfile | null>(fixture?.profile ?? bootstrap?.profile ?? null)
  // DS-3a: level / XP / badges, same source as Rewards (lib/gamification-snapshot.ts).
  const [gamification, setGamification] = useState<GamificationSnapshot | null>(bootstrap?.snapshot ?? null)
  // DS-3f: Rewards can paint once this is true, without waiting for the rest of loadData.
  const [rewardsReady, setRewardsReady] = useState(Boolean(fixture || bootstrap?.snapshot))
  // DS-3h: home paints as soon as profile + snapshot are ready (server bootstrap).
  const [coreReady, setCoreReady] = useState(Boolean(fixture || bootstrap))

  const dailyXpClaimRef = useRef(false)
  const didInitialHydrationRef = useRef(false)
  const bootstrapKudosRef = useRef(bootstrap?.kudosByCategory ?? null)
  const isMobile = useIsMobile()
  const mountedRef = useRef(true)
  const pendingInboxActionsRef = useRef<Map<string, PendingInboxAction>>(new Map())
  const vibrateLight = useCallback(() => {
    try {
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate(12)
      }
    } catch {
      // ignore
    }
  }, [])

  const mapTeamRow = (t: TeamRow, authUserId: string): TeamData => {
    type LookingForEntry = { level?: string | null; role?: string | null }
    let parsed: LookingForEntry[] = []
    try {
      const raw = t.looking_for
      parsed = Array.isArray(raw)
        ? (raw as LookingForEntry[])
        : (JSON.parse(typeof raw === "string" ? raw : "[]") as LookingForEntry[])
    } catch {
      parsed = []
    }
    const rawLevel = (parsed[0]?.level || "beginner").toLowerCase()
    const levelStyle = LEVEL_STYLES[rawLevel]
    return {
      id: t.id,
      name: t.team_name || "Unnamed",
      jam: t.game_name || "",
      engine: t.engine || "",
      language: t.language || "",
      description: t.description || "",
      members: (t.team_members?.[0]?.count ?? 0) + 1,
      maxMembers: 1 + parsed.length,
      roles: parsed.map((r) => {
        const roleKey = (r.role ?? "").trim().toLowerCase()
        const known = ROLE_STYLES[roleKey]
        if (known) return { ...known, key: roleKey }
        return {
          ...FALLBACK_ROLE,
          label: r.role?.trim() || FALLBACK_ROLE.label,
          key: "other",
        }
      }),
      lookingForRoleKeys: parsed
        .map((r) => (r.role ?? "").trim().toLowerCase())
        .filter(Boolean),
      level: levelStyle
        ? { ...levelStyle, key: rawLevel }
        : { ...FALLBACK_LEVEL, key: "beginner" },
      discord_link: discordLinkFromEmbed(t.team_discord_links) ?? t.discord_link ?? null,
      isOwner: t.user_id === authUserId,
      jamStartDate: t.jam_start_date ?? null,
      jamEndDate: t.jam_end_date ?? null,
      createdAt: t.created_at ?? null,
      teamVibe: t.team_vibe ?? null,
      expiresAt: t.expires_at ?? null,
    }
  }

  const mapApplicationRow = (r: ApplicationRow, profileMap: Record<string, { username?: string; avatar_url?: string }>): ApplicationData => {
    const roleKey = (r.target_role ?? "").trim().toLowerCase()
    const knownRole = roleKey ? ROLE_STYLES[roleKey] : undefined
    const targetRole = roleKey
      ? {
          ...(knownRole ?? FALLBACK_ROLE),
          label: knownRole?.label ?? r.target_role ?? FALLBACK_ROLE.label,
          key: knownRole ? roleKey : "other",
        }
      : { label: "Applicant", color: "bg-teal/15 text-teal" }
    const profile = r.sender_id ? profileMap[r.sender_id] : null
    const username = profile?.username || r.sender_name || "A Jammer"
    return {
      id: r.id,
      username,
      avatar_url: profile?.avatar_url ?? null,
      teamName: r.teams?.team_name || "Unknown squad",
      role: targetRole,
      motivation: r.message || "No motivation provided.",
      createdAt: r.created_at,
    }
  }

  const mapInvitationRow = (r: InvitationRow): InvitationData => {
    const eng = r.teams?.engine?.trim()
    const engineLabel = eng
      ? (ENGINE_OPTIONS.find((o) => o.value === eng)?.label ?? eng)
      : null
    const jamRaw = r.teams?.external_jams
    const jamRow = Array.isArray(jamRaw) ? jamRaw[0] : jamRaw
    const expKey = r.teams?.experience_required?.trim().toLowerCase()
    const expLabel = expKey
      ? (EXPERIENCE_STYLES[expKey]?.label ?? r.teams?.experience_required ?? null)
      : null
    return {
      id: r.id,
      team_id: r.team_id,
      squadName: r.teams?.team_name || "Unknown Squad",
      gameName: r.teams?.game_name ?? null,
      discordLink: r.teams?.discord_link ?? null,
      targetRole: r.target_role ?? null,
      captainMessage: r.message ?? null,
      engineLabel,
      jamTitle: jamRow?.title ?? null,
      description: r.teams?.description ?? null,
      teamVibe: r.teams?.team_vibe ?? null,
      experienceRequired: expLabel,
    }
  }

  const loadData = useCallback(async () => {
    setLoadError(false)
    try {
      const { data: { session: authSession } } = await supabase.auth.getSession()
      if (!authSession?.user) {
        setRecommendedTeams([])
        setRecommendedReady(true)
        setGamification(null)
        setRewardsReady(true)
        setCoreReady(false)
        setLoading(false)
        return
      }
      setSession(authSession)

      const uid = authSession.user.id
      const skipCoreFetch = Boolean(bootstrap) && !didInitialHydrationRef.current
      if (skipCoreFetch) didInitialHydrationRef.current = true

      // DS-3h: first paint already has the snapshot. Refresh-only loads skip
      // the daily-login claim (it runs in a useEffect after first paint).
      const snapshotPromise = skipCoreFetch
        ? Promise.resolve({ ok: true as const, snapshot: bootstrap!.snapshot })
        : getMyGamificationSnapshot({ claimDailyLogin: false })
            .catch(() => ({ ok: false as const, error: "UNKNOWN" }))
            .then((result) => {
              if (mountedRef.current) {
                setGamification(result.ok ? result.snapshot : null)
                setRewardsReady(true)
                if (result.ok) setCoreReady(true)
              }
              return result
            })

      const [
        { data: membershipRows },
        profileQueryResult,
        joinBundleResult,
        { data: postsData },
        emailPrefsResult,
        ownDiscord,
      ] = await Promise.all([
        supabase.from("team_members").select("team_id").eq("user_id", uid).then((r) => {
          // INT-3: a failed squad load shows the dashboard error state instead of an empty dashboard.
          if (r.error && mountedRef.current) setLoadError(true)
          return r
        }),
        skipCoreFetch && bootstrap
          ? Promise.resolve({
              data: {
                id: bootstrap.profile.id,
                has_completed_onboarding: bootstrap.onboardingComplete,
                jam_id: bootstrap.jamId,
                username: bootstrap.profile.username,
                avatar_url: bootstrap.profile.avatar_url,
                default_role: bootstrap.profile.default_role,
                default_engine: bootstrap.profile.default_engine,
                engine: bootstrap.profileEngine,
                default_language: bootstrap.profile.default_language,
                programming_languages: bootstrap.profile.programming_languages,
                portfolio_url: bootstrap.profile.portfolio_url,
                jam_style: bootstrap.profile.jam_style,
                xp: bootstrap.profile.xp,
                current_title: bootstrap.profile.current_title,
                directory_visible: bootstrap.profile.directory_visible,
                profile_roles: bootstrap.profile.profile_roles,
              },
              error: null,
            })
          : (async () => {
          const withRoles =
            "id, has_completed_onboarding, onboarding_version, jam_id, username, avatar_url, default_role, default_engine, engine, default_language, portfolio_url, jam_style, xp, current_title, directory_visible, role, experience, experience_level, language, bio, portfolio_link, profile_roles(role, experience_level, is_primary)"
          const withLanguages = await supabase
            .from("profiles")
            .select(`${withRoles}, programming_languages`)
            .eq("id", uid)
            .maybeSingle()
          if (withLanguages.error && isMissingColumnError(withLanguages.error, "programming_languages")) {
            return supabase.from("profiles").select(withRoles).eq("id", uid).maybeSingle()
          }
          return withLanguages
        })(),
        fetchDashboardJoinRequests(uid, supabase),
        supabase
          .from("availability_posts")
          .select("id, user_id, availability, expires_at")
          .eq("user_id", uid)
          .order("updated_at", { ascending: false }),
        // S3 email preferences are owner-only (S7): read through the server action,
        // not through the profiles select.
        // DS-3a perf: read straight from the browser (owner-only RPC, same as the
        // server action's first path); the server action is only the fallback.
        readOwnEmailPreferences(),
        readOwnDiscordUsername(supabase, uid),
        snapshotPromise,
      ])
      let profileData = profileQueryResult.data as
        | {
            id: string
            has_completed_onboarding?: boolean | null
            onboarding_version?: number | null
            jam_id?: string | null
            username?: string | null
            avatar_url?: string | null
            discord_username?: string | null
            default_role?: string | null
            default_engine?: string | null
            engine?: string | null
            default_language?: string | null
            programming_languages?: string[] | null
            portfolio_url?: string | null
            jam_style?: string | null
            xp?: number | null
            current_title?: string | null
            directory_visible?: boolean | null
            profile_roles?: SmartMatchRoleInput[] | null
          }
        | null

      // Fallback for environments where `profile_roles` relation is not yet available.
      if (profileQueryResult.error) {
        const { data: fallbackProfileData, error: fallbackProfileError } = await supabase
          .from("profiles")
          .select(
            "id, has_completed_onboarding, onboarding_version, jam_id, username, avatar_url, default_role, default_engine, engine, default_language, portfolio_url, jam_style, xp, current_title, directory_visible, role, experience, experience_level, language, bio, portfolio_link",
          )
          .eq("id", uid)
          .maybeSingle()

        if (fallbackProfileError && mountedRef.current) setLoadError(true)
        if (!fallbackProfileError) {
          profileData = fallbackProfileData
            ? { ...fallbackProfileData, profile_roles: [] }
            : null
        }
      }

      // Started now, awaited after the squads query (they do not depend on each other).
      const jamIdForPosts = (profileData as { jam_id?: string | null } | null)?.jam_id ?? null
      const jamLookupPromise = jamIdForPosts
        ? supabase.from("external_jams").select("id, title, url").eq("id", jamIdForPosts).maybeSingle()
        : Promise.resolve({ data: null })
      // Category badges on own posts still need this RPC; skip it when there are no posts.
      // The Rewards KPI already uses snapshot.kudosReceived (no second call on that path).
      const kudosPromise =
        skipCoreFetch || (postsData?.length ?? 0) === 0
          ? Promise.resolve({ data: [] as { receiver_id: string; category: string; cnt: number | string }[] })
          : supabase.rpc("get_kudos_counts_for_users", { p_user_ids: [uid] })

      if (joinBundleResult.error) {
        toast.error("Could not load inbox data.", { description: joinBundleResult.error })
      }

      const bundle = joinBundleResult.data ?? {
        incomingApplications: [],
        incomingInvitations: [],
        sentApplications: [],
        sentInvitations: [],
      }

      const appsData = bundle.incomingApplications
      const rawInvitesData = bundle.incomingInvitations
      const sentAppsData = bundle.sentApplications

      const memberTeamIds = [
        ...new Set((membershipRows as MembershipRow[] | null)?.map((m) => m.team_id).filter(Boolean) ?? []),
      ] as string[]

      let teamsQuery = supabase
        .from("teams")
        .select(`${TEAMS_READABLE_COLUMNS}, team_members(count), team_discord_links(discord_link)`)
      if (memberTeamIds.length > 0) {
        teamsQuery = teamsQuery.or(`user_id.eq.${uid},id.in.(${memberTeamIds.join(",")})`)
      } else {
        teamsQuery = teamsQuery.eq("user_id", uid)
      }
      const { data: allTeamsRows } = await teamsQuery

      const merged = new Map<string, TeamData>()
      for (const t of (allTeamsRows ?? []) as TeamRow[]) {
        merged.set(t.id, mapTeamRow(t, uid))
      }
      setTeams(Array.from(merged.values()))

      const inviteeIdsForSent = [
        ...new Set(bundle.sentInvitations.map((s) => s.sender_id).filter(Boolean)),
      ] as string[]
      const senderIds = [...new Set(((appsData || []) as ApplicationRow[]).map((a) => a.sender_id).filter(Boolean))]
      const profileIds = [...new Set([...senderIds, ...inviteeIdsForSent])]
      const profilePrefs = profileData as {
        default_role?: string | null
        default_engine?: string | null
        engine?: string | null
        profile_roles?: SmartMatchRoleInput[] | null
      } | null
      const recommendedPromise = getRecommendedTeams({
        id: uid,
        default_role: profilePrefs?.default_role ?? null,
        profile_roles: profilePrefs?.profile_roles ?? [],
        default_engine: profilePrefs?.default_engine ?? null,
        profile_engine: profilePrefs?.engine ?? null,
        excludeTeamIds: Array.from(merged.keys()),
      })
      const profileMap: Record<string, { username?: string; avatar_url?: string }> = {}
      if (profileIds.length > 0) {
        const { data: profilesData } = await supabase
          .from("profiles")
          .select("id, username, avatar_url")
          .in("id", profileIds)
        for (const p of profilesData || []) {
          profileMap[p.id] = { username: p.username, avatar_url: p.avatar_url ?? undefined }
        }
      }
      const { teams: smartMatches } = await recommendedPromise
      setRecommendedTeams(smartMatches)
      setRecommendedReady(true)

      const meta = authSession.user.user_metadata as Record<string, string> | undefined
      const sessionAvatarUrl =
        profileData?.avatar_url?.trim() ||
        meta?.avatar_url ||
        meta?.picture ||
        null

      setProfile(
        profileData
          ? {
              id: (profileData as { id: string }).id ?? authSession.user.id,
              username: profileData.username,
              discord_username: ownDiscord,
              avatar_url: sessionAvatarUrl || profileData.avatar_url,
              default_role: (profileData as { default_role?: string | null }).default_role,
              jam_style: (profileData as { jam_style?: string | null }).jam_style ?? null,
              profile_roles: (
                ((profileData as { profile_roles?: SmartMatchRoleInput[] | null }).profile_roles ?? [])
                  .filter((role) => role?.role?.trim())
                  .map((role) => ({
                    role: (role.role ?? "").trim(),
                    experience_level: (role.experience_level ?? "regular").trim() || "regular",
                    is_primary: role.is_primary === true,
                  }))
                  .sort((a, b) => Number(b.is_primary) - Number(a.is_primary))
              ),
              default_engine: (profileData as { default_engine?: string | null }).default_engine,
              default_language: (profileData as { default_language?: string | null }).default_language,
              programming_languages: parseProgrammingLanguages(
                (profileData as { programming_languages?: unknown }).programming_languages,
              ),
              portfolio_url: (profileData as { portfolio_url?: string | null }).portfolio_url,
              xp: typeof (profileData as { xp?: number | null }).xp === "number" ? (profileData as { xp: number }).xp : 0,
              current_title: (profileData as { current_title?: string | null }).current_title ?? null,
              directory_visible: (profileData as { directory_visible?: boolean | null }).directory_visible !== false,
              email_team_activity: emailPrefsResult.success ? emailPrefsResult.prefs.emailTeamActivity : null,
              email_matching_announcements: emailPrefsResult.success
                ? emailPrefsResult.prefs.emailMatchingAnnouncements
                : null,
              email_preferences_available: emailPrefsResult.success,
            }
          : authSession.user
            ? {
                id: authSession.user.id,
                username: null,
                discord_username: null,
                avatar_url: (authSession.user.user_metadata as Record<string, string> | undefined)?.avatar_url ??
                  (authSession.user.user_metadata as Record<string, string> | undefined)?.picture ??
                  null,
                default_role: null,
                jam_style: null,
                profile_roles: [],
                default_engine: null,
                default_language: null,
                programming_languages: [],
                portfolio_url: null,
                xp: 0,
                current_title: null,
                directory_visible: true,
              }
            : null,
      )

      const profile = profileData as { username?: string | null; avatar_url?: string | null } | null
      const profileUsername = profile?.username?.trim() ?? null
      const profileAvatarUrl = sessionAvatarUrl ?? profile?.avatar_url?.trim() ?? null

      // Since S7, announcements no longer carry a copy of the profile: show the
      // jammer's current profile fields on each of their posts.
      type PostProfileFields = {
        role?: string | null
        default_role?: string | null
        experience?: string | null
        experience_level?: string | null
        jam_style?: string | null
        engine?: string | null
        default_engine?: string | null
        language?: string | null
        default_language?: string | null
        bio?: string | null
        portfolio_link?: string | null
        portfolio_url?: string | null
      }
      const postProfile: PostProfileFields | null =
        (postsData?.length ?? 0) > 0 ? ((profileData ?? null) as PostProfileFields | null) : null
      const pick = (...values: (string | null | undefined)[]) =>
        values.map((v) => v?.trim()).find((v) => Boolean(v)) ?? null

      let postsWithJam: AvailabilityPostRow[] = ((postsData ?? []) as Record<string, unknown>[]).map((p) => ({
        ...p,
        username: profileUsername,
        avatar_url: profileAvatarUrl,
        role: pick(postProfile?.role, postProfile?.default_role),
        experience: pick(postProfile?.experience, postProfile?.experience_level),
        jam_style: pick(postProfile?.jam_style),
        engine: pick(postProfile?.engine, postProfile?.default_engine),
        language: pick(postProfile?.language, postProfile?.default_language),
        bio: pick(postProfile?.bio),
        portfolio_link: pick(postProfile?.portfolio_link, postProfile?.portfolio_url),
      })) as AvailabilityPostRow[]

      const [jamLookupResult, kudosRpcResult] = await Promise.all([jamLookupPromise, kudosPromise])
      const kudosMap = kudosCountsMapFromRpcRows(
        (kudosRpcResult.data ?? []) as { receiver_id: string; category: string; cnt: number | string }[],
      )
      const myKudosCounts = skipCoreFetch
        ? (bootstrapKudosRef.current ?? null)
        : (kudosMap.get(uid) ?? null)
      postsWithJam = postsWithJam.map((p) => ({ ...p, kudosCounts: myKudosCounts }))

      const jamData = jamLookupResult.data as { id: string; title: string | null; url: string | null } | null
      if (jamData) {
        const jam: JamInfo = { id: jamData.id, title: jamData.title ?? null, url: jamData.url ?? null }
        postsWithJam = postsWithJam.map((p) => ({ ...p, jam }))
      }
      setAvailabilityPosts(postsWithJam)
      if (appsData) setApplications((appsData as ApplicationRow[]).map((r) => mapApplicationRow(r, profileMap)))
      if (rawInvitesData) setInvitations((rawInvitesData as InvitationRow[]).map(mapInvitationRow))

      const seenSentTeams = new Set<string>()
      const latestSentApps = sentAppsData.filter((a) => {
        const teamId = a.team_id ?? ""
        if (teamId && seenSentTeams.has(teamId)) return false
        if (teamId) seenSentTeams.add(teamId)
        if (a.status === "accepted" && teamId && !memberTeamIds.includes(teamId)) return false
        return true
      })
      setSentApplications(
        latestSentApps.map((a) => {
          const t = Array.isArray(a.teams) ? a.teams[0] ?? undefined : a.teams ?? undefined
          return {
            id: a.id,
            status: a.status,
            target_role: a.target_role ?? null,
            teamName: t?.team_name || "Unknown squad",
            discord_link: t?.discord_link ?? null,
            createdAt: a.created_at ?? null,
          } satisfies SentApplicationOutboxItem
        }),
      )

      const seenInvites = new Set<string>()
      const latestInvites = bundle.sentInvitations.filter((row) => {
        const key = `${row.team_id}:${row.sender_id ?? ""}`
        if (seenInvites.has(key)) return false
        seenInvites.add(key)
        return true
      })
      setSentInvitationsOutbox(
        latestInvites.map((row) => {
          const inviteeId = row.sender_id ?? ""
          const prof = inviteeId ? profileMap[inviteeId] : undefined
          const tm = row.teams
          const teamMeta = Array.isArray(tm) ? tm[0] : tm
          return {
            id: row.id,
            status: row.status,
            target_role: row.target_role ?? null,
            teamName: teamMeta?.team_name || "Unknown squad",
            inviteeUserId: inviteeId,
            inviteeUsername: prof?.username?.trim() || row.sender_name?.trim() || "Jammer",
            inviteeAvatarUrl: prof?.avatar_url ?? null,
            createdAt: row.created_at ?? null,
          } satisfies SentInvitationOutboxItem
        }),
      )

    } catch (err) {
      toast.error("Error loading the dashboard.", {
        description: err instanceof Error ? err.message : "Please refresh the page.",
      })
      setRecommendedReady(true)
      // INT-3: show the dashboard error state with "Try again".
      setLoadError(true)
    } finally {
      setLoading(false)
    }
  }, [bootstrap])

  useEffect(() => {
    if (fixture) return
    void loadData()
  }, [loadData, fixture])

  // DS-3h: claim daily login after first paint so it is not on the critical path.
  // ONB-3: never start the claim until onboarding is finished.
  useEffect(() => {
    if (fixture) return
    if (bootstrap?.onboardingComplete !== true) return
    if (dailyXpClaimRef.current) return
    if (bootstrap?.snapshot.dailyLoginClaimedToday === true) {
      dailyXpClaimRef.current = true
      return
    }
    dailyXpClaimRef.current = true
    void getMyGamificationSnapshot({ claimDailyLogin: true })
      .then((result) => {
        if (!mountedRef.current || !result.ok) return
        setGamification(result.snapshot)
        setRewardsReady(true)
        setCoreReady(true)
        const dailyLogin = result.dailyLogin
        if (dailyLogin?.ok && dailyLogin.reward && gamificationRewardHasToast(dailyLogin.reward)) {
          showGamificationRewards("DAILY_LOGIN", dailyLogin.reward)
        }
      })
      .catch(() => {
        dailyXpClaimRef.current = false
      })
  }, [fixture, bootstrap])

  useEffect(() => {
    if (loading || activeTab !== "inbox" || !highlightRequestId?.trim()) return
    const rid = highlightRequestId.trim()
    const frame = requestAnimationFrame(() => {
      const el = document.getElementById(`inbox-request-${rid}`)
      if (!el) return
      el.scrollIntoView({ behavior: scrollBehavior(), block: "center" })
      el.classList.add("ring-2", "ring-teal/50", "ring-offset-2", "ring-offset-background", "rounded-2xl")
      window.setTimeout(() => {
        el.classList.remove("ring-2", "ring-teal/50", "ring-offset-2", "ring-offset-background", "rounded-2xl")
      }, 3200)
    })
    return () => cancelAnimationFrame(frame)
  }, [loading, activeTab, highlightRequestId, applications.length, invitations.length])

  // Offer to disable availability when user has joined a team (application accepted)
  // Persist in localStorage so the prompt is not shown again after the user has responded (e.g. on refresh)
  useEffect(() => {
    if (loading || fixture) return
    const userId = session?.user?.id
    const storageKey = userId ? `gamejam_availability_prompt_seen_${userId}` : null
    if (storageKey && typeof window !== "undefined") {
      const alreadySeen = localStorage.getItem(storageKey) === "true"
      if (alreadySeen) {
        setHasShownAvailabilityPrompt(true)
        return
      }
    }
    if (hasShownAvailabilityPrompt) return
    const hasAcceptedApp = sentApplications.some((a) => a.status === "accepted")
    const hasAvailability = availabilityPosts.length > 0
    if (hasAcceptedApp && hasAvailability) {
      setAvailabilityModalContext(null)
      setShowAvailabilityModal(true)
      setHasShownAvailabilityPrompt(true)
      if (storageKey && typeof window !== "undefined") {
        localStorage.setItem(storageKey, "true")
      }
    }
  }, [loading, fixture, session?.user?.id, sentApplications, availabilityPosts, hasShownAvailabilityPrompt])

  const handleCancelPendingSentRequest = async (id: string) => {
    setCancellingSentRequestId(id)
    setSentApplications((prev) => prev.filter((a) => a.id !== id))
    setSentInvitationsOutbox((prev) => prev.filter((i) => i.id !== id))

    try {
      const result = await cancelJoinRequest(id)
      if (!result.success) {
        toast.error("Could not cancel this request.", { description: result.error })
        void loadData()
        return
      }
      toast.success("Request cancelled.", {
        description: "Your pending application or invitation has been removed.",
      })
      void loadData()
    } catch (err) {
      toast.error("An error occurred.", {
        description: err instanceof Error ? err.message : "Please try again.",
      })
      void loadData()
    } finally {
      setCancellingSentRequestId(null)
    }
  }

  const handleLeaveTeam = (id: string) => {
    if (!session?.user) {
      toast.error("You must be logged in to leave a squad.")
      return
    }
    setLeaveTeamId(id)
  }

  const confirmLeaveTeam = async () => {
    if (!leaveTeamId || leavingTeam) return
    setLeavingTeam(true)
    try {
      const result = await leaveTeam(leaveTeamId)
      if (!result.success) {
        toast.error("Could not leave the squad.", { description: result.error })
        return
      }
      setTeams((prev) => prev.filter((t) => t.id !== leaveTeamId))
      toast.success("You left this squad.", {
        description: "The squad owner has been notified.",
      })
      setLeaveTeamId(null)
      void loadData()
    } catch (err) {
      toast.error("An error occurred.", {
        description: err instanceof Error ? err.message : "Please try again.",
      })
    } finally {
      setLeavingTeam(false)
    }
  }

  const handleDeleteAvailabilityPost = async (postId: string) => {
    try {
      const { error } = await supabase.from("availability_posts").delete().eq("id", postId)
      if (error) {
        toast.error("Could not remove announcement.", { description: error.message })
        return
      }
      setAvailabilityPosts((prev) => prev.filter((p) => p.id !== postId))
      notifyAvailabilityPostsChanged()
      setAvailabilityPostIdToDelete(null)
      toast.success("Announcement removed.")
    } catch (err) {
      toast.error("An error occurred.", { description: err instanceof Error ? err.message : "Please try again." })
    }
  }

  const handleDeleteAvailabilityPostClick = (postId: string) => {
    setAvailabilityPostIdToDelete(postId)
  }

  const handleRenewAvailabilityPost = async (postId: string) => {
    if (!session?.user) {
      toast.error("You must be logged in.")
      return
    }
    const post = availabilityPosts.find((p) => p.id === postId)
    const parsedExp = post?.expires_at ? new Date(post.expires_at).getTime() : NaN
    const currentExpMs = Number.isFinite(parsedExp) ? parsedExp : Date.now()
    const baseMs = Math.max(Date.now(), currentExpMs)
    const newExpires = new Date(baseMs + 30 * 24 * 60 * 60 * 1000).toISOString()
    setRenewingAvailabilityPostId(postId)
    try {
      const { error } = await supabase
        .from("availability_posts")
        .update({ expires_at: newExpires })
        .eq("id", postId)
        .eq("user_id", session.user.id)
      if (error) {
        toast.error("Could not renew announcement.", { description: error.message })
        return
      }
      await loadData()
      notifyAvailabilityPostsChanged()
      toast.success("Announcement renewed.", {
        description: "Your post stays visible on Available Players for another 30 days.",
      })
    } catch (err) {
      toast.error("An error occurred.", {
        description: err instanceof Error ? err.message : "Please try again.",
      })
    } finally {
      setRenewingAvailabilityPostId(null)
    }
  }

  const restoreInboxItem = useCallback((pending: PendingInboxAction) => {
    if (!mountedRef.current) return
    if (pending.application) {
      const app = pending.application
      setApplications((prev) => [app, ...prev.filter((a) => a.id !== app.id)])
    }
    if (pending.invitation) {
      const inv = pending.invitation
      setInvitations((prev) => [inv, ...prev.filter((i) => i.id !== inv.id)])
    }
  }, [])

  const commitPendingInboxAction = useCallback(
    async (id: string) => {
      const pending = pendingInboxActionsRef.current.get(id)
      if (!pending || pending.status !== "pending") return

      pending.status = "flushing"
      clearTimeout(pending.timerId)
      toast.dismiss(pending.toastId)

      if (mountedRef.current) setBusyInboxRequestId(id)

      try {
        if (pending.kind === "accept-application") {
          const applicantLabel = pending.application?.username ?? "The jammer"
          const result = await acceptJoinApplication(id)
          if (!result.success) {
            restoreInboxItem(pending)
            if (mountedRef.current) {
              toast.error("Could not accept the application.", { description: result.error })
            }
            return
          }
          if (result.ownerGamification && gamificationRewardHasToast(result.ownerGamification)) {
            showGamificationRewards("TEAM_ROSTER_COMPLETE", result.ownerGamification)
          }
          if (mountedRef.current) {
            toast.success("Application accepted!", {
              description: `${applicantLabel} joined your squad.`,
            })
            void loadData()
          }
          return
        }

        if (pending.kind === "decline-application") {
          const { error } = await supabase.from("join_requests").update({ status: "rejected" }).eq("id", id)
          if (error) {
            restoreInboxItem(pending)
            if (mountedRef.current) {
              toast.error("Could not decline the application.", { description: error.message })
            }
            return
          }

          void markNotificationsReadForJoinRequest(id)

          // The server reads the applicant, squad and owner from the request row.
          void notifyApplicantDeclined(id)

          if (mountedRef.current) toast.success("Application declined.")
          return
        }

        if (pending.kind === "accept-invitation") {
          const invitation = pending.invitation
          if (!invitation) return
          const result = await acceptTeamInvitation(invitation.id)
          if (!result.success) {
            restoreInboxItem(pending)
            if (mountedRef.current) {
              toast.error("Could not join the squad.", { description: result.error })
            }
            return
          }
          if (mountedRef.current) {
            void loadData()
            if (result.gamification && gamificationRewardHasToast(result.gamification)) {
              showGamificationRewards("JOIN_TEAM", result.gamification)
            }
            toast.success(`You joined ${invitation.squadName}!`, {
              description: invitation.discordLink ? "Check the Discord link to connect." : undefined,
            })
            setAvailabilityModalContext(invitation.squadName)
            setHasShownAvailabilityPrompt(true)
            setShowAvailabilityModal(true)
          }
          return
        }

        if (pending.kind === "decline-invitation") {
          const { error } = await supabase.from("join_requests").update({ status: "rejected" }).eq("id", id)
          if (error) {
            restoreInboxItem(pending)
            if (mountedRef.current) {
              toast.error("Could not decline the invitation.", { description: error.message })
            }
            return
          }

          void markNotificationsReadForJoinRequest(id)

          void notifyOwnerInvitationDeclined(id)

          if (mountedRef.current) {
            toast.success("Invitation declined.", {
              description: "The squad captain has been notified.",
            })
          }
        }
      } catch (err) {
        restoreInboxItem(pending)
        if (mountedRef.current) {
          toast.error("An error occurred.", {
            description: err instanceof Error ? err.message : "Please try again.",
          })
        }
      } finally {
        pending.status = "done"
        pendingInboxActionsRef.current.delete(id)
        if (mountedRef.current) setBusyInboxRequestId(null)
      }
    },
    [loadData, restoreInboxItem],
  )

  const undoPendingInboxAction = useCallback(
    (id: string) => {
      const pending = pendingInboxActionsRef.current.get(id)
      if (!pending || pending.status !== "pending") return
      pending.status = "undone"
      clearTimeout(pending.timerId)
      toast.dismiss(pending.toastId)
      pendingInboxActionsRef.current.delete(id)
      restoreInboxItem(pending)
    },
    [restoreInboxItem],
  )

  const scheduleInboxAction = useCallback(
    (input: {
      id: string
      kind: InboxPendingKind
      application?: ApplicationData
      invitation?: InvitationData
      toastLabel: string
    }) => {
      if (busyInboxRequestId) return
      if (pendingInboxActionsRef.current.has(input.id)) return

      vibrateLight()

      if (input.application) {
        setApplications((prev) => prev.filter((a) => a.id !== input.id))
      }
      if (input.invitation) {
        setInvitations((prev) => prev.filter((i) => i.id !== input.id))
      }

      const toastId = toast.message(input.toastLabel, {
        duration: INBOX_UNDO_MS,
        action: {
          label: "Undo",
          onClick: () => undoPendingInboxAction(input.id),
        },
      })

      const timerId = setTimeout(() => {
        void commitPendingInboxAction(input.id)
      }, INBOX_UNDO_MS)

      pendingInboxActionsRef.current.set(input.id, {
        id: input.id,
        kind: input.kind,
        application: input.application,
        invitation: input.invitation,
        timerId,
        toastId,
        status: "pending",
      })
    },
    [busyInboxRequestId, commitPendingInboxAction, undoPendingInboxAction, vibrateLight],
  )

  const commitPendingInboxActionRef = useRef(commitPendingInboxAction)
  commitPendingInboxActionRef.current = commitPendingInboxAction

  useEffect(() => {
    mountedRef.current = true

    const flushAll = () => {
      const ids = [...pendingInboxActionsRef.current.keys()]
      for (const id of ids) {
        void commitPendingInboxActionRef.current(id)
      }
    }

    const onPageHide = () => flushAll()
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flushAll()
    }

    window.addEventListener("pagehide", onPageHide)
    document.addEventListener("visibilitychange", onVisibility)

    return () => {
      mountedRef.current = false
      flushAll()
      window.removeEventListener("pagehide", onPageHide)
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [])

  const handleAcceptApplication = (id: string) => {
    const application = applications.find((a) => a.id === id)
    if (!application) return
    scheduleInboxAction({
      id,
      kind: "accept-application",
      application,
      toastLabel: "Application accepted",
    })
  }

  const handleDeclineApplication = (id: string) => {
    const application = applications.find((a) => a.id === id)
    if (!application) return
    scheduleInboxAction({
      id,
      kind: "decline-application",
      application,
      toastLabel: "Application declined",
    })
  }

  const handleAcceptInvitation = (invitation: InvitationData) => {
    scheduleInboxAction({
      id: invitation.id,
      kind: "accept-invitation",
      invitation,
      toastLabel: "Invitation accepted",
    })
  }

  const handleDeclineInvitation = (id: string) => {
    const invitation = invitations.find((item) => item.id === id)
    if (!invitation) return
    scheduleInboxAction({
      id,
      kind: "decline-invitation",
      invitation,
      toastLabel: "Invitation declined",
    })
  }

  const persistAvailabilityPromptSeen = () => {
    const userId = session?.user?.id
    if (userId && typeof window !== "undefined") {
      localStorage.setItem(`gamejam_availability_prompt_seen_${userId}`, "true")
    }
  }

  const handleAvailabilityModalConfirm = async () => {
    if (!session?.user) return
    persistAvailabilityPromptSeen()
    try {
      const { error } = await supabase
        .from("availability_posts")
        .delete()
        .eq("user_id", session.user.id)
      if (error) {
        toast.error("Could not update your profile.", { description: error.message })
        return
      }
      setAvailabilityPosts([])
      notifyAvailabilityPostsChanged()
      toast.success("You're no longer on the Available Players list.")
    } catch (err) {
      toast.error("An error occurred.", { description: err instanceof Error ? err.message : "Please try again." })
    } finally {
      setShowAvailabilityModal(false)
      setAvailabilityModalContext(null)
    }
  }

  const handleAvailabilityModalCancel = () => {
    persistAvailabilityPromptSeen()
    setShowAvailabilityModal(false)
    setAvailabilityModalContext(null)
  }

  const bentoData = useMemo(
    () =>
      buildBentoDashboardData({
        snapshot: gamification,
        squads: teams.map((t) => ({
          id: t.id,
          name: t.name,
          jam: t.jam,
          members: t.members,
          maxMembers: t.maxMembers,
          isOwner: t.isOwner,
          jamStartDate: t.jamStartDate ?? null,
          jamEndDate: t.jamEndDate ?? null,
        })),
        sentApplications,
        hasActiveAvailabilityPost: availabilityPosts.length > 0,
        notifications: activityNotifications,
      }),
    [gamification, teams, sentApplications, availabilityPosts, activityNotifications],
  )

  if (shouldShowDashboardSkeleton(activeTab, loading, rewardsReady, coreReady)) {
    return <DashboardLoadingSkeleton />
  }

  const meta = session?.user?.user_metadata as Record<string, string> | undefined
  const displayName =
    profile?.username?.trim() ||
    meta?.username?.trim() ||
    meta?.user_name?.trim() ||
    meta?.full_name?.trim() ||
    meta?.name?.trim() ||
    "Jammer"
  return (
    <div className="min-w-0 overflow-x-clip">
      <div className="min-w-0">
        <section className="min-w-0 pb-4 md:pb-8">
          {/* INT-3: account sub-nav shared by the dashboard tabs (v4 mockup). */}
          <AccountSubnav active={activeTab as AccountTab} inboxCount={applications.length + invitations.length} />
          <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full min-w-0 max-w-full">
            {/* DS-30: switching tabs fades the old tab out and the new one in (navigation only; keyed so only a tab change animates). */}
            <ViewTransition key={activeTab} enter="vt-tab-in" exit="vt-tab-out" default="none">
            <TabsContent value="squads" className="mt-0 min-w-0 max-w-full">
              <DashboardV4
                displayName={displayName}
                data={bentoData}
                onLeaveSquad={handleLeaveTeam}
                recommendedTeams={recommendedTeams}
                recommendedReady={recommendedReady}
                applications={applications}
                invitations={invitations}
                sentApplications={sentApplications}
                availabilityPosts={availabilityPosts}
                onAcceptApplication={handleAcceptApplication}
                onDeclineApplication={handleDeclineApplication}
                onAcceptInvitation={handleAcceptInvitation}
                onDeclineInvitation={handleDeclineInvitation}
                busyRequestId={busyInboxRequestId}
                loadError={loadError && !loading}
                onRetry={() => void loadData()}
              />
            </TabsContent>

            <TabsContent value="inbox" className="mt-0 flex min-w-0 max-w-full flex-col gap-4 md:gap-6">
              <div className="mx-auto grid w-full min-w-0 max-w-6xl gap-4 lg:grid-cols-12">
                <div className="min-w-0 space-y-4 lg:col-span-8">
                  <PushNotificationBanner />
                  <DashboardInboxCompact
                    applications={applications}
                    invitations={invitations}
                    sentApplications={sentApplications}
                    sentInvitations={sentInvitationsOutbox}
                    cancellingSentRequestId={cancellingSentRequestId}
                    onAcceptApplication={handleAcceptApplication}
                    onDeclineApplication={handleDeclineApplication}
                    onAcceptInvitation={handleAcceptInvitation}
                    onDeclineInvitation={handleDeclineInvitation}
                    busyRequestId={busyInboxRequestId}
                    onCancelPendingSentRequest={handleCancelPendingSentRequest}
                  />
                </div>
                <div className="hidden space-y-4 lg:col-span-4 lg:sticky lg:top-24 lg:block lg:self-start">
                  <DashboardRecentActivity items={activityNotifications} />
                </div>
              </div>
            </TabsContent>

                        <TabsContent value="availability" className="mt-0 flex min-w-0 max-w-full flex-col gap-4 md:gap-6">
              <div className={cn("mx-auto grid w-full min-w-0 max-w-6xl gap-4", availabilityWizardOpen ? "" : "lg:grid-cols-12")}>
                <div className={cn("min-w-0 space-y-4", availabilityWizardOpen ? "" : "lg:col-span-8")}>
                  <DashboardAvailabilityCompact
                    posts={availabilityPosts}
                    onDeletePost={handleDeleteAvailabilityPostClick}
                    onRenewPost={handleRenewAvailabilityPost}
                    renewingPostId={renewingAvailabilityPostId}
                    profileAvatarUrl={profile?.avatar_url ?? null}
                    onPostsChanged={() => void loadData()}
                  />
                  {availabilityWizardOpen ? null : (
                    <div className="lg:hidden">
                      <DashboardRecommendedTeams teams={recommendedTeams} ready={recommendedReady} compact headingId="availability-recommended-squads-heading" />
                    </div>
                  )}
                </div>
                {availabilityWizardOpen ? null : (
                  <div className="hidden space-y-4 lg:col-span-4 lg:sticky lg:top-[88px] lg:block lg:self-start">
                    <DashboardRecommendedTeams teams={recommendedTeams} ready={recommendedReady} compact headingId="availability-recommended-squads-heading" />
                    <DashboardRecentActivity items={activityNotifications} />
                  </div>
                )}
              </div>
            </TabsContent>

            <TabsContent value="achievements" className="mt-0 min-w-0 max-w-full">
              <div className="min-w-0 w-full max-w-full">
                {session?.user?.id ? (
                  <DashboardAchievementsTab
                    userId={session.user.id}
                    snapshot={gamification}
                    onDataChanged={() => void loadData()}
                  />
                ) : null}
              </div>
            </TabsContent>

            <TabsContent value="settings" className="mt-0 flex w-full min-w-0 max-w-full flex-col">
              <div className="mx-auto w-full min-w-0 max-w-6xl">
                <ProfileSettings
                  profile={profile}
                  onProfileUpdated={(patch) => {
                    if (patch) {
                      // Mirror every saved field so remounting Settings shows the latest values.
                      setProfile((prev) => (prev ? { ...prev, ...patch } : prev))
                    }
                  }}
                  displayNameFallback={displayName}
                />
              </div>
            </TabsContent>
            </ViewTransition>
          </Tabs>
        </section>
      </div>

      <ResponsiveConfirmDrawer
        open={showAvailabilityModal}
        isMobile={isMobile}
        icon={
          <div className="flex size-10 items-center justify-center rounded-xl bg-success/15">
            <AppIcon icon={ICON.removeMember} size="lg" className="text-success" />
          </div>
        }
        title="Congratulations! You've joined the squad."
        description={
          (availabilityModalContext ? `You've joined ${availabilityModalContext}. ` : "") +
          'Would you like to remove your profile from the "Available Players" list to stop receiving requests?'
        }
        confirmLabel="Yes, remove me"
        cancelLabel="No, keep it"
        onConfirm={handleAvailabilityModalConfirm}
        onCancel={handleAvailabilityModalCancel}
        confirmClassName="bg-primary"
      />

      <ResponsiveConfirmDrawer
        open={leaveTeamId !== null}
        isMobile={isMobile}
        icon={
          <div className="flex size-10 items-center justify-center rounded-xl bg-destructive/15">
            <AppIcon icon={ICON.removeMember} size="lg" tone="destructive" />
          </div>
        }
        title="Leave this squad?"
        description="You will be removed from the squad. The owner is notified, and this cannot be undone from here."
        confirmLabel={leavingTeam ? "Leaving…" : "Leave squad"}
        cancelLabel="Stay"
        onConfirm={() => void confirmLeaveTeam()}
        onCancel={() => {
          if (!leavingTeam) setLeaveTeamId(null)
        }}
        confirmClassName="bg-destructive text-destructive-foreground hover:bg-destructive/90"
      />

      <ResponsiveConfirmDrawer
        open={availabilityPostIdToDelete !== null}
        isMobile={isMobile}
        icon={
          <div className="flex size-10 items-center justify-center rounded-xl bg-destructive/15">
            <Trash2 className="size-5 text-destructive" />
          </div>
        }
        title="Remove this availability announcement?"
        description="Your announcement will be removed from the Available Players list."
        confirmLabel="Remove"
        cancelLabel="Cancel"
        onConfirm={() => availabilityPostIdToDelete && handleDeleteAvailabilityPost(availabilityPostIdToDelete)}
        onCancel={() => setAvailabilityPostIdToDelete(null)}
        confirmClassName="bg-destructive text-destructive-foreground hover:bg-destructive/90"
      />
    </div>
  )
}
