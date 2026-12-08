/**
 * Eligibility for the one-time "jam completed" reward (SEC-5, extended by D1 follow-up).
 * Pure functions, testable without a database.
 */

export type JamCompletionClaimTeam = {
  user_id?: string | null
  jam_completion_xp_claimed?: boolean | null
  jam_end_date?: string | null
} | null

export type JamCompletionClaimCode =
  | "UNAUTHORIZED"
  | "NOT_FOUND"
  | "FORBIDDEN"
  | "ALREADY_CLAIMED"
  | "JAM_NOT_FINISHED"
  | "NOT_ENOUGH_MEMBERS"

export type JamCompletionClaimDecision =
  | { ok: true }
  | { ok: false; code: JamCompletionClaimCode; error: string }

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Instant at which the jam counts as finished: 00:00 UTC of the day AFTER the UTC
 * calendar day of jam_end_date. Jam dates are stored at 12:00 UTC of the picked day
 * (legacy rows at 23:59:59.999 UTC), so a jam ending "today" is only finished once
 * today is over in UTC.
 */
export function jamFinishedAtMs(endIso: string | null | undefined): number {
  if (!endIso) return Number.NaN
  const endMs = new Date(endIso).getTime()
  if (!Number.isFinite(endMs)) return Number.NaN
  const d = new Date(endMs)
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) + DAY_MS
}

export function isJamUtcDayOver(endIso: string | null | undefined, nowMs: number): boolean {
  const finishedAt = jamFinishedAtMs(endIso)
  return Number.isFinite(finishedAt) && nowMs >= finishedAt
}

/**
 * Cutoff for the atomic conditional update: jam_end_date < start of today's UTC day
 * is exactly "the UTC day of jam_end_date is over".
 */
export function startOfUtcDayIso(nowMs: number): string {
  const d = new Date(nowMs)
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())).toISOString()
}

/**
 * Members besides the owner. team_members has no status column (staging and prod:
 * id, team_id, user_id, role, joined_at; unique (team_id, user_id)); a row exists
 * only once an application or invitation was accepted, and owners have no row.
 * The owner is still excluded explicitly, as are rows without a user.
 */
export function countOtherMembers(
  members: ReadonlyArray<{ user_id?: string | null }> | null | undefined,
  ownerId: string | null | undefined,
): number {
  const owner = typeof ownerId === "string" ? ownerId.trim() : ""
  const seen = new Set<string>()
  for (const m of members ?? []) {
    const id = typeof m?.user_id === "string" ? m.user_id.trim() : ""
    if (!id || id === owner) continue
    seen.add(id)
  }
  return seen.size
}

export function decideJamCompletionClaim(input: {
  sessionUserId: string | null | undefined
  team: JamCompletionClaimTeam | undefined
  /** Number of team_members rows for the team whose user_id differs from the owner. */
  otherMemberCount: number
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
  if (!isJamUtcDayOver(team.jam_end_date, input.nowMs)) {
    return {
      ok: false,
      code: "JAM_NOT_FINISHED",
      error: "You can claim this reward once the jam end date's day is over (00:00 UTC the next day).",
    }
  }
  if (!(input.otherMemberCount >= 1)) {
    return {
      ok: false,
      code: "NOT_ENOUGH_MEMBERS",
      error: "You need at least one member besides you in the squad to claim this reward.",
    }
  }
  return { ok: true }
}