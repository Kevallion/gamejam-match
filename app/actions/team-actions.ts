"use server"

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
import { createClient } from "@/lib/supabase/server"
import {
  authorizeDiscordUpdatedNotification,
  authorizeMemberDiscordInvite,
  authorizeSquadChatNotification,
  discordUpdatedNotificationContent,
} from "@/lib/discord-notify-auth"
import { filterRecipientsAlreadyNotified } from "@/lib/notification-discord-dedupe"
import {
  authorizeApplicantDeclinedNotification,
  authorizeApplicationReceivedNotification,
  authorizeInvitationDeclinedNotification,
  authorizeMarkNotificationsRead,
  authorizePlayerKickedNotification,
  type JoinNotifyActionResult,
  type JoinRequestAuthRow,
} from "@/lib/join-request-notify-auth"
import { fetchTeamDiscordLink } from "@/lib/team-discord"

const SITE_URL = getPublicSiteUrl()
const DASHBOARD_URL = getPublicDashboardUrl()

const EMAIL_P =
  "margin:0 0 14px;color:#4b5563;font-size:16px;line-height:1.65;"
const EMAIL_LINK = "color:#14b8a6;text-decoration:underline;font-weight:600;"
const EMAIL_SIGNOFF =
  "margin:0;color:#9ca3af;font-size:14px;line-height:1.5;"
const EMAIL_STRONG = "color:#1f2937;font-weight:700;"

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;")
}

/* Smart Match e-mails : `lib/smart-match-new-team-email.ts` */

/** Server session user (never a client-supplied id). */
async function getSessionUserId(): Promise<string | null> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser()
    return !error && user ? user.id : null
  } catch {
    return null
  }
}

type JoinRequestContext = {
  request: NonNullable<JoinRequestAuthRow> & { id: string; sender_name: string | null }
  teamId: string
  teamOwnerId: string | null
  teamName: string | null
}

