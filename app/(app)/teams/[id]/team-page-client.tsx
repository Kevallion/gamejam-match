"use client"

import { cn } from "@/lib/utils"
import { useEffect, useState } from "react"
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
import { SquadHeader } from "@/components/squad/squad-header"
import { SquadActions } from "@/components/squad/squad-actions"
import { SquadMembers, type SquadMemberView } from "@/components/squad/squad-members"
import { ClaimJamXpButton } from "@/components/squad/claim-jam-xp-button"
import { SQUAD_FLAT_SURFACE } from "@/lib/squad-surface"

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

    return (
      <div className="flex min-h-dvh flex-col">
        <Navbar />
        <MainRegion className={cn("flex-1", SQUAD_FLAT_SURFACE)}>
          <section className="px-4 pb-16 pt-16 lg:px-6 lg:pb-24 lg:pt-24">
            <div className="mx-auto w-full max-w-4xl lg:max-w-6xl">
              <Button
                asChild
                variant="ghost"
                className="mb-4 min-h-11 gap-2 text-base text-muted-foreground hover:text-foreground"
              >
                <Link href="/dashboard">
                  <ArrowLeft className="size-4" />
                  Back to dashboard
                </Link>
              </Button>

              {/* DOM order = mobile order (header, banner, chat, members). Desktop puts the chat in a right column. */}
              <div
                className={cn(
                  "grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-start lg:gap-6",
                  showOwnerIncompleteBanner ? "lg:grid-rows-[auto_auto_1fr]" : "lg:grid-rows-[auto_1fr]",
                )}
              >
                <div className="min-w-0 lg:col-start-1 lg:row-start-1">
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
                  />
                </div>

                {showOwnerIncompleteBanner ? (
                  <Alert className="min-w-0 border-primary/30 bg-primary/5 lg:col-start-1 lg:row-start-2">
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

                <div
                  className={cn(
                    "min-w-0 lg:sticky lg:top-24 lg:col-start-2 lg:row-start-1",
                    showOwnerIncompleteBanner ? "lg:row-span-3" : "lg:row-span-2",
                  )}
                >
                  <TeamChat
                    teamId={squad.id}
                    currentUserId={currentUserId}
                    listClassName="h-80 lg:h-[min(60dvh,34rem)]"
                  />
                </div>

                <Card
                  className={cn(
                    "min-w-0 gap-4 rounded-2xl border-border/50 p-4 sm:p-6 lg:col-start-1",
                    showOwnerIncompleteBanner ? "lg:row-start-3" : "lg:row-start-2",
                  )}
                >
                  {description ? (
                    <div className="space-y-2">
                      <h2 className="text-lg font-bold text-foreground">About</h2>
                      <p className="whitespace-pre-wrap break-words text-base leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
                        {description}
                      </p>
                    </div>
                  ) : null}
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
                </Card>
              </div>
            </div>
          </section>
        </MainRegion>
      </div>
    )
  }

  return null
}
