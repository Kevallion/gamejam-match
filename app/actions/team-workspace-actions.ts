"use server"

import { createClient } from "@/lib/supabase/server"
import { toSafeExternalUrl } from "@/lib/safe-url"
import {
  TEAM_LINK_COLUMNS,
  TEAM_NOTE_COLUMNS,
  TEAM_TASK_COLUMNS,
  createTeamLinkSchema,
  createTeamNoteSchema,
  createTeamTaskSchema,
  deleteTeamLinkSchema,
  deleteTeamNoteSchema,
  deleteTeamTaskSchema,
  teamWorkspaceIdSchema,
  updateTeamNoteSchema,
  updateTeamTaskSchema,
  type CreateTeamLinkInput,
  type CreateTeamNoteInput,
  type CreateTeamTaskInput,
  type DeleteTeamLinkInput,
  type DeleteTeamNoteInput,
  type DeleteTeamTaskInput,
  type TeamLinkRow,
  type TeamNoteRow,
  type TeamTaskRow,
  type UpdateTeamNoteInput,
  type UpdateTeamTaskInput,
} from "@/lib/team-workspace-schema"

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>

function firstZodError(err: { flatten: () => { fieldErrors: Record<string, string[] | undefined>; formErrors: string[] } }, fallback: string) {
  const flat = err.flatten()
  return Object.values(flat.fieldErrors).flat().find(Boolean) ?? flat.formErrors[0] ?? fallback
}

async function requireTeamMember(
  supabase: SupabaseServerClient,
  teamId: string,
): Promise<{ ok: true; userId: string; ownerId: string } | { ok: false; error: string }> {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return { ok: false, error: "You must be signed in." }
  }

  const { data: team, error: teamError } = await supabase
    .from("teams")
    .select("id, user_id")
    .eq("id", teamId)
    .maybeSingle()

  if (teamError || !team) {
    return { ok: false, error: "Squad not found." }
  }

  if (team.user_id === user.id) {
    return { ok: true, userId: user.id, ownerId: team.user_id as string }
  }

  const { data: member } = await supabase
    .from("team_members")
    .select("id")
    .eq("team_id", teamId)
    .eq("user_id", user.id)
    .maybeSingle()

  if (!member) {
    return { ok: false, error: "Only squad members can access this workspace." }
  }

  return { ok: true, userId: user.id, ownerId: team.user_id as string }
}

async function isValidTeamAssignee(
  supabase: SupabaseServerClient,
  teamId: string,
  ownerId: string,
  assigneeId: string,
): Promise<boolean> {
  if (assigneeId === ownerId) return true
  const { data } = await supabase
    .from("team_members")
    .select("id")
    .eq("team_id", teamId)
    .eq("user_id", assigneeId)
    .maybeSingle()
  return Boolean(data)
}

export type TeamWorkspaceData = {
  tasks: TeamTaskRow[]
  notes: TeamNoteRow[]
  links: TeamLinkRow[]
}

