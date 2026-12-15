/**
 * NOM-1: character limits for names. Single source of truth for the zod schemas, the server
 * actions and the front end (visible counters). No imports on purpose.
 *
 * Wisllor's limits: username 3-20, squad name 3-32, jam name 3-60, game name 3-60.
 *
 * Counting: characters are counted as Unicode code points ([...value].length), not UTF-16 units,
 * so an emoji or an astral character counts as 1. A letter followed by a combining accent, or a
 * multi-part emoji joined with ZWJ, still counts as several code points.
 * Limits apply to the value AFTER trim (leading/trailing whitespace is not counted).
 */

export type NameLimit = {
  readonly min: number
  readonly max: number
  /** Label used in error messages. */
  readonly label: string
}

export const USERNAME_LIMITS = { min: 3, max: 20, label: "Username" } as const satisfies NameLimit
export const TEAM_NAME_LIMITS = { min: 3, max: 32, label: "Squad name" } as const satisfies NameLimit
export const JAM_NAME_LIMITS = { min: 3, max: 60, label: "Jam name" } as const satisfies NameLimit
export const GAME_NAME_LIMITS = { min: 3, max: 60, label: "Game name" } as const satisfies NameLimit

export const NAME_LIMITS = {
  username: USERNAME_LIMITS,
  teamName: TEAM_NAME_LIMITS,
  jamName: JAM_NAME_LIMITS,
  gameName: GAME_NAME_LIMITS,
} as const

export type NameKind = keyof typeof NAME_LIMITS

/** Number of Unicode code points. */
export function countNameCharacters(value: string): number {
  return [...value].length
}

export function nameTooShortMessage(limit: NameLimit): string {
  return `${limit.label} must be at least ${limit.min} characters.`
}

export function nameTooLongMessage(limit: NameLimit): string {
  return `${limit.label} must be ${limit.max} characters or fewer.`
}

export type NameCheck =
  | { ok: true; value: string; length: number }
  | { ok: false; value: string; length: number; error: string }

/** Trims, then checks min/max. Non-string input is treated as empty. */
export function checkNameLength(input: unknown, limit: NameLimit): NameCheck {
  const value = typeof input === "string" ? input.trim() : ""
  const length = countNameCharacters(value)
  if (length < limit.min) return { ok: false, value, length, error: nameTooShortMessage(limit) }
  if (length > limit.max) return { ok: false, value, length, error: nameTooLongMessage(limit) }
  return { ok: true, value, length }
}
/**
 * NOM-1 tolerance (Wisllor, 2026-12-15): existing usernames outside 3-20 are kept as they are.
 * The limit applies only when the user changes their username.
 * `stored` is the username currently saved in the database (read server-side), never a client value.
 * Both sides are compared after trim. An unchanged username is returned exactly as stored.
 */
export function resolveUsernameSubmission(
  submitted: unknown,
  stored: unknown,
):
  | { ok: true; value: string; unchanged: boolean }
  | { ok: false; error: string; empty: boolean } {
  const value = typeof submitted === "string" ? submitted.trim() : ""
  const current = typeof stored === "string" ? stored.trim() : ""
  if (typeof stored === "string" && value === current) {
    return { ok: true, value: stored, unchanged: true }
  }
  const check = checkNameLength(value, USERNAME_LIMITS)
  if (!check.ok) return { ok: false, error: check.error, empty: check.length === 0 }
  return { ok: true, value: check.value, unchanged: false }
}