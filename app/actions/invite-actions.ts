"use server"

import { createClient } from "@/lib/supabase/server"
import { notifyInviteeInvitation } from "@/lib/team-notifications"
import { awardXP } from "@/lib/gamification"
import type { GamificationRewardSummary } from "@/lib/gamification-reward-types"
import { ROLE_OPTIONS } from "@/lib/constants"

type TeamLookingForEntry = { role?: string; level?: string }
type ProfileRoleRow = { role?: string | null; is_primary?: boolean | null }

const ROLE_VALUES = new Set<string>(ROLE_OPTIONS.map((o) => o.value))

function logInviteDbError(scope: string, error: { code?: string | null } | null | undefined) {
  console.error(`[invite:${scope}]`, { code: error?.code ?? null })
}

function inviteInsertErrorMessage(error: { code?: string | null }): string {
  if (error.code === "23505") {
    return "An invitation is already pending for this jammer on this squad."
  }
  return "Could not send the invitation."
}

export type SendTeamInvitationInput = {
  teamId: string
  inviteeUserId: string
  inviteeUsername: string
  targetRole: string
  message: string
}

export type SendTeamInvitationResult =
  | { success: true; gamification?: GamificationRewardSummary }
  | { success: false; error: string }

export type SendProfileInvitationInput = {
  teamId: string
  inviteeUserId: string
  inviteeUsername?: string | null
}

export type SendProfileInvitationResult =
  | { success: true }
  | { success: false; error: string }

/**
 * Owner sends a squad invitation (join_requests.type = invitation). Awards INVITE_MEMBER XP to the inviter.
 */
export async function sendTeamInvitation(input: SendTeamInvitationInput): Promise<SendTeamInvitationResult> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return { success: false, error: "You must be signed in." }
  }

  const { data: team, error: teamError } = await supabase
    .from("teams")
    .select("id, user_id, team_name, looking_for")
    .eq("id", input.teamId)
    .single()

  if (teamError || !team?.user_id || team.user_id !== user.id) {
    return { success: false, error: "You can only invite from teams you own." }
  }

  if (input.inviteeUserId === user.id) {
    return { success: false, error: "You cannot invite yourself." }
  }

  const { data: existingMember } = await supabase
    .from("team_members")
    .select("id")
    .eq("team_id", input.teamId)
    .eq("user_id", input.inviteeUserId)
    .maybeSingle()
  if (existingMember) {
    return { success: false, error: "This jammer is already a member of this squad." }
  }

  const msg = input.message?.trim() || "You've been invited to join our squad!"
  const name = input.inviteeUsername?.trim() || "A Jammer"
  const normalizedTargetRole = input.targetRole.trim().toLowerCase()

  // Keep team requirements in sync with invitations:
  // if owner invites for a role not currently in looking_for, add it automatically.
  if (ROLE_VALUES.has(normalizedTargetRole)) {
    const rawLookingFor = Array.isArray(team.looking_for)
      ? (team.looking_for as TeamLookingForEntry[])
      : []
    const alreadyPresent = rawLookingFor.some(
      (entry) => entry?.role?.trim().toLowerCase() === normalizedTargetRole,
    )
    if (!alreadyPresent) {
      const nextLookingFor: TeamLookingForEntry[] = [
        ...rawLookingFor,
        { role: normalizedTargetRole, level: "regular" },
      ]
      const { error: updateTeamError } = await supabase
        .from("teams")
        .update({ looking_for: nextLookingFor })
        .eq("id", input.teamId)
        .eq("user_id", user.id)
      if (updateTeamError) {
        return { success: false, error: "Could not update team roles before sending invitation." }
      }
    }
  }

  const { data: inserted, error: insertError } = await supabase
    .from("join_requests")
    .insert({
      team_id: input.teamId,
      sender_id: input.inviteeUserId,
      sender_name: name,
      message: msg,
      status: "pending",
      type: "invitation",
      target_role: normalizedTargetRole,
    })
    .select("id")
    .single()

  if (insertError) {
    logInviteDbError("sendTeamInvitation", insertError)
    return { success: false, error: inviteInsertErrorMessage(insertError) }
  }

  const requestId = inserted?.id as string | undefined
  if (requestId) {
    // Internal (not a server action): actor = session owner, invitee/squad/message are re-read from the invitation row.
    void notifyInviteeInvitation({ actorUserId: user.id, joinRequestId: requestId })
  }

  let gamification: GamificationRewardSummary | undefined
  try {
    const res = await awardXP(user.id, "INVITE_MEMBER")
    if (!res.ok) {
      console.error("[gamification] INVITE_MEMBER:", res.error)
    } else if (res.reward) {
      gamification = res.reward
    }
  } catch (err) {
    console.error("[gamification] INVITE_MEMBER (unexpected):", err)
  }

  return { success: true, gamification }
}