export async function getTeamWorkspace(
  teamId: string,
): Promise<{ success: true; workspace: TeamWorkspaceData } | { success: false; error: string }> {
  const parsed = teamWorkspaceIdSchema.safeParse({ teamId })
  if (!parsed.success) {
    return { success: false, error: firstZodError(parsed.error, "Invalid squad id.") }
  }

  const supabase = await createClient()
  const access = await requireTeamMember(supabase, parsed.data.teamId)
  if (!access.ok) return { success: false, error: access.error }

  const [tasksRes, notesRes, linksRes] = await Promise.all([
    supabase
      .from("team_tasks")
      .select(TEAM_TASK_COLUMNS)
      .eq("team_id", parsed.data.teamId)
      .order("position", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("team_notes")
      .select(TEAM_NOTE_COLUMNS)
      .eq("team_id", parsed.data.teamId)
      .order("updated_at", { ascending: false }),
    supabase
      .from("team_links")
      .select(TEAM_LINK_COLUMNS)
      .eq("team_id", parsed.data.teamId)
      .order("created_at", { ascending: true }),
  ])

  const err = tasksRes.error ?? notesRes.error ?? linksRes.error
  if (err) {
    return { success: false, error: err.message ?? "Could not load squad workspace." }
  }

  return {
    success: true,
    workspace: {
      tasks: (tasksRes.data ?? []) as TeamTaskRow[],
      notes: (notesRes.data ?? []) as TeamNoteRow[],
      links: (linksRes.data ?? []) as TeamLinkRow[],
    },
  }
}

export async function createTeamTask(
  input: CreateTeamTaskInput,
): Promise<{ success: true; task: TeamTaskRow } | { success: false; error: string }> {
  const parsed = createTeamTaskSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: firstZodError(parsed.error, "Invalid task data.") }
  }

  const supabase = await createClient()
  const access = await requireTeamMember(supabase, parsed.data.teamId)
  if (!access.ok) return { success: false, error: access.error }

  if (parsed.data.assigneeId) {
    const valid = await isValidTeamAssignee(supabase, parsed.data.teamId, access.ownerId, parsed.data.assigneeId)
    if (!valid) {
      return { success: false, error: "Assignee must be a member of this squad." }
    }
  }

  const { data, error } = await supabase
    .from("team_tasks")
    .insert({
      team_id: parsed.data.teamId,
      title: parsed.data.title,
      status: parsed.data.status ?? "todo",
      assignee_id: parsed.data.assigneeId ?? null,
      due_label: parsed.data.dueLabel ?? null,
      position: parsed.data.position ?? 0,
      created_by: access.userId,
    })
    .select(TEAM_TASK_COLUMNS)
    .single()

  if (error || !data) {
    return { success: false, error: error?.message ?? "Could not create task." }
  }
  return { success: true, task: data as TeamTaskRow }
}

export async function updateTeamTask(
  input: UpdateTeamTaskInput,
): Promise<{ success: true; task: TeamTaskRow } | { success: false; error: string }> {
  const parsed = updateTeamTaskSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: firstZodError(parsed.error, "Invalid task update.") }
  }

  const supabase = await createClient()
  const access = await requireTeamMember(supabase, parsed.data.teamId)
  if (!access.ok) return { success: false, error: access.error }

  if (parsed.data.assigneeId) {
    const valid = await isValidTeamAssignee(supabase, parsed.data.teamId, access.ownerId, parsed.data.assigneeId)
    if (!valid) {
      return { success: false, error: "Assignee must be a member of this squad." }
    }
  }

  const patch: Record<string, unknown> = {}
  if (parsed.data.title !== undefined) patch.title = parsed.data.title
  if (parsed.data.status !== undefined) patch.status = parsed.data.status
  if (parsed.data.assigneeId !== undefined) patch.assignee_id = parsed.data.assigneeId
  if (parsed.data.dueLabel !== undefined) patch.due_label = parsed.data.dueLabel
  if (parsed.data.position !== undefined) patch.position = parsed.data.position

  const { data, error } = await supabase
    .from("team_tasks")
    .update(patch)
    .eq("id", parsed.data.taskId)
    .eq("team_id", parsed.data.teamId)
    .select(TEAM_TASK_COLUMNS)
    .maybeSingle()

  if (error) return { success: false, error: error.message ?? "Could not update task." }
  if (!data) return { success: false, error: "Task not found." }
  return { success: true, task: data as TeamTaskRow }
}

export async function deleteTeamTask(
  input: DeleteTeamTaskInput,
): Promise<{ success: true } | { success: false; error: string }> {
  const parsed = deleteTeamTaskSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: firstZodError(parsed.error, "Invalid task id.") }
  }

  const supabase = await createClient()
  const access = await requireTeamMember(supabase, parsed.data.teamId)
  if (!access.ok) return { success: false, error: access.error }

  const { error } = await supabase
    .from("team_tasks")
    .delete()
    .eq("id", parsed.data.taskId)
    .eq("team_id", parsed.data.teamId)

  if (error) return { success: false, error: error.message ?? "Could not delete task." }
  return { success: true }
}

