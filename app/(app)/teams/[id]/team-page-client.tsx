"use client"

import { cn } from "@/lib/utils"
import { useCallback, useEffect, useRef, useState } from "react"
import { useParams } from "next/navigation"
import Link from "next/link"
import { Navbar } from "@/components/navbar"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { TeamChat } from "@/components/team-chat"
import { TeamAnnouncementPublic, type PublicRosterMember } from "@/components/team-announcement-public"
import { Skeleton } from "@/components/ui/skeleton"
import { supabase } from "@/lib/supabase"
import { fetchProfilesMap } from "@/lib/profiles"
import { fetchTeammateDiscordUsernames } from "@/lib/profile-discord"
import { fetchTeamDiscordLink, TEAMS_READABLE_COLUMNS } from "@/lib/team-discord"
import { anonymousMemberRows, fetchTeamMemberCounts } from "@/lib/team-member-counts"
import { formatTeamToCardData, type TeamRowDb } from "@/lib/team-utils"
import type { TeamCardData } from "@/components/team-card"
import { ArrowLeft, Info } from "lucide-react"
import { toast } from "sonner"
import { ROLE_STYLES } from "@/lib/constants"
import { TeamNotFoundView } from "./team-not-found-view"
import { MainRegion } from "@/components/main-region"
import { SquadFactTiles, SquadHeader, SquadInfoRows } from "@/components/squad/squad-header"
import { SquadActions } from "@/components/squad/squad-actions"
import { SquadMembers, type SquadMemberView } from "@/components/squad/squad-members"
import { ClaimJamXpButton } from "@/components/squad/claim-jam-xp-button"
import {
  SQUAD_DESKTOP_SHELL_RESERVE_CSS,
  SQUAD_MOBILE_SHELL_RESERVE_CSS,
} from "@/lib/squad-surface"
import { SquadTabs, isSquadTab, squadPanelId, squadTabId, type SquadTab } from "@/components/squad/squad-tabs"
import { getUnreadCounts, markTeamChatRead } from "@/app/actions/team-chat-reads-actions"
import { UNREAD_COUNT_CAP, isUuid } from "@/lib/team-chat-reads"

type SquadViewData = {
  id: string
  user_id: string
  team_name: string
  game_name: string
  description: string
  engine: string
  language: string
  discord_link: string | null
  jam_start_date: string | null
  jam_end_date: string | null
  created_at: string | null
}

type SquadMember = SquadMemberView

type ViewMode = "loading" | "not_found" | "announcement" | "squad"

