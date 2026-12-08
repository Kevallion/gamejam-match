"use server"

import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { awardXP } from "@/lib/gamification"
import type { GamificationRewardSummary } from "@/lib/gamification-reward-types"
import { countOtherMembers, decideJamCompletionClaim, startOfUtcDayIso } from "@/lib/jam-completion-claim"

/**
 * Team owner claims one-time TEAM_COMPLETED XP + title for this squad.
 *
 * D1 follow-up: "ended" means the UTC day of teams.jam_end_date is over (now >=
 * 00:00 UTC of the next day; same cutoff in the conditional update), and the squad
 * must have at least one team_members row besides the owner. The
 * "claimed" flag is set FIRST with a conditional update
 * (WHERE jam_completion_xp_claimed = false). Postgres locks the row, so of two
 * simultaneous claims only one gets the row back; only that one awards XP.
 * If awarding fails, the flag is reset so the owner can retry.
 */
export async function claimTeamJamCompletedXp(teamId: string) {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()
  const sessionUserId = !authError && user ? user.id : null
  if (!sessionUserId) {
    return { success: false as const, code: "UNAUTHORIZED" as const, error: "You must be signed in." }
  }

  const admin = createAdminClient()
  const { data: team, error: teamError } = await admin
    .from("teams")
    .select("id, user_id, jam_completion_xp_claimed, jam_end_date")
    .eq("id", teamId)
    .maybeSingle()

  if (teamError) {
    return { success: false as const, error: "Could not read the squad." }
  }

  // Members besides the owner (team_members has no status column: a row = accepted member).
  let otherMemberCount = 0
  if (team) {
    const { data: members, error: membersError } = await admin
      .from("team_members")
      .select("user_id")
      .eq("team_id", teamId)
    if (membersError) {
      return { success: false as const, error: "Could not read the squad members." }
    }
    otherMemberCount = countOtherMembers(members, team.user_id)
  }

  const nowMs = Date.now()
  const decision = decideJamCompletionClaim({ sessionUserId, team, otherMemberCount, nowMs })
  if (!decision.ok) {
    return { success: false as const, code: decision.code, error: decision.error }
  }

  // Atomic: the flag flip only succeeds if the jam's UTC day is over at update time.
  const dayCutoffIso = startOfUtcDayIso(nowMs)
  const { data: flagged, error: flagError } = await admin
    .from("teams")
    .update({ jam_completion_xp_claimed: true })
    .eq("id", teamId)
    .eq("user_id", sessionUserId)
    .eq("jam_completion_xp_claimed", false)
    .lt("jam_end_date", dayCutoffIso)
    .select("id")
    .maybeSingle()

  if (flagError) {
    console.error("[gamification] jam_completion flag update:", flagError.message)
    return { success: false as const, error: "Could not claim the reward. Try again." }
  }
  if (!flagged) {
    return {
      success: false as const,
      code: "ALREADY_CLAIMED" as const,
      error: "Claim was already recorded for this team, or the jam day is not over yet.",
    }
  }

  const gamification = await awardXP(sessionUserId, "TEAM_COMPLETED")
  if (!gamification.ok) {
    const { error: revertError } = await admin
      .from("teams")
      .update({ jam_completion_xp_claimed: false })
      .eq("id", teamId)
      .eq("jam_completion_xp_claimed", true)
    if (revertError) {
      console.error("[gamification] jam_completion flag revert:", revertError.message)
    }
    return { success: false as const, error: gamification.error ?? "Could not apply reward." }
  }

  return {
    success: true as const,
    gamification: gamification.reward as GamificationRewardSummary,
  }
}
