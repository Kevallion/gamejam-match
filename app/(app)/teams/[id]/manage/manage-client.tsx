"use client"

import { cn } from "@/lib/utils"
import { useCallback, useEffect, useRef, useState } from "react"
import { unsavedChangesSnapshot, useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard"
import { format } from "date-fns"
import type { DateRange } from "react-day-picker"
import { useParams, useRouter } from "next/navigation"
import Link from "next/link"
import { Navbar } from "@/components/navbar"
import { ManageHeader, ManageSectionTabs, managePanelId, manageTabId } from "./manage-header-nav"
import { JamStatusBadge } from "@/components/jam-status-badge"
import { getJamListingStatus } from "@/lib/jam-calendar-status"
import { squadStatus } from "@/components/squad/squad-header"
import { Button } from "@/components/ui/button"
import { UserAvatar } from "@/components/user-avatar"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { supabase } from "@/lib/supabase"
import { fetchProfilesMap } from "@/lib/profiles"
import { fetchTeammateDiscordUsernames } from "@/lib/profile-discord"
import {
  ArrowLeft,
  LoaderCircle,
  UserRoundMinus,
  UserRoundCheck,
  Inbox,
  UserRoundX,
  RefreshCw,
  Trash2,
  TriangleAlert,
  MessageCircle,
  Link2,
  Trophy,
  Plus,
  X,
  CircleAlert,
  UsersRound,
  UserRound,
  Crown,
  Ellipsis,
  Pencil,
  CalendarDays,
} from "lucide-react"
import { toast } from "sonner"
import { IconTile } from "@/components/ui/app-icon"
import { JamSearchSelector } from "@/components/jam-search-selector"
import {
  notifyMemberDiscordLink,
  notifyPlayerKicked,
  notifyTeamDiscordUpdated,
} from "@/app/actions/team-actions"
import { updateTeamDiscordLink } from "@/app/actions/team-discord-actions"
import { acceptJoinApplication } from "@/app/actions/team-membership-actions"
import { markNotificationsReadForJoinRequest, notifyApplicantDeclined } from "@/app/actions/team-actions"
import { claimTeamJamCompletedXp } from "@/app/actions/team-gamification-actions"
import { updateTeamJamListing } from "@/app/actions/create-team-actions"
import { CoverArtworkPicker } from "@/components/squad/cover-artwork-picker"
import { ListingStylePicker } from "@/components/squad/listing-style-picker"
import { DEFAULT_ACCENT_COLOR, DEFAULT_CARD_STYLE, type AccentColor, type CardStyle, type ListingTagSlug } from "@/lib/team-style-schema"
import { normalizeAccentColor, normalizeCardStyle, normalizeListingTags } from "@/lib/team-style-ui"
import type { SquadCoverMode } from "@/lib/v4-art"
import {
  dateInputToUtcEnd,
  dateInputToUtcStart,
  endOfUtcCalendarDayIso,
  formatJamCalendarDate,
  isoTimestampToDateInput,
} from "@/lib/jam-date-utc"
import { countOtherMembers, isJamUtcDayOver } from "@/lib/jam-completion-claim"
import { fetchTeamDiscordLink } from "@/lib/team-discord"
import { showGamificationRewards } from "@/components/gamification-reward-toasts"
import { gamificationRewardHasToast } from "@/lib/gamification-reward-types"
import { EXPERIENCE_OPTIONS, JAM_STYLE_OPTIONS, ROLE_OPTIONS, ROLE_STYLES } from "@/lib/constants"
import { TagLabel, TagMark } from "@/components/tag-icon"
import { DateRangeField } from "@/components/date-range-field"
import { FLEXIBLE_DATES_LABEL, validateOptionalJamYmd } from "@/lib/listing-dates"
import { JamDatesChip } from "@/components/jam-dates-chip"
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
import { MainRegion } from "@/components/main-region"
import { NameLengthHint, nameDescribedBy, nameLengthError } from "@/components/name-length-hint"
import { GAME_NAME_LIMITS, TEAM_NAME_LIMITS } from "@/lib/name-limits"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

type PendingApplication = {
  id: string
  username: string
  avatarUrl: string | null
  role: string | null
  message: string | null
  createdAt: string
}

// SQUAD-MANAGE-V3: three tabs below lg (Overview, People, Settings); at lg every tile is visible in an 8/4 grid.
const MANAGE_SECTIONS = [
  { id: "overview", label: "Overview" },
  { id: "people", label: "People" },
  { id: "settings", label: "Settings" },
] as const
type ManageSectionId = (typeof MANAGE_SECTIONS)[number]["id"]
const isManageSection = (value: string | null): value is ManageSectionId =>
  MANAGE_SECTIONS.some((section) => section.id === value)
/** Tile each tab scrolls to on desktop, where all tiles are visible. */
const SECTION_ANCHOR: Record<ManageSectionId, string | null> = {
  overview: null,
  people: "manage-applications-title",
  settings: "manage-profile-title",
}
/** V2 ?section= values keep working: they open the matching tab (and tile on desktop). */
const LEGACY_SECTIONS: Record<string, { tab: ManageSectionId; anchor: string }> = {
  info: { tab: "settings", anchor: "manage-profile-title" },
  members: { tab: "people", anchor: "manage-members-title" },
  applications: { tab: "people", anchor: "manage-applications-title" },
  visibility: { tab: "overview", anchor: "manage-visibility-title" },
  danger: { tab: "settings", anchor: "manage-danger-title" },
}
function resolveSection(value: string | null): { tab: ManageSectionId; anchor: string | null } | null {
  if (isManageSection(value)) return { tab: value, anchor: SECTION_ANCHOR[value] }
  if (value && Object.prototype.hasOwnProperty.call(LEGACY_SECTIONS, value)) return LEGACY_SECTIONS[value]
  return null
}
const LG_QUERY = "(min-width: 1024px)"
const TILE = "min-w-0 scroll-mt-28 border-t border-border/60 pt-8 first:border-t-0 first:pt-0 dark:border-white/[0.07]"
const TILE_TITLE = "flex min-w-0 items-center gap-2 text-xl font-bold text-foreground"
const MENU_ITEM = "min-h-11 gap-3 rounded-lg px-3 text-base"
const SUMMARY_PILL =
  "inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-base font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
const roleLabel = (key: string) => ROLE_OPTIONS.find((option) => option.value === key)?.label ?? ""

/** Manage form text stays at 16 px, including the shared label / helper classes used inside. */
const MANAGE_TEXT = "[&_.text-xs]:text-base [&_.text-sm]:text-base [&_label]:text-base"

const DISCORD_LINK_REGEX = /^https:\/\/(discord\.gg\/|discord\.com\/invite\/)/i

function ymdToLocalDate(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number)
  return new Date(y, m - 1, d)
}

type MemberRow = {
  user_id: string
  username: string
  avatar_url: string | null
  target_role: string | null
  discord_username: string | null
}

type TeamManageData = {
  id: string
  user_id: string
  team_name: string
  game_name: string
  description: string
  team_vibe: string | null
  experience_required: string | null
  engine: string
  language: string
  jam_id: string | null
  discord_link: string | null
  jam_start_date: string | null
  jam_end_date: string | null
  created_at: string | null
  jam_completion_xp_claimed?: boolean | null
  /** Optional until the cover columns ship; missing values fall back to engine art. */
  cover_mode?: "engine" | "genre" | null
  game_genre?: string | null
  card_style?: CardStyle | null
  accent_color?: AccentColor | null
  listing_tags?: string[] | null
  looking_for: { role: string; level: string }[]
  members: MemberRow[]
}

type EditableRoleEntry = {
  id: number
  role: string
  level: string
}

type LookingForEntryInput = {
  role?: string | null
  level?: string | null
}

let editableRoleIdCounter = 1

function nextEditableRoleId() {
  return editableRoleIdCounter++
}

/** Same 30-day extension as handleRenewListing, used to preview the new end date. */
function computeRenewedJamEndIso(jamEndDate: string | null | undefined): string {
  const todayYmd = new Date().toISOString().slice(0, 10)
  const currentEndYmd = isoTimestampToDateInput(jamEndDate)
  const baseYmd = currentEndYmd && currentEndYmd > todayYmd ? currentEndYmd : todayYmd
  const baseNoon = new Date(`${baseYmd}T12:00:00.000Z`)
  baseNoon.setUTCDate(baseNoon.getUTCDate() + 30)
    return dateInputToUtcEnd(baseNoon.toISOString().slice(0, 10))
}

