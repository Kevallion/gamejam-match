/**
 * Authorization for the internal team notifications (SEC-4).
 *
 * These notifications are only ever triggered by server code (membership
 * actions, invitation actions, the cron job). They are no longer server
 * actions, so a browser cannot reach them. As defence in depth each one still
 * re-checks the actor (taken from the caller's server session, never from the
 * client) and the state of the rows written just before the notice.
 * Pure functions, so they can be tested without a database.
 */

export type InternalNotifyAuthCode = "UNAUTHORIZED" | "FORBIDDEN"

export type InternalNotifyFailure = {
  ok: false
  code: InternalNotifyAuthCode
  error: string
}

export type InternalRequestRow = {
  team_id?: string | null
  sender_id?: string | null
  type?: string | null
  status?: string | null
} | null

function norm(value: unknown): string {
  return typeof value === "string" ? value.trim() : ""
}

function inList(id: string, ids: Array<string | null | undefined>): boolean {
  return ids.some((item) => norm(item) === id)
}

function unauthorized(): InternalNotifyFailure {
  return { ok: false, code: "UNAUTHORIZED", error: "You must be signed in." }
}

function forbidden(error: string): InternalNotifyFailure {
  return { ok: false, code: "FORBIDDEN", error }
}

/**
 * Invitation e-mail / notice. Actor = the squad owner who just created the
 * pending invitation (join_requests.type = invitation, sender_id = invitee).
 */
export function authorizeInvitationSentNotification(input: {
  actorUserId: string | null | undefined
  request: InternalRequestRow | undefined
  teamOwnerId: string | null | undefined
  /** Ignored. Client-supplied invitee, squad name or message. */
  clientInput?: unknown
}): { ok: true; inviterUserId: string; inviteeUserId: string } | InternalNotifyFailure {
  void input.clientInput
  const actor = norm(input.actorUserId)
  if (!actor) return unauthorized()
  const request = input.request
  const ownerId = norm(input.teamOwnerId)
  const inviteeId = norm(request?.sender_id)
  if (
    !request ||
    request.type !== "invitation" ||
    request.status !== "pending" ||
    !ownerId ||
    ownerId !== actor ||
    !inviteeId ||
    inviteeId === actor
  ) {
    return forbidden("Only the squad owner can send an invitation for a pending invitation of their squad.")
  }
  return { ok: true, inviterUserId: actor, inviteeUserId: inviteeId }
}

/**
 * "You were accepted" e-mail / notice. Actor = the squad owner who just
 * accepted the application; the applicant must now be a member.
 */
export function authorizeCandidateAcceptedNotification(input: {
  actorUserId: string | null | undefined
  request: InternalRequestRow | undefined
  teamOwnerId: string | null | undefined
  candidateIsMember: boolean
  /** Ignored. Client-supplied candidate, owner or squad name. */
  clientInput?: unknown
}): { ok: true; ownerUserId: string; candidateUserId: string } | InternalNotifyFailure {
  void input.clientInput
  const actor = norm(input.actorUserId)
  if (!actor) return unauthorized()
  const request = input.request
  const ownerId = norm(input.teamOwnerId)
  const candidateId = norm(request?.sender_id)
  if (
    !request ||
    request.type !== "application" ||
    request.status !== "accepted" ||
    !ownerId ||
    ownerId !== actor ||
    !candidateId ||
    candidateId === actor ||
    !input.candidateIsMember
  ) {
    return forbidden("Only the squad owner can notify a candidate whose application they accepted.")
  }
  return { ok: true, ownerUserId: actor, candidateUserId: candidateId }
}

/**
 * "X joined your squad" notice for the owner. The row must be accepted and
 * the joiner a current member. Actor = the joiner (invitation accepted by the
 * invitee) or the owner (application accepted by the owner).
 */