export async function createTeamNote(
  input: CreateTeamNoteInput,
): Promise<{ success: true; note: TeamNoteRow } | { success: false; error: string }> {
  const parsed = createTeamNoteSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: firstZodError(parsed.error, "Invalid note data.") }
  }

  const supabase = await createClient()
  const access = await requireTeamMember(supabase, parsed.data.teamId)
  if (!access.ok) return { success: false, error: access.error }

  const { data, error } = await supabase
    .from("team_notes")
    .insert({
      team_id: parsed.data.teamId,
      title: parsed.data.title,
      body: parsed.data.body,
      author_id: access.userId,
    })
    .select(TEAM_NOTE_COLUMNS)
    .single()

  if (error || !data) {
    return { success: false, error: error?.message ?? "Could not create note." }
  }
  return { success: true, note: data as TeamNoteRow }
}

export async function updateTeamNote(
  input: UpdateTeamNoteInput,
): Promise<{ success: true; note: TeamNoteRow } | { success: false; error: string }> {
  const parsed = updateTeamNoteSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: firstZodError(parsed.error, "Invalid note update.") }
  }

  const supabase = await createClient()
  const access = await requireTeamMember(supabase, parsed.data.teamId)
  if (!access.ok) return { success: false, error: access.error }

  const patch: Record<string, unknown> = {}
  if (parsed.data.title !== undefined) patch.title = parsed.data.title
  if (parsed.data.body !== undefined) patch.body = parsed.data.body

  const { data, error } = await supabase
    .from("team_notes")
    .update(patch)
    .eq("id", parsed.data.noteId)
    .eq("team_id", parsed.data.teamId)
    .select(TEAM_NOTE_COLUMNS)
    .maybeSingle()

  if (error) return { success: false, error: error.message ?? "Could not update note." }
  if (!data) return { success: false, error: "Note not found." }
  return { success: true, note: data as TeamNoteRow }
}

export async function deleteTeamNote(
  input: DeleteTeamNoteInput,
): Promise<{ success: true } | { success: false; error: string }> {
  const parsed = deleteTeamNoteSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: firstZodError(parsed.error, "Invalid note id.") }
  }

  const supabase = await createClient()
  const access = await requireTeamMember(supabase, parsed.data.teamId)
  if (!access.ok) return { success: false, error: access.error }

  const { error } = await supabase
    .from("team_notes")
    .delete()
    .eq("id", parsed.data.noteId)
    .eq("team_id", parsed.data.teamId)

  if (error) return { success: false, error: error.message ?? "Could not delete note." }
  return { success: true }
}

export async function createTeamLink(
  input: CreateTeamLinkInput,
): Promise<{ success: true; link: TeamLinkRow } | { success: false; error: string }> {
  const parsed = createTeamLinkSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: firstZodError(parsed.error, "Invalid link data.") }
  }

  const safeUrl = toSafeExternalUrl(parsed.data.url)
  if (!safeUrl) {
    return { success: false, error: "URL must start with http:// or https://." }
  }

  const supabase = await createClient()
  const access = await requireTeamMember(supabase, parsed.data.teamId)
  if (!access.ok) return { success: false, error: access.error }

  const { data, error } = await supabase
    .from("team_links")
    .insert({
      team_id: parsed.data.teamId,
      label: parsed.data.label,
      kind: parsed.data.kind ?? "other",
      url: safeUrl,
      note: parsed.data.note ?? null,
      created_by: access.userId,
    })
    .select(TEAM_LINK_COLUMNS)
    .single()

  if (error || !data) {
    return { success: false, error: error?.message ?? "Could not add link." }
  }
  return { success: true, link: data as TeamLinkRow }
}

export async function deleteTeamLink(
  input: DeleteTeamLinkInput,
): Promise<{ success: true } | { success: false; error: string }> {
  const parsed = deleteTeamLinkSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: firstZodError(parsed.error, "Invalid link id.") }
  }

  const supabase = await createClient()
  const access = await requireTeamMember(supabase, parsed.data.teamId)
  if (!access.ok) return { success: false, error: access.error }

  const { error } = await supabase
    .from("team_links")
    .delete()
    .eq("id", parsed.data.linkId)
    .eq("team_id", parsed.data.teamId)

  if (error) return { success: false, error: error.message ?? "Could not delete link." }
  return { success: true }
}
