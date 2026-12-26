import "server-only"

/**
 * Internal team notifications (SEC-4). NOT server actions: this file has no
 * "use server" directive, so none of these functions can be called from a
 * browser. They are only called by server code that has already checked the
 * user's session (membership actions, invitation actions) or by the cron
 * route (protected by CRON_SECRET). Each one still re-checks the actor and the
 * database state, and reads every displayed value from the database.
 */

import { createAdminClient, getUserEmail } from "@/lib/supabase/admin"
import { sendEmailWithLayout } from "@/lib/mail"
import { sendPushToUser } from "@/lib/push"
import {
  getPublicDashboardUrl,
  getPublicInvitationUrl,
  getPublicJammerProfileUrl,
  getPublicSiteUrl,
} from "@/lib/site-url"
import type { GamificationRewardSummary } from "@/lib/gamification-reward-types"
import { gamificationRewardHasToast } from "@/lib/gamification-reward-types"
import { formatBadgeLabel } from "@/lib/gamification-toast-labels"
import { NOTIFICATION_TYPE_GAMIFICATION_SQUAD_COMPLETE } from "@/lib/notification-constants"
import { publicJammerName } from "@/lib/public-display-name"
import { teamRosterIsComplete } from "@/lib/team-utils"
import type { JoinRequestAuthRow, JoinNotifyActionResult } from "@/lib/join-request-notify-auth"
import {
  authorizeCandidateAcceptedNotification,
  authorizeInvitationSentNotification,
  authorizeJamListingArchivedNotification,
  authorizeMemberLeftNotification,
  authorizePlayerJoinedNotification,
  authorizeRosterCompleteNotification,
} from "@/lib/internal-notify-auth"

export const SITE_URL = getPublicSiteUrl()
export const DASHBOARD_URL = getPublicDashboardUrl()

export const EMAIL_P =
  "margin:0 0 14px;color:#4b5563;font-size:16px;line-height:1.65;"
export const EMAIL_LINK = "color:#14b8a6;text-decoration:underline;font-weight:600;"
export const EMAIL_SIGNOFF =
  "margin:0;color:#9ca3af;font-size:14px;line-height:1.5;"
export const EMAIL_STRONG = "color:#1f2937;font-weight:700;"

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;")
}

type NotificationInsertExtras = {
  sender_id?: string | null
  team_id?: string | null
  join_request_id?: string | null
}

const DEDUPED_NOTIFICATION_TYPES = new Set([
  "player_joined",
  "application_accepted",
  "invitation_declined",
  "application_received",
  "member_left",
])

export async function resolvePublicJammerName(
  userId: string | null | undefined,
  hint?: string | null,
): Promise<string> {
  let fromProfile: string | null = null
  if (userId) {
    try {
      const admin = createAdminClient()
      const { data } = await admin.from("profiles").select("username").eq("id", userId).maybeSingle()
      fromProfile = (data?.username as string | null | undefined) ?? null
    } catch {
      fromProfile = null
    }
  }
  return publicJammerName([fromProfile, hint])
}

export async function insertNotification(
  userId: string,
  type: string,
  message: string,
  link?: string | null,
  extras?: NotificationInsertExtras,
) {
  try {
    const admin = createAdminClient()
    const senderId = extras?.sender_id ?? null
    const teamId = extras?.team_id ?? null
    const joinRequestId = extras?.join_request_id ?? null

    if (DEDUPED_NOTIFICATION_TYPES.has(type) && (teamId || joinRequestId)) {
      const since = new Date(Date.now() - 3 * 60 * 1000).toISOString()
      let query = admin
        .from("notifications")
        .select("id, sender_id, join_request_id")
        .eq("user_id", userId)
        .eq("type", type)
        .gte("created_at", since)
      if (teamId) query = query.eq("team_id", teamId)
      const { data: existing } = await query
      const matches = (existing ?? []).filter((row) => {
        if (joinRequestId && row.join_request_id && row.join_request_id !== joinRequestId) return false
        if (senderId && row.sender_id && row.sender_id !== senderId) return false
        return true
      })
      if (matches.length > 0) {
        const [keep, ...rest] = matches
        await admin
          .from("notifications")
          .update({
            message,
            link: link ?? null,
            sender_id: senderId ?? keep.sender_id,
            team_id: teamId,
            join_request_id: joinRequestId ?? keep.join_request_id,
          })
          .eq("id", keep.id)
        if (rest.length > 0) {
          await admin.from("notifications").delete().in(
            "id",
            rest.map((row) => row.id as string),
          )
        }
        return
      }
    }

    const { error } = await admin.from("notifications").insert({
      user_id: userId,
      type,
      message,
      link: link ?? null,
      sender_id: senderId,
      team_id: teamId,
      join_request_id: joinRequestId,
    })
    if (error?.code === "23505") {
      let repair = admin.from("notifications").update({ message, link: link ?? null }).eq("user_id", userId).eq("type", type)
      if (teamId) repair = repair.eq("team_id", teamId)
      if (senderId) repair = repair.eq("sender_id", senderId)
      await repair
      return
    }
    void sendPushToUser(userId, "GameJamCrew", message, link ?? null)
  } catch {
    // Silent error: notifications should never break the main UX
  }
}

