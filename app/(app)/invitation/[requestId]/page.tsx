import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { discordLinkFromEmbed, type TeamDiscordEmbed } from "@/lib/team-discord"
import { Navbar } from "@/components/navbar"
import {
  InvitationRespondClient,
  type InvitationPageTeam,
} from "./invitation-respond-client"
import { MainRegion } from "@/components/main-region"

type PageProps = {
  params: Promise<{ requestId: string }>
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { requestId } = await params
  return {
    title: "Invitation",
    description: `Review squad invitation ${requestId.slice(0, 8)}… on GameJamCrew.`,
  }
}

export default async function InvitationPage({ params }: PageProps) {
  const { requestId } = await params
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return (
      <div className="flex min-h-dvh flex-col bg-background min-[901px]:min-h-0">
        <Navbar />
        <MainRegion className="flex-1 px-4 pb-12 pt-6 sm:px-6 min-[901px]:pt-8">
          <section className="mx-auto flex w-full max-w-2xl flex-col items-start gap-4 rounded-2xl border border-border bg-card p-6">
            <h1 className="text-2xl font-extrabold text-foreground">Sign in to view this invitation</h1>
            <p className="text-base text-muted-foreground">
              Open GameJamCrew with the account that received the invite, then use the link from your email again.
            </p>
            <Link
              href="/"
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-4 text-base font-extrabold text-primary-foreground hover:bg-primary/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
            >
              Back to home
            </Link>
          </section>
        </MainRegion>
      </div>
    )
  }

  const { data: row, error } = await supabase
    .from("join_requests")
    .select(
      `id, status, type, target_role, message, sender_id, team_id,
       teams (
         team_name, game_name, engine, description, team_vibe, experience_required, user_id,
         external_jams (title),
         team_discord_links (discord_link)
       )`,
    )
    .eq("id", requestId)
    .maybeSingle()

  if (error || !row || row.type !== "invitation" || row.sender_id !== user.id) {
    notFound()
  }

  const teamRaw = row.teams as {
    team_name?: string | null
    game_name?: string | null
    engine?: string | null
    description?: string | null
    team_vibe?: string | null
    experience_required?: string | null
    team_discord_links?: TeamDiscordEmbed
    user_id?: string | null
    external_jams?: { title?: string | null } | { title?: string | null }[] | null
  } | null

  if (!teamRaw || !row.team_id) {
    notFound()
  }

  const jamRaw = teamRaw.external_jams
  const jam = Array.isArray(jamRaw) ? jamRaw[0] : jamRaw

  const team: InvitationPageTeam = {
    team_name: teamRaw.team_name ?? null,
    game_name: teamRaw.game_name ?? null,
    engine: teamRaw.engine ?? null,
    description: teamRaw.description ?? null,
    team_vibe: teamRaw.team_vibe ?? null,
    experience_required: teamRaw.experience_required ?? null,
    discord_link: discordLinkFromEmbed(teamRaw.team_discord_links),
    jam_title: jam?.title ?? null,
  }

  const captainId = teamRaw.user_id ?? null
  let captainUsername: string | null = null
  let captainAvatarUrl: string | null = null
  if (captainId) {
    const { data: cap } = await supabase
      .from("profiles")
      .select("username, avatar_url")
      .eq("id", captainId)
      .maybeSingle()
    captainUsername = cap?.username ?? null
    captainAvatarUrl = cap?.avatar_url ?? null
  }

  return (
    <InvitationRespondClient
      requestId={row.id as string}
      status={row.status as string}
      targetRole={row.target_role as string | null}
      inviteMessage={row.message as string | null}
      teamId={row.team_id as string}
      team={team}
      captainUserId={captainId}
      captainUsername={captainUsername}
      captainAvatarUrl={captainAvatarUrl}
    />
  )
}
