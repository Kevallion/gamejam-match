/**
 * Jam end date rules (D1). Pure, testable without a database.
 * Mirrors the DB trigger public.teams_protect_jam_reward (see
 * supabase/migrations/20261208120000_teams_protect_jam_reward.sql) so the server
 * actions refuse early with a clear message; the trigger remains the real guard.
 *
 * Jam dates are stored at 12:00 UTC of the picked day, so "past" is judged on the
 * UTC calendar day, not on the instant.
 */

export type JamEndDateDecision =
  | { ok: true }
  | { ok: false; code: "INVALID_DATE" | "PAST_END_DATE" | "ALREADY_CLAIMED"; error: string }

export function utcDayKey(iso: string | null | undefined): string | null {
  if (!iso) return null
  const ms = new Date(iso).getTime()
  return Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : null
}

/** True when the jam end falls on a UTC calendar day strictly before today (UTC). */
export function isJamEndDatePast(endIso: string, nowMs: number): boolean {
  const day = utcDayKey(endIso)
  const today = utcDayKey(new Date(nowMs).toISOString())
  return day != null && today != null && day < today
}

/** Creation: the end date must be valid and not on a past UTC day. */
export function validateNewJamEndDate(input: { endIso: string; nowMs: number }): JamEndDateDecision {
  if (utcDayKey(input.endIso) == null) {
    return { ok: false, code: "INVALID_DATE", error: "Invalid date." }
  }
  if (isJamEndDatePast(input.endIso, input.nowMs)) {
    return { ok: false, code: "PAST_END_DATE", error: "The jam end date cannot be in the past." }
  }
  return { ok: true }
}

/**
 * Update: unchanged day is always fine; a changed day is refused when the reward was
 * already claimed or when the new day is in the past.
 */
export function validateJamEndDateChange(input: {
  existingEndIso: string | null | undefined
  nextEndIso: string
  alreadyClaimed: boolean
  nowMs: number
}): JamEndDateDecision {
  const next = utcDayKey(input.nextEndIso)
  if (next == null) return { ok: false, code: "INVALID_DATE", error: "Invalid date." }
  if (next === utcDayKey(input.existingEndIso)) return { ok: true }
  if (input.alreadyClaimed) {
    return {
      ok: false,
      code: "ALREADY_CLAIMED",
      error: "The jam end date can no longer be changed after the completion reward was claimed.",
    }
  }
  if (isJamEndDatePast(input.nextEndIso, input.nowMs)) {
    return { ok: false, code: "PAST_END_DATE", error: "The jam end date cannot be moved to a past day." }
  }
  return { ok: true }
}
