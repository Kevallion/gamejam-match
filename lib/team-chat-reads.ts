/**
 * Pure helpers for the squad chat unread counter (SQUAD-UNREAD). No imports on purpose:
 * app/actions/team-chat-reads-actions.ts and scripts/test-squad-unread.mjs both load this file.
 */

/** The SQL function counts at most this many unread messages per squad (show "99+" from 100). */
export const UNREAD_COUNT_CAP = 100
/** Most squad ids accepted by one getUnreadCounts call. */
export const MAX_TEAM_IDS = 50

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export type TeamChatUnreadCount = {
  teamId: string
  /** Unread messages from other members, at most UNREAD_COUNT_CAP. */
  unread: number
  /** True when unread reached the cap: display "99+". */
  capped: boolean
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value)
}

/**
 * undefined / null -> every squad of the user (ids: null); an array -> only those squads
 * (deduplicated, lower-cased, at most MAX_TEAM_IDS). Anything else is refused.
 */
export function normalizeTeamIds(
  input: unknown,
): { ok: true; ids: string[] | null } | { ok: false; error: string } {
  if (input === undefined || input === null) return { ok: true, ids: null }
  if (!Array.isArray(input)) return { ok: false, error: "Invalid squad list." }
  if (input.length > MAX_TEAM_IDS) return { ok: false, error: "Too many squads." }
  const ids = new Set<string>()
  for (const entry of input) {
    if (!isUuid(entry)) return { ok: false, error: "Invalid squad id." }
    ids.add(entry.toLowerCase())
  }
  return { ok: true, ids: [...ids] }
}

/** Same membership test as the chat RLS: owner (teams.user_id) or a team_members row. */
export function isTeamChatMember(input: {
  sessionUserId: string | null | undefined
  teamOwnerId: string | null | undefined
  memberUserIds: ReadonlyArray<string | null | undefined>
}): boolean {
  const uid = input.sessionUserId
  if (!uid) return false
  if (input.teamOwnerId && input.teamOwnerId === uid) return true
  return input.memberUserIds.some((id) => id === uid)
}

/** Rows of get_team_chat_unread_counts -> UI shape. Bad rows are dropped; only requested ids are kept. */
export function mapUnreadRows(rows: unknown, onlyTeamIds?: string[] | null): TeamChatUnreadCount[] {
  if (!Array.isArray(rows)) return []
  const allowed = onlyTeamIds ? new Set(onlyTeamIds.map((id) => id.toLowerCase())) : null
  const out: TeamChatUnreadCount[] = []
  for (const row of rows as Array<{ team_id?: unknown; unread_count?: unknown }>) {
    if (!row || !isUuid(row.team_id)) continue
    const teamId = row.team_id.toLowerCase()
    if (allowed && !allowed.has(teamId)) continue
    const raw = typeof row.unread_count === "number" ? row.unread_count : Number(row.unread_count)
    if (!Number.isFinite(raw)) continue
    const unread = Math.min(UNREAD_COUNT_CAP, Math.max(0, Math.trunc(raw)))
    out.push({ teamId, unread, capped: unread >= UNREAD_COUNT_CAP })
  }
  return out
}