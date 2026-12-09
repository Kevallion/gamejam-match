import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, ExternalLink } from "lucide-react"
import { createClient } from "@/lib/supabase/server"
import { createAnonClient } from "@/lib/supabase/anon"
import { fetchPublicProfileDisplays } from "@/lib/public-profile-displays"
import { Navbar } from "@/components/navbar"
import { PublicProfileBadges } from "@/components/profile-gamification"
import { normalizePortfolioUrl } from "@/lib/portfolio-url"
import { ProfileCard, VerifiedJammerBadge } from "@/components/profile-card"
import { jammerAvatarTransitionName } from "@/lib/view-transition-names"
import { GiveKudosControl } from "@/components/give-kudos-control"
import { InviteToSquadControl, type OwnedSquadOption } from "@/components/invite-to-squad-control"
import { Button } from "@/components/ui/button"
import { SignedOutNotice } from "@/components/signed-out-notice"
import { parseProgrammingLanguages } from "@/lib/constants"
import { levelFromTotalXp } from "@/lib/gamification-level"
import { usersShareATeam } from "@/lib/kudos-collaboration"
import { isMissingColumnError } from "@/lib/optional-column"
import { MainRegion } from "@/components/main-region"
import { JamDatesChip } from "@/components/jam-dates-chip"

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

type PageProps = {
  params: Promise<{ userId: string }>
}

type CompletedJamTeam = {
  id: string
  team_name: string | null
  game_name: string | null
  jam_start_date: string | null
  jam_end_date: string | null
  created_at: string | null
}

function isCompletedJamTeam(team: CompletedJamTeam, nowIso: string): boolean {
  return Boolean(team.jam_end_date && team.jam_end_date < nowIso)
}

