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