/**
 * Sends a lightweight invitation from a public profile:
 * - owner picks one of their squads
 * - creates `join_requests` with `type = invitation`
 * - target role defaults to invitee preference, then first open team role, then "developer"
 */
export async function sendProfileInvitation(
  input: SendProfileInvitationInput,
): Promise<SendProfileInvitationResult> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return { success: false, error: "You must be signed in." }
  }

  if (user.id === input.inviteeUserId) {
    return { success: false, error: "You cannot invite yourself." }
  }

  const { data: team, error: teamError } = await supabase
    .from("teams")
    .select("id, user_id, team_name, looking_for")
    .eq("id", input.teamId)
    .single()

  if (teamError || !team || team.user_id !== user.id) {
    return { success: false, error: "You can only invite from squads you own." }
  }

  const { data: existingMember } = await supabase
    .from("team_members")
    .select("id")
    .eq("team_id", input.teamId)
    .eq("user_id", input.inviteeUserId)
    .maybeSingle()
  if (existingMember) {
    return { success: false, error: "This jammer is already a member of this squad." }
  }

  const { data: inviteeProfile } = await supabase
    .from("profiles")
    .select("username, default_role, profile_roles(role, is_primary)")
    .eq("id", input.inviteeUserId)
    .maybeSingle()

  const profileRoles = ((inviteeProfile?.profile_roles ?? []) as ProfileRoleRow[])
    .filter((role) => role?.role?.trim())
    .sort((a, b) => Number(b.is_primary === true) - Number(a.is_primary === true))
  const preferredRoleRaw =
    profileRoles[0]?.role?.trim().toLowerCase() ??
    inviteeProfile?.default_role?.trim().toLowerCase() ??
    ""
  const lookingFor = Array.isArray(team.looking_for)
    ? (team.looking_for as TeamLookingForEntry[])
    : []
  const firstTeamRoleRaw =
    lookingFor.find((entry) => entry?.role?.trim())?.role?.trim().toLowerCase() ?? ""
  const preferredRole = ROLE_VALUES.has(preferredRoleRaw) ? preferredRoleRaw : ""
  const firstTeamRole = ROLE_VALUES.has(firstTeamRoleRaw) ? firstTeamRoleRaw : ""
  const targetRole = preferredRole || firstTeamRole || "developer"
  const senderName =
    input.inviteeUsername?.trim() || inviteeProfile?.username?.trim() || "A Jammer"
  const message = `You've been invited to join ${team.team_name || "our squad"} on GameJamCrew.`

  const { data: inserted, error: insertError } = await supabase
    .from("join_requests")
    .insert({
      team_id: input.teamId,
      sender_id: input.inviteeUserId,
      sender_name: senderName,
      message,
      status: "pending",
      type: "invitation",
      target_role: targetRole,
    })
    .select("id")
    .single()

  if (insertError) {
    logInviteDbError("sendProfileInvitation", insertError)
    return { success: false, error: inviteInsertErrorMessage(insertError) }
  }

  if (inserted?.id) {
    void notifyInviteeInvitation({ actorUserId: user.id, joinRequestId: inserted.id as string })
  }

  return { success: true }
}