export type JoinRequestContext = {
  request: NonNullable<JoinRequestAuthRow> & { id: string; sender_name: string | null; message: string | null }
  teamId: string
  teamOwnerId: string | null
  teamName: string | null
}

/** Reads a join request and its squad from the database (service role). */
export async function loadJoinRequestContext(joinRequestId: unknown): Promise<JoinRequestContext | null> {
  if (typeof joinRequestId !== "string" || !joinRequestId.trim()) return null
  try {
    const admin = createAdminClient()
    const { data, error } = await admin
      .from("join_requests")
      .select("id, team_id, sender_id, sender_name, message, type, status, teams(team_name, user_id)")
      .eq("id", joinRequestId.trim())
      .maybeSingle()
    if (error || !data) return null
    const embed = data.teams as
      | { team_name?: string | null; user_id?: string | null }
      | { team_name?: string | null; user_id?: string | null }[]
      | null
    const team = Array.isArray(embed) ? embed[0] : embed
    return {
      request: {
        id: data.id as string,
        team_id: (data.team_id as string | null) ?? null,
        sender_id: (data.sender_id as string | null) ?? null,
        sender_name: (data.sender_name as string | null) ?? null,
        message: (data.message as string | null) ?? null,
        type: (data.type as string | null) ?? null,
        status: (data.status as string | null) ?? null,
      },
      teamId: data.team_id as string,
      teamOwnerId: team?.user_id ?? null,
      teamName: team?.team_name?.trim() || null,
    }
  } catch {
    return null
  }
}

async function loadSquad(teamId: unknown): Promise<{
  ownerId: string | null
  teamName: string | null
  members: { user_id: string | null; role: string | null }[]
  lookingFor: unknown
} | null> {
  if (typeof teamId !== "string" || !teamId.trim()) return null
  try {
    const admin = createAdminClient()
    const { data: team, error } = await admin
      .from("teams")
      .select("id, user_id, team_name, looking_for")
      .eq("id", teamId.trim())
      .maybeSingle()
    if (error || !team) return null
    const { data: members, error: membersError } = await admin
      .from("team_members")
      .select("user_id, role")
      .eq("team_id", teamId.trim())
    if (membersError) return null
    return {
      ownerId: (team.user_id as string | null) ?? null,
      teamName: (team.team_name as string | null)?.trim() || null,
      members: (members ?? []).map((m) => ({
        user_id: (m.user_id as string | null) ?? null,
        role: (m.role as string | null) ?? null,
      })),
      lookingFor: team.looking_for,
    }
  } catch {
    return null
  }
}

function fail(
  authz: { ok: false; code: "UNAUTHORIZED" | "FORBIDDEN"; error: string },
): JoinNotifyActionResult {
  return { success: false, error: authz.error, code: authz.code }
}

async function hasNotification(
  userId: string,
  type: string,
  joinRequestId: string,
): Promise<boolean> {
  const admin = createAdminClient()
  const { data } = await admin
    .from("notifications")
    .select("id")
    .eq("user_id", userId)
    .eq("type", type)
    .eq("join_request_id", joinRequestId)
    .limit(1)
  return (data ?? []).length > 0
}

/**
 * E-mail + notice to the invitee. Actor: the squad owner who just created the
 * pending invitation. Invitee, squad name and message come from the invitation row.
 */
