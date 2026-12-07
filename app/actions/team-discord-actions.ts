"use server"

import { revalidatePath } from "next/cache"
import { createClient } from "@/lib/supabase/server"
import { fetchTeamDiscordLink, upsertTeamDiscordLink } from "@/lib/team-discord"
import { shouldNotifyDiscordLinkChange } from "@/lib/notification-discord-dedupe"

const TEAM_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const DISCORD_LINK_REGEX = /^https:\/\/(discord\.gg\/|discord\.com\/invite\/)/i

export type UpdateTeamDiscordLinkResult =
  | {
      success: true
      changed: boolean
      previousLink: string | null
      nextLink: string | null
      actorUserId: string
    }
  | {
      success: false
      error: string
      code: "UNAUTHORIZED" | "FORBIDDEN" | "INVALID_INPUT" | "UNKNOWN"
    }

/**
 * Owner-only update of the squad Discord invite.
 * Writes team_discord_links, then revalidates the dashboard and squad pages
 * so the new link is not served from a stale App Router payload.
 */
export async function updateTeamDiscordLink(
  teamId: string,
  discordLink: string | null,
): Promise<UpdateTeamDiscordLinkResult> {
  if (typeof teamId !== "string" || !TEAM_ID_RE.test(teamId)) {
    return { success: false, error: "Invalid squad.", code: "INVALID_INPUT" }
  }

  const trimmed = (discordLink ?? "").trim()
  const nextLink = trimmed ? trimmed : null
  if (nextLink && !DISCORD_LINK_REGEX.test(nextLink)) {
    return {
      success: false,
      error: "The link must start with https://discord.gg/ or https://discord.com/invite/",
      code: "INVALID_INPUT",
    }
  }

  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()
  if (authError || !user) {
    return { success: false, error: "You must be signed in.", code: "UNAUTHORIZED" }
  }

  const { data: team, error: teamError } = await supabase
    .from("teams")
    .select("id, user_id")
    .eq("id", teamId)
    .maybeSingle()

  if (teamError) {
    return { success: false, error: teamError.message, code: "UNKNOWN" }
  }
  if (!team || team.user_id !== user.id) {
    return { success: false, error: "Only the squad owner can edit this link.", code: "FORBIDDEN" }
  }

  const previousLink = await fetchTeamDiscordLink(supabase, teamId)
  if (!shouldNotifyDiscordLinkChange(previousLink, nextLink) && (previousLink ?? null) === nextLink) {
    revalidatePath("/dashboard")
    revalidatePath(`/teams/${teamId}`)
    revalidatePath(`/teams/${teamId}/manage`)
    return {
      success: true,
      changed: false,
      previousLink,
      nextLink,
      actorUserId: user.id,
    }
  }

  const { error } = await upsertTeamDiscordLink(supabase, teamId, nextLink)
  if (error) {
    return { success: false, error, code: "UNKNOWN" }
  }

  revalidatePath("/dashboard")
  revalidatePath(`/teams/${teamId}`)
  revalidatePath(`/teams/${teamId}/manage`)

  return {
    success: true,
    changed: shouldNotifyDiscordLinkChange(previousLink, nextLink),
    previousLink,
    nextLink,
    actorUserId: user.id,
  }
}