"use client"

import { cn } from "@/lib/utils"
import { useCallback, useEffect, useRef, useState } from "react"
import { useParams } from "next/navigation"
import Link from "next/link"
import { Navbar } from "@/components/navbar"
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
import type { AccentColor, CardStyle } from "@/lib/team-style-schema"
import { MessageCircle } from "lucide-react"
import { toast } from "sonner"
import { ROLE_STYLES } from "@/lib/constants"
import { TeamNotFoundView } from "./team-not-found-view"
import { SquadActions } from "@/components/squad/squad-actions"
import type { SquadMemberView } from "@/components/squad/squad-members"
import { ClaimJamXpButton } from "@/components/squad/claim-jam-xp-button"
import { UnreadPill, isSquadTab, squadPanelId, squadTabId, type SquadTab } from "@/components/squad/squad-tabs"
import { StickyPageTabs } from "@/components/app-shell/sticky-page-tabs"
import {
  SQUAD_BTN,
  SQUAD_BTN_PRIMARY,
  SimilarSquadsV4,
  SquadMain,
  SquadInfoBoxV4,
  SquadSeatsV4,
  SquadSection,
  SquadTitleV4,
  computeSquadSeats,
  squadSeatsMeta,
} from "@/components/squad/squad-v4"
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
  /** Optional until the cover columns ship; missing values fall back to engine art. */
  cover_mode?: "engine" | "genre" | null
  game_genre?: string | null
  card_style?: CardStyle | null
  accent_color?: AccentColor | null
  listing_tags?: string[] | null
}

type SquadMember = SquadMemberView

