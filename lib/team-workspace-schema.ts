import { z } from "zod"
import { toSafeExternalUrl } from "@/lib/safe-url"

export const TEAM_TASK_STATUSES = ["todo", "doing", "done"] as const
export type TeamTaskStatus = (typeof TEAM_TASK_STATUSES)[number]

export const TEAM_LINK_KINDS = ["repo", "design", "discord", "itch", "other"] as const
export type TeamLinkKind = (typeof TEAM_LINK_KINDS)[number]

export const MAX_TEAM_TASKS = 200
export const MAX_TEAM_NOTES = 50
export const MAX_TEAM_LINKS = 50

export const TEAM_TASK_COLUMNS =
  "id, team_id, title, status, assignee_id, due_label, position, created_by, created_at, updated_at" as const
export const TEAM_NOTE_COLUMNS =
  "id, team_id, title, body, author_id, created_at, updated_at" as const
export const TEAM_LINK_COLUMNS =
  "id, team_id, label, kind, url, note, created_by, created_at" as const

const optionalNullableUuid = z.preprocess(
  (v) => (v === "" ? null : v),
  z.string().uuid("Invalid user id.").nullable().optional(),
)

const optionalNullableDueLabel = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? null : v),
  z.string().trim().max(40, "Due label must be 40 characters or fewer.").nullable().optional(),
)

const optionalNullableLinkNote = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? null : v),
  z.string().trim().max(140, "Note must be 140 characters or fewer.").nullable().optional(),
)

const safeWorkspaceUrl = z
  .string()
  .trim()
  .min(1, "URL is required.")
  .max(500, "URL is too long.")
  .refine((s) => toSafeExternalUrl(s) !== null, "URL must start with http:// or https://.")
  .transform((s) => toSafeExternalUrl(s) as string)

export const teamWorkspaceIdSchema = z.object({
  teamId: z.string().uuid("Invalid squad id."),
})

export const createTeamTaskSchema = z.object({
  teamId: z.string().uuid("Invalid squad id."),
  title: z.string().trim().min(1, "Task title is required.").max(120, "Task title must be 120 characters or fewer."),
  status: z.enum(TEAM_TASK_STATUSES, { message: "Invalid task status." }).optional(),
  assigneeId: optionalNullableUuid,
  dueLabel: optionalNullableDueLabel,
  position: z.number().int("Position must be an integer.").min(0).max(10000).optional(),
})

export const updateTeamTaskSchema = z
  .object({
    teamId: z.string().uuid("Invalid squad id."),
    taskId: z.string().uuid("Invalid task id."),
    title: z
      .string()
      .trim()
      .min(1, "Task title is required.")
      .max(120, "Task title must be 120 characters or fewer.")
      .optional(),
    status: z.enum(TEAM_TASK_STATUSES, { message: "Invalid task status." }).optional(),
    assigneeId: optionalNullableUuid,
    dueLabel: optionalNullableDueLabel,
    position: z.number().int("Position must be an integer.").min(0).max(10000).optional(),
  })
  .refine(
    (d) =>
      d.title !== undefined ||
      d.status !== undefined ||
      d.assigneeId !== undefined ||
      d.dueLabel !== undefined ||
      d.position !== undefined,
    { message: "Provide at least one field to update." },
  )

export const deleteTeamTaskSchema = z.object({
  teamId: z.string().uuid("Invalid squad id."),
  taskId: z.string().uuid("Invalid task id."),
})

export const createTeamNoteSchema = z.object({
  teamId: z.string().uuid("Invalid squad id."),
  title: z.string().trim().min(1, "Note title is required.").max(80, "Note title must be 80 characters or fewer."),
  body: z.string().max(4000, "Note body must be 4000 characters or fewer."),
})

export const updateTeamNoteSchema = z
  .object({
    teamId: z.string().uuid("Invalid squad id."),
    noteId: z.string().uuid("Invalid note id."),
    title: z
      .string()
      .trim()
      .min(1, "Note title is required.")
      .max(80, "Note title must be 80 characters or fewer.")
      .optional(),
    body: z.string().max(4000, "Note body must be 4000 characters or fewer.").optional(),
  })
  .refine((d) => d.title !== undefined || d.body !== undefined, {
    message: "Provide a title or body to update.",
  })

export const deleteTeamNoteSchema = z.object({
  teamId: z.string().uuid("Invalid squad id."),
  noteId: z.string().uuid("Invalid note id."),
})

export const createTeamLinkSchema = z.object({
  teamId: z.string().uuid("Invalid squad id."),
  label: z.string().trim().min(1, "Link label is required.").max(60, "Link label must be 60 characters or fewer."),
  kind: z.enum(TEAM_LINK_KINDS, { message: "Invalid link kind." }).optional(),
  url: safeWorkspaceUrl,
  note: optionalNullableLinkNote,
})

export const deleteTeamLinkSchema = z.object({
  teamId: z.string().uuid("Invalid squad id."),
  linkId: z.string().uuid("Invalid link id."),
})

export type TeamTaskRow = {
  id: string
  team_id: string
  title: string
  status: TeamTaskStatus
  assignee_id: string | null
  due_label: string | null
  position: number
  created_by: string | null
  created_at: string
  updated_at: string
}

export type TeamNoteRow = {
  id: string
  team_id: string
  title: string
  body: string
  author_id: string | null
  created_at: string
  updated_at: string
}

export type TeamLinkRow = {
  id: string
  team_id: string
  label: string
  kind: TeamLinkKind
  url: string
  note: string | null
  created_by: string | null
  created_at: string
}

export type CreateTeamTaskInput = z.input<typeof createTeamTaskSchema>
export type UpdateTeamTaskInput = z.input<typeof updateTeamTaskSchema>
export type DeleteTeamTaskInput = z.input<typeof deleteTeamTaskSchema>
export type CreateTeamNoteInput = z.input<typeof createTeamNoteSchema>
export type UpdateTeamNoteInput = z.input<typeof updateTeamNoteSchema>
export type DeleteTeamNoteInput = z.input<typeof deleteTeamNoteSchema>
export type CreateTeamLinkInput = z.input<typeof createTeamLinkSchema>
export type DeleteTeamLinkInput = z.input<typeof deleteTeamLinkSchema>