export default function TeamManageClient() {
  const params = useParams()
  const router = useRouter()
  const teamId = params.id as string

  const [loading, setLoading] = useState(true)
  // SQUAD-MANAGE-V3: active tab synced with ?section= (replaceState, so no navigation and no refetch).
  const [section, setSection] = useState<ManageSectionId>("overview")
  /** INT-4: name-length errors stay quiet for "too short" until the first save attempt. */
  const [nameCheckShown, setNameCheckShown] = useState(false)
  const pendingAnchorRef = useRef<string | null>(null)
  useEffect(() => {
    const resolved = resolveSection(new URLSearchParams(window.location.search).get("section"))
    if (resolved) {
      setSection(resolved.tab)
      pendingAnchorRef.current = resolved.anchor
      // Canonical value in the URL (members -> people, info -> settings, ...).
      const url = new URL(window.location.href)
      if (resolved.tab === "overview") url.searchParams.delete("section")
      else url.searchParams.set("section", resolved.tab)
      window.history.replaceState(window.history.state, "", url)
    }
    const onPop = () => {
      const next = resolveSection(new URLSearchParams(window.location.search).get("section"))
      setSection(next ? next.tab : "overview")
    }
    window.addEventListener("popstate", onPop)
    return () => window.removeEventListener("popstate", onPop)
  }, [])
  const selectSection = useCallback((next: string) => {
    if (!isManageSection(next)) return
    setSection(next)
    const url = new URL(window.location.href)
    if (next === "overview") url.searchParams.delete("section")
    else url.searchParams.set("section", next)
    window.history.replaceState(window.history.state, "", url)
  }, [])
  const [team, setTeam] = useState<TeamManageData | null>(null)
  const [isOwner, setIsOwner] = useState(false)
  const [removingUserId, setRemovingUserId] = useState<string | null>(null)
  const [sendingDiscordToUserId, setSendingDiscordToUserId] = useState<string | null>(null)
  const [editSaving, setEditSaving] = useState(false)
  const [editForm, setEditForm] = useState({
    team_name: "",
    game_name: "",
    description: "",
    team_vibe: "",
    experience_required: "",
    jam_id: null as string | null,
    jam_start_date: "",
    jam_end_date: "",
    cover_mode: "engine" as SquadCoverMode,
    game_genre: null as string | null,
    card_style: DEFAULT_CARD_STYLE as CardStyle,
    accent_color: DEFAULT_ACCENT_COLOR as AccentColor,
    listing_tags: [] as ListingTagSlug[],
    looking_for: [{ id: nextEditableRoleId(), role: "", level: "" }] as EditableRoleEntry[],
  })
  const [editRolesError, setEditRolesError] = useState("")
  const [discordInput, setDiscordInput] = useState("")
  const [discordSaving, setDiscordSaving] = useState(false)
  const [discordError, setDiscordError] = useState<string | null>(null)
  const [jamXpClaimBusy, setJamXpClaimBusy] = useState(false)
  const [nowMs, setNowMs] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000)
    return () => window.clearInterval(id)
  }, [])
  const [editJamRange, setEditJamRange] = useState<DateRange | undefined>(undefined)
  const [renewListingBusy, setRenewListingBusy] = useState(false)
  const [renewListingDialogOpen, setRenewListingDialogOpen] = useState(false)
  const renewListingButtonRef = useRef<HTMLButtonElement>(null)
  const [deleteTeamDialogOpen, setDeleteTeamDialogOpen] = useState(false)
  const [deleteTeamBusy, setDeleteTeamBusy] = useState(false)
  const [removeMemberId, setRemoveMemberId] = useState<string | null>(null)
  // SQUAD-MANAGE-APPS: pending applications for this squad (same client query as the dashboard inbox).
  const [applications, setApplications] = useState<PendingApplication[]>([])
  const [applicationsLoaded, setApplicationsLoaded] = useState(false)
  const [applicationAction, setApplicationAction] = useState<{ id: string; kind: "accept" | "decline"; username: string } | null>(null)
  const [applicationBusyId, setApplicationBusyId] = useState<string | null>(null)
  const [claimXpDialogOpen, setClaimXpDialogOpen] = useState(false)

  useEffect(() => {
    if (!renewListingDialogOpen) return
    const handlePointerDown = (event: PointerEvent) => {
      if (renewListingBusy) return
      const content = document.getElementById("renew-listing-dialog")
      const target = event.target
      if (content && target instanceof Node && !content.contains(target)) {
        setRenewListingDialogOpen(false)
      }
    }
    document.addEventListener("pointerdown", handlePointerDown)
    return () => document.removeEventListener("pointerdown", handlePointerDown)
  }, [renewListingDialogOpen, renewListingBusy])

  const loadTeam = useCallback(async () => {
    if (!teamId) return
    setLoading(true)
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session?.user) {
        router.push("/dashboard")
        return
      }

      const { data: teamData, error: teamError } = await supabase
        .from("teams")
        .select(
          "id, user_id, team_name, game_name, description, team_vibe, experience_required, engine, language, jam_id, jam_completion_xp_claimed, jam_start_date, jam_end_date, created_at, looking_for, cover_mode, game_genre, card_style, accent_color, listing_tags",
        )
        .eq("id", teamId)
        .single()

      if (teamError || !teamData) {
        toast.error("Squad not found.")
        router.push("/dashboard")
        return
      }

      if (teamData.user_id !== session.user.id) {
        setIsOwner(false)
        setTeam(null)
        setLoading(false)
        return
      }

      setIsOwner(true)

      const { data: membersData } = await supabase
        .from("team_members")
        .select("user_id, role")
        .eq("team_id", teamId)

      const memberUserIds = (membersData ?? []).map(
        (m: { user_id: string; role?: string | null }) => m.user_id,
      )

      const roleByUserId: Record<string, string> = {}
      const senderNameByUserId: Record<string, string> = {}

      const [joinRes, profilesByUserId, discordByUserId, discordLink] = await Promise.all([
        memberUserIds.length > 0
          ? supabase
              .from("join_requests")
              .select("sender_id, sender_name, target_role, status, type")
              .eq("team_id", teamId)
              .eq("status", "accepted")
              .in("sender_id", memberUserIds)
          : Promise.resolve({ data: [] as { sender_id?: string; sender_name?: string; target_role?: string }[] }),
        fetchProfilesMap(memberUserIds),
        fetchTeammateDiscordUsernames(supabase, memberUserIds),
        fetchTeamDiscordLink(supabase, teamId),
      ])

      for (const jr of joinRes.data ?? []) {
        if (jr.sender_id) {
          if (jr.target_role) roleByUserId[jr.sender_id] = jr.target_role
          if (jr.sender_name?.trim()) senderNameByUserId[jr.sender_id] = jr.sender_name.trim()
        }
      }

      const members: MemberRow[] = (membersData ?? []).map(
        (m: { user_id: string; role?: string | null }) => {
          const profile = profilesByUserId[m.user_id]
          const displayName =
            (profile?.username?.trim()) ||
            senderNameByUserId[m.user_id] ||
            "Unknown"

          const membershipRole = (m.role ?? "").trim() || null
          const finalRole = membershipRole ?? roleByUserId[m.user_id] ?? null

          return {
            user_id: m.user_id,
            username: displayName,
            avatar_url: profile?.avatar_url ?? null,
            target_role: finalRole,
            discord_username: discordByUserId[m.user_id]?.trim() || null,
          }
        },
      )

      const td = teamData as TeamManageData & { jam_completion_xp_claimed?: boolean | null }
      setTeam({
        ...teamData,
        discord_link: discordLink,
        jam_start_date: td.jam_start_date ?? null,
        jam_end_date: td.jam_end_date ?? null,
        jam_completion_xp_claimed: td.jam_completion_xp_claimed,
        members,
      })
      setEditForm({
        team_name: teamData.team_name ?? "",
        game_name: teamData.game_name ?? "",
        description: teamData.description ?? "",
        team_vibe: teamData.team_vibe ?? "",
        experience_required: teamData.experience_required ?? "",
        jam_id: (teamData as { jam_id?: string | null }).jam_id ?? null,
        jam_start_date: isoTimestampToDateInput(td.jam_start_date),
        jam_end_date: isoTimestampToDateInput(td.jam_end_date),
        cover_mode: (teamData as { cover_mode?: string | null }).cover_mode === "genre" ? "genre" : "engine",
        game_genre: (teamData as { game_genre?: string | null }).game_genre ?? null,
        card_style: normalizeCardStyle((teamData as { card_style?: unknown }).card_style),
        accent_color: normalizeAccentColor((teamData as { accent_color?: unknown }).accent_color),
        listing_tags: normalizeListingTags((teamData as { listing_tags?: unknown }).listing_tags),
        looking_for:
          (teamData.looking_for ?? []).length > 0
            ? (teamData.looking_for ?? []).map((entry: LookingForEntryInput) => ({
                id: nextEditableRoleId(),
                role: entry.role ?? "",
                level: entry.level ?? "",
              }))
            : [{ id: nextEditableRoleId(), role: "", level: "" }],
      })
      setEditJamRange(
        td.jam_start_date && td.jam_end_date
          ? {
              from: ymdToLocalDate(isoTimestampToDateInput(td.jam_start_date)),
              to: ymdToLocalDate(isoTimestampToDateInput(td.jam_end_date)),
            }
          : undefined,
      )
      setEditRolesError("")
      setDiscordInput(discordLink ?? "")
      setDiscordError(null)
    } catch (err) {
      toast.error("Error loading squad.", {
        description: err instanceof Error ? err.message : "Please try again.",
      })
      router.push("/dashboard")
    } finally {
      setLoading(false)
    }
  }, [teamId, router])

  useEffect(() => {
    void loadTeam()
  }, [loadTeam])

  const loadApplications = useCallback(async () => {
    if (!teamId) return
    const { data, error } = await supabase
      .from("join_requests")
      .select("id, sender_id, sender_name, target_role, message, created_at")
      .eq("team_id", teamId)
      .eq("status", "pending")
      .eq("type", "application")
      .order("created_at", { ascending: false })
    if (error) {
      setApplicationsLoaded(true)
      return
    }
    const rows = (data ?? []) as {
      id: string
      sender_id: string | null
      sender_name: string | null
      target_role: string | null
      message: string | null
      created_at: string
    }[]
    const profiles = await fetchProfilesMap(rows.map((r) => r.sender_id).filter((id): id is string => Boolean(id)))
    setApplications(
      rows.map((r) => {
        const profile = r.sender_id ? profiles[r.sender_id] : undefined
        return {
          id: r.id,
          username: profile?.username || r.sender_name?.trim() || "A jammer",
          avatarUrl: profile?.avatar_url ?? null,
          role: r.target_role,
          message: r.message?.trim() || null,
          createdAt: r.created_at,
        }
      }),
    )
    setApplicationsLoaded(true)
  }, [teamId])

  useEffect(() => {
    void loadApplications()
  }, [loadApplications])

  const handleConfirmApplicationAction = async () => {
    const action = applicationAction
    setApplicationAction(null)
    if (!action) return
    setApplicationBusyId(action.id)
    try {
      if (action.kind === "accept") {
        const result = await acceptJoinApplication(action.id)
        if (!result.success) {
          toast.error("Could not accept the application.", { description: result.error })
          return
        }
        if (result.ownerGamification && gamificationRewardHasToast(result.ownerGamification)) {
          showGamificationRewards("TEAM_ROSTER_COMPLETE", result.ownerGamification)
        }
        toast.success("Application accepted!", { description: `${action.username} joined your squad.` })
        await loadTeam()
      } else {
        // Same steps as the dashboard inbox: reject the row, then read-state and applicant notification.
        const { error } = await supabase.from("join_requests").update({ status: "rejected" }).eq("id", action.id)
        if (error) {
          toast.error("Could not decline the application.", { description: error.message })
          return
        }
        void markNotificationsReadForJoinRequest(action.id)
        void notifyApplicantDeclined(action.id)
        toast.success("Application declined.")
      }
      await loadApplications()
    } finally {
      setApplicationBusyId(null)
    }
  }

  const editSnapshot = unsavedChangesSnapshot({
    team_name: editForm.team_name,
    game_name: editForm.game_name,
    description: editForm.description,
    team_vibe: editForm.team_vibe,
    experience_required: editForm.experience_required,
    jam_id: editForm.jam_id,
    jam_start_date: editForm.jam_start_date,
    jam_end_date: editForm.jam_end_date,
    cover_mode: editForm.cover_mode,
    game_genre: editForm.game_genre,
    card_style: editForm.card_style,
    accent_color: editForm.accent_color,
    listing_tags: editForm.listing_tags,
    looking_for: editForm.looking_for.map((entry) => ({ role: entry.role, level: entry.level })),
  })
  const [editBaseline, setEditBaseline] = useState<string | null>(null)
  const [editLoadedKey, setEditLoadedKey] = useState<string | null>(null)
  useEffect(() => {
    if (loading || !team) return
    const key = teamId ?? "team"
    if (editLoadedKey !== key) {
      setEditLoadedKey(key)
      setEditBaseline(editSnapshot)
    }
  }, [loading, team, teamId, editSnapshot, editLoadedKey])
  const editDirty = editBaseline !== null && editSnapshot !== editBaseline
  useUnsavedChangesGuard(editDirty)

  // Deep link on desktop (all tiles visible): scroll to the tile once the squad has loaded.
  useEffect(() => {
    if (loading || !team) return
    const anchor = pendingAnchorRef.current
    if (!anchor) return
    pendingAnchorRef.current = null
    if (!window.matchMedia(LG_QUERY).matches) return
    requestAnimationFrame(() => document.getElementById(anchor)?.scrollIntoView({ block: "start" }))
  }, [loading, team])


  const handleRemoveMember = async (userId: string) => {
    setRemovingUserId(userId)
    try {
      const { error: deleteError } = await supabase
        .from("team_members")
        .delete()
        .eq("team_id", teamId)
        .eq("user_id", userId)

      if (deleteError) {
        toast.error("Could not remove member.", { description: deleteError.message })
        return
      }

      const { error: updateError } = await supabase
        .from("join_requests")
        .update({ status: "rejected" })
        .eq("team_id", teamId)
        .eq("sender_id", userId)
        .eq("type", "application")

      if (updateError) {
        toast.error("Member removed but status sync failed.", {
          description: updateError.message,
        })
      }

      setTeam((prev) =>
        prev ? { ...prev, members: prev.members.filter((m) => m.user_id !== userId) } : null
      )

      void notifyPlayerKicked(teamId, userId)

      toast.success("Member removed.", {
        description: "The slot is now available for new applicants.",
      })
    } catch (err) {
      toast.error("An error occurred.", {
        description: err instanceof Error ? err.message : "Please try again.",
      })
    } finally {
      setRemovingUserId(null)
    }
  }

  const handleClaimJamCompletionXp = async () => {
    if (!teamId) {
      return
    }
    setJamXpClaimBusy(true)
    try {
      const result = await claimTeamJamCompletedXp(teamId)
      if (!result.success) {
        toast.error("Could not claim reward.", { description: result.error })
        return
      }
      setTeam((prev) => (prev ? { ...prev, jam_completion_xp_claimed: true } : prev))
      if (result.gamification && gamificationRewardHasToast(result.gamification)) {
        showGamificationRewards("TEAM_COMPLETED", result.gamification)
      } else {
        toast.success("Rewards claimed!")
      }
    } catch (err) {
      toast.error("Something went wrong.", {
        description: err instanceof Error ? err.message : "Try again later.",
      })
    } finally {
      setJamXpClaimBusy(false)
    }
  }

  const handleSendDiscordLink = async (userId: string) => {
    if (!team?.discord_link) {
      toast.error("No Discord link configured for this squad.", {
        description: "You can set one on this Manage squad page.",
      })
      return
    }

    setSendingDiscordToUserId(userId)
    try {
      const result = await notifyMemberDiscordLink(teamId, userId)
      if (!result.success) {
        toast.error("Could not send Discord link.", { description: result.error })
        return
      }
      toast.success("Discord link sent.", {
        description: "The member has received the Discord invite by email.",
      })
    } catch (err) {
      toast.error("Could not send Discord link.", {
        description: err instanceof Error ? err.message : "Please try again.",
      })
    } finally {
      setSendingDiscordToUserId(null)
    }
  }

  const addEditableRole = () => {
    setEditRolesError("")
    setEditForm((prev) => ({
      ...prev,
      looking_for: [...prev.looking_for, { id: nextEditableRoleId(), role: "", level: "" }],
    }))
  }

  const removeEditableRole = (id: number) => {
    setEditRolesError("")
    setEditForm((prev) => {
      if (prev.looking_for.length <= 1) return prev
      return { ...prev, looking_for: prev.looking_for.filter((entry) => entry.id !== id) }
    })
  }

  const updateEditableRole = (id: number, field: "role" | "level", value: string) => {
    setEditRolesError("")
    setEditForm((prev) => ({
      ...prev,
      looking_for: prev.looking_for.map((entry) =>
        entry.id === id ? { ...entry, [field]: value } : entry,
      ),
    }))
  }

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const teamNameError = nameLengthError(editForm.team_name, TEAM_NAME_LIMITS, true)
    const gameNameError = nameLengthError(editForm.game_name, GAME_NAME_LIMITS, true)
    if (teamNameError || gameNameError) {
      setNameCheckShown(true)
      document.getElementById(teamNameError ? "team_name" : "game_name")?.focus()
      return
    }
    setEditSaving(true)
    try {
      const namedLookingFor = editForm.looking_for.filter((entry) => entry.role)
      const cleanLookingFor = editForm.looking_for.filter((entry) => entry.role && entry.level)
      if (namedLookingFor.length > 0 && cleanLookingFor.length < namedLookingFor.length) {
        const levelMessage = "Please select an experience level for each role you are looking for."
        setEditRolesError(levelMessage)
        toast.error("Please complete squad requirements.", { description: levelMessage })
        return
      }
      if (cleanLookingFor.length < 1) {
        setEditRolesError("Please select at least one role you are looking for.")
        toast.error("Please complete squad requirements.", {
          description: "At least one role is required.",
        })
        return
      }

      const currentFilledRoleKeys = team?.members
        .map((m) => (m.target_role ?? "").trim().toLowerCase())
        .filter(Boolean) as string[]
      const currentFilledCountByKey: Record<string, number> = {}
      for (const roleKey of currentFilledRoleKeys) {
        currentFilledCountByKey[roleKey] = (currentFilledCountByKey[roleKey] ?? 0) + 1
      }
      const nextCountByKey: Record<string, number> = {}
      for (const entry of cleanLookingFor) {
        const roleKey = entry.role.trim().toLowerCase()
        nextCountByKey[roleKey] = (nextCountByKey[roleKey] ?? 0) + 1
      }
      const removedFilledRole = Object.entries(currentFilledCountByKey).find(([roleKey, filledCount]) => {
        const nextCount = nextCountByKey[roleKey] ?? 0
        return nextCount < filledCount
      })
      if (removedFilledRole) {
        toast.error("Cannot remove a filled role.", {
          description: "Remove or reassign the member first, then update roles.",
        })
        return
      }

      const jamDates = validateOptionalJamYmd(editForm.jam_start_date, editForm.jam_end_date)
      if (!jamDates.ok) {
        toast.error(jamDates.message)
        return
      }
      const jamYmd = jamDates.ymd

      const result = await updateTeamJamListing({
        teamId,
        teamName: editForm.team_name.trim(),
        gameName: editForm.game_name.trim(),
        description: editForm.description.trim(),
        teamVibe: editForm.team_vibe || null,
        experienceRequired:
          editForm.experience_required && editForm.experience_required !== "any"
            ? editForm.experience_required
            : null,
        lookingFor: cleanLookingFor,
        jamId: editForm.jam_id || null,
        jamStartDate: jamYmd ? dateInputToUtcStart(jamYmd.start) : undefined,
        jamEndDate: jamYmd ? dateInputToUtcEnd(jamYmd.end) : undefined,
        coverMode: editForm.cover_mode === "genre" && editForm.game_genre ? "genre" : "engine",
        gameGenre: (editForm.cover_mode === "genre" ? editForm.game_genre : null) as Parameters<typeof updateTeamJamListing>[0]["gameGenre"],
        cardStyle: editForm.card_style,
        accentColor: editForm.accent_color,
        listingTags: editForm.listing_tags,
      })

      if (!result.success) {
        toast.error("Could not update the squad.", { description: result.error })
        return
      }

      const jamStartIso = jamYmd ? dateInputToUtcStart(jamYmd.start) : null
      const jamEndIso = jamYmd ? dateInputToUtcEnd(jamYmd.end) : null
      setTeam((prev) =>
        prev
          ? {
              ...prev,
              team_name: editForm.team_name.trim(),
              game_name: editForm.game_name.trim(),
              description: editForm.description.trim(),
              team_vibe: editForm.team_vibe || null,
              experience_required:
                editForm.experience_required && editForm.experience_required !== "any"
                  ? editForm.experience_required
                  : null,
              looking_for: cleanLookingFor,
              jam_id: editForm.jam_id || null,
              jam_start_date: jamStartIso,
              jam_end_date: jamEndIso,
              cover_mode: editForm.cover_mode === "genre" && editForm.game_genre ? "genre" : "engine",
              game_genre: editForm.cover_mode === "genre" ? editForm.game_genre : null,
              card_style: editForm.card_style,
              accent_color: editForm.accent_color,
              listing_tags: editForm.listing_tags,
            }
          : null
      )
      setEditBaseline(editSnapshot)
      toast.success("Squad updated.", { description: "Your changes have been saved." })
    } catch (err) {
      toast.error("An error occurred.", {
        description: err instanceof Error ? err.message : "Please try again.",
      })
    } finally {
      setEditSaving(false)
    }
  }

  const handleRenewListing = async () => {
    if (!team) return
    const newEnd = computeRenewedJamEndIso(team.jam_end_date)
    const newExpiresAt = endOfUtcCalendarDayIso(newEnd)
    if (!newExpiresAt) {
      toast.error("Could not renew listing.", { description: "Invalid date." })
      return
    }
    const dateInputEnd = isoTimestampToDateInput(newEnd)
    setRenewListingBusy(true)
    try {
      const { error } = await supabase
        .from("teams")
        .update({ jam_end_date: newEnd, expires_at: newExpiresAt })
        .eq("id", teamId)
      if (error) {
        toast.error("Could not renew listing.", { description: error.message })
        return
      }
      setTeam((prev) => (prev ? { ...prev, jam_end_date: newEnd } : null))
      setEditForm((p) => ({ ...p, jam_end_date: dateInputEnd }))
      toast.success("Listing renewed.", {
        description: "Your jam end date was extended by 30 days; the listing stays in sync.",
      })
      setRenewListingDialogOpen(false)
    } catch (err) {
      toast.error("An error occurred.", {
        description: err instanceof Error ? err.message : "Please try again.",
      })
    } finally {
      setRenewListingBusy(false)
    }
  }

  const handleConfirmDeleteTeam = async () => {
    setDeleteTeamBusy(true)
    try {
      const { error } = await supabase.from("teams").delete().eq("id", teamId)
      if (error) {
        toast.error("Could not delete the squad.", { description: error.message })
        return
      }
      setDeleteTeamDialogOpen(false)
      toast.success("Squad deleted.")
      router.push("/dashboard")
    } catch (err) {
      toast.error("An error occurred.", {
        description: err instanceof Error ? err.message : "Please try again.",
      })
    } finally {
      setDeleteTeamBusy(false)
    }
  }

  const handleDiscordSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setDiscordError(null)
    const trimmed = discordInput.trim()

    if (trimmed && !DISCORD_LINK_REGEX.test(trimmed)) {
      setDiscordError(
        "The link must start with https://discord.gg/ or https://discord.com/invite/",
      )
      return
    }

    setDiscordSaving(true)
    try {
      const result = await updateTeamDiscordLink(teamId, trimmed || null)

      if (!result.success) {
        toast.error("Could not update Discord link.", { description: result.error })
        return
      }

      setTeam((prev) =>
        prev
          ? {
              ...prev,
              discord_link: result.nextLink,
            }
          : prev,
      )
      router.refresh()

      // One notification per member only when the invite actually changed.
      if (result.changed && result.nextLink && team?.team_name) {
        void notifyTeamDiscordUpdated(teamId)
      }

      toast.success("Discord link updated.", {
        description: trimmed
          ? "Members can now join your squad's Discord."
          : "Discord link removed from this squad.",
      })
    } catch (err) {
      toast.error("An error occurred.", {
        description: err instanceof Error ? err.message : "Please try again.",
      })
    } finally {
      setDiscordSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-dvh flex-col bg-background">
        <Navbar />
        <div className="flex flex-1 flex-col items-center justify-center gap-3">
          <LoaderCircle className="size-6 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">Loading…</p>
        </div>
      </div>
    )
  }

  if (!isOwner || !team) {
    return (
      <div className="flex min-h-dvh flex-col bg-background">
        <Navbar />
        <MainRegion className="flex-1 px-4 py-16 lg:px-6">
          <div className="mx-auto flex max-w-2xl flex-col items-start gap-4 border-l-2 border-destructive/60 py-2 pl-5">
            <IconTile icon={TriangleAlert} tone="destructive" />
            <h1 className="text-2xl font-extrabold text-foreground">Access denied</h1>
            <p className="text-base text-muted-foreground">
              Only the squad owner can manage this squad.
            </p>
            <Button asChild variant="outline" className="min-h-11 gap-2 rounded-xl">
              <Link href="/dashboard">
                <ArrowLeft className="size-4" />
                Back to dashboard
              </Link>
            </Button>
          </div>
        </MainRegion>
      </div>
    )
  }

  const jamStatus = getJamListingStatus(team.jam_start_date, team.jam_end_date, {
    createdAtIso: team.created_at,
    nowMs,
  })
  const renewedUntil = team.jam_end_date ? formatJamCalendarDate(team.jam_end_date) : null
  // Seats: owner + members over owner + open roles (same rule as V2).
  const seatsTaken = 1 + team.members.length
  const seatsTotal = Math.max(seatsTaken, 1 + team.looking_for.length)
  const pendingCount = applicationsLoaded ? applications.length : 0
  // Same rule as the squad space banner: no real description or no Discord link.
  const profileIncomplete = (team.description ?? "").trim().length < 10 || !(team.discord_link ?? "").trim()
  // Open seats: looking_for roles not yet covered by a member with that role.
  const filledByRole: Record<string, number> = {}
  for (const member of team.members) {
    const key = (member.target_role ?? "").trim().toLowerCase()
    if (key) filledByRole[key] = (filledByRole[key] ?? 0) + 1
  }
  const unfilledRoles: string[] = []
  for (const entry of team.looking_for) {
    const key = (entry.role ?? "").trim().toLowerCase()
    if (key && (filledByRole[key] ?? 0) > 0) filledByRole[key] -= 1
    else unfilledRoles.push(key)
  }
  const openSeatCount = seatsTotal - seatsTaken
  const openSeatRoles = Array.from({ length: openSeatCount }, (_, index) => unfilledRoles[index] ?? "")
  const openRoleNames = Array.from(new Set(openSeatRoles.map(roleLabel).filter(Boolean)))
  const jamEndMs = team.jam_end_date ? Date.parse(team.jam_end_date) : Number.NaN
  const jamStartMs = team.jam_start_date ? Date.parse(team.jam_start_date) : Number.NaN
  const daysLeft = Number.isFinite(jamEndMs) && jamEndMs > nowMs ? Math.max(1, Math.ceil((jamEndMs - nowMs) / 86_400_000)) : null
  const jamProgress =
    Number.isFinite(jamStartMs) && Number.isFinite(jamEndMs) && jamEndMs > jamStartMs && nowMs >= jamStartMs && nowMs <= jamEndMs
      ? Math.round(((nowMs - jamStartMs) / (jamEndMs - jamStartMs)) * 100)
      : null
  const manageSections = MANAGE_SECTIONS.map((item) =>
    item.id === "people" && pendingCount > 0 ? { ...item, count: pendingCount } : item,
  )
  /** Summary pills: open the tab below lg (and focus it); on desktop scroll to the tile. */
  const openSection = (target: ManageSectionId, anchor: string) => {
    selectSection(target)
    requestAnimationFrame(() => {
      if (window.matchMedia(LG_QUERY).matches) document.getElementById(anchor)?.scrollIntoView({ behavior: "smooth", block: "start" })
      else document.getElementById(manageTabId(target))?.focus()
    })
  }
  const panelClass = (id: ManageSectionId) =>
    cn(
      "grid grid-cols-[minmax(0,1fr)] gap-4 rounded-3xl outline-none focus-visible:ring-2 focus-visible:ring-ring lg:contents",
      section !== id && "max-lg:hidden",
    )

  return (
    <div className="flex min-h-dvh flex-col">
      <Navbar />
      <MainRegion className={cn("flex-1", MANAGE_TEXT)}>
        <div className="mx-auto w-full pb-8 lg:pb-12">
          <ManageHeader
            teamId={team.id}
            name={team.team_name}
            status={jamStatus ? <JamStatusBadge status={squadStatus(jamStatus)} /> : null}
            meta={
              <>
                <span className="min-w-0 text-base font-semibold text-teal [overflow-wrap:anywhere]">{team.game_name}</span>
                <JamDatesChip
                  jamStartDate={team.jam_start_date}
                  jamEndDate={team.jam_end_date}
                  createdAt={team.created_at}
                  wrapLabel
                />
              </>
            }
            summary={
              <ul aria-label="Squad summary" className="flex flex-wrap gap-2">
                <li>
                  <button
                    type="button"
                    onClick={() => openSection("overview", "manage-seats-title")}
                    className={cn(SUMMARY_PILL, "bg-muted text-foreground hover:bg-muted/70")}
                  >
                    {seatsTaken}/{seatsTotal} {seatsTotal === 1 ? "seat" : "seats"}
                  </button>
                </li>
                {pendingCount > 0 ? (
                  <li>
                    <button
                      type="button"
                      onClick={() => openSection("people", "manage-applications-title")}
                      className={cn(SUMMARY_PILL, "bg-pink font-bold text-pink-foreground hover:bg-pink/85")}
                    >
                      {pendingCount} to review
                    </button>
                  </li>
                ) : null}
                {daysLeft !== null ? (
                  <li>
                    <button
                      type="button"
                      onClick={() => openSection("overview", "manage-visibility-title")}
                      className={cn(SUMMARY_PILL, "bg-muted text-foreground hover:bg-muted/70")}
                    >
                      {daysLeft === 1 ? "1 day left" : `${daysLeft} days left`}
                    </button>
                  </li>
                ) : null}
              </ul>
            }
          />

          {/* Below lg: sticky v4 tabs (INT-4), one tab at a time. At lg the tabs are hidden and every tile shows. */}
          <div className="sticky top-[calc(4rem+env(safe-area-inset-top,0px))] z-20 -mx-4 bg-background px-4 lg:hidden">
            <ManageSectionTabs sections={manageSections} value={section} onChange={selectSection} />
          </div>

          {/* MANAGE-V3-FIT: two independent column stacks at lg (left 8: applications, members, profile;
              right 4: seats, visibility, Discord + danger). Below lg the column wrappers are display:contents,
              so the tiles are items of this one-column grid, in DOM order, and each tab hides the others. */}
          <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-8 lg:mt-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-start lg:gap-10">
            {/* Left column at lg. */}
            <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-8">
            <div id={managePanelId("people")} role="tabpanel" aria-labelledby={manageTabId("people")} tabIndex={0} className={panelClass("people")}>
              <section aria-labelledby="manage-applications-title" className={TILE}>
                <div className="flex items-center justify-between gap-3">
                  <h2 id="manage-applications-title" className={TILE_TITLE}>
                    <Inbox className="size-5 shrink-0 text-pink-text" aria-hidden />
                    Applications to review
                  </h2>
                  {pendingCount > 0 ? (
                    <span className="inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-full bg-pink px-3 text-base font-bold tabular-nums text-pink-foreground">
                      {pendingCount}
                    </span>
                  ) : null}
                </div>
                {!applicationsLoaded ? (
                  <p className="mt-4 text-base text-muted-foreground" role="status">
                    Loading applications…
                  </p>
                ) : applications.length === 0 ? (
                  <p className="mt-3 flex items-start gap-2 text-base text-muted-foreground">
                    <Inbox className="mt-0.5 size-5 shrink-0" aria-hidden />
                    <span>No pending applications yet.</span>
                  </p>
                ) : (
                  <ul
                    aria-labelledby="manage-applications-title"
                    className="scroll-styled mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-3 lg:grid lg:grid-cols-2 lg:overflow-visible lg:pb-0"
                  >
                    {applications.map((application) => {
                      const roleKey = (application.role ?? "").trim().toLowerCase()
                      const roleValue = roleKey ? (ROLE_STYLES[roleKey] ? roleKey : "other") : ""
                      const busy = applicationBusyId === application.id
                      return (
                        <li
                          key={application.id}
                          className={cn(
                            "flex min-w-0 shrink-0 snap-center flex-col gap-3 rounded-xl border border-border/60 bg-card/50 p-4 dark:border-white/[0.07] lg:w-auto",
                            applications.length > 1 ? "w-[84%] sm:w-[60%]" : "w-full",
                          )}
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <UserAvatar src={application.avatarUrl} fallbackName={application.username} size="md" decorative />
                            <div className="min-w-0 space-y-1">
                              <p className="line-clamp-2 text-base font-bold text-foreground [overflow-wrap:anywhere]">{application.username}</p>
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-base text-muted-foreground">
                                {roleValue ? <TagLabel kind="role" value={roleValue} size="xs" wrap /> : <span>No role specified</span>}
                                <time dateTime={application.createdAt}>{format(new Date(application.createdAt), "d MMM yyyy")}</time>
                              </div>
                            </div>
                          </div>
                          {application.message ? (
                            <p className="whitespace-pre-line text-base text-foreground [overflow-wrap:anywhere]">{application.message}</p>
                          ) : (
                            <p className="text-base text-muted-foreground">No message.</p>
                          )}
                          <div className="mt-auto grid grid-cols-2 gap-2">
                            <Button
                              className="min-h-11 gap-2 rounded-xl text-base font-bold"
                              onClick={() => setApplicationAction({ id: application.id, kind: "accept", username: application.username })}
                              disabled={busy}
                            >
                              {busy ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : <UserRoundCheck className="size-5" aria-hidden />}
                              Accept
                            </Button>
                            <Button
                              variant="outline"
                              className="min-h-11 gap-2 rounded-xl border-control-border text-base font-bold"
                              onClick={() => setApplicationAction({ id: application.id, kind: "decline", username: application.username })}
                              disabled={busy}
                            >
                              <UserRoundX className="size-5" aria-hidden />
                              Decline
                            </Button>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </section>

              <section aria-labelledby="manage-members-title" className={TILE}>
                <h2 id="manage-members-title" className={TILE_TITLE}>
                  <UsersRound className="size-5 shrink-0 text-primary" aria-hidden />
                  Members
                  <span className="text-base font-normal tabular-nums text-muted-foreground">{team.members.length}</span>
                </h2>
                {team.members.length === 0 && openSeatCount === 0 ? (
                  <p className="mt-4 text-base text-muted-foreground">No members yet. Accept an application to fill a seat.</p>
                ) : (
                  <ul className="mt-4 flex flex-col divide-y divide-border/60 border-y border-border/60 dark:divide-white/[0.07] dark:border-white/[0.07]">
                    {team.members.length === 0 ? (
                      <li className="py-4 text-base text-muted-foreground">No members yet. Accept an application to fill a seat.</li>
                    ) : null}
                    {team.members.map((member) => {
                      const roleKey = (member.target_role ?? "").trim().toLowerCase()
                      const busy = removingUserId === member.user_id || sendingDiscordToUserId === member.user_id
                      const detail = [roleLabel(roleKey) || (roleKey ? "Other role" : ""), member.discord_username ? `Discord: ${member.discord_username}` : ""]
                        .filter(Boolean)
                        .join(" · ")
                      return (
                        <li key={member.user_id} className="flex min-h-16 min-w-0 items-center gap-3 px-2 py-3 transition-colors hover:bg-muted/40 motion-reduce:transition-none">
                          <UserAvatar src={member.avatar_url} fallbackName={member.username ?? "?"} size="xs" decorative />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-base font-bold text-foreground">{member.username}</p>
                            {detail ? <p className="truncate text-base text-muted-foreground">{detail}</p> : null}
                          </div>
                          <DropdownMenu modal={false}>
                            <DropdownMenuTrigger asChild>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={`Actions for ${member.username}`}
                                disabled={busy}
                                className="size-11 shrink-0 rounded-xl text-muted-foreground hover:text-foreground"
                              >
                                {busy ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : <Ellipsis className="size-6" aria-hidden />}
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="min-w-56 rounded-xl p-1">
                              <DropdownMenuItem asChild className={MENU_ITEM}>
                                <Link prefetch={false} href={`/jammer/${member.user_id}`}>
                                  <UserRound className="size-5" aria-hidden />
                                  View profile
                                </Link>
                              </DropdownMenuItem>
                              {team.discord_link ? (
                                <DropdownMenuItem className={MENU_ITEM} onSelect={() => void handleSendDiscordLink(member.user_id)}>
                                  <MessageCircle className="size-5" aria-hidden />
                                  Send Discord link
                                </DropdownMenuItem>
                              ) : null}
                              <DropdownMenuSeparator />
                              <DropdownMenuItem variant="destructive" className={MENU_ITEM} onSelect={() => setRemoveMemberId(member.user_id)}>
                                <UserRoundMinus className="size-5" aria-hidden />
                                Remove from squad
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </li>
                      )
                    })}
                    {/* MANAGE-V3-FIT: discreet open-seat rows (same count as the Seats tile). */}
                    {openSeatRoles.map((role, index) => (
                      <li
                        key={`member-open-${index}`}
                        className="flex min-h-16 min-w-0 items-center gap-3 px-2 py-3 text-muted-foreground"
                      >
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-dashed border-border">
                          <Plus className="size-4" aria-hidden />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-base font-semibold">Open seat</p>
                          {roleLabel(role) ? <p className="truncate text-base">{roleLabel(role)}</p> : null}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            {/* Squad profile (Settings tab): last tile of the left column at lg.
                It is the Settings tabpanel on its own (the Discord + danger rail is in the right column). */}
            <section
              id={managePanelId("settings")}
              role="tabpanel"
              aria-labelledby={manageTabId("settings")}
              tabIndex={0}
              className={cn(TILE, "outline-none focus-visible:ring-2 focus-visible:ring-ring", section !== "settings" && "max-lg:hidden")}
            >
              <h2 id="manage-profile-title" className={TILE_TITLE}>
                  <Pencil className="size-5 shrink-0 text-primary" aria-hidden />
                  Squad profile
                </h2>
                <p className="mt-1 max-w-prose text-base text-muted-foreground">What jammers see on your listing and in the squad space.</p>
                {profileIncomplete ? (
                  <p className="mt-4 flex items-start gap-2 border-l-2 border-primary bg-primary/5 px-4 py-3 text-base text-foreground">
                    <CircleAlert className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                    Add a description and a Discord link so jammers know what you are building.
                  </p>
                ) : null}
                <div className="mt-5">
                  <form onSubmit={handleEditSubmit} className="space-y-6">
                    <div className="grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-6 lg:grid-cols-2">
                      <div className="min-w-0">
                      <div className="space-y-2">
                        <Label htmlFor="team_name">Squad name</Label>
                        <Input
                          id="team_name" name="team_name" type="text" autoComplete="off"
                          value={editForm.team_name}
                          aria-invalid={nameLengthError(editForm.team_name, TEAM_NAME_LIMITS, nameCheckShown) ? true : undefined}
                          aria-describedby={nameDescribedBy("team_name")}
                          onChange={(e) =>
                            setEditForm((prev) => ({ ...prev, team_name: e.target.value }))
                          }
                          placeholder="e.g. The Pixel Knights…"
                          className="min-h-11 rounded-xl text-base"
                          required
                        />
                        <NameLengthHint
                          id="team_name"
                          value={editForm.team_name}
                          limit={TEAM_NAME_LIMITS}
                          error={nameLengthError(editForm.team_name, TEAM_NAME_LIMITS, nameCheckShown)}
                        />
                      </div>
                      </div>
                      <div className="min-w-0">
                      <div className="space-y-2">
                        <Label htmlFor="game_name">Game jam name</Label>
                        <Input
                          id="game_name" name="game_name" type="text" autoComplete="off"
                          value={editForm.game_name}
                          aria-invalid={nameLengthError(editForm.game_name, GAME_NAME_LIMITS, nameCheckShown) ? true : undefined}
                          aria-describedby={nameDescribedBy("game_name")}
                          onChange={(e) =>
                            setEditForm((prev) => ({ ...prev, game_name: e.target.value }))
                          }
                          placeholder="e.g. Ludum Dare 57…"
                          className="min-h-11 rounded-xl text-base"
                          required
                        />
                        <NameLengthHint
                          id="game_name"
                          value={editForm.game_name}
                          limit={GAME_NAME_LIMITS}
                          error={nameLengthError(editForm.game_name, GAME_NAME_LIMITS, nameCheckShown)}
                        />
                      </div>
                      </div>
                      <div className="min-w-0 lg:col-span-2">
                      <div className="space-y-2">
                        <Label>Itch.io jam (optional)</Label>
                        <JamSearchSelector
                          value={editForm.jam_id}
                          onValueChange={(jamId) =>
                            setEditForm((prev) => ({ ...prev, jam_id: jamId }))
                          }
                          activeOnly={true}
                        />
                      </div>
                      </div>
                      <div className="min-w-0 lg:col-span-2">
                      <DateRangeField
                        label="Jam date range"
                        value={editJamRange}
                        onChange={(r) => {
                          setEditJamRange(r)
                          setEditForm((p) => ({
                            ...p,
                            jam_start_date: r?.from ? format(r.from, "yyyy-MM-dd") : "",
                            jam_end_date: r?.to ? format(r.to, "yyyy-MM-dd") : "",
                          }))
                        }}
                        placeholder="Choose jam start and end dates"
                        drawerTitle="When does your jam run?"
                        dateFormat="long"
                        numberOfMonthsDesktop={1}
                        helperText={`Jam dates are optional. Leave them empty to show ${FLEXIBLE_DATES_LABEL} on your listing. If you set a range, the end date controls when the squad is archived.`}
                      />
                      </div>
                      <div className="min-w-0 lg:col-span-2">
                      <div className="space-y-2">
                        <Label htmlFor="description">Description</Label>
                        <Textarea
                          id="description" name="description" autoComplete="off"
                          value={editForm.description}
                          onChange={(e) =>
                            setEditForm((prev) => ({ ...prev, description: e.target.value }))
                          }
                          placeholder="Tell people about your project…"
                          rows={4}
                          className="min-h-11 rounded-xl text-base"
                          required
                        />
                      </div>
                      </div>
                      <div className="min-w-0 lg:col-span-2">
                        <ListingStylePicker
                          cardStyle={editForm.card_style}
                          accentColor={editForm.accent_color}
                          listingTags={editForm.listing_tags}
                          onCardStyleChange={(style) => setEditForm((prev) => ({ ...prev, card_style: style }))}
                          onAccentColorChange={(accent) => setEditForm((prev) => ({ ...prev, accent_color: accent }))}
                          onListingTagsChange={(tags) => setEditForm((prev) => ({ ...prev, listing_tags: tags }))}
                          previewTitle={editForm.team_name}
                          previewJam={editForm.game_name}
                          previewEngine={team?.engine ?? ""}
                          previewCoverMode={editForm.cover_mode}
                          previewGameGenre={editForm.game_genre}
                          previewArtKey={team?.id ?? teamId}
                          coverPicker={
                            <CoverArtworkPicker
                              artKey={team?.id ?? teamId}
                              engine={team?.engine ?? ""}
                              coverMode={editForm.cover_mode}
                              gameGenre={editForm.game_genre}
                              onCoverModeChange={(mode) =>
                                setEditForm((prev) => ({
                                  ...prev,
                                  cover_mode: mode,
                                  game_genre: mode === "genre" && !prev.game_genre ? "platformer" : prev.game_genre,
                                }))
                              }
                              onGameGenreChange={(genre) => setEditForm((prev) => ({ ...prev, game_genre: genre }))}
                              className="border-t-0 pt-0"
                            />
                          }
                        />
                      </div>
                      <div className="min-w-0">
                      <div className="space-y-2">
                        <Label>Jam style</Label>
                        <Select
                          value={editForm.team_vibe || "any"}
                          onValueChange={(v) =>
                            setEditForm((prev) => ({
                              ...prev,
                              team_vibe: v === "any" ? "" : v,
                            }))
                          }
                        >
                          <SelectTrigger className="min-h-11 w-full rounded-xl text-base">
                            <SelectValue placeholder="Select vibe" />
                          </SelectTrigger>
                          <SelectContent className="rounded-xl">
                            <SelectItem value="any" className="text-base">Any</SelectItem>
                            {JAM_STYLE_OPTIONS.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value} className="text-base">
                                <span className="inline-flex min-w-0 items-center gap-2">
                                  <TagMark kind="style" value={opt.value} size="xs" />
                                  <span className="truncate">{opt.label}</span>
                                </span>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      </div>
                      <div className="min-w-0">
                      <div className="space-y-2">
                        <Label>Experience required</Label>
                        <Select
                          value={editForm.experience_required || "any"}
                          onValueChange={(v) =>
                            setEditForm((prev) => ({
                              ...prev,
                              experience_required: v === "any" ? "" : v,
                            }))
                          }
                        >
                          <SelectTrigger className="min-h-11 w-full rounded-xl text-base">
                            <SelectValue placeholder="Select level" />
                          </SelectTrigger>
                          <SelectContent className="rounded-xl">
                            <SelectItem value="any" className="text-base">Any level</SelectItem>
                            {EXPERIENCE_OPTIONS.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value} className="text-base">
                                <span className="inline-flex min-w-0 items-center gap-2">
                                  <TagMark kind="level" value={opt.value} size="xs" />
                                  <span className="truncate">{opt.label}</span>
                                </span>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      </div>
                      <div className="min-w-0 lg:col-span-2">
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <Label>Roles needed</Label>
                          <span className="text-xs text-muted-foreground">
                            {editForm.looking_for.length} role{editForm.looking_for.length > 1 ? "s" : ""}
                          </span>
                        </div>
                        <div className="flex flex-col gap-3">
                          {editForm.looking_for.map((entry) => (
                            <div
                              key={entry.id}
                              className="flex flex-col gap-3 rounded-xl border border-border/50 bg-muted/20 p-3 sm:flex-row sm:items-center"
                            >
                              <Select
                                value={entry.role}
                                onValueChange={(value) => updateEditableRole(entry.id, "role", value)}
                              >
                                <SelectTrigger className="min-h-11 rounded-xl text-base sm:flex-1">
                                  <SelectValue placeholder="Select role" />
                                </SelectTrigger>
                                <SelectContent className="rounded-xl">
                                  {ROLE_OPTIONS.map((opt) => (
                                    <SelectItem key={opt.value} value={opt.value} className="text-base">
                                      <span className="inline-flex min-w-0 items-center gap-2">
                                        <TagMark kind="role" value={opt.value} size="xs" />
                                        <span className="truncate">{opt.label}</span>
                                      </span>
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                              <Select
                                value={entry.level}
                                onValueChange={(value) => updateEditableRole(entry.id, "level", value)}
                              >
                                <SelectTrigger className="min-h-11 rounded-xl text-base sm:flex-1">
                                  <SelectValue placeholder="Experience" />
                                </SelectTrigger>
                                <SelectContent className="rounded-xl">
                                  {EXPERIENCE_OPTIONS.map((opt) => (
                                    <SelectItem key={opt.value} value={opt.value} className="text-base">
                                      <span className="inline-flex min-w-0 items-center gap-2">
                                        <TagMark kind="level" value={opt.value} size="xs" />
                                        <span className="truncate">{opt.label}</span>
                                      </span>
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                              {editForm.looking_for.length > 1 && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="size-11 self-end rounded-xl text-muted-foreground hover:bg-destructive/10 hover:text-destructive sm:self-auto"
                                  onClick={() => removeEditableRole(entry.id)}
                                  aria-label="Remove this role"
                                >
                                  <X className="size-4" aria-hidden="true" />
                                </Button>
                              )}
                            </div>
                          ))}
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-11 w-fit gap-2 rounded-xl"
                          onClick={addEditableRole}
                        >
                          <Plus className="size-4" />
                          Add role
                        </Button>
                        {editRolesError && (
                          <div className="flex items-center gap-2 text-sm text-destructive">
                            <CircleAlert className="size-4 shrink-0" />
                            <span>{editRolesError}</span>
                          </div>
                        )}
                      </div>

                      </div>
                    </div>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                      <Button type="submit" disabled={editSaving} className="min-h-11 w-full gap-2 rounded-xl sm:w-auto">
                        {editSaving ? (
                          <>
                            <LoaderCircle className="size-4 animate-spin" />
                            Saving…
                          </>
                        ) : (
                          "Save changes"
                        )}
                      </Button>
                      {editDirty ? (
                        <p role="status" className="text-base text-muted-foreground">
                          You have unsaved changes.
                        </p>
                      ) : null}
                    </div>
                  </form>
                </div>
              </section>
            </div>

            {/* Right column at lg. */}
            <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-8 lg:border-l lg:border-border/60 lg:pl-8 dark:lg:border-white/[0.07]">
            <div id={managePanelId("overview")} role="tabpanel" aria-labelledby={manageTabId("overview")} tabIndex={0} className={panelClass("overview")}>
              <section aria-labelledby="manage-seats-title" className={TILE}>
                <div className="flex items-center justify-between gap-3">
                  <h2 id="manage-seats-title" className={TILE_TITLE}>
                    <UsersRound className="size-5 shrink-0 text-primary" aria-hidden />
                    Seats
                  </h2>
                  <span className="shrink-0 text-base font-bold tabular-nums text-muted-foreground">
                    {seatsTaken} of {seatsTotal}
                  </span>
                </div>
                <ul className="mt-5 grid grid-cols-3 gap-x-2 gap-y-5">
                  <li className="flex min-w-0 flex-col items-center gap-2 text-center">
                    <span className="rounded-full p-0.5 ring-2 ring-primary">
                      <span className="flex size-14 items-center justify-center rounded-full bg-primary/15 text-primary">
                        <Crown className="size-6" aria-hidden />
                      </span>
                    </span>
                    <span className="w-full truncate text-base font-semibold text-foreground">You</span>
                  </li>
                  {team.members.map((member) => {
                    const label = roleLabel((member.target_role ?? "").trim().toLowerCase()) || member.username
                    return (
                      <li key={member.user_id} className="flex min-w-0 flex-col items-center gap-2 text-center">
                        <span className="rounded-full p-0.5 ring-1 ring-border">
                          <UserAvatar src={member.avatar_url} fallbackName={member.username ?? "?"} size="lg" />
                        </span>
                        <span className="w-full truncate text-base font-semibold text-foreground">{label}</span>
                      </li>
                    )
                  })}
                  {openSeatRoles.map((role, index) => (
                    <li key={`open-${index}`} className="flex min-w-0 flex-col items-center gap-2 text-center">
                      <span className="flex size-[60px] items-center justify-center rounded-full border-2 border-dashed border-pink-text/70 text-pink-text">
                        <Plus className="size-6" aria-hidden />
                      </span>
                      <span className="w-full truncate text-base font-semibold text-pink-text">{roleLabel(role) || "Open seat"}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-4 text-base text-muted-foreground">
                  {openSeatCount === 0
                    ? "Every seat is filled."
                    : `${openSeatCount === 1 ? "1 seat is" : `${openSeatCount} seats are`} open${openRoleNames.length > 0 ? `: ${openRoleNames.join(", ")}` : ""}.`}
                </p>
              </section>

              <section aria-labelledby="manage-visibility-title" className={TILE}>
                <h2 id="manage-visibility-title" className={TILE_TITLE}>
                  <CalendarDays className="size-5 shrink-0 text-primary" aria-hidden />
                  Visibility and renewal
                </h2>
                {jamProgress !== null ? (
                  <div className="mt-4 flex items-center gap-3">
                    <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-muted" role="img" aria-label={`Jam progress, ${jamProgress} percent`}>
                      <div className="h-full rounded-full bg-primary" style={{ width: `${jamProgress}%` }} />
                    </div>
                    {daysLeft !== null ? (
                      <span className="shrink-0 text-base text-muted-foreground">{daysLeft === 1 ? "1 day left" : `${daysLeft} days left`}</span>
                    ) : null}
                  </div>
                ) : null}
                <div className="mt-3 flex flex-col gap-3">
                  <p className="min-w-0 text-base text-foreground [overflow-wrap:anywhere]">
                    {renewedUntil ? `Listed until ${renewedUntil}.` : "No end date set: your listing shows flexible dates."}
                  </p>
                  <Button
                    ref={renewListingButtonRef}
                    type="button"
                    variant="outline"
                    className="min-h-11 w-full shrink-0 gap-2 rounded-xl border-control-border text-primary hover:bg-primary/10 hover:text-primary"
                    disabled={renewListingBusy}
                    onClick={() => setRenewListingDialogOpen(true)}
                  >
                    <RefreshCw className={cn("size-4", renewListingBusy ? "animate-spin" : "")} />
                    {renewListingBusy ? "Renewing…" : "Renew listing"}
                  </Button>
                </div>
                {isOwner && team && !team.jam_completion_xp_claimed ? (
                  <div className="mt-5 space-y-4 border-t border-border pt-5">
                    <div>
                      <h3 className="flex items-center gap-2 text-lg font-bold text-foreground">
                        <Trophy className="size-5 text-teal" aria-hidden />
                        Jam complete
                      </h3>
                      <p className="mt-1 max-w-prose text-base text-muted-foreground">
                        Finished a game jam with this squad? Claim a one-time XP bonus and the &ldquo;Jam Champion&rdquo;
                        title. This can only be done once per squad listing.
                      </p>
                    </div>
                    {(() => {
                      const jamDayOver = isJamUtcDayOver(team.jam_end_date, nowMs)
                      const hasOtherMember = countOtherMembers(team.members, team.user_id) >= 1
                      const canClaim = jamDayOver && hasOtherMember
                      return (
                        <>
                          <Button
                            type="button"
                            variant="secondary"
                            className="h-auto min-h-11 w-full gap-2 whitespace-normal rounded-xl sm:w-auto"
                            disabled={jamXpClaimBusy || !canClaim}
                            onClick={() => setClaimXpDialogOpen(true)}
                          >
                            {jamXpClaimBusy ? (
                              <LoaderCircle className="size-4 animate-spin" />
                            ) : (
                              <Trophy className="size-4" />
                            )}
                            Claim jam rewards (+150 XP)
                          </Button>
                          {!canClaim ? (
                            <p className="text-base text-muted-foreground">
                              {!jamDayOver
                                ? team.jam_end_date
                                  ? "Available once the jam end date's day is over (00:00 UTC the next day)."
                                  : "Add a jam end date to your squad to unlock this reward."
                                : "Available once at least one member besides you has joined the squad."}
                            </p>
                          ) : null}
                        </>
                      )
                    })()}
                  </div>
                ) : null}
              </section>
            </div>

              <div className={cn("grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-8", section !== "settings" && "max-lg:hidden")}>
                <section aria-labelledby="manage-discord-title" className={TILE}>
                  <h2 id="manage-discord-title" className={TILE_TITLE}>
                    <Link2 className="size-5 shrink-0 text-primary" aria-hidden />
                    Discord link
                  </h2>
                  <p className="mt-1 text-base text-muted-foreground">The invite members use to join your squad Discord.</p>
                  <div className="mt-4">
                    <form onSubmit={handleDiscordSubmit} className="flex flex-col gap-3">
                      <div className="space-y-2">
                        <Label htmlFor="discord-link-manage">Discord invite link</Label>
                        <Input
                          id="discord-link-manage" name="discord_link" autoComplete="off" spellCheck={false}
                          type="url"
                          placeholder="https://discord.gg/…"
                          value={discordInput}
                          onChange={(e) => setDiscordInput(e.target.value)}
                          aria-invalid={!!discordError}
                          className="min-h-11 rounded-xl"
                        />
                        {discordError && (
                          <p className="text-base text-destructive">{discordError}</p>
                        )}
                        <p className="text-base text-muted-foreground">
                          Leave empty to remove the Discord link from this squad.
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <Button
                          type="submit"
                          disabled={discordSaving}
                          className="min-h-11 gap-2 rounded-xl"
                        >
                          {discordSaving ? (
                            <>
                              <LoaderCircle className="size-4 animate-spin" />
                              Saving…
                            </>
                          ) : (
                            "Save Discord link"
                          )}
                        </Button>
                      </div>
                    </form>
                  </div>
                </section>

                <section aria-labelledby="manage-danger-title" className="min-w-0 scroll-mt-28 border-t border-destructive/30 pt-6">
                  <h2 id="manage-danger-title" className="flex items-center gap-2 text-xl font-bold text-destructive">
                    <TriangleAlert className="size-5 shrink-0" aria-hidden />
                    Danger zone
                  </h2>
                  <p className="mt-3 text-base text-foreground">Deleting removes the listing permanently. This cannot be undone.</p>
                  <Button
                    type="button"
                    variant="outline"
                    className="mt-4 min-h-11 w-full gap-2 rounded-xl border-destructive text-destructive hover:bg-destructive/10 hover:text-destructive"
                    onClick={() => setDeleteTeamDialogOpen(true)}
                  >
                    <Trash2 className="size-5" aria-hidden />
                    Delete squad
                  </Button>
                </section>
              </div>
            </div>
          </div>
        </div>
      </MainRegion>

      <AlertDialog
        open={renewListingDialogOpen}
        onOpenChange={(open) => {
          if (renewListingBusy) return
          setRenewListingDialogOpen(open)
        }}
      >
        <AlertDialogContent
          id="renew-listing-dialog"
          className="max-w-[calc(100%-2rem)] rounded-2xl border border-border bg-card sm:max-w-lg"
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            renewListingButtonRef.current?.focus()
          }}
        >
          <AlertDialogHeader>
            <div className="flex items-center gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/15">
                <RefreshCw className="size-5 text-primary" />
              </div>
              <AlertDialogTitle className="text-left">Renew this listing?</AlertDialogTitle>
            </div>
            <AlertDialogDescription className="text-left">
              {team
                ? `Confirming will extend the jam end date to ${formatJamCalendarDate(computeRenewedJamEndIso(team.jam_end_date)) ?? "a date 30 days later"}. The listing stays in sync and remains discoverable.`
                : "Confirming will extend the jam end date by 30 days. The listing stays in sync and remains discoverable."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-row flex-wrap gap-2 sm:justify-end">
            <AlertDialogCancel className="min-h-11 rounded-xl" disabled={renewListingBusy}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              className="inline-flex min-h-11 gap-2 rounded-xl"
              disabled={renewListingBusy}
              onClick={(event) => {
                event.preventDefault()
                void handleRenewListing()
              }}
            >
              {renewListingBusy ? (
                <>
                  <LoaderCircle className="size-4 shrink-0 animate-spin" />
                  Renewing…
                </>
              ) : (
                "Confirm"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={removeMemberId !== null} onOpenChange={(open) => { if (!open) setRemoveMemberId(null) }}>
        <AlertDialogContent className="rounded-2xl border border-border bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-left">Remove this member?</AlertDialogTitle>
            <AlertDialogDescription className="text-left">
              They will lose access to the squad.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-row gap-2 sm:justify-end">
            <AlertDialogCancel className="min-h-11 rounded-xl">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="min-h-11 rounded-xl bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                const userId = removeMemberId
                setRemoveMemberId(null)
                if (userId) void handleRemoveMember(userId)
              }}
            >
              Remove member
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={applicationAction !== null} onOpenChange={(open) => { if (!open) setApplicationAction(null) }}>
        <AlertDialogContent className="rounded-2xl border border-border bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-left">
              {applicationAction?.kind === "decline" ? "Decline this application?" : "Accept this application?"}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-left">
              {applicationAction?.kind === "decline"
                ? `${applicationAction?.username ?? "This jammer"} will be told the application was declined.`
                : `${applicationAction?.username ?? "This jammer"} will join your squad.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-row gap-2 sm:justify-end">
            <AlertDialogCancel className="min-h-11 rounded-xl">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={
                applicationAction?.kind === "decline"
                  ? "min-h-11 rounded-xl bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  : "min-h-11 rounded-xl"
              }
              onClick={() => void handleConfirmApplicationAction()}
            >
              {applicationAction?.kind === "decline" ? "Decline" : "Accept"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={claimXpDialogOpen} onOpenChange={setClaimXpDialogOpen}>
        <AlertDialogContent className="rounded-2xl border border-border bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-left">Claim jam reward?</AlertDialogTitle>
            <AlertDialogDescription className="text-left">
              Claim one-time rewards for finishing a jam with this squad. You can only do this once per squad listing.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-row gap-2 sm:justify-end">
            <AlertDialogCancel className="min-h-11 rounded-xl">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="min-h-11 rounded-xl"
              onClick={() => {
                setClaimXpDialogOpen(false)
                void handleClaimJamCompletionXp()
              }}
            >
              Claim reward
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={deleteTeamDialogOpen} onOpenChange={setDeleteTeamDialogOpen}>
        <AlertDialogContent className="rounded-2xl border border-border bg-card">
          <AlertDialogHeader>
            <div className="flex items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-xl bg-destructive/15">
                <Trash2 className="size-5 text-destructive" />
              </div>
              <AlertDialogTitle className="text-left">Delete this squad?</AlertDialogTitle>
            </div>
            <AlertDialogDescription className="text-left">
              This action cannot be undone. The squad listing will be permanently removed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-row gap-2 sm:justify-end">
            <AlertDialogCancel className="min-h-11 rounded-xl" disabled={deleteTeamBusy}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              className="inline-flex min-h-11 gap-2 rounded-xl bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteTeamBusy}
              onClick={(e) => {
                e.preventDefault()
                void handleConfirmDeleteTeam()
              }}
            >
              {deleteTeamBusy ? (
                <>
                  <LoaderCircle className="size-4 shrink-0 animate-spin" />
                  Deleting…
                </>
              ) : (
                "Delete"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