export async function notifyInviteeInvitation(input: {
  actorUserId: string
  joinRequestId: string
}): Promise<JoinNotifyActionResult> {
  try {
    const ctx = await loadJoinRequestContext(input.joinRequestId)
    const authz = authorizeInvitationSentNotification({
      actorUserId: input.actorUserId,
      request: ctx?.request ?? null,
      teamOwnerId: ctx?.teamOwnerId ?? null,
    })
    if (!authz.ok) return fail(authz)
    if (!ctx) return { success: false, error: "Invitation not found.", code: "FORBIDDEN" }

    const inviteeUserId = authz.inviteeUserId
    const requestId = ctx.request.id
    // One invitation notice per invitation: a repeated call must not re-send the e-mail.
    if (await hasNotification(inviteeUserId, "team_invitation", requestId)) return { success: true }

    const teamName = ctx.teamName ?? "your squad"
    const email = await getUserEmail(inviteeUserId)

    const invitationPath = `/invitation/${requestId}`
    const personalMessage = ctx.request.message?.trim() || ""
    const truncatedPersonal =
      personalMessage.length > 160 ? `${personalMessage.slice(0, 157)}…` : personalMessage
    const message = truncatedPersonal
      ? `You were invited to join the squad "${teamName}": ${truncatedPersonal}`
      : `You were invited to join the squad "${teamName}".`
    void insertNotification(inviteeUserId, "team_invitation", message, invitationPath, {
      sender_id: authz.inviterUserId,
      team_id: ctx.teamId,
      join_request_id: requestId,
    })

    if (!email) return { success: true }

    const invitationUrl = getPublicInvitationUrl(requestId)
    const captainProfileUrl = getPublicJammerProfileUrl(authz.inviterUserId)
    const ctaPrimary = `display:inline-block;padding:12px 24px;background-color:#14b8a6;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:bold;font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;margin:4px 8px 4px 0;`
    const ctaSecondary = `display:inline-block;padding:12px 24px;background-color:#f3f4f6;color:#111827;text-decoration:none;border-radius:6px;font-weight:600;font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;border:1px solid #e5e7eb;margin:4px 8px 4px 0;`
    const quoteBlock = personalMessage
      ? `<p style="margin:0 0 18px;padding:12px 16px;background-color:#f9fafb;border-left:3px solid #14b8a6;color:#374151;font-size:15px;line-height:1.6;font-style:italic;">"${escapeHtml(personalMessage)}"</p>`
      : ""

    const subject = "You've been invited to join a squad! 🎮 | GameJamCrew"
    const contentHtml = `
      <p style="${EMAIL_P}">Hi there! A squad leader invited you to join <strong style="${EMAIL_STRONG}">${escapeHtml(
        teamName,
      )}</strong> for an upcoming jam.</p>
      ${quoteBlock}
      <p style="${EMAIL_P}">See the project, engine, and role on the invitation page — then accept or decline in one click.</p>
      <p style="margin:0 0 20px;text-align:center;">
        <a href="${invitationUrl}" style="${ctaPrimary}" target="_blank" rel="noopener noreferrer">View invitation</a>
      </p>
      <p style="margin:0 0 20px;text-align:center;">
        <a href="${captainProfileUrl}" style="${ctaSecondary}" target="_blank" rel="noopener noreferrer">View captain profile</a>
      </p>
      <p style="${EMAIL_P}">Happy jamming!</p>
      <p style="${EMAIL_SIGNOFF}">— The GameJamCrew team</p>
    `

    void sendEmailWithLayout(email, subject, "You're invited!", contentHtml, {
      recipient: { userId: inviteeUserId, category: "team_activity" },
    })
    return { success: true }
  } catch {
    return { success: false, error: "Could not send the notification.", code: "UNKNOWN" }
  }
}

/**
 * E-mail + notice to an accepted candidate. Actor: the squad owner who just
 * accepted the application (row accepted, candidate now a member).
 */
