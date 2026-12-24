import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { createAnonClient } from "@/lib/supabase/anon"
import { fetchPublicProfileDisplays } from "@/lib/public-profile-displays"
import { Navbar } from "@/components/navbar"
import { PublicProfileBadges } from "@/components/profile-gamification"
import { normalizePortfolioUrl } from "@/lib/portfolio-url"
import { VerifiedJammerBadge } from "@/components/profile-card"
import { jammerAvatarTransitionName } from "@/lib/view-transition-names"
import { GiveKudosControl } from "@/components/give-kudos-control"
import { InviteToSquadControl, type OwnedSquadOption } from "@/components/invite-to-squad-control"
import { SignedOutNotice } from "@/components/signed-out-notice"
import { parseProgrammingLanguages } from "@/lib/constants"
import { levelFromTotalXp } from "@/lib/gamification-level"
import { usersShareATeam } from "@/lib/kudos-collaboration"
import { kudosCountsMapFromRpcRows, type KudosCountRow } from "@/lib/kudos"
import { fetchTeammateDiscordUsernames, readOwnDiscordUsername } from "@/lib/profile-discord"
import { isMissingColumnError } from "@/lib/optional-column"
import { PROFILE_STYLE_COLUMNS } from "@/lib/profile-style-schema"
import { MainRegion } from "@/components/main-region"
import { SquadMain } from "@/components/squad/squad-v4"
import { JammerProfileV4 } from "@/components/account/jammer-profile-v4"
import { getProfileItchGames } from "@/lib/itch-games"
import { AppIcon } from "@/components/ui/app-icon"
import { ICON } from "@/lib/icons"
import { formatJamCalendarDate } from "@/lib/jam-date-utc"
import { FLEXIBLE_DATES_LABEL, formatListingDatesLabel, listingHasRealJamDates } from "@/lib/listing-dates"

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
  const dateLabel = listingHasRealJamDates(team.jam_start_date, team.jam_end_date, team.created_at)
    ? formatListingDatesLabel(team.jam_start_date, team.jam_end_date, team.created_at)
    : empty === "end"
      ? (formatJamCalendarDate(team.jam_end_date) ??
        formatJamCalendarDate(team.jam_start_date) ??
        FLEXIBLE_DATES_LABEL)
      : FLEXIBLE_DATES_LABEL

  return (
    <Link
      prefetch={false}
      href={`/teams/${team.id}`}
      className="flex min-h-14 flex-col items-stretch gap-2 px-2 py-4 transition-colors hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="min-w-0">
        <p className="truncate text-base font-extrabold text-foreground">
          {team.team_name?.trim() || "Untitled squad"}
        </p>
        <p className="truncate text-base text-muted-foreground">
          {team.game_name?.trim() || "Game jam project"}
        </p>
      </div>
      <span className="inline-flex min-w-0 shrink-0 items-center gap-2 text-base font-semibold tabular-nums text-muted-foreground">
        <AppIcon icon={ICON.dates} size="sm" tone="teal" />
        <span className="whitespace-normal break-normal">{dateLabel}</span>
      </span>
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
  const profileWithExtras = await supabase
    .from("profiles")
    .select(`${profileColumns}, programming_languages, ${PROFILE_STYLE_COLUMNS}`)
    .eq("id", userId)
    .maybeSingle()

  const missingExtras =
    profileWithExtras.error &&
    (isMissingColumnError(profileWithExtras.error, "programming_languages") ||
      isMissingColumnError(profileWithExtras.error, "banner_preset") ||
      isMissingColumnError(profileWithExtras.error, "profile_accent") ||
      isMissingColumnError(profileWithExtras.error, "profile_section_order"))

  const profileResult = missingExtras
    ? await supabase.from("profiles").select(profileColumns).eq("id", userId).maybeSingle()
    : profileWithExtras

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

  const isOwn = viewerId === userId

  // INT-8: read-only kudos total + privacy-safe Discord handle for the v4 profile header & At a glance.
  let kudosTotal = 0
  try {
    const { data: kudosRows } = await supabase.rpc("get_kudos_counts_for_users", { p_user_ids: [userId] })
    const map = kudosCountsMapFromRpcRows((kudosRows ?? []) as KudosCountRow[])
    const counts = map.get(userId)
    if (counts) {
      kudosTotal = Object.values(counts).reduce((sum, n) => sum + (typeof n === "number" ? n : 0), 0)
    }
  } catch {
    kudosTotal = 0
  }

  let discordHandle: string | null = null
  try {
    if (isOwn) {
      discordHandle = await readOwnDiscordUsername(supabase, userId)
    } else if (viewerSharesTeamWithReceiver) {
      const map = await fetchTeammateDiscordUsernames(supabase, [userId])
      discordHandle = map[userId] ?? null
    }
  } catch {
    discordHandle = null
  }
  const shippedGames = await getProfileItchGames(userId)
  const emptyOwn =
    isOwn && !publicBio && !roleSlots && !primaryRole && !profile.default_engine && allJamTeams.length === 0

  return (
    <div className="flex min-h-dvh flex-col">
      <Navbar />
      <SquadMain>
        <JammerProfileV4
          isOwn={isOwn}
          displayName={displayName}
          bio={publicBio}
          portfolioUrl={publicPortfolioUrl}
          level={publicLevel}
          currentTitle={publicTitle}
          completedJamsCount={completedJamsCount}
          kudosTotal={kudosTotal}
          discordHandle={discordHandle}
          emptyOwn={emptyOwn}
          shippedGames={shippedGames}
          bannerPreset={"banner_preset" in profile ? (profile.banner_preset as string | null) : null}
          profileAccent={"profile_accent" in profile ? (profile.profile_accent as string | null) : null}
          profileSectionOrder={
            "profile_section_order" in profile && Array.isArray(profile.profile_section_order)
              ? (profile.profile_section_order as string[])
              : null
          }
          card={{
            avatarUrl: profile.avatar_url ?? null,
            displayName,
            fallbackName: displayName,
            currentTitle: publicTitle,
            level: publicLevel,
            defaultRole: roleSlots ? undefined : primaryRole,
            secondaryRole: roleSlots ? undefined : secondaryRole,
            jamStyle: profile.jam_style ?? null,
            defaultLanguage: profile.default_language ?? null,
            programmingLanguages,
            roleSlots,
            defaultEngine: profile.default_engine ?? null,
            avatarTransitionName: jammerAvatarTransitionName(userId),
            badges: isVerifiedJammer ? <VerifiedJammerBadge /> : null,
            subtitle: isVerifiedJammer
              ? `Verified jammer with ${completedJamsCount} completed jam${completedJamsCount > 1 ? "s" : ""}.`
              : null,
          }}
          currentRows={currentJamTeams.map((team) => (
            <ProfileJamTeamRow key={team.id} team={team} empty="flexible" />
          ))}
          historyRows={completedJamTeams.map((team) => (
            <ProfileJamTeamRow key={team.id} team={team} empty="end" />
          ))}
          badges={<PublicProfileBadges userId={userId} />}
          kudosControl={
            isOwn ? null : (
              <GiveKudosControl
                receiverId={userId}
                viewerUserId={viewerId}
                viewerSharesTeamWithReceiver={viewerSharesTeamWithReceiver}
                profileDisplayName={displayName}
              />
            )
          }
          inviteControl={
            isOwn ? null : (
              <InviteToSquadControl
                inviteeId={userId}
                inviteeDisplayName={displayName}
                viewerUserId={viewerId}
                squads={ownedSquads}
                alreadyInvitedTeamIds={alreadyInvitedTeamIds}
                memberTeamIds={memberTeamIdsForInvitee}
              />
            )
          }
        />
      </SquadMain>
    </div>
  )
}