type ViewMode = "loading" | "error" | "not_found" | "announcement" | "squad"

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
  // INT-4: bumped by "Try again" on the error state to reload the squad.
  const [loadAttempt, setLoadAttempt] = useState(0)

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
      let teamError: { message?: string; code?: string } | null = null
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
          } else if (fallback.error) {
            teamError = fallback.error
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
          } else if (fallback.error) {
            teamError = fallback.error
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
      // INT-4: a failed read shows the error state with "Try again"; only a missing row is "not found".
      if (!teamRow && teamError && teamError.code !== "PGRST116") {
        setViewMode("error")
        return
      }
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
        .select("id, user_id, team_name, game_name, description, engine, language, jam_start_date, jam_end_date, created_at, cover_mode, game_genre, card_style, accent_color, listing_tags")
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
  }, [teamId, loadAttempt])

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
  const [aboutOpen, setAboutOpen] = useState(false)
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
      <div className="flex min-h-dvh flex-col bg-background min-[901px]:min-h-0">
        <Navbar />
        <SquadMain>
          <div aria-busy="true" aria-label="Loading squad" className="flex min-w-0 flex-col gap-6">
            <Skeleton className="h-11 w-40 rounded-xl" />
            <div className="flex items-center gap-4">
              <Skeleton className="size-16 rounded-2xl min-[901px]:size-20" />
              <Skeleton className="h-10 w-64 max-w-full rounded-xl" />
            </div>
            <Skeleton className="h-11 w-full max-w-md rounded-full" />
            <div className="grid gap-8 min-[901px]:grid-cols-[minmax(0,1fr)_21rem]">
              <div className="flex flex-col gap-4">
                <Skeleton className="h-40 rounded-2xl" />
                <Skeleton className="h-24 rounded-2xl" />
                <Skeleton className="h-24 rounded-2xl max-[900px]:hidden" />
              </div>
              <Skeleton className="h-80 rounded-2xl max-[900px]:order-first" />
            </div>
          </div>
        </SquadMain>
      </div>
    )
  }

  if (viewMode === "error") {
    return (
      <div className="flex min-h-dvh flex-col bg-background min-[901px]:min-h-0">
        <Navbar />
        <SquadMain>
          <div role="alert" className="mx-auto flex max-w-xl flex-col items-start gap-4 border-l-2 border-destructive/60 py-2 pl-5">
            <h1 className="text-2xl font-extrabold text-foreground">Could not load the squad</h1>
            <p className="text-base text-muted-foreground">Check your connection and try again.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setLoadAttempt((n) => n + 1)} className={SQUAD_BTN_PRIMARY}>
                Try again
              </button>
              <Link prefetch={false} href="/teams" className={SQUAD_BTN}>
                Browse squads
              </Link>
            </div>
          </div>
        </SquadMain>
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
        nowMs={clockMs}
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
    const seats = teamCardData ? computeSquadSeats(teamCardData) : []
    const openCount = seats.filter((seat) => !seat.filled).length

    // Mobile (below 901 px): one tab at a time. Desktop: Overview (about, seats, similar squads) with the
    // info box; the chat replaces the overview column when opened from the box (?tab=chat), no tab strip.
    const onMobile = (panel: SquadTab) => (tab === panel ? undefined : "max-[900px]:hidden")
    const onDesktopOverview = tab === "chat" ? "min-[901px]:hidden" : undefined
    const panelAttrs = (panel: SquadTab) => ({
      id: squadPanelId(panel),
      role: "tabpanel" as const,
      "aria-labelledby": squadTabId(panel),
    })
    const tabs = [
      { id: "squad" as const, label: "Overview" },
      { id: "members" as const, label: "Members", count: undefined },
      { id: "chat" as const, label: "Chat", count: unread?.count ?? 0 },
    ]

    return (
      <div className="flex min-h-dvh flex-col min-[901px]:min-h-0">
        <Navbar />
        <SquadMain>
          <section data-squad-space="" className="flex min-w-0 flex-col gap-6 pb-8">
            <SquadTitleV4
              team={teamCardData}
              name={squad.team_name}
              engine={squad.engine}
              language={squad.language}
              jamStartDate={squad.jam_start_date}
              jamEndDate={squad.jam_end_date}
              createdAt={squad.created_at}
              nowMs={clockMs}
              coverMode={squad.cover_mode ?? null}
              gameGenre={squad.game_genre ?? null}
              cardStyle={squad.card_style ?? null}
              accentColor={squad.accent_color ?? null}
              listingTags={squad.listing_tags ?? null}
              end={
                isOwner && !xpClaimed && clockMs !== null && isJamFinished ? (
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
            />

            <StickyPageTabs
              tabs={tabs}
              value={tab}
              onChange={selectTab}
              label="Squad sections"
              idPrefix="squad"
              className="min-[901px]:hidden"
            />

            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-8 min-[901px]:grid-cols-[minmax(0,1fr)_20rem] min-[901px]:items-start xl:grid-cols-[minmax(0,1fr)_21rem]">
              <div className="flex min-w-0 flex-col gap-10">
                {showOwnerIncompleteBanner ? (
                  <div className={cn("flex min-w-0 flex-col items-start gap-2 border-l-2 border-primary bg-primary/5 px-4 py-3", onMobile("squad"), onDesktopOverview)}>
                    <p className="text-base font-extrabold text-foreground">Your squad profile is incomplete</p>
                    <p className="text-base text-muted-foreground">Add a description and a Discord link to attract more jammers.</p>
                    <Link prefetch={false} href={`/teams/${squad.id}/manage?section=settings`} className={SQUAD_BTN_PRIMARY}>
                      Set up squad
                    </Link>
                  </div>
                ) : null}

                <SquadSection
                  headingId="squad-about-title"
                  title="About this squad"
                  className={cn(onMobile("squad"), onDesktopOverview)}
                  {...panelAttrs("squad")}
                >
                  {description ? (
                    <div className="flex min-w-0 flex-col items-start gap-2">
                      <p
                        className={cn(
                          "max-w-prose whitespace-pre-wrap text-base leading-relaxed text-foreground/90 [overflow-wrap:anywhere]",
                          !aboutOpen && "line-clamp-6",
                        )}
                      >
                        {description}
                      </p>
                      {description.length > 280 ? (
                        <button
                          type="button"
                          className="inline-flex min-h-11 items-center rounded text-base font-bold text-teal underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-teal"
                          aria-expanded={aboutOpen}
                          onClick={() => setAboutOpen((open) => !open)}
                        >
                          {aboutOpen ? "Show less" : "Show more"}
                        </button>
                      ) : null}
                    </div>
                  ) : (
                    <p className="text-base text-muted-foreground">No description yet.</p>
                  )}
                  {isJamFinished ? (
                    <p className="border-l-2 border-lavender/60 bg-lavender/5 px-4 py-3 text-base text-lavender-text">
                      Jam ended: leave kudos to your teammates to help them build a stronger public profile.
                    </p>
                  ) : null}
                </SquadSection>

                <SquadSection
                  headingId="squad-seats-title"
                  title="Seats"
                  meta={teamCardData ? squadSeatsMeta(teamCardData) : `${members.length} members`}
                  className={cn(onMobile("members"), onDesktopOverview)}
                  {...panelAttrs("members")}
                >
                  <SquadSeatsV4
                    members={members}
                    seats={seats}
                    currentUserId={currentUserId}
                    showKudos
                    openSeatAction={
                      isOwner ? (
                        <Link prefetch={false} href="/find-members" className={SQUAD_BTN}>
                          Find jammers
                        </Link>
                      ) : null
                    }
                  />
                </SquadSection>

                <SimilarSquadsV4
                  team={teamCardData}
                  signedIn
                  nowMs={clockMs}
                  className={cn(onMobile("squad"), onDesktopOverview)}
                />

                <div
                  ref={setChatPanel}
                  {...panelAttrs("chat")}
                  className={cn("flex min-w-0 flex-col gap-4", tab === "chat" ? undefined : "hidden")}
                >
                  {/* Desktop: the chat replaces the overview column; TeamChat carries the "Squad chat" heading. */}
                  <div className="flex min-w-0 max-[900px]:hidden">
                    <button type="button" onClick={() => selectTab("squad")} className={SQUAD_BTN}>
                      Back to overview
                    </button>
                  </div>
                  <TeamChat
                    teamId={squad.id}
                    currentUserId={currentUserId}
                    listClassName="h-[max(14rem,calc(100dvh-26rem))] min-[901px]:h-[max(16rem,calc(100dvh-30rem))]"
                    unreadCount={unread?.count}
                    unreadCapped={unread?.capped}
                    onLatestMessageChange={onLatestMessageChange}
                    onIncomingMessage={onIncomingMessage}
                  />
                </div>
              </div>

              <SquadInfoBoxV4
                team={teamCardData}
                members={members}
                nowMs={clockMs}
                className={cn("max-[900px]:order-first", onMobile("squad"))}
                primary={
                  <button
                    type="button"
                    onClick={() => selectTab(tab === "chat" ? "squad" : "chat")}
                    aria-controls={squadPanelId("chat")}
                    className={cn(SQUAD_BTN_PRIMARY, "w-full max-[900px]:hidden")}
                  >
                    <MessageCircle className="size-4" aria-hidden />
                    {tab === "chat" ? "Hide squad chat" : "Open squad chat"}
                    <UnreadPill count={unread?.count ?? 0} capped={unread?.capped} />
                  </button>
                }
              >
                <SquadActions
                  variant="box"
                  teamId={squad.id}
                  teamName={squad.team_name}
                  isOwner={isOwner}
                  discordLink={squad.discord_link}
                />
                {openCount > 0 && isOwner ? (
                  <p className="text-base text-muted-foreground">
                    {openCount} open seat{openCount === 1 ? "" : "s"}. Review applications in Manage.
                  </p>
                ) : null}
              </SquadInfoBoxV4>
            </div>
          </section>
        </SquadMain>
      </div>
    )
  }

  return null
}
