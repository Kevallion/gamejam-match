/**
 * Authorization for notifyTeamDiscordUpdated (SEC-1).
 * The notification author is always the server session user.
 * A client-supplied actor id is never consulted.
 */

export type DiscordNotifyAuthCode = "UNAUTHORIZED" | "FORBIDDEN"

export type DiscordNotifyAuthResult =
  | { ok: true; actorUserId: string }
  | { ok: false; code: DiscordNotifyAuthCode; error: string }

export function authorizeDiscordUpdatedNotification(input: {
  sessionUserId: string | null | undefined
  teamOwnerId: string | null | undefined
  /** Ignored. Present only so a spoofed client actor cannot become the author. */
  clientActorUserId?: unknown
}): DiscordNotifyAuthResult {
  void input.clientActorUserId
  const sessionUserId = typeof input.sessionUserId === "string" ? input.sessionUserId.trim() : ""
  if (!sessionUserId) {
    return { ok: false, code: "UNAUTHORIZED", error: "You must be signed in." }
  }
  const teamOwnerId = typeof input.teamOwnerId === "string" ? input.teamOwnerId.trim() : ""
  if (!teamOwnerId || teamOwnerId !== sessionUserId) {
    return {
      ok: false,
      code: "FORBIDDEN",
      error: "Only the squad owner can notify members about a Discord link change.",
    }
  }
  return { ok: true, actorUserId: sessionUserId }
}

export type SquadNotifyAuthResult =
  | { ok: true; sessionUserId: string }
  | { ok: false; code: DiscordNotifyAuthCode; error: string }

function normalizeId(value: string | null | undefined): string {
  return typeof value === "string" ? value.trim() : ""
}

function idInList(id: string, ids: Array<string | null | undefined>): boolean {
  return ids.some((item) => normalizeId(item) === id)
}

/**
 * Squad chat notifications: the sender is the session user, and that user must
 * be the squad owner or a current member. A client-supplied sender id is ignored.
 */
export function authorizeSquadChatNotification(input: {
  sessionUserId: string | null | undefined
  teamOwnerId: string | null | undefined
  memberUserIds: Array<string | null | undefined>
  clientSenderId?: unknown
}): SquadNotifyAuthResult {
  void input.clientSenderId
  const sessionUserId = normalizeId(input.sessionUserId)
  if (!sessionUserId) {
    return { ok: false, code: "UNAUTHORIZED", error: "You must be signed in." }
  }
  const ownerId = normalizeId(input.teamOwnerId)
  const isOwner = Boolean(ownerId) && ownerId === sessionUserId
  const isMember = idInList(sessionUserId, input.memberUserIds)
  if (!isOwner && !isMember) {
    return {
      ok: false,
      code: "FORBIDDEN",
      error: "Only a member of this squad can send chat notifications.",
    }
  }
  return { ok: true, sessionUserId }
}

/**
 * "Send Discord link" on the owner-only manage page emails one squad member.
 * Only the squad owner may trigger it, and the recipient must be a current
 * member of that squad. Client-supplied team name and Discord link are ignored.
 */
export function authorizeMemberDiscordInvite(input: {
  sessionUserId: string | null | undefined
  teamOwnerId: string | null | undefined
  memberUserIds: Array<string | null | undefined>
  recipientUserId: string | null | undefined
  clientDiscordLink?: unknown
  clientTeamName?: unknown
}): SquadNotifyAuthResult {
  void input.clientDiscordLink
  void input.clientTeamName
  const sessionUserId = normalizeId(input.sessionUserId)
  if (!sessionUserId) {
    return { ok: false, code: "UNAUTHORIZED", error: "You must be signed in." }
  }
  const ownerId = normalizeId(input.teamOwnerId)
  if (!ownerId || ownerId !== sessionUserId) {
    return {
      ok: false,
      code: "FORBIDDEN",
      error: "Only the squad owner can email the Discord invite to a member.",
    }
  }
  const recipientUserId = normalizeId(input.recipientUserId)
  if (!recipientUserId || !idInList(recipientUserId, input.memberUserIds)) {
    return {
      ok: false,
      code: "FORBIDDEN",
      error: "The Discord invite can only be emailed to a member of this squad.",
    }
  }
  return { ok: true, sessionUserId }
}

/**
 * Content for a discord_updated notification.
 * Squad name and Discord invite come from the database only.
 * Client-supplied name or link values are ignored, so they cannot change the
 * message text or dodge the 30-second duplicate guard (which matches on message).
 */
export function discordUpdatedNotificationContent(input: {
  dbTeamName: string | null | undefined
  dbDiscordLink: string | null | undefined
  clientTeamName?: unknown
  clientPreviousLink?: unknown
  clientNextLink?: unknown
}): { notify: boolean; teamName: string; message: string } {
  void input.clientTeamName
  void input.clientPreviousLink
  void input.clientNextLink
  const teamName = typeof input.dbTeamName === "string" && input.dbTeamName.trim()
    ? input.dbTeamName.trim()
    : "your squad"
  const link = typeof input.dbDiscordLink === "string" ? input.dbDiscordLink.trim() : ""
  return {
    notify: Boolean(link),
    teamName,
    message: `The Discord link for your squad "${teamName}" has been updated. Join the server!`,
  }
}
