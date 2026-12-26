"use client"

import { useEffect, useState, type FormEvent, type ReactNode } from "react"
import { SquadMobileAccordion, SquadMobileShowMore } from "@/components/squad/squad-mobile-accordion"
import { CheckCircle2, Circle, Clock, Plus, Trash2 } from "lucide-react"
import {
  createTeamTask,
  deleteTeamTask,
  updateTeamTask,
} from "@/app/actions/team-workspace-actions"
import type { TeamTaskRow, TeamTaskStatus } from "@/lib/team-workspace-schema"
import { cn } from "@/lib/utils"

export type WorkspaceMemberOption = {
  userId: string
  username: string
}

const NEXT_STATUS: Record<TeamTaskStatus, TeamTaskStatus> = {
  todo: "doing",
  doing: "done",
  done: "todo",
}

const STATUS_LABEL: Record<TeamTaskStatus, string> = {
  todo: "To do",
  doing: "Doing",
  done: "Done",
}

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"

export type WorkspaceTasksProps = {
  teamId: string
  tasks: TeamTaskRow[]
  members: WorkspaceMemberOption[]
  onTasksChange: (updater: (prev: TeamTaskRow[]) => TeamTaskRow[]) => void
  demoMode?: boolean
  /** Mobile squad space: grouped accordions and a collapsed add row. Desktop stays default. */
  layout?: "default" | "mobile"
  expandAll?: boolean
  expandTick?: number
}

