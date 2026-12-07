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
import { ArrowLeft, UsersRound, Globe, Info } from "lucide-react"
import { TagLabel } from "@/components/tag-icon"
import { toast } from "sonner"
import { UserAvatar } from "@/components/user-avatar"
import { Badge } from "@/components/ui/badge"
import { ROLE_STYLES, languageOptionLabel } from "@/lib/constants"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { TeamNotFoundView } from "./team-not-found-view"
import { MainRegion } from "@/components/main-region"
import { JamDatesChip } from "@/components/jam-dates-chip"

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

type SquadMember = {
  userId: string
  username: string
  avatarUrl: string | null
  roleKey: string | null
  roleLabel: string
  isLeader: boolean
  discordUsername?: string | null
}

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
        const roleLabel = style?.label ?? (key ?? "Member")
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
        <MainRegion className="mx-auto w-full max-w-4xl flex-1 px-4 pb-12 pt-24 lg:px-6">
          <Skeleton className="mb-6 h-9 w-32 rounded-xl" />
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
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

    return (
      <div className="flex min-h-dvh flex-col">
        <Navbar />
        <MainRegion className="flex-1">
          <section className="relative overflow-hidden px-4 pb-8 pt-16 lg:px-6 lg:pt-24 lg:pb-12">
<div className="relative mx-auto max-w-4xl">
              <Button
                asChild
                variant="ghost"
                className="mb-6 gap-2 text-muted-foreground hover:text-foreground"
              >
                <Link href="/dashboard">
                  <ArrowLeft className="size-4" />
                  Back to Dashboard
                </Link>
              </Button>
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-4 py-2 text-sm font-medium text-primary">
                <UsersRound className="size-4" />
                Squad space
              </div>
              <h1 className="text-balance text-3xl font-extrabold tracking-tight text-foreground md:text-4xl">
                {squad.team_name}
              </h1>
              <p className="mt-2 text-muted-foreground">{squad.game_name}</p>
              <JamDatesChip
                className="mt-3"
                jamStartDate={squad.jam_start_date}
                jamEndDate={squad.jam_end_date}
                createdAt={squad.created_at}
              />
            </div>
          </section>

          <section className="px-4 pb-16 pt-4 lg:px-6 lg:pb-24">
            <div className="mx-auto max-w-4xl">
              {showOwnerIncompleteBanner && (
                <Alert className="mb-4 border-primary/30 bg-primary/5">
                  <Info className="text-primary" />
                  <AlertTitle>Your squad profile is incomplete.</AlertTitle>
                  <AlertDescription>
                    Your squad profile is incomplete. Add a description and Discord link to attract more jammers!
                    <div className="mt-2">
                      <Button asChild size="sm" className="rounded-lg">
                        <Link href={`/teams/${squad.id}/manage`}>Set up squad</Link>
                      </Button>
                    </div>
                  </AlertDescription>
                </Alert>
              )}
              <Tabs defaultValue="overview">
                <TabsList className="mb-4">
                  <TabsTrigger value="overview">Squad overview</TabsTrigger>
                  <TabsTrigger value="chat">Squad chat</TabsTrigger>
                </TabsList>

                <TabsContent value="overview" className="mt-0">
                  <Card className="rounded-2xl border-border/50">
                    <div className="p-6 space-y-4">
                      <h2 className="text-lg font-bold text-foreground">
                        Squad overview
                      </h2>
                      <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
                        {squad.engine ? (
                          <TagLabel kind="engine" value={squad.engine} size="xs" />
                        ) : null}
                        <span className="inline-flex items-center gap-2">
                          <Globe className="size-3.5 text-teal" />
                          {languageOptionLabel(squad.language)}
                        </span>
                        {squad.discord_link && (
                          <Button
                            asChild
                            variant="outline"
                            className="gap-2 rounded-xl border-primary/40 text-primary hover:bg-primary/10 hover:text-primary"
                          >
                            <Link
                              href={squad.discord_link}
                              target="_blank"
                              rel="noreferrer"
                            >
                              Join Discord
                            <span className="sr-only"> (opens in a new tab)</span></Link>
                          </Button>
                        )}
                      </div>
                      <p className="text-sm leading-relaxed text-muted-foreground whitespace-pre-wrap">
                        {squad.description}
                      </p>
                      <div className="space-y-3">
                        <h3 className="text-sm font-semibold text-foreground">
                          Squad members
                        </h3>
                        {isJamFinished ? (
                          <div className="rounded-xl border border-lavender/35 bg-lavender/10 px-3 py-2 text-xs text-lavender">
                            Jam ended: leave kudos to your teammates to help them build a stronger public profile.
                          </div>
                        ) : null}
                        {members.length === 0 ? (
                          <p className="text-sm text-muted-foreground">
                            No other members have joined this squad yet.
                          </p>
                        ) : (
                          <div className="flex flex-col gap-3">
                            {members.map((member) => {
                              const roleClasses = member.isLeader
                                ? "bg-primary/10 text-primary"
                                : member.roleKey && ROLE_STYLES[member.roleKey]
                                  ? ROLE_STYLES[member.roleKey].color
                                  : "bg-muted text-muted-foreground"
                              return (
                                <div
                                  key={member.userId}
                                  className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-card/60 px-3 py-2"
                                >
                                  <div className="flex flex-1 items-center gap-3 min-w-0">
                                    <UserAvatar
                                      src={member.avatarUrl}
                                      fallbackName={member.username}
                                      size="xs"
                                    />
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-2">
                                        <p className="truncate text-sm font-semibold text-foreground">
                                          {member.username}
                                        </p>
                                        {member.userId !== currentUserId ? (
                                          <Button
                                            asChild
                                            variant="outline"
                                            size="sm"
                                            className="h-6 rounded-lg border-lavender/40 bg-lavender/10 px-2 text-xs font-semibold text-lavender hover:bg-lavender/20"
                                          >
                                            <Link href={`/jammer/${member.userId}`}>Give kudos</Link>
                                          </Button>
                                        ) : null}
                                      </div>
                                      {member.discordUsername && (
                                        <p className="truncate text-xs text-muted-foreground">
                                          Discord: {member.discordUsername}
                                        </p>
                                      )}
                                    </div>
                                  </div>
                                  <Badge
                                    variant="outline"
                                    className={cn("shrink-0 rounded-full px-3 py-0.5 text-base font-semibold", roleClasses)}
                                  >
                                    {member.roleLabel}
                                  </Badge>
                                </div>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  </Card>
                </TabsContent>

                <TabsContent value="chat" className="mt-0">
                  <TeamChat teamId={squad.id} currentUserId={currentUserId} />
                </TabsContent>
              </Tabs>
            </div>
          </section>
        </MainRegion>
      </div>
    )
  }

  return null
}
