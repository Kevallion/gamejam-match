"use client"

import { useState, type FormEvent } from "react"
import { SquadMobileShowMore } from "@/components/squad/squad-mobile-accordion"
import { Pencil, Plus, Trash2 } from "lucide-react"
import {
  createTeamNote,
  deleteTeamNote,
  updateTeamNote,
} from "@/app/actions/team-workspace-actions"
import type { TeamNoteRow } from "@/lib/team-workspace-schema"
import { cn } from "@/lib/utils"

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"

export type WorkspaceNotesProps = {
  teamId: string
  notes: TeamNoteRow[]
  onNotesChange: (updater: (prev: TeamNoteRow[]) => TeamNoteRow[]) => void
  demoMode?: boolean
  layout?: "default" | "mobile"
}

export function WorkspaceNotes({
  teamId,
  notes,
  onNotesChange,
  demoMode = false,
  layout = "default",
}: WorkspaceNotesProps) {
  const [title, setTitle] = useState("")
  const [body, setBody] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState("")
  const [editBody, setEditBody] = useState("")
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const fieldSuffix = layout === "mobile" ? "-mobile" : ""

  const handleAdd = async (event: FormEvent) => {
    event.preventDefault()
    const cleanTitle = title.trim()
    if (!cleanTitle) {
      setError("Enter a note title.")
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      if (demoMode) {
        const now = new Date().toISOString()
        const created: TeamNoteRow = {
          id: `demo-note-${Date.now()}`,
          team_id: teamId,
          title: cleanTitle,
          body: body.trim(),
          author_id: null,
          created_at: now,
          updated_at: now,
        }
        onNotesChange((prev) => [created, ...prev])
        setTitle("")
        setBody("")
        return
      }

      const res = await createTeamNote({
        teamId,
        title: cleanTitle,
        body: body.trim(),
      })
      if (!res.success) {
        setError(res.error)
        return
      }
      onNotesChange((prev) =>
        prev.some((n) => n.id === res.note.id) ? prev : [res.note, ...prev],
      )
      setTitle("")
      setBody("")
    } finally {
      setSubmitting(false)
    }
  }

  const startEdit = (note: TeamNoteRow) => {
    setEditingId(note.id)
    setEditTitle(note.title)
    setEditBody(note.body)
    setConfirmDeleteId(null)
    setError(null)
  }

  const handleSaveEdit = async (noteId: string) => {
    const cleanTitle = editTitle.trim()
    if (!cleanTitle) {
      setError("Note title is required.")
      return
    }
    setError(null)
    if (demoMode) {
      onNotesChange((prev) =>
        prev.map((row) =>
          row.id === noteId
            ? { ...row, title: cleanTitle, body: editBody.trim(), updated_at: new Date().toISOString() }
            : row,
        ),
      )
      setEditingId(null)
      return
    }

    setBusyId(noteId)
    try {
      const res = await updateTeamNote({
        teamId,
        noteId,
        title: cleanTitle,
        body: editBody.trim(),
      })
      if (!res.success) {
        setError(res.error)
        return
      }
      onNotesChange((prev) => prev.map((row) => (row.id === noteId ? res.note : row)))
      setEditingId(null)
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async (noteId: string) => {
    setError(null)
    if (demoMode) {
      onNotesChange((prev) => prev.filter((row) => row.id !== noteId))
      setConfirmDeleteId(null)
      return
    }

    setBusyId(noteId)
    try {
      const res = await deleteTeamNote({ teamId, noteId })
      if (!res.success) {
        setError(res.error)
        return
      }
      onNotesChange((prev) => prev.filter((row) => row.id !== noteId))
      setConfirmDeleteId(null)
    } finally {
      setBusyId(null)
    }
  }

  const addForm = (
      <form onSubmit={handleAdd} className="flex min-w-0 flex-col gap-2.5" aria-label="Add shared note">
        <label htmlFor={`workspace-note-title${fieldSuffix}`} className="sr-only">
          Note title
        </label>
        <input
          id={`workspace-note-title${fieldSuffix}`}
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={80}
          placeholder="Note title (e.g. Theme ideas, Controls)"
          className={cn(
            "min-h-11 w-full rounded-xl border border-border/70 bg-background px-3.5 text-base font-semibold text-foreground placeholder:text-muted-foreground dark:border-white/[0.1]",
            FOCUS,
          )}
        />
        <label htmlFor={`workspace-note-body${fieldSuffix}`} className="sr-only">
          Note content
        </label>
        <textarea
          id={`workspace-note-body${fieldSuffix}`}
          rows={3}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={4000}
          placeholder="Write shared notes for the team..."
          className={cn(
            "w-full rounded-xl border border-border/70 bg-background px-3.5 py-2.5 text-base text-foreground placeholder:text-muted-foreground dark:border-white/[0.1]",
            FOCUS,
          )}
        />
        <div className="flex items-center justify-between gap-3">
          {error ? (
            <p role="alert" className="text-base font-bold text-destructive">
              {error}
            </p>
          ) : (
            <span />
          )}
          <button
            type="submit"
            disabled={submitting}
            className={cn(
              "inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-teal bg-teal px-4 text-base font-extrabold text-teal-foreground transition-colors hover:bg-teal/90 disabled:opacity-50",
              FOCUS,
            )}
          >
            <Plus className="size-4 shrink-0" aria-hidden />
            <span>{submitting ? "Saving..." : "Add note"}</span>
          </button>
        </div>
      </form>
  )

  const visibleNotes = layout === "mobile" && !showAll ? notes.slice(0, 3) : notes

  const notesList = notes.length === 0 ? (
        <p role="status" className="border-t border-border/60 py-5 text-base text-muted-foreground dark:border-white/[0.07]">
          No shared notes yet. Capture game pitch ideas or meeting notes above.
        </p>
      ) : (
        <ul
          aria-label="Shared squad notes"
          className="divide-y divide-border/60 border-y border-border/60 dark:divide-white/[0.07] dark:border-white/[0.07]"
        >
          {visibleNotes.map((note) => {
            const isEditing = editingId === note.id
            const isConfirmingDelete = confirmDeleteId === note.id
            const isBusy = busyId === note.id

            return (
              <li key={note.id} className="flex min-w-0 flex-col gap-3 py-4">
                {isEditing ? (
                  <div className="flex min-w-0 flex-col gap-2.5">
                    <label htmlFor={`edit-note-title-${note.id}`} className="sr-only">
                      Edit note title
                    </label>
                    <input
                      id={`edit-note-title-${note.id}`}
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      maxLength={80}
                      className={cn(
                        "min-h-11 w-full rounded-xl border border-border/70 bg-background px-3.5 text-base font-extrabold text-foreground dark:border-white/[0.1]",
                        FOCUS,
                      )}
                    />
                    <label htmlFor={`edit-note-body-${note.id}`} className="sr-only">
                      Edit note body
                    </label>
                    <textarea
                      id={`edit-note-body-${note.id}`}
                      rows={3}
                      value={editBody}
                      onChange={(e) => setEditBody(e.target.value)}
                      maxLength={4000}
                      className={cn(
                        "w-full rounded-xl border border-border/70 bg-background px-3.5 py-2.5 text-base text-foreground dark:border-white/[0.1]",
                        FOCUS,
                      )}
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleSaveEdit(note.id)}
                        className={cn(
                          "inline-flex min-h-11 items-center rounded-xl border border-teal bg-teal px-4 text-base font-extrabold text-teal-foreground hover:bg-teal/90 disabled:opacity-50",
                          FOCUS,
                        )}
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setEditingId(null)}
                        className={cn(
                          "inline-flex min-h-11 items-center rounded-xl border border-border/70 bg-background px-4 text-base font-bold text-foreground hover:border-teal dark:border-white/[0.1]",
                          FOCUS,
                        )}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex min-w-0 items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <h3 className="text-lg font-extrabold text-foreground [overflow-wrap:anywhere]">
                          {note.title}
                        </h3>
                        {note.body ? (
                          <p className="whitespace-pre-wrap text-base leading-relaxed text-foreground/90 [overflow-wrap:anywhere]">
                            {note.body}
                          </p>
                        ) : null}
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          aria-label={`Edit note ${note.title}`}
                          onClick={() => startEdit(note)}
                          className={cn(
                            "inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground",
                            FOCUS,
                          )}
                        >
                          <Pencil className="size-4" aria-hidden />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete note ${note.title}`}
                          onClick={() => setConfirmDeleteId(isConfirmingDelete ? null : note.id)}
                          className={cn(
                            "inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted/60 hover:text-destructive",
                            FOCUS,
                          )}
                        >
                          <Trash2 className="size-4" aria-hidden />
                        </button>
                      </div>
                    </div>

                    {isConfirmingDelete ? (
                      <div
                        role="status"
                        className="flex flex-wrap items-center justify-between gap-2 border-l-2 border-destructive/70 bg-destructive/5 px-3 py-2"
                      >
                        <span className="text-base font-bold text-foreground">
                          Delete this note?
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDelete(note.id)}
                            className={cn(
                              "inline-flex min-h-11 items-center rounded-xl border border-destructive bg-destructive px-3.5 text-base font-extrabold text-destructive-foreground disabled:opacity-50",
                              FOCUS,
                            )}
                          >
                            Confirm delete
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(null)}
                            className={cn(
                              "inline-flex min-h-11 items-center rounded-xl border border-border/70 bg-background px-3.5 text-base font-bold text-foreground dark:border-white/[0.1]",
                              FOCUS,
                            )}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </>
                )}
              </li>
            )
          })}
        </ul>
      )

  if (layout === "mobile") {
    return (
      <div className="flex min-w-0 flex-col gap-3">
        {addOpen ? (
          <div className="flex min-w-0 flex-col gap-2">
            {addForm}
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              className={cn("inline-flex min-h-11 items-center self-start text-base font-bold text-muted-foreground", FOCUS)}
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className={cn(
              "flex min-h-11 w-full items-center gap-2 py-2 text-left text-base font-bold text-teal",
              FOCUS,
            )}
          >
            <Plus className="size-4 shrink-0" aria-hidden />
            Add a note
          </button>
        )}
        {notesList}
        <SquadMobileShowMore
          expanded={showAll}
          hiddenCount={Math.max(0, notes.length - 3)}
          onToggle={() => setShowAll((value) => !value)}
        />
      </div>
    )
  }

  return (
    <div className="flex min-w-0 flex-col gap-5">
      {addForm}
      {notesList}
    </div>
  )
}