export function authorizePlayerJoinedNotification(input: {
  actorUserId: string | null | undefined
  request: InternalRequestRow | undefined
  teamOwnerId: string | null | undefined
  joinerIsMember: boolean
  /** Ignored. Client-supplied team id, player name or player id. */
  clientInput?: unknown
}): { ok: true; ownerUserId: string; joinerUserId: string } | InternalNotifyFailure {
  void input.clientInput
  const actor = norm(input.actorUserId)
  if (!actor) return unauthorized()
  const request = input.request
  const ownerId = norm(input.teamOwnerId)
  const joinerId = norm(request?.sender_id)
  if (
    !request ||
    request.status !== "accepted" ||
    !ownerId ||
    !joinerId ||
    joinerId === ownerId ||
    !input.joinerIsMember
  ) {
    return forbidden("This request was not accepted into the squad.")
  }
  const invitationAcceptedByInvitee = request.type === "invitation" && actor === joinerId
  const applicationAcceptedByOwner = request.type === "application" && actor === ownerId
  if (!invitationAcceptedByInvitee && !applicationAcceptedByOwner) {
    return forbidden("Only the player who accepted the invitation, or the owner who accepted the application, can announce the join.")
  }
  return { ok: true, ownerUserId: ownerId, joinerUserId: joinerId }
}

/**
 * "X left your squad" notice. Actor = the member who just left: not the owner,
 * and no longer a member (the member row is deleted before the notice).
 */
export function authorizeMemberLeftNotification(input: {
  actorUserId: string | null | undefined
  teamOwnerId: string | null | undefined
  currentMemberUserIds: Array<string | null | undefined>
  /** Ignored. Client-supplied member id. */
  clientInput?: unknown
}): { ok: true; ownerUserId: string; memberUserId: string } | InternalNotifyFailure {
  void input.clientInput
  const actor = norm(input.actorUserId)
  if (!actor) return unauthorized()
  const ownerId = norm(input.teamOwnerId)
  if (!ownerId || ownerId === actor) {
    return forbidden("The squad owner cannot leave their own squad.")
  }
  if (inList(actor, input.currentMemberUserIds)) {
    return forbidden("This player is still a member of the squad.")
  }
  return { ok: true, ownerUserId: ownerId, memberUserId: actor }
}

/**
 * "Squad listing complete" notice for the owner. Actor = the owner or a member
 * whose action filled the last slot; the roster must really be complete.
 */
export function authorizeRosterCompleteNotification(input: {
  actorUserId: string | null | undefined
  teamOwnerId: string | null | undefined
  currentMemberUserIds: Array<string | null | undefined>
  rosterComplete: boolean
  /** Ignored. Client-supplied owner id. */
  clientInput?: unknown
}): { ok: true; ownerUserId: string } | InternalNotifyFailure {
  void input.clientInput
  const actor = norm(input.actorUserId)
  if (!actor) return unauthorized()
  const ownerId = norm(input.teamOwnerId)
  if (!ownerId || (actor !== ownerId && !inList(actor, input.currentMemberUserIds))) {
    return forbidden("Only the owner or a member of this squad can complete its roster.")
  }
  if (!input.rosterComplete) {
    return forbidden("The squad roster is not complete.")
  }
  return { ok: true, ownerUserId: ownerId }
}

/**
 * "Listing archived" e-mail. Triggered by the cron job (no user session; the
 * route is protected by CRON_SECRET). The squad must exist and its jam must
 * really have ended.
 */
export function authorizeJamListingArchivedNotification(input: {
  team: { user_id?: string | null; jam_end_date?: string | null } | null | undefined
  nowMs: number
  /** Ignored. Client-supplied owner id or squad name. */
  clientInput?: unknown
}): { ok: true; ownerUserId: string } | InternalNotifyFailure {
  void input.clientInput
  const team = input.team
  const ownerId = norm(team?.user_id)
  const end = team?.jam_end_date ? new Date(team.jam_end_date).getTime() : Number.NaN
  if (!team || !ownerId || Number.isNaN(end) || end >= input.nowMs) {
    return forbidden("This squad listing has not reached its jam end date.")
  }
  return { ok: true, ownerUserId: ownerId }
}