export function TeamPageClient() {
  const params = useParams()
  const rawId = params.id
  const teamId = typeof rawId === "string" ? rawId : Array.isArray(rawId) ? rawId[0] : ""

  const [viewMode, setViewMode] = useState<ViewMode>("loading")
  const [teamCardData, setTeamCardData] = useState<TeamCardData | null>(null)
  const [isLoggedIn, setIsLoggedIn] = useState(false)
  const [squad, setSquad] = useState<SquadViewData | null>(null)
  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  const [members, setMembers] = useState<SquadMember[]>([])
  const [publicRoster, setPublicRoster] = useState<PublicRosterMember[]>([])
  const [clockMs, setClockMs] = useState<number | null>(null)
  // Read from the listing row already loaded below (TEAMS_READABLE_COLUMNS); no extra query.
  const [xpClaimed, setXpClaimed] = useState(false)

  useEffect(() => {
    const id = window.setTimeout(() => {
      setClockMs(Date.now())
    }, 0)
    return () => window.clearTimeout(id)
  }, [])

  useEffect(() => {
    if (!teamId || teamId.length < 2) return

    let cancelled = false

    const run = async () => {
      setViewMode("loading")

      // 1) Public fetch: team by id (non-expired first, then any for shared links).
      // Signed-out visitors cannot read team_members (S7): never embed it.
      const {
        data: { session: listingSession },
      } = await supabase.auth.getSession()
      let teamRow: Record<string, unknown> | null = null
      let teamError: { message?: string } | null = null
      if (listingSession?.user) {
        const withMembers = await supabase
          .from("teams")
          .select(`${TEAMS_READABLE_COLUMNS}, team_members(id, role, user_id)`)
          .eq("id", teamId)
          .gt("expires_at", new Date().toISOString())
          .single()
        teamRow = withMembers.data
        teamError = withMembers.error
        if (teamError || !teamRow) {
          const fallback = await supabase
            .from("teams")
            .select(`${TEAMS_READABLE_COLUMNS}, team_members(id, role, user_id)`)
            .eq("id", teamId)
            .single()
          if (fallback.data) {
            teamRow = fallback.data
            teamError = null
          }
        }
      } else {
        const listingOnly = await supabase
          .from("teams")
          .select(TEAMS_READABLE_COLUMNS)
          .eq("id", teamId)
          .gt("expires_at", new Date().toISOString())
          .maybeSingle()
        teamRow = listingOnly.data
        teamError = listingOnly.error
        if (teamError || !teamRow) {
          const fallback = await supabase
            .from("teams")
            .select(TEAMS_READABLE_COLUMNS)
            .eq("id", teamId)
            .maybeSingle()
          if (fallback.data) {
            teamRow = fallback.data
            teamError = null
          }
        }
      }

      if (teamRow && !listingSession?.user) {
        const counts = await fetchTeamMemberCounts(supabase, [teamId])
        teamRow = {
          ...teamRow,
          team_members: anonymousMemberRows(teamId, counts[teamId] ?? 0),
        } as typeof teamRow
      }

      if (cancelled) return
      if (teamError || !teamRow) {
        setViewMode("not_found")
        return
      }

      setXpClaimed((teamRow as { jam_completion_xp_claimed?: boolean | null }).jam_completion_xp_claimed === true)

      let cardData = formatTeamToCardData(teamRow as TeamRowDb)
      const linkedJamId = (teamRow as { jam_id?: string | null }).jam_id
      if (linkedJamId) {
        const { data: jamRow } = await supabase
          .from("external_jams")
          .select("title, url")
          .eq("id", linkedJamId)
          .maybeSingle()
        if (jamRow) {
          cardData = {
            ...cardData,
            itchJam: { title: jamRow.title ?? null, url: jamRow.url ?? null },
          }
        }
      }
      setTeamCardData(cardData)

      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (cancelled) return

      const memberUserIds = ((teamRow as { team_members?: { user_id: string }[] }).team_members ?? []).map(
        (m) => m.user_id
      )
      const isMember =
        !!session &&
        (teamRow.user_id === session.user.id ||
          memberUserIds.includes(session.user.id))

      if (!isMember) {
        const memberRows = ((teamRow as { team_members?: { user_id?: string | null }[] }).team_members ?? [])
        const rosterIds = Array.from(
          new Set(
            [
              teamRow.user_id as string,
              ...memberRows.map((member) => member.user_id).filter((id): id is string => Boolean(id)),
            ].filter(Boolean),
          ),
        )
        // Profiles are not readable without a session (S7): no roster for anon.
        const profiles = session ? await fetchProfilesMap(rosterIds) : {}
        if (cancelled) return
        setPublicRoster(
          (session ? rosterIds : []).map((id) => ({
            userId: id,
            username: profiles[id]?.username?.trim() || "Jammer",
            avatarUrl: profiles[id]?.avatar_url ?? null,
            isCaptain: id === teamRow.user_id,
          })),
        )
        setIsLoggedIn(!!session?.user)
        setViewMode("announcement")
        return
      }

      // 2) User is member: load full squad space
      if (cancelled) return
      setCurrentUserId(session!.user.id)

      const { data: teamData, error: teamDataError } = await supabase
        .from("teams")
        .select("id, user_id, team_name, game_name, description, engine, language, jam_start_date, jam_end_date, created_at")
        .eq("id", teamId)
        .single()

      if (teamDataError || !teamData) {
        toast.error("Squad not found.")
        setViewMode("announcement")
        return
      }

      const { data: membersData } = await supabase
        .from("team_members")
        .select("user_id, role")
        .eq("team_id", teamId)

      const allUserIds = Array.from(
        new Set([teamData.user_id, ...(membersData ?? []).map((m: { user_id: string }) => m.user_id)])
      )
      const [joinRes, profilesFromMap, discordByUserId, discordLink] = await Promise.all([
        (membersData?.length ?? 0) > 0
          ? supabase
              .from("join_requests")
              .select("sender_id, sender_name, target_role, status, type")
              .eq("team_id", teamId)
              .eq("status", "accepted")
              .in(
                "sender_id",
                (membersData ?? []).map((m: { user_id: string }) => m.user_id)
              )
          : Promise.resolve({
              data: [] as {
                sender_id?: string
                sender_name?: string
                target_role?: string
              }[],
            }),
        fetchProfilesMap(allUserIds),
        fetchTeammateDiscordUsernames(supabase, allUserIds),
        fetchTeamDiscordLink(supabase, teamId),
      ])

      const roleByUserId: Record<string, string | null> = {}
      const senderNameByUserId: Record<string, string> = {}
      const profileMap: Record<
        string,
        { username: string; avatar_url: string | null; discord_username: string | null }
      > = {}

      for (const jr of joinRes.data ?? []) {
        if (!jr.sender_id) continue
        if (jr.target_role) roleByUserId[jr.sender_id] = jr.target_role as string
        if (jr.sender_name?.trim())
          senderNameByUserId[jr.sender_id] = (jr.sender_name as string).trim()
      }
      for (const [id, p] of Object.entries(profilesFromMap)) {
        profileMap[id] = {
          username: p.username,
          avatar_url: p.avatar_url,
          discord_username: discordByUserId[id]?.trim() || null,
        }
      }

      const ownerProfile = profileMap[teamData.user_id] ?? {
        username: "Leader",
        avatar_url: null,
        discord_username: null,
      }

      const squadMembers: SquadMember[] = [
        {
          userId: teamData.user_id,
          username: ownerProfile.username || "Leader",
          avatarUrl: ownerProfile.avatar_url,
          roleKey: null,
          roleLabel: "Leader",
          isLeader: true,
          discordUsername: ownerProfile.discord_username,
        },
      ]

      for (const row of membersData ?? []) {
        const profile = profileMap[row.user_id] ?? {
          username: "",
          avatar_url: null,
          discord_username: null,
        }
        const membershipRole = (row as { role?: string | null }).role ?? null
        const key =
          membershipRole ?? roleByUserId[row.user_id] ?? null
        const style = key ? ROLE_STYLES[key] : undefined
        // Unknown keys never reach the UI raw.
        const roleLabel = style?.label ?? "Member"
        squadMembers.push({
          userId: row.user_id,
          username:
            profile.username ||
            senderNameByUserId[row.user_id] ||
            "A Jammer",
          avatarUrl: profile.avatar_url,
          roleKey: key,
          roleLabel,
          isLeader: false,
          discordUsername: profile.discord_username,
        })
      }

      if (cancelled) return
      setSquad({ ...teamData, discord_link: discordLink })
      setMembers(squadMembers)
      setViewMode("squad")
    }

    void run()
    return () => {
      cancelled = true
    }
  }, [teamId])

  useEffect(() => {
    if (!teamId) return
    const refreshDiscordLink = async () => {
      const link = await fetchTeamDiscordLink(supabase, teamId)
      setSquad((prev) => (prev ? { ...prev, discord_link: link } : prev))
    }
    const onVisible = () => {
      if (document.visibilityState === "visible") void refreshDiscordLink()
    }
    window.addEventListener("focus", onVisible)
    window.addEventListener("pageshow", onVisible)
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      window.removeEventListener("focus", onVisible)
      window.removeEventListener("pageshow", onVisible)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [teamId])

  // Mobile tabs (below lg). Persisted in ?tab= with replaceState (no navigation, no refetch).
  const [tab, setTab] = useState<SquadTab>("squad")
  useEffect(() => {
    const id = window.setTimeout(() => {
      const fromUrl = new URLSearchParams(window.location.search).get("tab")
      if (isSquadTab(fromUrl)) setTab(fromUrl)
    }, 0)
    return () => window.clearTimeout(id)
  }, [])
  const selectTab = useCallback((next: SquadTab) => {
    setTab(next)
    const url = new URL(window.location.href)
    if (next === "squad") url.searchParams.delete("tab")
    else url.searchParams.set("tab", next)
    window.history.replaceState(window.history.state, "", url)
  }, [])

  // Unread badge (SQUAD-UNREAD actions, used as they are). Any failure hides the badge.
  const [unread, setUnread] = useState<{ count: number; capped: boolean } | null>(null)
  const chatVisibleRef = useRef(false)
  const lastMessageIdRef = useRef<string | null>(null)
  const markingRef = useRef(false)
  const squadId = viewMode === "squad" && squad ? squad.id : null

  const pendingMarkRef = useRef(false)
  // Marks up to the last displayed message (Pixel's contract). Nothing to mark before a message is shown.
  const markChatRead = useCallback(async () => {
    if (!squadId) return
    if (markingRef.current) {
      pendingMarkRef.current = true
      return
    }
    markingRef.current = true
    try {
      do {
        pendingMarkRef.current = false
        const last = lastMessageIdRef.current
        if (!last || !isUuid(last)) break
        const result = await markTeamChatRead(squadId, last)
        if (result.success) setUnread(null)
      } while (pendingMarkRef.current && chatVisibleRef.current)
    } catch {
      // Soft failure: the server keeps the previous marker.
    } finally {
      markingRef.current = false
    }
  }, [squadId])

  useEffect(() => {
    if (!squadId) return
    let cancelled = false
    getUnreadCounts([squadId])
      .then((result) => {
        if (cancelled) return
        if (!result.success) {
          setUnread(null)
          return
        }
        const row = result.counts.find((entry) => entry.teamId === squadId.toLowerCase())
        // Already looking at the chat: it is being marked read, keep the badge hidden.
        if (!row || row.unread <= 0 || chatVisibleRef.current) {
          setUnread(null)
          return
        }
        setUnread({ count: row.unread, capped: row.capped })
      })
      .catch(() => {
        if (!cancelled) setUnread(null)
      })
    return () => {
      cancelled = true
    }
  }, [squadId])

  // The chat counts as viewed when its panel is on screen: the Chat tab on mobile, the right column on desktop.
  const [chatPanel, setChatPanel] = useState<HTMLDivElement | null>(null)
  // Desktop side panel: sticky only while it fits in the viewport (no inner scroll). Static until measured,
  // so the first paint never jumps. The panel's own bottom padding clears the floating feedback button.
  const [sidePanel, setSidePanel] = useState<HTMLDivElement | null>(null)
  const [sideSticky, setSideSticky] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)
  useEffect(() => {
    if (!sidePanel) return
    const main = document.getElementById("main-content")
    const measure = () => {
      if (!window.matchMedia("(min-width: 1024px)").matches) {
        setSideSticky(false)
        return
      }
      const top = parseFloat(getComputedStyle(sidePanel).top) || 80
      const reserve = main ? parseFloat(getComputedStyle(main).paddingBottom) || 0 : 0
      setSideSticky(sidePanel.offsetHeight + top + reserve <= window.innerHeight)
    }
    measure()
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null
    observer?.observe(sidePanel)
    window.addEventListener("resize", measure)
    return () => {
      observer?.disconnect()
      window.removeEventListener("resize", measure)
    }
  }, [sidePanel])
  useEffect(() => {
    if (!chatPanel || typeof IntersectionObserver === "undefined") return
    const observer = new IntersectionObserver(
      ([entry]) => {
        const visible = Boolean(entry?.isIntersecting)
        chatVisibleRef.current = visible
        if (visible) void markChatRead()
      },
      { threshold: 0.2 },
    )
    observer.observe(chatPanel)
    return () => observer.disconnect()
  }, [chatPanel, markChatRead])

  const onLatestMessageChange = useCallback(
    (messageId: string | null) => {
      const changed = messageId !== lastMessageIdRef.current
      lastMessageIdRef.current = messageId
      if (changed && messageId && chatVisibleRef.current) void markChatRead()
    },
    [markChatRead],
  )
  const onIncomingMessage = useCallback(() => {
    if (chatVisibleRef.current) return // onLatestMessageChange marks it read
    setUnread((prev) => {
      const count = Math.min(UNREAD_COUNT_CAP, (prev?.count ?? 0) + 1)
      return { count, capped: Boolean(prev?.capped) || count >= UNREAD_COUNT_CAP }
    })
  }, [])

  if (viewMode === "loading") {
    return (
      <div className="flex min-h-dvh flex-col bg-background">
        <Navbar />
        <MainRegion className="mx-auto w-full max-w-4xl flex-1 px-4 pb-12 pt-24 lg:max-w-6xl lg:px-6">
          <Skeleton className="mb-6 h-9 w-32 rounded-xl" />
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
            <Skeleton className="h-80 rounded-2xl" />
            <Skeleton className="h-72 rounded-2xl" />
          </div>
        </MainRegion>
      </div>
    )
  }

  if (viewMode === "not_found") {
    return <TeamNotFoundView />
  }

  if (viewMode === "announcement" && teamCardData) {
    return (
      <TeamAnnouncementPublic
        team={teamCardData}
        isLoggedIn={isLoggedIn}
        roster={publicRoster}
      />
    )
  }

  if (viewMode === "squad" && squad && currentUserId) {
    const isOwner = squad.user_id === currentUserId
    const descriptionMissing = !squad.description?.trim() || squad.description.trim().length < 10
    const discordMissing = !squad.discord_link?.trim()
    const showOwnerIncompleteBanner = isOwner && (descriptionMissing || discordMissing)
    const isJamFinished = Boolean(
      clockMs !== null &&
        squad.jam_end_date &&
        new Date(squad.jam_end_date).getTime() < clockMs,
    )
    const description = squad.description?.trim() ?? ""

    const panelHidden = (panel: SquadTab) => (tab === panel ? undefined : "max-lg:hidden")
    const panelProps = (panel: SquadTab) => ({
      id: squadPanelId(panel),
      role: "tabpanel" as const,
      "aria-labelledby": squadTabId(panel),
    })

    return (
      <div className="flex min-h-dvh flex-col lg:min-h-0">
        <Navbar />
        <MainRegion className="flex-1">
          {/* Below lg the app shell reserves the hotbar twice (main padding + spacer). On the squad
              space that pushed the end of the content under the sticky hero, so this page drops both
              reserves and the section's own padding-bottom clears the action bar + hotbar + safe area. */}
          <style>{SQUAD_MOBILE_SHELL_RESERVE_CSS + SQUAD_DESKTOP_SHELL_RESERVE_CSS}</style>
          {/* Below lg: sticky hero + tabs, one view at a time, action bar above the app hotbar. */}
          <section
            className={cn(
              "pt-0 lg:pb-0 lg:pt-0",
              // Mobile: clear the action bar (60 px) + the app hotbar (68 px bar + 12 px Create overhang)
              // + the bottom inset / safe area, on top of the shell's own hotbar spacer.
              "max-lg:pb-[calc(3.75rem+4.25rem+0.75rem+max(var(--app-hotbar-inset),env(safe-area-inset-bottom,0px)))]",
            )}
          >
            {/* lg+: the shell's main (max-w-6xl, px-6 / xl:px-10) sets one content width from 1024 to 1440 px. */}
            <div className="mx-auto w-full max-w-4xl lg:max-w-none">
              {/* DOM order: hero, chat, side panel (banner, squad, members). Below lg one tab shows at a
                  time and the side wrapper is display: contents, so the mobile flow is unchanged.
                  lg+: full-width hero band, then the chat as the main column and a sticky side panel. */}
              <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-x-8 lg:gap-y-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
                <div
                  className={cn(
                    "min-w-0 lg:col-span-2",
                    "max-lg:sticky max-lg:top-[var(--squad-hero-top,3.5rem)] max-lg:z-[15] max-lg:-mx-4 max-lg:border-b max-lg:border-border max-lg:bg-background max-lg:px-4 max-lg:pb-2",
                  )}
                >
                  <SquadHeader
                    squadName={squad.team_name}
                    gameName={squad.game_name}
                    team={teamCardData}
                    engine={squad.engine}
                    language={squad.language}
                    jamStartDate={squad.jam_start_date}
                    jamEndDate={squad.jam_end_date}
                    createdAt={squad.created_at}
                    nowMs={clockMs}
                    backSlot={
                      <Button
                        asChild
                        variant="ghost"
                        size="icon"
                        className="-ml-2 size-11 rounded-xl text-muted-foreground hover:text-foreground"
                      >
                        <Link prefetch={false} href="/dashboard" aria-label="Back to dashboard" title="Back to dashboard">
                          <ArrowLeft className="size-5" aria-hidden />
                        </Link>
                      </Button>
                    }
                    claimSlot={
                      isOwner && !xpClaimed && clockMs !== null ? (
                        <ClaimJamXpButton
                          teamId={squad.id}
                          ownerId={squad.user_id}
                          memberUserIds={members.map((member) => member.userId)}
                          jamEndDate={squad.jam_end_date}
                          nowMs={clockMs}
                          onClaimed={() => setXpClaimed(true)}
                        />
                      ) : null
                    }
                    actions={
                      <SquadActions
                        teamId={squad.id}
                        teamName={squad.team_name}
                        isOwner={isOwner}
                        discordLink={squad.discord_link}
                      />
                    }
                    mobileTabs={
                      <SquadTabs
                        value={tab}
                        onChange={selectTab}
                        unreadCount={unread?.count ?? 0}
                        unreadCapped={unread?.capped}
                      />
                    }
                  />
                </div>

                <div
                  ref={setChatPanel}
                  {...panelProps("chat")}
                  className={cn(
                    "min-w-0 lg:sticky lg:top-20 lg:col-start-1 lg:row-start-2 app-desktop:top-22",
                    panelHidden("chat"),
                  )}
                >
                  <TeamChat
                    teamId={squad.id}
                    currentUserId={currentUserId}
                    listClassName="h-[max(12rem,calc(100dvh-37rem))] lg:h-[max(16rem,calc(100dvh-35rem))] app-desktop:h-[max(16rem,calc(100dvh-37rem))]"
                    unreadCount={unread?.count}
                    unreadCapped={unread?.capped}
                    onLatestMessageChange={onLatestMessageChange}
                    onIncomingMessage={onIncomingMessage}
                  />
                </div>

                {/* Side panel: no inner scroll. Sticky only when it fits the viewport, otherwise it scrolls with the page. */}
                <div
                  ref={setSidePanel}
                  className={cn(
                    "min-w-0 max-lg:contents lg:top-20 lg:col-start-2 lg:row-start-2 lg:flex lg:flex-col lg:gap-6 lg:pb-16 app-desktop:top-22",
                    sideSticky && "lg:sticky",
                  )}
                >
                {showOwnerIncompleteBanner ? (
                  <Alert
                    className={cn(
                      "min-w-0 border-primary/30 bg-primary/5",
                      panelHidden("squad"),
                    )}
                  >
                    <Info className="text-primary" />
                    <AlertTitle>Your squad profile is incomplete</AlertTitle>
                    <AlertDescription>
                      <p>Add a description and a Discord link to attract more jammers.</p>
                      <Button asChild className="mt-2 min-h-11 rounded-xl">
                        <Link prefetch={false} href={`/teams/${squad.id}/manage`}>Set up squad</Link>
                      </Button>
                    </AlertDescription>
                  </Alert>
                ) : null}

                <Card
                  className={cn(
                    "min-w-0 gap-4 rounded-2xl border-border/50 p-4 sm:p-6",
                    "max-lg:gap-0 max-lg:rounded-none max-lg:border-0 max-lg:bg-transparent max-lg:p-0",
                    // lg+: no frame, sections split by a rule.
                    "lg:gap-6 lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0",
                    tab === "chat" ? "max-lg:hidden" : undefined,
                  )}
                >
                  <div
                    {...panelProps("squad")}
                    className={cn("flex flex-col gap-4", panelHidden("squad"))}
                  >
                    <h2 className="sr-only">Squad details</h2>
                    <div className="lg:hidden">
                      <SquadInfoRows
                        gameName={squad.game_name}
                        team={teamCardData}
                        engine={squad.engine}
                        language={squad.language}
                        jamStartDate={squad.jam_start_date}
                        jamEndDate={squad.jam_end_date}
                        createdAt={squad.created_at}
                        nowMs={clockMs}
                      />
                    </div>
                    <SquadFactTiles
                      className="max-lg:hidden"
                      team={teamCardData}
                      engine={squad.engine}
                      language={squad.language}
                      jamStartDate={squad.jam_start_date}
                      jamEndDate={squad.jam_end_date}
                      createdAt={squad.created_at}
                    />
                    {description ? (
                      <div className="space-y-2">
                        <h2 className="text-lg font-bold text-foreground">About</h2>
                        <p
                          className={cn(
                            "whitespace-pre-wrap break-words text-base leading-relaxed text-muted-foreground [overflow-wrap:anywhere] lg:text-foreground/90",
                            !aboutOpen && "lg:line-clamp-6",
                          )}
                        >
                          {description}
                        </p>
                        {description.length > 280 ? (
                          <Button
                            type="button"
                            variant="ghost"
                            className="-ml-3 min-h-11 text-base text-muted-foreground hover:text-foreground max-lg:hidden"
                            aria-expanded={aboutOpen}
                            onClick={() => setAboutOpen((open) => !open)}
                          >
                            {aboutOpen ? "Show less" : "Show more"}
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                  <div
                    {...panelProps("members")}
                    className={cn("flex flex-col gap-4 lg:border-t lg:border-border lg:pt-6", panelHidden("members"))}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-lg font-bold text-foreground">Members</h2>
                      <span className="text-base text-muted-foreground">{members.length}</span>
                    </div>
                    {isJamFinished ? (
                      <div className="rounded-xl border border-lavender/35 bg-lavender/10 px-3 py-2 text-base text-lavender-text">
                        Jam ended: leave kudos to your teammates to help them build a stronger public profile.
                      </div>
                    ) : null}
                    <SquadMembers members={members} currentUserId={currentUserId} />
                    {members.length <= 1 ? (
                      <p className="text-base text-muted-foreground">No other members have joined this squad yet.</p>
                    ) : null}
                  </div>
                </Card>
                </div>
              </div>
            </div>

            <SquadActions
              variant="bar"
              teamId={squad.id}
              teamName={squad.team_name}
              isOwner={isOwner}
              discordLink={squad.discord_link}
            />
          </section>
        </MainRegion>
      </div>
    )
  }

  return null
}