function ProfileJamTeamRow({
  team,
  empty,
}: {
  team: CompletedJamTeam
  empty: "flexible" | "end"
}) {
  return (
    <Link prefetch={false}
      href={`/teams/${team.id}`}
      className="flex flex-col items-stretch gap-2 rounded-xl border border-border/50 bg-card/70 px-3 py-2 transition-colors hover:border-teal/40 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-foreground">
          {team.team_name?.trim() || "Untitled squad"}
        </p>
        <p className="truncate text-xs text-muted-foreground">
          {team.game_name?.trim() || "Game jam project"}
        </p>
      </div>
      <JamDatesChip
        className="w-full sm:w-auto sm:shrink-0"
        wrapLabel
        empty={empty}
        jamStartDate={team.jam_start_date}
        jamEndDate={team.jam_end_date}
        createdAt={team.created_at}
      />
    </Link>
  )
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { userId } = await params
  if (!UUID_RE.test(userId)) {
    return { title: "Profile" }
  }
  const supabase = createAnonClient()
  const publicProfiles = await fetchPublicProfileDisplays(supabase, [userId])
  const name = publicProfiles[userId]?.username?.trim() || "Jammer"
  const title = `${name} — GameJamCrew`
  const description = `View ${name}'s public jammer profile, level, and badges on GameJamCrew.`
  return {
    title: name,
    description,
    openGraph: {
      title,
      description,
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  }
}

export default async function JammerPublicProfilePage({ params }: PageProps) {
  const { userId } = await params
  if (!UUID_RE.test(userId)) {
    notFound()
  }

  const supabase = await createClient()
  const {
    data: { user: viewer },
  } = await supabase.auth.getUser()
  if (!viewer) {
    // Profiles are only readable with a session (S7).
    return (
      <div className="flex min-h-dvh flex-col">
        <Navbar />
        <MainRegion className="flex-1 pt-20">
          <SignedOutNotice
            title="Sign in to view this jammer"
            description="Jammer profiles are only visible to signed-in members."
            next={`/jammer/${userId}`}
          />
        </MainRegion>
      </div>
    )
  }
  const profileColumns =
    "username, avatar_url, bio, xp, current_title, default_role, default_engine, portfolio_url, jam_style, default_language, profile_roles(role, experience_level, is_primary)"
  const profileWithLanguages = await supabase
    .from("profiles")
    .select(`${profileColumns}, programming_languages`)
    .eq("id", userId)
    .maybeSingle()

  const profileResult =
    profileWithLanguages.error && isMissingColumnError(profileWithLanguages.error, "programming_languages")
      ? await supabase.from("profiles").select(profileColumns).eq("id", userId).maybeSingle()
      : profileWithLanguages

  const profile = profileResult.data
  if (!profile || profileResult.error) {
    notFound()
  }

  const programmingLanguages = parseProgrammingLanguages(
    "programming_languages" in profile ? profile.programming_languages : null,
  )

  const displayName = profile.username?.trim() || "Jammer"
  // Bio comes from the profile itself (readable by signed-in viewers since S7),
  // not from an availability post, so it shows even without an active post.
  const publicBio = typeof profile.bio === "string" ? profile.bio.trim() : ""

  const publicXp = typeof profile.xp === "number" ? profile.xp : 0
  const publicLevel = levelFromTotalXp(publicXp)
  const publicTitle = profile.current_title?.trim() || "Rookie Jammer"
  const publicPortfolioUrl = normalizePortfolioUrl(profile.portfolio_url ?? null)
  type ProfileRoleRow = {
    role?: string | null
    experience_level?: string | null
    is_primary?: boolean | null
  }
  const sortedRoles = ((profile.profile_roles ?? []) as ProfileRoleRow[])
    .filter((role) => role?.role?.trim())
    .sort((a, b) => Number(b.is_primary === true) - Number(a.is_primary === true))
  const roleSlots =
    sortedRoles.length > 0
      ? sortedRoles.map((row) => ({
          role: row.role!.trim(),
          experience_level: row.experience_level?.trim() || "regular",
          is_primary: row.is_primary === true,
        }))
      : null
  const primaryRole = sortedRoles[0]?.role?.trim() || profile.default_role || null
  const secondaryRole = sortedRoles[1]?.role?.trim() || null

  const viewerId = viewer.id
  let viewerSharesTeamWithReceiver = false
  let ownedSquads: OwnedSquadOption[] = []
  let alreadyInvitedTeamIds: string[] = []
  let memberTeamIdsForInvitee: string[] = []
  const nowIso = new Date().toISOString()
  const { data: ownedTeams } = await supabase
    .from("teams")
    .select("id, team_name, game_name, jam_start_date, jam_end_date, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(16)

  const { data: memberRows } = await supabase
    .from("team_members")
    .select("team_id")
    .eq("user_id", userId)

  const memberTeamIds = [...new Set((memberRows ?? []).map((row) => row.team_id).filter(Boolean))]
  const { data: memberTeams } =
    memberTeamIds.length > 0
      ? await supabase
          .from("teams")
          .select("id, team_name, game_name, jam_start_date, jam_end_date, created_at")
          .in("id", memberTeamIds)
          .order("created_at", { ascending: false })
          .limit(16)
      : { data: [] as CompletedJamTeam[] }

  const teamsMap = new Map<string, CompletedJamTeam>()
  for (const team of (ownedTeams ?? []) as CompletedJamTeam[]) {
    teamsMap.set(team.id, team)
  }
  for (const team of (memberTeams ?? []) as CompletedJamTeam[]) {
    teamsMap.set(team.id, team)
  }
  const allJamTeams = [...teamsMap.values()]
  const completedJamTeams = allJamTeams
    .filter((team) => isCompletedJamTeam(team, nowIso))
    .sort((a, b) => (b.jam_end_date ?? "").localeCompare(a.jam_end_date ?? ""))
    .slice(0, 8)
  const currentJamTeams = allJamTeams
    .filter((team) => !isCompletedJamTeam(team, nowIso))
    .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""))
    .slice(0, 8)
  const completedJamsCount = completedJamTeams.length
  const isVerifiedJammer = completedJamsCount > 0

  if (viewerId && viewerId !== userId) {
    viewerSharesTeamWithReceiver = await usersShareATeam(supabase, viewerId, userId)
    const { data: squads } = await supabase
      .from("teams")
      .select("id, team_name")
      .eq("user_id", viewerId)
      .order("created_at", { ascending: false })
    ownedSquads = (squads ?? []).map((squad) => ({
      id: squad.id as string,
      teamName: ((squad.team_name as string | null) ?? "Untitled squad").trim() || "Untitled squad",
    }))

    const viewerTeamIds = ownedSquads.map((squad) => squad.id)
    if (viewerTeamIds.length > 0) {
      const { data: existingInvitations } = await supabase
        .from("join_requests")
        .select("team_id")
        .eq("sender_id", userId)
        .eq("type", "invitation")
        .in("team_id", viewerTeamIds)
        .in("status", ["pending", "accepted"])

      alreadyInvitedTeamIds = (existingInvitations ?? [])
        .map((row) => row.team_id as string | null)
        .filter((id): id is string => Boolean(id))

      const { data: inviteeMemberships } = await supabase
        .from("team_members")
        .select("team_id")
        .eq("user_id", userId)
        .in("team_id", viewerTeamIds)
      memberTeamIdsForInvitee = (inviteeMemberships ?? [])
        .map((row) => row.team_id as string | null)
        .filter((id): id is string => Boolean(id))
    }
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <Navbar />
      <MainRegion className="flex-1">
        <section className="relative overflow-hidden border-b border-border/40 bg-card/30 px-3 pb-8 pt-8 sm:px-4 sm:pb-10 sm:pt-10 lg:px-6 lg:pb-14 lg:pt-28">
<div className="relative mx-auto max-w-3xl">
            <Button variant="ghost" size="sm" className="-ml-2 mb-5 gap-2 text-muted-foreground sm:mb-7" asChild>
              <Link href="/find-members">
                <ArrowLeft className="size-4" />
                Find teammates
              </Link>
            </Button>
            <div className="space-y-4 sm:space-y-5">
              <p className="text-left text-xs font-semibold text-muted-foreground">
                Public profile
              </p>
              <div className="w-full">
                <h1 className="sr-only">{displayName}</h1>
                <ProfileCard
                  avatarUrl={profile.avatar_url ?? null}
                  displayName={displayName}
                  fallbackName={displayName}
                  currentTitle={publicTitle}
                  level={publicLevel}
                  defaultRole={roleSlots ? undefined : primaryRole}
                  secondaryRole={roleSlots ? undefined : secondaryRole}
                  jamStyle={profile.jam_style ?? null}
                  defaultLanguage={profile.default_language ?? null}
                  programmingLanguages={programmingLanguages}
                  roleSlots={roleSlots}
                  defaultEngine={profile.default_engine ?? null}
                  size="lg"
                  avatarTransitionName={jammerAvatarTransitionName(userId)}
                  badges={isVerifiedJammer ? <VerifiedJammerBadge /> : null}
                  subtitle={
                    isVerifiedJammer
                      ? `Verified jammer with ${completedJamsCount} completed jam${completedJamsCount > 1 ? "s" : ""}.`
                      : null
                  }
                  className="w-full justify-start"
                />
                {publicBio ? (
                  <section className="pt-4" aria-labelledby="jammer-about-heading">
                    <h2 id="jammer-about-heading" className="text-sm font-semibold text-foreground">
                      About
                    </h2>
                    <p className="mt-1 whitespace-pre-line break-words text-sm leading-relaxed text-muted-foreground">
                      {publicBio}
                    </p>
                  </section>
                ) : null}
                <PublicProfileBadges userId={userId} className="pt-3" />
                <div className="flex flex-col gap-3 pt-4 sm:flex-row sm:flex-wrap sm:items-center">
                  {publicPortfolioUrl ? (
                    <Button asChild variant="outline" className="w-full gap-2 rounded-xl sm:w-auto">
                      <a href={publicPortfolioUrl} target="_blank" rel="noopener noreferrer">
                        Portfolio
                        <ExternalLink className="size-4" />
                      <span className="sr-only"> (opens in a new tab)</span></a>
                    </Button>
                  ) : null}

                  <div className="w-full sm:w-auto">
                    <GiveKudosControl
                      receiverId={userId}
                      viewerUserId={viewerId}
                      viewerSharesTeamWithReceiver={viewerSharesTeamWithReceiver}
                      profileDisplayName={displayName}
                    />
                  </div>

                  <div className="w-full sm:w-auto">
                    <InviteToSquadControl
                      inviteeId={userId}
                      inviteeDisplayName={displayName}
                      viewerUserId={viewerId}
                      squads={ownedSquads}
                      alreadyInvitedTeamIds={alreadyInvitedTeamIds}
                      memberTeamIds={memberTeamIdsForInvitee}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="px-3 py-6 sm:px-4 sm:py-8 lg:px-6 lg:py-10">
          <div className="mx-auto max-w-3xl space-y-6">
            {currentJamTeams.length > 0 ? (
              <div className="rounded-2xl border border-border/50 bg-card/60 p-4 sm:p-5">
                <h2 className="text-base font-bold text-foreground sm:text-lg">Current squads</h2>
                <div className="mt-3 space-y-2">
                  {currentJamTeams.map((team) => (
                    <ProfileJamTeamRow key={team.id} team={team} empty="flexible" />
                  ))}
                </div>
              </div>
            ) : null}
            <div className="rounded-2xl border border-border/50 bg-card/60 p-4 sm:p-5">
              <h2 className="text-base font-bold text-foreground sm:text-lg">Jam History</h2>
              {completedJamTeams.length === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">No completed jams shared yet.</p>
              ) : (
                <div className="mt-3 space-y-2">
                  {completedJamTeams.map((team) => (
                    <ProfileJamTeamRow key={team.id} team={team} empty="end" />
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      </MainRegion>
    </div>
  )
}
