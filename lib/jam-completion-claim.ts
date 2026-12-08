/**
 * Eligibility for the one-time "jam completed" reward (SEC-5).
 * Pure function, testable without a database.
 */

export type JamCompletionClaimTeam = {
  user_id?: string | null
  jam_completion_xp_claimed?: boolean | null
  jam_end_date?: string | null
} | null

export type JamCompletionClaimDecision =
  | { ok: true }
  | {
      ok: false
      code: "UNAUTHORIZED" | "NOT_FOUND" | "FORBIDDEN" | "ALREADY_CLAIMED" | "JAM_NOT_ENDED"
      error: string
    }

export function decideJamCompletionClaim(input: {
  sessionUserId: string | null | undefined
  team: JamCompletionClaimTeam | undefined
  nowMs: number
}): JamCompletionClaimDecision {
  const session = typeof input.sessionUserId === "string" ? input.sessionUserId.trim() : ""
  if (!session) return { ok: false, code: "UNAUTHORIZED", error: "You must be signed in." }
  const team = input.team
  if (!team) return { ok: false, code: "NOT_FOUND", error: "Team not found." }
  const owner = typeof team.user_id === "string" ? team.user_id.trim() : ""
  if (!owner || owner !== session) {
    return { ok: false, code: "FORBIDDEN", error: "Only the team owner can claim this reward." }
  }
  if (team.jam_completion_xp_claimed === true) {
    return { ok: false, code: "ALREADY_CLAIMED", error: "You already claimed jam completion XP for this team." }
  }
  const endMs = team.jam_end_date ? new Date(team.jam_end_date).getTime() : Number.NaN
  if (Number.isNaN(endMs) || endMs > input.nowMs) {
    return {
      ok: false,
      code: "JAM_NOT_ENDED",
      error: "You can claim this reward once the jam end date has passed.",
    }
  }
  return { ok: true }
}