export function WorkspaceTasks({
  teamId,
  tasks,
  members,
  onTasksChange,
  demoMode = false,
  layout = "default",
  expandAll = false,
  expandTick = 0,
}: WorkspaceTasksProps) {
  const [title, setTitle] = useState("")
  const [assigneeId, setAssigneeId] = useState("")
  const [dueLabel, setDueLabel] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [doingOpen, setDoingOpen] = useState(true)
  const [todoOpen, setTodoOpen] = useState(true)
  const [doneOpen, setDoneOpen] = useState(false)
  const [todoShowAll, setTodoShowAll] = useState(false)
  const fieldSuffix = layout === "mobile" ? "-mobile" : ""

  useEffect(() => {
    if (layout !== "mobile" || expandTick === 0) return
    setDoingOpen(expandAll)
    setTodoOpen(expandAll)
    setDoneOpen(expandAll)
  }, [expandAll, expandTick, layout])

  const memberNameById = new Map(members.map((m) => [m.userId, m.username]))

  const handleAdd = async (event: FormEvent) => {
    event.preventDefault()
    const cleanTitle = title.trim()
    if (!cleanTitle) {
      setError("Enter a task title.")
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      if (demoMode) {
        const now = new Date().toISOString()
        const created: TeamTaskRow = {
          id: `demo-task-${Date.now()}`,
          team_id: teamId,
          title: cleanTitle,
          status: "todo",
          assignee_id: assigneeId || null,
          due_label: dueLabel.trim() || null,
          position: tasks.length,
          created_by: members[0]?.userId ?? null,
          created_at: now,
          updated_at: now,
        }
        onTasksChange((prev) => [...prev, created])
        setTitle("")
        setAssigneeId("")
        setDueLabel("")
        return
      }

      const res = await createTeamTask({
        teamId,
        title: cleanTitle,
        assigneeId: assigneeId || null,
        dueLabel: dueLabel.trim() || null,
        position: tasks.length,
      })
      if (!res.success) {
        setError(res.error)
        return
      }
      onTasksChange((prev) =>
        prev.some((t) => t.id === res.task.id) ? prev : [...prev, res.task],
      )
      setTitle("")
      setAssigneeId("")
      setDueLabel("")
    } finally {
      setSubmitting(false)
    }
  }

  const handleCycleStatus = async (task: TeamTaskRow) => {
    const nextStatus = NEXT_STATUS[task.status]
    setError(null)
    if (demoMode) {
      onTasksChange((prev) =>
        prev.map((row) =>
          row.id === task.id
            ? { ...row, status: nextStatus, updated_at: new Date().toISOString() }
            : row,
        ),
      )
      return
    }

    setBusyId(task.id)
    try {
      const res = await updateTeamTask({
        teamId,
        taskId: task.id,
        status: nextStatus,
        assigneeId: undefined,
        dueLabel: undefined,
      })
      if (!res.success) {
        setError(res.error)
        return
      }
      onTasksChange((prev) => prev.map((row) => (row.id === task.id ? res.task : row)))
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async (taskId: string) => {
    setError(null)
    if (demoMode) {
      onTasksChange((prev) => prev.filter((row) => row.id !== taskId))
      return
    }
    setBusyId(taskId)
    try {
      const res = await deleteTeamTask({ teamId, taskId })
      if (!res.success) {
        setError(res.error)
        return
      }
      onTasksChange((prev) => prev.filter((row) => row.id !== taskId))
    } finally {
      setBusyId(null)
    }
  }

  const renderTaskRow = (task: TeamTaskRow) => {
    const assigneeName = task.assignee_id ? memberNameById.get(task.assignee_id) : null
    const isBusy = busyId === task.id
    return (
      <li
        key={task.id}
        className="flex min-w-0 items-start justify-between gap-3 py-3 transition-colors hover:bg-muted/30"
      >
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handleCycleStatus(task)}
            aria-label={`${task.title}: ${STATUS_LABEL[task.status]}. Click to mark as ${STATUS_LABEL[NEXT_STATUS[task.status]]}.`}
            className={cn(
              "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-2 text-base font-bold transition-colors hover:bg-muted/60 disabled:opacity-50",
              task.status === "done"
                ? "text-teal"
                : task.status === "doing"
                  ? "text-foreground"
                  : "text-muted-foreground",
              FOCUS,
            )}
          >
            {task.status === "done" ? (
              <CheckCircle2 className="size-4 shrink-0 text-teal" aria-hidden />
            ) : task.status === "doing" ? (
              <Clock className="size-4 shrink-0 text-teal" aria-hidden />
            ) : (
              <Circle className="size-4 shrink-0" aria-hidden />
            )}
            <span>{STATUS_LABEL[task.status]}</span>
          </button>

          <div className="min-w-0 flex-1 pt-2">
            <p
              className={cn(
                "text-base font-extrabold [overflow-wrap:anywhere]",
                task.status === "done"
                  ? "text-muted-foreground line-through"
                  : "text-foreground",
              )}
            >
              {task.title}
            </p>
            {assigneeName || task.due_label ? (
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-base text-muted-foreground">
                {assigneeName ? <span>{assigneeName}</span> : null}
                {assigneeName && task.due_label ? <span aria-hidden>·</span> : null}
                {task.due_label ? <span className="tabular-nums">{task.due_label}</span> : null}
              </p>
            ) : null}
          </div>
        </div>

        <button
          type="button"
          disabled={isBusy}
          aria-label={`Delete task ${task.title}`}
          onClick={() => void handleDelete(task.id)}
          className={cn(
            "inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted/60 hover:text-destructive disabled:opacity-50",
            FOCUS,
          )}
        >
          <Trash2 className="size-4" aria-hidden />
        </button>
      </li>
    )
  }

  const addForm = (
      <form onSubmit={handleAdd} className="flex min-w-0 flex-col gap-3" aria-label="Add squad task">
        <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
          <label htmlFor={`workspace-task-title${fieldSuffix}`} className="sr-only">
            Task title
          </label>
          <input
            id={`workspace-task-title${fieldSuffix}`}
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={120}
            placeholder="Add a task for the squad..."
            className={cn(
              "min-h-11 min-w-0 flex-1 rounded-xl border border-border/70 bg-background px-3.5 text-base font-semibold text-foreground placeholder:text-muted-foreground dark:border-white/[0.1]",
              FOCUS,
            )}
          />
          <button
            type="submit"
            disabled={submitting}
            className={cn(
              "inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-teal bg-teal px-4 text-base font-extrabold text-teal-foreground transition-colors hover:bg-teal/90 disabled:opacity-50",
              FOCUS,
            )}
          >
            <Plus className="size-4 shrink-0" aria-hidden />
            <span>{submitting ? "Adding..." : "Add task"}</span>
          </button>
        </div>

        <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
          <div>
            <label htmlFor={`workspace-task-assignee${fieldSuffix}`} className="sr-only">
              Assignee (optional)
            </label>
            <select
              id={`workspace-task-assignee${fieldSuffix}`}
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value)}
              className={cn(
                "min-h-11 w-full rounded-xl border border-border/70 bg-background px-3 text-base font-semibold text-foreground dark:border-white/[0.1]",
                FOCUS,
              )}
            >
              <option value="">Unassigned</option>
              {members.map((member) => (
                <option key={member.userId} value={member.userId}>
                  {member.username}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`workspace-task-due${fieldSuffix}`} className="sr-only">
              Due label (optional)
            </label>
            <input
              id={`workspace-task-due${fieldSuffix}`}
              type="text"
              value={dueLabel}
              onChange={(e) => setDueLabel(e.target.value)}
              maxLength={40}
              placeholder="Due label (e.g. Day 1, Sunday 18:00)"
              className={cn(
                "min-h-11 w-full rounded-xl border border-border/70 bg-background px-3.5 text-base font-semibold text-foreground placeholder:text-muted-foreground dark:border-white/[0.1]",
                FOCUS,
              )}
            />
          </div>
        </div>

        {error ? (
          <p role="alert" className="text-base font-bold text-destructive">
            {error}
          </p>
        ) : null}
      </form>
  )

  if (layout === "mobile") {
    const doing = tasks.filter((task) => task.status === "doing")
    const todo = tasks.filter((task) => task.status === "todo")
    const done = tasks.filter((task) => task.status === "done")
    const visibleTodo = todoShowAll ? todo : todo.slice(0, 3)
    const groupList = (items: TeamTaskRow[], label: string, empty: string): ReactNode =>
      items.length === 0 ? (
        <p role="status" className="py-3 text-base text-muted-foreground">
          {empty}
        </p>
      ) : (
        <ul aria-label={label} className="divide-y divide-border/60 dark:divide-white/[0.07]">
          {items.map((task) => renderTaskRow(task))}
        </ul>
      )

    return (
      <div className="flex min-w-0 flex-col">
        {addOpen ? (
          <div className="flex min-w-0 flex-col gap-2 border-b border-border/60 py-3 dark:border-white/[0.07]">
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
              "flex min-h-11 w-full items-center gap-2 border-b border-border/60 py-2 text-left text-base font-bold text-teal dark:border-white/[0.07]",
              FOCUS,
            )}
          >
            <Plus className="size-4 shrink-0" aria-hidden />
            Add a task
          </button>
        )}
        <SquadMobileAccordion
          id="mobile-tasks-doing"
          title="Doing"
          meta={`${doing.length} task${doing.length === 1 ? "" : "s"}`}
          open={doingOpen}
          onToggle={() => setDoingOpen((value) => !value)}
        >
          {groupList(doing, "Doing tasks", "No tasks in progress.")}
        </SquadMobileAccordion>
        <SquadMobileAccordion
          id="mobile-tasks-todo"
          title="To do"
          meta={`${todo.length} task${todo.length === 1 ? "" : "s"}`}
          open={todoOpen}
          onToggle={() => setTodoOpen((value) => !value)}
        >
          {groupList(visibleTodo, "To do tasks", "No tasks waiting.")}
          <SquadMobileShowMore
            expanded={todoShowAll}
            hiddenCount={Math.max(0, todo.length - 3)}
            onToggle={() => setTodoShowAll((value) => !value)}
          />
        </SquadMobileAccordion>
        <SquadMobileAccordion
          id="mobile-tasks-done"
          title="Done"
          meta={`${done.length} task${done.length === 1 ? "" : "s"}`}
          open={doneOpen}
          onToggle={() => setDoneOpen((value) => !value)}
        >
          {groupList(done, "Done tasks", "No finished tasks yet.")}
        </SquadMobileAccordion>
      </div>
    )
  }

  return (
    <div className="flex min-w-0 flex-col gap-5">
      {addForm}

      {tasks.length === 0 ? (
        <p role="status" className="border-t border-border/60 py-5 text-base text-muted-foreground dark:border-white/[0.07]">
          No tasks yet. Add the first milestone above.
        </p>
      ) : (
        <ul
          aria-label="Squad tasks"
          className="divide-y divide-border/60 border-y border-border/60 dark:divide-white/[0.07] dark:border-white/[0.07]"
        >
          {tasks.map((task) => renderTaskRow(task))}
        </ul>
      )}
    </div>
  )
}
