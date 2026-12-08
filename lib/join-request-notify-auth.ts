/**
 * Authorization for the join-request notification server actions (SEC-3).
 *
 * Every check starts from the server session. Ids and names sent by the client
 * (owner, candidate, decliner, team name, ...) are never consulted: the roles
 * come from the join_requests / teams / team_members rows read by the action.
 * Pure functions, so they can be tested without a database.
 */

export type JoinNotifyAuthCode = "UNAUTHORIZED" | "FORBIDDEN"

export type JoinNotifyActionResult =
  | { success: true }
  | {
      success: false
      error: string
      code: JoinNotifyAuthCode | "NO_DISCORD_LINK" | "UNKNOWN"
    }

export type JoinNotifyAuthFailure = {
  ok: false
  code: JoinNotifyAuthCode
  error: string
}

export type JoinRequestAuthRow = {
  team_id?: string | null
  sender_id?: string | null
  type?: string | null
  status?: string | null
} | null

function norm(value: unknown): string {
  return typeof value === "string" ? value.trim() : ""
}

function unauthorized(): JoinNotifyAuthFailure {
  return { ok: false, code: "UNAUTHORIZED", error: "You must be signed in." }
}

function forbidden(error: string): JoinNotifyAuthFailure {
  return { ok: false, code: "FORBIDDEN", error }
}

/**
 * The applicant announces their own application to the squad owner.
 * Session user must be the sender of a pending application; the owner is the
 * team owner stored in the database.
 */
export function authorizeApplicationReceivedNotification(input: {
  sessionUserId: string | null | undefined
  request: JoinRequestAuthRow | undefined
  teamOwnerId: string | null | undefined
  /** Ignored. Client-supplied owner, candidate or squad name. */
  clientInput?: unknown
}):
  | { ok: true; candidateUserId: string; ownerUserId: string }
  | JoinNotifyAuthFailure {
  void input.clientInput
  const sessionUserId = norm(input.sessionUserId)
  if (!sessionUserId) return unauthorized()
  const request = input.request
  const ownerId = norm(input.teamOwnerId)
  if (
    !request ||
    request.type !== "application" ||
    request.status !== "pending" ||
    norm(request.sender_id) !== sessionUserId ||
    !ownerId ||
    ownerId === sessionUserId
  ) {
    return forbidden("Only the applicant can announce their own pending application.")
  }
  return { ok: true, candidateUserId: sessionUserId, ownerUserId: ownerId }
}

/**
 * The squad owner tells an applicant that the application was declined.
 * The row must already be declined (the decline is written before the notice),
 * and the recipient is the applicant stored on that row.
 */
export function authorizeApplicantDeclinedNotification(input: {
  sessionUserId: string | null | undefined
  request: JoinRequestAuthRow | undefined
  teamOwnerId: string | null | undefined
  /** Ignored. Client-supplied candidate, owner or squad name. */
  clientInput?: unknown
}):
  | { ok: true; ownerUserId: string; candidateUserId: string }
  | JoinNotifyAuthFailure {
  void input.clientInput
  const sessionUserId = norm(input.sessionUserId)
  if (!sessionUserId) return unauthorized()
  const request = input.request
  const ownerId = norm(input.teamOwnerId)
  const candidateId = norm(request?.sender_id)
  if (
    !request ||
    request.type !== "application" ||
    request.status !== "rejected" ||
    !ownerId ||
    ownerId !== sessionUserId ||
    !candidateId ||
    candidateId === sessionUserId
  ) {
    return forbidden("Only the squad owner can notify an applicant that their application was declined.")
  }
  return { ok: true, ownerUserId: sessionUserId, candidateUserId: candidateId }
}

/**
 * The invited player tells the squad owner that they declined the invitation
 * (join_requests.type = invitation, sender_id = invitee). The row must already
 * be declined; the owner is the team owner stored in the database.
 */
export function authorizeInvitationDeclinedNotification(input: {
  sessionUserId: string | null | undefined
  request: JoinRequestAuthRow | undefined
  teamOwnerId: string | null | undefined
  /** Ignored. Client-supplied decliner id or player name. */
  clientInput?: unknown
}):
  | { ok: true; declinerUserId: string; ownerUserId: string }
  | JoinNotifyAuthFailure {
  void input.clientInput
  const sessionUserId = norm(input.sessionUserId)
  if (!sessionUserId) return unauthorized()
  const request = input.request
  const ownerId = norm(input.teamOwnerId)
  if (
    !request ||
    request.type !== "invitation" ||
    request.status !== "rejected" ||
    norm(request.sender_id) !== sessionUserId ||
    !ownerId ||
    ownerId === sessionUserId
  ) {
    return forbidden("Only the invited player can announce that they declined their own invitation.")
  }
  return { ok: true, declinerUserId: sessionUserId, ownerUserId: ownerId }
}

/**
 * The squad owner tells a player that they were removed from the squad.
 * The notice is sent after the member row was deleted, so the target must NOT
 * be a current member any more, must not be the owner, and must have a
 * membership history on that squad (an accepted request, or an application
 * the removal marked as rejected).
 */
export function authorizePlayerKickedNotification(input: {
  sessionUserId: string | null | undefined
  teamOwnerId: string | null | undefined
  recipientUserId: string | null | undefined
  currentMemberUserIds: Array<string | null | undefined>
  hasMembershipHistory: boolean
  /** Ignored. Client-supplied owner id or squad name. */
  clientInput?: unknown
}): { ok: true; ownerUserId: string; recipientUserId: string } | JoinNotifyAuthFailure {
  void input.clientInput
  const sessionUserId = norm(input.sessionUserId)
  if (!sessionUserId) return unauthorized()
  const ownerId = norm(input.teamOwnerId)
  if (!ownerId || ownerId !== sessionUserId) {
    return forbidden("Only the squad owner can notify a player that they were removed.")
  }
  const recipientId = norm(input.recipientUserId)
  if (!recipientId || recipientId === sessionUserId) {
    return forbidden("Invalid player.")
  }
  const stillMember = input.currentMemberUserIds.some((id) => norm(id) === recipientId)
  if (stillMember) {
    return forbidden("This player is still a member of the squad.")
  }
  if (!input.hasMembershipHistory) {
    return forbidden("This player was never a member of the squad.")
  }
  return { ok: true, ownerUserId: sessionUserId, recipientUserId: recipientId }
}

/**
 * Marks the notifications tied to a join request as read, for the session
 * user only. Allowed for the two parties of the request: the sender and the
 * squad owner. Other users' notifications are never touched.
 */
export function authorizeMarkNotificationsRead(input: {
  sessionUserId: string | null | undefined
  request: JoinRequestAuthRow | undefined
  teamOwnerId: string | null | undefined
}): { ok: true; recipientUserId: string } | JoinNotifyAuthFailure {
  const sessionUserId = norm(input.sessionUserId)
  if (!sessionUserId) return unauthorized()
  const request = input.request
  const isSender = Boolean(request) && norm(request?.sender_id) === sessionUserId
  const ownerId = norm(input.teamOwnerId)
  const isOwner = Boolean(request) && Boolean(ownerId) && ownerId === sessionUserId
  if (!request || (!isSender && !isOwner)) {
    return forbidden("You can only mark your own notifications as read.")
  }
  return { ok: true, recipientUserId: sessionUserId }
}