export async function notifyCandidateAccepted(input: {
  actorUserId: string
  joinRequestId: string
}): Promise<JoinNotifyActionResult> {
  try {
    const ctx = await loadJoinRequestContext(input.joinRequestId)
    const squad = ctx ? await loadSquad(ctx.teamId) : null
    const authz = authorizeCandidateAcceptedNotification({
      actorUserId: input.actorUserId,
      request: ctx?.request ?? null,
      teamOwnerId: ctx?.teamOwnerId ?? null,
      candidateIsMember: Boolean(
        ctx && squad?.members.some((m) => m.user_id === ctx.request.sender_id),
      ),
    })
    if (!authz.ok) return fail(authz)
    if (!ctx) return { success: false, error: "Application not found.", code: "FORBIDDEN" }

    const candidateUserId = authz.candidateUserId
    const teamId = ctx.teamId
    const requestId = ctx.request.id
    if (await hasNotification(candidateUserId, "application_accepted", requestId)) return { success: true }

    const teamName = ctx.teamName ?? "your new squad"
    const email = await getUserEmail(candidateUserId)

    const teamPath = `/teams/${teamId}`
    const message = `You were accepted into the squad "${teamName}".`
    void insertNotification(candidateUserId, "application_accepted", message, teamPath, {
      team_id: teamId,
      sender_id: authz.ownerUserId,
      join_request_id: requestId,
    })

    if (!email) return { success: true }

    const squadUrl = `${SITE_URL}${teamPath}`
    const ctaPrimary = `display:inline-block;padding:12px 24px;background-color:#14b8a6;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:bold;font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;`

    const subject = "You've been accepted! 🎉 | GameJamCrew"
    const contentHtml = `
      <p style="${EMAIL_P}">Congratulations! Your application to join <strong style="${EMAIL_STRONG}">${escapeHtml(
        teamName,
      )}</strong> has been accepted.</p>
      <p style="margin:0 0 24px;text-align:center;">
        <a href="${squadUrl}" style="${ctaPrimary}" target="_blank" rel="noopener noreferrer">Open squad page</a>
      </p>
      <p style="${EMAIL_P}">You can also open <a href="${DASHBOARD_URL}" style="${EMAIL_LINK}">your dashboard</a> to see all your squads.</p>
      <p style="${EMAIL_SIGNOFF}">— The GameJamCrew team</p>
    `

    void sendEmailWithLayout(email, subject, "You're in!", contentHtml, {
      recipient: { userId: candidateUserId, category: "team_activity" },
    })
    return { success: true }
  } catch {
    return { success: false, error: "Could not send the notification.", code: "UNKNOWN" }
  }
}

/**
 * Notice to the owner when a player officially joins (in-app only). Actor: the
 * invitee who accepted, or the owner who accepted the application. Joiner and
 * owner come from the accepted request row.
 */
export async function notifyOwnerPlayerJoined(input: {
  actorUserId: string
  joinRequestId: string
}): Promise<JoinNotifyActionResult> {
  try {
    const ctx = await loadJoinRequestContext(input.joinRequestId)
    const squad = ctx ? await loadSquad(ctx.teamId) : null
    const authz = authorizePlayerJoinedNotification({
      actorUserId: input.actorUserId,
      request: ctx?.request ?? null,
      teamOwnerId: ctx?.teamOwnerId ?? null,
      joinerIsMember: Boolean(
        ctx && squad?.members.some((m) => m.user_id === ctx.request.sender_id),
      ),
    })
    if (!authz.ok) return fail(authz)
    if (!ctx) return { success: false, error: "Request not found.", code: "FORBIDDEN" }

    const safeName = await resolvePublicJammerName(authz.joinerUserId, ctx.request.sender_name)
    const teamPath = `/teams/${ctx.teamId}`
    const message = `${safeName} has officially joined your squad!`
    void insertNotification(authz.ownerUserId, "player_joined", message, teamPath, {
      team_id: ctx.teamId,
      sender_id: authz.joinerUserId,
      join_request_id: ctx.request.id,
    })
    if ((ctx.request.type ?? "").trim() === "invitation") {
      void clearInviteeTeamInvitationNotification(authz.joinerUserId, ctx.request.id)
    }
    return { success: true }
  } catch {
    return { success: false, error: "Could not send the notification.", code: "UNKNOWN" }
  }
}

/**
 * Tells the squad owner that a member left (in-app only). Actor: the member who
 * just left (their member row is already deleted). Always uses the profile username.
 */
export async function notifyOwnerMemberLeft(input: {
  actorUserId: string
  teamId: string
}): Promise<JoinNotifyActionResult> {
  try {
    const squad = await loadSquad(input.teamId)
    const authz = authorizeMemberLeftNotification({
      actorUserId: input.actorUserId,
      teamOwnerId: squad?.ownerId ?? null,
      currentMemberUserIds: (squad?.members ?? []).map((m) => m.user_id),
    })
    if (!authz.ok) return fail(authz)

    const teamId = input.teamId.trim()
    const safeName = await resolvePublicJammerName(authz.memberUserId)
    const message = `${safeName} left your squad.`
    void insertNotification(authz.ownerUserId, "member_left", message, `/teams/${teamId}/manage`, {
      team_id: teamId,
      sender_id: authz.memberUserId,
    })
    return { success: true }
  } catch {
    return { success: false, error: "Could not send the notification.", code: "UNKNOWN" }
  }
}

