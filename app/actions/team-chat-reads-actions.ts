"use server"

import { createClient } from "@/lib/supabase/server"
import {
  isTeamChatMember,
  isUuid,
  mapUnreadRows,
  normalizeTeamIds,
  type TeamChatUnreadCount,
} from "@/lib/team-chat-reads"

export type GetUnreadCountsResult =
  | { success: true; counts: TeamChatUnreadCount[] }
  | { success: false; error: string; code: "UNAUTHORIZED" | "INVALID_INPUT" | "UNKNOWN" }

export type MarkTeamChatReadResult =
  | { success: true; lastReadAt: string }
  | {
      success: false
      error: string
      code: "UNAUTHORIZED" | "INVALID_INPUT" | "FORBIDDEN" | "NOT_FOUND" | "UNKNOWN"
    }

/**
 * Unread chat messages per squad for the signed-in user (SQUAD-UNREAD).
 * teamIds omitted -> all their squads; given -> only those of them they belong to (the others are
 * absent from the result, never an error). One SQL call, whatever the number of squads.
 * Membership is enforced in the database function under the user's own session (RLS), and the
 * user's own messages are never counted.
 */
export async function getUnreadCounts(teamIds?: string[]): Promise<GetUnreadCountsResult> {
  const parsed = normalizeTeamIds(teamIds)
  if (!parsed.ok) return { success: false, error: parsed.error, code: "INVALID_INPUT" }

  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()
  if (authError || !user) {
    return { success: false, error: "You must be signed in.", code: "UNAUTHORIZED" }
  }

  if (parsed.ids && parsed.ids.length === 0) return { success: true, counts: [] }

  const { data, error } = await supabase.rpc("get_team_chat_unread_counts", {
    p_team_ids: parsed.ids,
  })
  if (error) {
    console.error("[getUnreadCounts]", error.message)
    return { success: false, error: "Could not load unread counts.", code: "UNKNOWN" }
  }
  return { success: true, counts: mapUnreadRows(data, parsed.ids) }
}

/**
 * Marks the chat of one squad as read for the signed-in user. With messageId (a message of that
 * squad) it marks up to that message, so a message that arrived after the chat was loaded stays
 * unread; without it, up to now. The marker never moves backwards.
 */
export async function markTeamChatRead(
  teamId: string,
  messageId?: string,
): Promise<MarkTeamChatReadResult> {
  if (!isUuid(teamId)) return { success: false, error: "Invalid squad.", code: "INVALID_INPUT" }
  if (messageId !== undefined && messageId !== null && !isUuid(messageId)) {
    return { success: false, error: "Invalid message.", code: "INVALID_INPUT" }
  }

  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()
  if (authError || !user) {
    return { success: false, error: "You must be signed in.", code: "UNAUTHORIZED" }
  }

  // Membership, checked here and again by the database function and the RLS policies.
  const [{ data: team, error: teamError }, { data: member, error: memberError }] = await Promise.all([
    supabase.from("teams").select("id, user_id").eq("id", teamId).maybeSingle(),
    supabase
      .from("team_members")
      .select("user_id")
      .eq("team_id", teamId)
      .eq("user_id", user.id)
      .maybeSingle(),
  ])
  if (teamError || memberError) {
    return { success: false, error: "Could not check your squad.", code: "UNKNOWN" }
  }
  const allowed = isTeamChatMember({
    sessionUserId: user.id,
    teamOwnerId: (team?.user_id as string | null | undefined) ?? null,
    memberUserIds: member ? [member.user_id as string | null] : [],
  })
  if (!allowed) {
    return { success: false, error: "Only squad members can mark this chat as read.", code: "FORBIDDEN" }
  }

  const { data, error } = await supabase.rpc("mark_team_chat_read", {
    p_team_id: teamId,
    p_message_id: messageId ?? null,
  })
  if (error) {
    if (error.code === "42501") {
      return { success: false, error: "Only squad members can mark this chat as read.", code: "FORBIDDEN" }
    }
    if (error.code === "P0002") {
      return { success: false, error: "Message not found in this squad.", code: "NOT_FOUND" }
    }
    console.error("[markTeamChatRead]", error.message)
    return { success: false, error: "Could not mark the chat as read.", code: "UNKNOWN" }
  }
  return { success: true, lastReadAt: String(data) }
}