/**
 * Pure access rule for /teams/<id>/manage (U2-3). No imports on purpose: the page
 * (server component) and scripts/test-u2-3.mjs both load this file directly.
 *
 * Only the squad owner may manage a squad (the page offers edit, renew, delete,
 * remove member, Discord link, XP claim: all owner-only, also in the actions and RLS).
 */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type ManageAccessDecision =
  | { kind: "allow" }
  | { kind: "redirect"; to: string }
  | { kind: "not-found" }

export function decideManageAccess(input: {
  teamId: string
  /** Verified session user (supabase.auth.getUser()), null when signed out. */
  sessionUserId: string | null | undefined
  /** teams.user_id of the row read with the viewer's session, null when not found. */
  teamOwnerId: string | null | undefined
}): ManageAccessDecision {
  // Signed out: same behaviour as /dashboard, back to the landing page. Checked first so a
  // visitor learns nothing about which squad ids exist.
  if (!input.sessionUserId) return { kind: "redirect", to: "/" }
  if (!UUID_PATTERN.test(input.teamId) || !input.teamOwnerId) return { kind: "not-found" }
  // Signed in but not the owner: the public squad page, never the management UI.
  if (input.teamOwnerId !== input.sessionUserId) {
    return { kind: "redirect", to: `/teams/${input.teamId}` }
  }
  return { kind: "allow" }
}