function buildSquadCompleteRewardSummaryLine(reward: GamificationRewardSummary): string {
  const parts: string[] = []
  if (reward.xpGained > 0) parts.push(`+${reward.xpGained} XP`)
  if (reward.levelUp && reward.newLevel != null) parts.push(`Level ${reward.newLevel}`)
  const badges = reward.newBadges?.length ? reward.newBadges : reward.newBadge ? [reward.newBadge] : []
  for (const b of badges) parts.push(formatBadgeLabel(b))
  const titles = reward.newTitles?.length ? reward.newTitles : reward.newTitle ? [reward.newTitle] : []
  for (const t of titles) parts.push(t)
  const collapsed: string[] = []
  for (const part of parts) {
    if (collapsed.length === 0 || collapsed[collapsed.length - 1] !== part) {
      collapsed.push(part)
    }
  }
  return collapsed.join(" · ")
}

async function clearInviteeTeamInvitationNotification(inviteeUserId: string, joinRequestId: string) {
  try {
    const admin = createAdminClient()
    await admin
      .from("notifications")
      .delete()
      .eq("user_id", inviteeUserId)
      .eq("type", "team_invitation")
      .eq("join_request_id", joinRequestId)
  } catch {
    // Silent error: leftover invitation notices should never break the join flow.
  }
}

/**
 * Notice to the squad owner that the roster is complete. Actor: the owner or the
 * member whose action filled the last slot. The recipient is the owner stored
 * in the database; the roster completeness is re-checked. `reward` is built by
 * server code (never by a client).
 */
export async function notifyOwnerSquadRosterComplete(input: {
  actorUserId: string
  teamId: string
  reward?: GamificationRewardSummary | null
}): Promise<JoinNotifyActionResult> {
  try {
    const squad = await loadSquad(input.teamId)
    const authz = authorizeRosterCompleteNotification({
      actorUserId: input.actorUserId,
      teamOwnerId: squad?.ownerId ?? null,
      currentMemberUserIds: (squad?.members ?? []).map((m) => m.user_id),
      rosterComplete: Boolean(squad && teamRosterIsComplete(squad.lookingFor, squad.members)),
    })
    if (!authz.ok) return fail(authz)

    const reward = input.reward
    const message =
      reward && gamificationRewardHasToast(reward)
        ? `Your squad listing is complete! ${buildSquadCompleteRewardSummaryLine(reward)}`
        : "Your squad listing is now full — every open role slot is filled."
    await insertNotification(
      authz.ownerUserId,
      NOTIFICATION_TYPE_GAMIFICATION_SQUAD_COMPLETE,
      message,
      "/dashboard?tab=achievements",
    )
    return { success: true }
  } catch {
    return { success: false, error: "Could not send the notification.", code: "UNKNOWN" }
  }
}

/**
 * E-mail to the owner when a squad listing is archived (cron job, before the
 * squad row is deleted). Owner and squad name are read from the database and
 * the jam must really have ended.
 */
export async function notifyOwnerJamListingArchived(input: {
  teamId: string
}): Promise<JoinNotifyActionResult> {
  try {
    if (typeof input.teamId !== "string" || !input.teamId.trim()) {
      return { success: false, error: "Invalid squad.", code: "FORBIDDEN" }
    }
    const admin = createAdminClient()
    const { data: team } = await admin
      .from("teams")
      .select("id, user_id, team_name, jam_end_date")
      .eq("id", input.teamId.trim())
      .maybeSingle()
    const authz = authorizeJamListingArchivedNotification({
      team: team as { user_id?: string | null; jam_end_date?: string | null } | null,
      nowMs: Date.now(),
    })
    if (!authz.ok) return fail(authz)

    const ownerUserId = authz.ownerUserId
    const email = await getUserEmail(ownerUserId)
    if (!email) return { success: true }

    const teamName = ((team?.team_name as string | null) ?? "").trim() || "Your squad"
    const safeTeamName = escapeHtml(teamName)
    const subject = "Your jam announcement has ended! 🏁 | GameJamCrew"
    const contentHtml = `
      <p style="${EMAIL_P}">Your listing for <strong style="${EMAIL_STRONG}">${safeTeamName}</strong> has reached its jam end date and is no longer visible on GameJamCrew.</p>
      <p style="${EMAIL_P}">Your squad data is safe — you can always create a new listing for your next jam from <a href="${DASHBOARD_URL}" style="${EMAIL_LINK}">your dashboard</a>.</p>
      <p style="${EMAIL_SIGNOFF}">— The GameJamCrew team</p>
    `

    await sendEmailWithLayout(
      email,
      subject,
      "Your Jam announcement has ended! 🏁",
      contentHtml,
      { recipient: { userId: ownerUserId, category: "team_activity" } },
    )
    return { success: true }
  } catch {
    return { success: false, error: "Could not send the notification.", code: "UNKNOWN" }
  }
}
