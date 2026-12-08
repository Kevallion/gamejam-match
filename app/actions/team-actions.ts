"use server"

import { createAdminClient, getUserEmail } from "@/lib/supabase/admin"
import { sendEmailWithLayout } from "@/lib/mail"
import { sendPushToUser } from "@/lib/push"
import { getPublicJammerProfileUrl } from "@/lib/site-url"
import { createClient } from "@/lib/supabase/server"
import {
  DASHBOARD_URL,
  EMAIL_LINK,
  EMAIL_P,
  EMAIL_SIGNOFF,
  EMAIL_STRONG,
  SITE_URL,
  escapeHtml,
  insertNotification,
  loadJoinRequestContext,
  resolvePublicJammerName,
} from "@/lib/team-notifications"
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
} from "@/lib/join-request-notify-auth"
import { fetchTeamDiscordLink } from "@/lib/team-discord"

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

function unauthorizedResult(): JoinNotifyActionResult {
  return { success: false, error: "You must be signed in.", code: "UNAUTHORIZED" }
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