/** Reads a join request and its squad from the database (service role). */
async function loadJoinRequestContext(joinRequestId: unknown): Promise<JoinRequestContext | null> {
  if (typeof joinRequestId !== "string" || !joinRequestId.trim()) return null
  try {
    const admin = createAdminClient()
    const { data, error } = await admin
      .from("join_requests")
      .select("id, team_id, sender_id, sender_name, type, status, teams(team_name, user_id)")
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

function unauthorizedResult(): JoinNotifyActionResult {
  return { success: false, error: "You must be signed in.", code: "UNAUTHORIZED" }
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

async function resolvePublicJammerName(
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

async function insertNotification(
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

/**
 * Marks as read the notifications tied to a join request, for the session user
 * only (the applicant / invitee or the squad owner). Never touches another
 * user's notifications.
 */
export async function markNotificationsReadForJoinRequest(
  joinRequestId: string,
): Promise<JoinNotifyActionResult> {
  try {
    const sessionUserId = await getSessionUserId()
    if (!sessionUserId) return unauthorizedResult()

    const ctx = await loadJoinRequestContext(joinRequestId)
    const authz = authorizeMarkNotificationsRead({
      sessionUserId,
      request: ctx?.request ?? null,
      teamOwnerId: ctx?.teamOwnerId ?? null,
    })
    if (!authz.ok || !ctx) {
      return {
        success: false,
        error: authz.ok ? "Request not found." : authz.error,
        code: authz.ok ? "FORBIDDEN" : authz.code,
      }
    }

    const admin = createAdminClient()
    const { error } = await admin
      .from("notifications")
      .update({ is_read: true })
      .eq("join_request_id", ctx.request.id)
      .eq("user_id", authz.recipientUserId)
    if (error) return { success: false, error: "Could not update notifications.", code: "UNKNOWN" }
    return { success: true }
  } catch {
    return { success: false, error: "Could not update notifications.", code: "UNKNOWN" }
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
  return parts.join(" · ")
}

export async function notifyOwnerSquadRosterComplete(
  ownerUserId: string,
  reward?: GamificationRewardSummary | null,
): Promise<void> {
  try {
    const message =
      reward && gamificationRewardHasToast(reward)
        ? `Your squad listing is complete! ${buildSquadCompleteRewardSummaryLine(reward)}`
        : "Your squad listing is now full — every open role slot is filled."
    await insertNotification(
      ownerUserId,
      NOTIFICATION_TYPE_GAMIFICATION_SQUAD_COMPLETE,
      message,
      "/dashboard?tab=achievements",
    )
  } catch {
    /* best-effort */
  }
}

export type NotifyApplicationContext = {
  candidateUserId: string
  teamId: string
  joinRequestId: string
}

/**
 * Sends an email notification to the team owner when a new applicant applies
 * and creates an in-app notification for them.
 */
export async function notifyOwnerNewApplication(
  joinRequestId: string,
): Promise<JoinNotifyActionResult> {
  try {
    const sessionUserId = await getSessionUserId()
    if (!sessionUserId) return unauthorizedResult()

    const ctx = await loadJoinRequestContext(joinRequestId)
    const authz = authorizeApplicationReceivedNotification({
      sessionUserId,
      request: ctx?.request ?? null,
      teamOwnerId: ctx?.teamOwnerId ?? null,
    })
    if (!authz.ok || !ctx) {
      return {
        success: false,
        error: authz.ok ? "Application not found." : authz.error,
        code: authz.ok ? "FORBIDDEN" : authz.code,
      }
    }
    const ownerUserId = authz.ownerUserId
    const candidateUserId = authz.candidateUserId
    const teamId = ctx.teamId
    const verifiedRequestId = ctx.request.id

    // One announcement per application: a repeated call must not re-send the e-mail.
    {
      const admin = createAdminClient()
      const { data: already } = await admin
        .from("notifications")
        .select("id")
        .eq("user_id", ownerUserId)
        .eq("type", "application_received")
        .eq("join_request_id", verifiedRequestId)
        .limit(1)
      if ((already ?? []).length > 0) return { success: true }
    }

    const teamName = ctx.teamName ?? "your squad"
    const email = await getUserEmail(ownerUserId)

    const inboxLink = `/dashboard?tab=inbox&highlightRequest=${verifiedRequestId}`
    const safeName = await resolvePublicJammerName(candidateUserId, ctx.request.sender_name)
    const message = `${safeName} applied to your squad "${teamName}".`
    void insertNotification(ownerUserId, "application_received", message, inboxLink, {
      sender_id: candidateUserId,
      team_id: teamId,
      join_request_id: verifiedRequestId,
    })

    if (!email) return { success: true }

    const reviewUrl = `${SITE_URL}/dashboard?tab=inbox&highlightRequest=${verifiedRequestId}`
    const profileUrl = getPublicJammerProfileUrl(candidateUserId)
    const ctaPrimary = `display:inline-block;padding:12px 24px;background-color:#14b8a6;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:bold;font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;margin:4px 8px 4px 0;`
    const ctaSecondary = `display:inline-block;padding:12px 24px;background-color:#f3f4f6;color:#111827;text-decoration:none;border-radius:6px;font-weight:600;font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;border:1px solid #e5e7eb;margin:4px 8px 4px 0;`

    const subject = "New application for your squad! 🚀 | GameJamCrew"
    const profileBlock = profileUrl
      ? `<p style="margin:0 0 20px;text-align:center;">
        <a href="${profileUrl}" style="${ctaSecondary}" target="_blank" rel="noopener noreferrer">View profile</a>
      </p>`
      : ""
    const contentHtml = `
      <p style="${EMAIL_P}">Good news! <strong style="${EMAIL_STRONG}">${escapeHtml(
        safeName,
      )}</strong> applied to join <strong style="${EMAIL_STRONG}">${escapeHtml(teamName)}</strong>.</p>
      <p style="${EMAIL_P}">Review their message and respond from your inbox.</p>
      <p style="margin:0 0 24px;text-align:center;">
        <a href="${reviewUrl}" style="${ctaPrimary}" target="_blank" rel="noopener noreferrer">Open inbox</a>
      </p>
      ${profileBlock}
      <p style="${EMAIL_SIGNOFF}">— The GameJamCrew team</p>
    `

    void sendEmailWithLayout(email, subject, "New application!", contentHtml, {
      recipient: { userId: ownerUserId, category: "team_activity" },
    })
    return { success: true }
  } catch {
    return { success: false, error: "Could not send the notification.", code: "UNKNOWN" }
  }
}

export type NotifyInvitationContext = {
  teamId: string
  joinRequestId: string
  inviterUserId: string
  /** Optional free-form message from the captain (shown in email). */
  personalMessage?: string | null
}

/**
 * Sends an email notification to a player when they are invited to join a team
 * and creates an in-app notification for them.
 */
export async function notifyInviteeInvitation(
  inviteeUserId: string,
  teamName: string,
  ctx: NotifyInvitationContext,
): Promise<void> {
  try {
    const email = await getUserEmail(inviteeUserId)

    const invitationPath = `/invitation/${ctx.joinRequestId}`
    const personalMessage = ctx.personalMessage?.trim() || ""
    const truncatedPersonal =
      personalMessage.length > 160 ? `${personalMessage.slice(0, 157)}...` : personalMessage
    const message = truncatedPersonal
      ? `You were invited to join the squad "${teamName}": ${truncatedPersonal}`
      : `You were invited to join the squad "${teamName}".`
    void insertNotification(inviteeUserId, "team_invitation", message, invitationPath, {
      sender_id: ctx.inviterUserId,
      team_id: ctx.teamId,
      join_request_id: ctx.joinRequestId,
    })

    if (!email) return

    const invitationUrl = getPublicInvitationUrl(ctx.joinRequestId)
    const captainProfileUrl = getPublicJammerProfileUrl(ctx.inviterUserId)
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
  } catch {
    // Silent error: don't crash the main action
  }
}

/**
 * Sends an email notification to the candidate when their application is declined
 * and creates an in-app notification for them.
 */
export async function notifyApplicantDeclined(
  joinRequestId: string,
): Promise<JoinNotifyActionResult> {
  try {
    const sessionUserId = await getSessionUserId()
    if (!sessionUserId) return unauthorizedResult()

    const ctx = await loadJoinRequestContext(joinRequestId)
    const authz = authorizeApplicantDeclinedNotification({
      sessionUserId,
      request: ctx?.request ?? null,
      teamOwnerId: ctx?.teamOwnerId ?? null,
    })
    if (!authz.ok || !ctx) {
      return {
        success: false,
        error: authz.ok ? "Application not found." : authz.error,
        code: authz.ok ? "FORBIDDEN" : authz.code,
      }
    }
    const candidateUserId = authz.candidateUserId
    const ownerUserId = authz.ownerUserId
    const teamId = ctx.teamId
    const teamName = ctx.teamName

    // A repeated call within a minute must not re-send the notice or the e-mail.
    {
      const admin = createAdminClient()
      const since = new Date(Date.now() - 60_000).toISOString()
      const { data: recent } = await admin
        .from("notifications")
        .select("id")
        .eq("user_id", candidateUserId)
        .eq("type", "application_declined")
        .eq("team_id", teamId)
        .eq("sender_id", ownerUserId)
        .gte("created_at", since)
        .limit(1)
      if ((recent ?? []).length > 0) return { success: true }
    }

    const email = await getUserEmail(candidateUserId)

    const message = teamName
      ? `Your application to join "${teamName}" was declined.`
      : "Your application was declined. New squads are waiting for you in the dashboard."
    void insertNotification(candidateUserId, "application_declined", message, "/dashboard?tab=inbox", {
      team_id: teamId,
      sender_id: ownerUserId,
    })

    if (!email) return { success: true }

    const teamsUrl = `${SITE_URL}/teams`
    const ctaPrimary = `display:inline-block;padding:12px 24px;background-color:#14b8a6;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:bold;font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;`

    const subject = "Update on your application 📢 | GameJamCrew"
    const contentHtml = `
      <p style="${EMAIL_P}">Hi there. Thank you for applying!</p>
      <p style="${EMAIL_P}">Unfortunately, the squad leader has decided to move forward with another candidate or the squad is now full.</p>
      <p style="${EMAIL_P}">Don't give up! Browse open squads and find your next jam crew.</p>
      <p style="margin:0 0 24px;text-align:center;">
        <a href="${teamsUrl}" style="${ctaPrimary}" target="_blank" rel="noopener noreferrer">Browse squads</a>
      </p>
      <p style="${EMAIL_P}">Your <a href="${DASHBOARD_URL}" style="${EMAIL_LINK}">dashboard inbox</a> has the full history.</p>
      <p style="${EMAIL_P}">Keep jamming!</p>
      <p style="${EMAIL_SIGNOFF}">— The GameJamCrew team</p>
    `

    void sendEmailWithLayout(email, subject, "Application update", contentHtml, {
      recipient: { userId: candidateUserId, category: "team_activity" },
    })
    return { success: true }
  } catch {
    return { success: false, error: "Could not send the notification.", code: "UNKNOWN" }
  }
}

/**
 * Sends an email notification to the candidate when they are accepted into a team
 * and creates an in-app notification for them.
 */
export async function notifyCandidateAccepted(
  candidateUserId: string,
  teamName: string,
  teamId: string,
  ownerUserId?: string | null,
  joinRequestId?: string | null,
): Promise<void> {
  try {
    const email = await getUserEmail(candidateUserId)

    const teamPath = `/teams/${teamId}`
    const message = `You were accepted into the squad "${teamName}".`
    void insertNotification(candidateUserId, "application_accepted", message, teamPath, {
      team_id: teamId,
      sender_id: ownerUserId ?? null,
      join_request_id: joinRequestId ?? null,
    })

    if (!email) return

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
  } catch {
    // Silent error: don't crash the main action
  }
}

/**
 * Sends an email to a team member with the team's Discord invite link.
 * Intended to be triggered from the team management page ("Send Discord link" button).
 * Errors are handled silently so they don't impact the UX.
 */
export async function notifyMemberDiscordLink(
  teamId: string,
  memberUserId: string,
): Promise<JoinNotifyActionResult> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()
    const sessionUserId = !authError && user ? user.id : null
    if (!sessionUserId) {
      return { success: false, error: "You must be signed in.", code: "UNAUTHORIZED" }
    }

    const admin = createAdminClient()
    const { data: teamRow, error: teamError } = await admin
      .from("teams")
      .select("id, team_name, user_id")
      .eq("id", teamId)
      .maybeSingle()

    const { data: memberRows, error: membersError } = await admin
      .from("team_members")
      .select("user_id")
      .eq("team_id", teamId)

    const authz = authorizeMemberDiscordInvite({
      sessionUserId,
      teamOwnerId: (teamRow?.user_id as string | null | undefined) ?? null,
      memberUserIds: (memberRows ?? []).map((row) => row.user_id as string | null),
      recipientUserId: memberUserId,
    })
    if (teamError || membersError || !authz.ok) {
      return {
        success: false,
        error: authz.ok
          ? "Only the squad owner can email the Discord invite to a member."
          : authz.error,
        code: "FORBIDDEN",
      }
    }

    const discordLink = await fetchTeamDiscordLink(supabase, teamId)
    if (!discordLink) {
      return {
        success: false,
        error: "No Discord link configured for this squad.",
        code: "NO_DISCORD_LINK",
      }
    }

    const email = await getUserEmail(memberUserId)
    if (!email) return { success: true }

    const teamName = (teamRow?.team_name as string | null | undefined)?.trim() || "your squad"
    const safeTeamName = escapeHtml(teamName)
    const safeDiscordLink = escapeHtml(discordLink)

    const subject = "Your squad shared a Discord invite | GameJamCrew"
    const contentHtml = `
      <p style="${EMAIL_P}">Good news! Your squad <strong style="${EMAIL_STRONG}">${safeTeamName}</strong> just shared their Discord invite link with you.</p>
      <p style="${EMAIL_P}"><a href="${safeDiscordLink}" style="${EMAIL_LINK}">Click here to join the squad's Discord server</a> and start coordinating with your teammates.</p>
      <p style="${EMAIL_SIGNOFF}">— The GameJamCrew team</p>
    `

    void sendEmailWithLayout(email, subject, "Discord invite", contentHtml, {
      recipient: { userId: memberUserId, category: "team_activity" },
    })
    return { success: true }
  } catch {
    return { success: false, error: "Could not send the Discord invite.", code: "UNKNOWN" }
  }
}

/**
 * After a new team chat message is inserted into team_messages, this helper:
 * - creates in-app notifications for all other members/owner of the team
 * - sends a throttled "new messages" email (max once per hour) to (potentially) offline members.
 * It is intentionally best-effort and never throws.
 */
export async function notifyTeamChatNewMessage(
  teamId: string,
): Promise<JoinNotifyActionResult> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()
    const sessionUserId = !authError && user ? user.id : null
    if (!sessionUserId) {
      return { success: false, error: "You must be signed in.", code: "UNAUTHORIZED" }
    }

    const admin = createAdminClient()

    const { data: teamRow, error: teamError } = await admin
      .from("teams")
      .select("id, team_name, user_id")
      .eq("id", teamId)
      .single()

    if (teamError || !teamRow) {
      return {
        success: false,
        error: "Only a member of this squad can send chat notifications.",
        code: "FORBIDDEN",
      }
    }

    const { data: memberRows, error: membersError } = await admin
      .from("team_members")
      .select("user_id")
      .eq("team_id", teamId)

    const authz = authorizeSquadChatNotification({
      sessionUserId,
      teamOwnerId: (teamRow?.user_id as string | null | undefined) ?? null,
      memberUserIds: (memberRows ?? []).map((row) => row.user_id as string | null),
    })
    if (membersError || !authz.ok) {
      return {
        success: false,
        error: "Only a member of this squad can send chat notifications.",
        code: "FORBIDDEN",
      }
    }
    const senderId = authz.sessionUserId

    const recipientIds = new Set<string>()
    recipientIds.add(teamRow.user_id as string)
    for (const m of memberRows ?? []) {
      if (m.user_id) recipientIds.add(m.user_id as string)
    }
    recipientIds.delete(senderId)

    if (recipientIds.size === 0) return { success: true }

    const allRecipientIds = Array.from(recipientIds)

    const { data: profiles } = await admin
      .from("profiles")
      .select("id, last_chat_email_sent, username")
      .in("id", allRecipientIds)

    const now = new Date()
    const oneHourMs = 60 * 60 * 1000

    // In-app notifications for all recipients
    const notifMessage = `New message in the squad chat "${teamRow.team_name}".`
    const notifLink = `/teams/${teamId}`
    try {
      await admin.from("notifications").insert(
        allRecipientIds.map((id) => ({
          user_id: id,
          type: "team_chat",
          message: notifMessage,
          link: notifLink,
          team_id: teamId,
          sender_id: senderId,
        })),
      )
      for (const id of allRecipientIds) {
        void sendPushToUser(id, "GameJamCrew", notifMessage, notifLink)
      }
    } catch {
      // Ignore
    }

    // Throttled emails
    for (const profile of profiles ?? []) {
      const profileId = profile.id as string | undefined
      if (!profileId) continue

      const lastSent = profile.last_chat_email_sent
        ? new Date(profile.last_chat_email_sent as string)
        : null

      if (lastSent && now.getTime() - lastSent.getTime() < oneHourMs) {
        continue
      }

      const email = await getUserEmail(profileId)
      if (!email) continue

      const chatUrl = `${SITE_URL}/teams/${teamId}`
      const ctaPrimary = `display:inline-block;padding:12px 24px;background-color:#14b8a6;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:bold;font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;`

      const subject = "New messages in squad chat | GameJamCrew"
      const contentHtml = `
        <p style="${EMAIL_P}">You have new unread messages in the squad chat <strong style="${EMAIL_STRONG}">${escapeHtml(
          teamRow.team_name as string,
        )}</strong>.</p>
        <p style="margin:0 0 24px;text-align:center;">
          <a href="${chatUrl}" style="${ctaPrimary}" target="_blank" rel="noopener noreferrer">Open squad chat</a>
        </p>
        <p style="${EMAIL_P}">Or open <a href="${DASHBOARD_URL}" style="${EMAIL_LINK}">your dashboard</a>.</p>
        <p style="${EMAIL_SIGNOFF}">— The GameJamCrew team</p>
      `

      void sendEmailWithLayout(email, subject, "New messages", contentHtml, {
        recipient: { userId: profileId, category: "team_activity" },
      })

      try {
        await admin
          .from("profiles")
          .update({ last_chat_email_sent: now.toISOString() })
          .eq("id", profileId)
      } catch {
        // Ignore update failure
      }
    }
    return { success: true }
  } catch {
    return { success: false, error: "Could not send chat notifications.", code: "UNKNOWN" }
  }
}

/**
 * Notifie le propriétaire lorsqu'un joueur décline une invitation à rejoindre son équipe.
 * Notification in-app uniquement (pas d'e-mail).
 */
export async function notifyOwnerInvitationDeclined(
  joinRequestId: string,
): Promise<JoinNotifyActionResult> {
  try {
    const sessionUserId = await getSessionUserId()
    if (!sessionUserId) return unauthorizedResult()

    const ctx = await loadJoinRequestContext(joinRequestId)
    const authz = authorizeInvitationDeclinedNotification({
      sessionUserId,
      request: ctx?.request ?? null,
      teamOwnerId: ctx?.teamOwnerId ?? null,
    })
    if (!authz.ok || !ctx) {
      return {
        success: false,
        error: authz.ok ? "Invitation not found." : authz.error,
        code: authz.ok ? "FORBIDDEN" : authz.code,
      }
    }

    const teamId = ctx.teamId
    const safeName = await resolvePublicJammerName(authz.declinerUserId)
    const managePath = `/teams/${teamId}/manage`
    const message = `Player ${safeName} declined your invitation to join the squad.`
    void insertNotification(authz.ownerUserId, "invitation_declined", message, managePath, {
      team_id: teamId,
      sender_id: authz.declinerUserId,
    })
    return { success: true }
  } catch {
    return { success: false, error: "Could not send the notification.", code: "UNKNOWN" }
  }
}

/**
 * Notifie le propriétaire lorsqu'un joueur rejoint officiellement son équipe
 * (acceptation d'invitation ou de candidature).
 * Notification in-app uniquement (pas d'e-mail).
 */
export async function notifyOwnerPlayerJoined(
  teamId: string,
  playerName: string,
  playerUserId?: string | null,
): Promise<void> {
  try {
    const admin = createAdminClient()
    const { data: teamRow, error } = await admin
      .from("teams")
      .select("id, user_id")
      .eq("id", teamId)
      .single()

    if (error || !teamRow?.user_id) return

    const safeName = await resolvePublicJammerName(playerUserId, playerName)
    const teamPath = `/teams/${teamId}`
    const message = `${safeName} has officially joined your squad!`
    void insertNotification(teamRow.user_id as string, "player_joined", message, teamPath, {
      team_id: teamId,
      sender_id: playerUserId ?? null,
    })
  } catch {
    // Silent error
  }
}

/**
 * Tells the squad owner that a member left. In-app only. Always uses the profile username.
 */
export async function notifyOwnerMemberLeft(teamId: string, memberUserId: string): Promise<void> {
  try {
    const admin = createAdminClient()
    const { data: teamRow, error } = await admin
      .from("teams")
      .select("id, user_id")
      .eq("id", teamId)
      .single()

    if (error || !teamRow?.user_id) return
    if (teamRow.user_id === memberUserId) return

    const safeName = await resolvePublicJammerName(memberUserId)
    const message = `${safeName} left your squad.`
    void insertNotification(teamRow.user_id as string, "member_left", message, `/teams/${teamId}/manage`, {
      team_id: teamId,
      sender_id: memberUserId,
    })
  } catch {
    // Silent error
  }
}

/**
 * Notifie un joueur lorsqu'il est retiré d'une équipe (kick) et lui envoie un e-mail.
 */
export async function notifyPlayerKicked(
  teamId: string,
  playerUserId: string,
): Promise<JoinNotifyActionResult> {
  try {
    const sessionUserId = await getSessionUserId()
    if (!sessionUserId) return unauthorizedResult()
    if (typeof teamId !== "string" || !teamId.trim() || typeof playerUserId !== "string" || !playerUserId.trim()) {
      return { success: false, error: "Invalid request.", code: "FORBIDDEN" }
    }

    const admin = createAdminClient()
    const { data: teamRow, error: teamError } = await admin
      .from("teams")
      .select("id, user_id, team_name")
      .eq("id", teamId)
      .maybeSingle()
    if (teamError || !teamRow) {
      return {
        success: false,
        error: "Only the squad owner can notify a player that they were removed.",
        code: "FORBIDDEN",
      }
    }

    const { data: memberRows, error: membersError } = await admin
      .from("team_members")
      .select("user_id")
      .eq("team_id", teamId)
    // The member row is deleted before this notice is sent: the player must be gone,
    // and must have a membership history (accepted request, or application marked rejected by the removal).
    const { data: historyRows, error: historyError } = await admin
      .from("join_requests")
      .select("id, type, status")
      .eq("team_id", teamId)
      .eq("sender_id", playerUserId)
      .in("status", ["accepted", "rejected"])
    if (membersError || historyError) {
      return { success: false, error: "Could not verify the removal.", code: "UNKNOWN" }
    }
    const hasMembershipHistory = (historyRows ?? []).some(
      (row) => row.status === "accepted" || row.type === "application",
    )

    const authz = authorizePlayerKickedNotification({
      sessionUserId,
      teamOwnerId: (teamRow.user_id as string | null) ?? null,
      recipientUserId: playerUserId,
      currentMemberUserIds: (memberRows ?? []).map((row) => row.user_id as string | null),
      hasMembershipHistory,
    })
    if (!authz.ok) return { success: false, error: authz.error, code: authz.code }

    // A repeated call within a minute must not re-send the notice or the e-mail.
    {
      const since = new Date(Date.now() - 60_000).toISOString()
      const { data: recent } = await admin
        .from("notifications")
        .select("id")
        .eq("user_id", authz.recipientUserId)
        .eq("type", "team_kicked")
        .eq("team_id", teamId)
        .gte("created_at", since)
        .limit(1)
      if ((recent ?? []).length > 0) return { success: true }
    }

    const teamName = (teamRow.team_name as string | null)?.trim() || "your squad"
    const message = `You have been removed from the squad "${teamName}".`
    void insertNotification(authz.recipientUserId, "team_kicked", message, "/dashboard", {
      team_id: teamId,
      sender_id: authz.ownerUserId,
    })

    const email = await getUserEmail(authz.recipientUserId)
    if (!email) return { success: true }

    const safeTeamName = escapeHtml(teamName)
    const subject = "You have been removed from a squad | GameJamCrew"
    const contentHtml = `
      <p style="${EMAIL_P}">You have been removed from the squad <strong style="${EMAIL_STRONG}">${safeTeamName}</strong>.</p>
      <p style="${EMAIL_P}">You can keep looking for new squads or create your own on <a href="${DASHBOARD_URL}" style="${EMAIL_LINK}">GameJamCrew</a>.</p>
      <p style="${EMAIL_SIGNOFF}">— The GameJamCrew team</p>
    `

    void sendEmailWithLayout(email, subject, "Squad update", contentHtml, {
      recipient: { userId: authz.recipientUserId, category: "team_activity" },
    })
    return { success: true }
  } catch {
    return { success: false, error: "Could not send the notification.", code: "UNKNOWN" }
  }
}

/**
 * Notifie tous les membres actuels (propriétaire inclus) lorsqu'un lien Discord est mis à jour
 * et leur envoie un e-mail pour les inviter à rejoindre le serveur.
 */
export async function notifyTeamDiscordUpdated(
  teamId: string,
): Promise<JoinNotifyActionResult> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()
    const sessionUserId = !authError && user ? user.id : null
    if (!sessionUserId) {
      return { success: false, error: "You must be signed in.", code: "UNAUTHORIZED" }
    }

    const admin = createAdminClient()

    const { data: teamRow, error: teamError } = await admin
      .from("teams")
      .select("id, user_id, team_name")
      .eq("id", teamId)
      .single()

    const authz = authorizeDiscordUpdatedNotification({
      sessionUserId,
      teamOwnerId: (teamRow?.user_id as string | null | undefined) ?? null,
    })
    if (teamError || !authz.ok) {
      return {
        success: false,
        error: "Only the squad owner can notify members about a Discord link change.",
        code: "FORBIDDEN",
      }
    }
    const actorUserId = authz.actorUserId

    const storedDiscordLink = await fetchTeamDiscordLink(supabase, teamId)
    const content = discordUpdatedNotificationContent({
      dbTeamName: (teamRow?.team_name as string | null | undefined) ?? null,
      dbDiscordLink: storedDiscordLink,
    })
    if (!content.notify) {
      return { success: true }
    }
    const teamName = content.teamName

    const { data: memberRows, error: membersError } = await admin
      .from("team_members")
      .select("user_id")
      .eq("team_id", teamId)

    if (membersError) {
      return { success: false, error: "Could not load squad members.", code: "UNKNOWN" }
    }

    const recipientIds = new Set<string>()
    recipientIds.add(teamRow.user_id as string)
    for (const row of memberRows ?? []) {
      if (row.user_id) recipientIds.add(row.user_id as string)
    }
    if (actorUserId) recipientIds.delete(actorUserId)

    if (recipientIds.size === 0) return { success: true }

    const notifMessage = content.message
    const notifLink = `/teams/${teamId}`
    const candidateIds = Array.from(recipientIds)

    const since = new Date(Date.now() - 30_000).toISOString()
    const { data: recent } = await admin
      .from("notifications")
      .select("user_id")
      .eq("type", "discord_updated")
      .eq("team_id", teamId)
      .eq("message", notifMessage)
      .gte("created_at", since)
      .in("user_id", candidateIds)

    const allRecipientIds = filterRecipientsAlreadyNotified(
      candidateIds,
      (recent ?? []).map((row) => row.user_id as string | null),
    )
    if (allRecipientIds.length === 0) return { success: true }

    try {
      await admin.from("notifications").insert(
        allRecipientIds.map((id) => ({
          user_id: id,
          type: "discord_updated",
          message: notifMessage,
          link: notifLink,
          team_id: teamId,
          sender_id: actorUserId,
        })),
      )
      for (const id of allRecipientIds) {
        void sendPushToUser(id, "GameJamCrew", notifMessage, notifLink)
      }
    } catch {
      // Ignore notification insert errors
    }

    const safeTeamName = escapeHtml(teamName)
    const teamPageUrl = `${SITE_URL}/teams/${teamId}`
    const ctaPrimary = `display:inline-block;padding:12px 24px;background-color:#14b8a6;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:bold;font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;`

    const subject = "Your squad's Discord link was updated | GameJamCrew"
    const contentHtml = `
      <p style="${EMAIL_P}">The Discord link for your squad <strong style="${EMAIL_STRONG}">${safeTeamName}</strong> has been updated.</p>
      <p style="margin:0 0 24px;text-align:center;">
        <a href="${teamPageUrl}" style="${ctaPrimary}" target="_blank" rel="noopener noreferrer">Open squad page</a>
      </p>
      <p style="${EMAIL_P}">Grab the new invite from the squad page or your <a href="${DASHBOARD_URL}" style="${EMAIL_LINK}">dashboard</a>.</p>
      <p style="${EMAIL_SIGNOFF}">— The GameJamCrew team</p>
    `

    for (const id of allRecipientIds) {
      const email = await getUserEmail(id)
      if (!email) continue
      void sendEmailWithLayout(email, subject, "Discord link updated", contentHtml, {
        recipient: { userId: id, category: "team_activity" },
      })
    }
    return { success: true }
  } catch {
    return { success: false, error: "Could not send Discord update notifications.", code: "UNKNOWN" }
  }
}

/**
 * E-mail au propriétaire lorsque l’annonce d’équipe est archivée (fin du jam / suppression automatique).
 */
export async function notifyOwnerJamListingArchived(
  ownerUserId: string,
  teamName: string,
): Promise<void> {
  try {
    const email = await getUserEmail(ownerUserId)
    if (!email) return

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
  } catch {
    /* best-effort */
  }
}


