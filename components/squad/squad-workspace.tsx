"use client"

import { useCallback, useEffect, useState, type KeyboardEvent, type ReactNode } from "react"
import { ChevronDown, Maximize2, MessageCircle, Minimize2 } from "lucide-react"
import { getTeamWorkspace, type TeamWorkspaceData } from "@/app/actions/team-workspace-actions"
import { supabase } from "@/lib/supabase"
import { WorkspaceTasks, type WorkspaceMemberOption } from "@/components/squad/workspace-tasks"
import { WorkspaceNotes } from "@/components/squad/workspace-notes"
import { WorkspaceLinks } from "@/components/squad/workspace-links"
import type { TeamLinkRow, TeamNoteRow, TeamTaskRow } from "@/lib/team-workspace-schema"
import { cn } from "@/lib/utils"

type WorkspaceTab = "overview" | "tasks" | "notes" | "links"
type MobileSection = WorkspaceTab | "chat"

const WORKSPACE_TABS: { id: WorkspaceTab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "tasks", label: "Tasks" },
  { id: "notes", label: "Notes" },
  { id: "links", label: "Links" },
]

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"

export type SquadWorkspaceProps = {
  teamId: string
  members: WorkspaceMemberOption[]
  overviewContent: ReactNode
  chatContent: ReactNode
  unreadCount?: number
  unreadCapped?: boolean
  /** Optional initial workspace data for local visual verification fixtures. */
  initialWorkspace?: TeamWorkspaceData
  /** When true, skips server actions and Supabase Realtime subscriptions. */
  demoMode?: boolean
}

export function SquadWorkspace({
  teamId,
  members,
  overviewContent,
  chatContent,
  unreadCount = 0,
  unreadCapped = false,
  initialWorkspace,
  demoMode = false,
}: SquadWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("overview")
  const [chatExpanded, setChatExpanded] = useState(false)
  const [mobileOpen, setMobileOpen] = useState<Record<MobileSection, boolean>>({
    overview: true,
    tasks: false,
    notes: false,
    links: false,
    chat: false,
  })
  const [tasks, setTasks] = useState<TeamTaskRow[]>(() => initialWorkspace?.tasks ?? [])
  const [notes, setNotes] = useState<TeamNoteRow[]>(() => initialWorkspace?.notes ?? [])
  const [links, setLinks] = useState<TeamLinkRow[]>(() => initialWorkspace?.links ?? [])
  const [loading, setLoading] = useState(!demoMode && !initialWorkspace)
  const [loadError, setLoadError] = useState<string | null>(null)

  const fetchWorkspace = useCallback(async () => {
    if (demoMode) return
    try {
      const res = await getTeamWorkspace(teamId)
      if (!res.success) {
        setLoadError(res.error)
        return
      }
      setLoadError(null)
      setTasks(res.workspace.tasks)
      setNotes(res.workspace.notes)
      setLinks(res.workspace.links)
    } catch {
      setLoadError("Could not load squad workspace.")
    } finally {
      setLoading(false)
    }
  }, [demoMode, teamId])

  useEffect(() => {
    if (demoMode) return
    void fetchWorkspace()
  }, [demoMode, fetchWorkspace])

  // Realtime sync on team_tasks, team_notes, team_links (RLS enforces membership).
  useEffect(() => {
    if (demoMode || !teamId) return
    const channel = supabase
      .channel(`squad-workspace-${teamId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "team_tasks", filter: `team_id=eq.${teamId}` },
        () => {
          void fetchWorkspace()
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "team_notes", filter: `team_id=eq.${teamId}` },
        () => {
          void fetchWorkspace()
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "team_links", filter: `team_id=eq.${teamId}` },
        () => {
          void fetchWorkspace()
        },
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [demoMode, fetchWorkspace, teamId])

  const openTaskCount = tasks.filter((t) => t.status !== "done").length
  const allWorkspaceEmpty = !loading && tasks.length === 0 && notes.length === 0 && links.length === 0

  const tabCount = (tab: WorkspaceTab): number | null => {
    if (tab === "tasks") return tasks.length
    if (tab === "notes") return notes.length
    if (tab === "links") return links.length
    return null
  }

  const jumpToWorkspaceSection = (section: WorkspaceTab) => {
    setActiveTab(section)
    setChatExpanded(false)
    setMobileOpen((prev) => ({ ...prev, [section]: true }))
  }

  const toggleMobileSection = (section: MobileSection) => {
    setMobileOpen((prev) => ({ ...prev, [section]: !prev[section] }))
  }

  const handleTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (
      event.key !== "ArrowLeft" &&
      event.key !== "ArrowRight" &&
      event.key !== "Home" &&
      event.key !== "End"
    ) {
      return
    }
    event.preventDefault()
    const idx = WORKSPACE_TABS.findIndex((t) => t.id === activeTab)
    const nextIdx =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? WORKSPACE_TABS.length - 1
          : event.key === "ArrowRight"
            ? (idx + 1) % WORKSPACE_TABS.length
            : (idx - 1 + WORKSPACE_TABS.length) % WORKSPACE_TABS.length
    const nextTab = WORKSPACE_TABS[nextIdx].id
    setActiveTab(nextTab)
    document.getElementById(`workspace-tab-${nextTab}`)?.focus()
  }

  const workspaceSummaryStrip = (
    <div className="flex min-w-0 flex-col gap-3 border-b border-border/60 pb-6 dark:border-white/[0.07]">
      {loadError ? (
        <p role="alert" className="text-base font-bold text-destructive">
          {loadError}
        </p>
      ) : allWorkspaceEmpty ? (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-0 flex-1 text-base text-muted-foreground">
            <span className="font-extrabold text-foreground">Workspace ready.</span>{" "}
            No tasks, notes, or links yet. Add your first item to coordinate the jam.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => jumpToWorkspaceSection("tasks")}
              className={cn(
                "inline-flex min-h-11 items-center rounded-xl border border-teal bg-teal px-4 text-base font-extrabold text-teal-foreground hover:bg-teal/90",
                FOCUS,
              )}
            >
              Add first task
            </button>
            <button
              type="button"
              onClick={() => jumpToWorkspaceSection("links")}
              className={cn(
                "inline-flex min-h-11 items-center rounded-xl border border-border/70 bg-background px-4 text-base font-bold text-foreground hover:border-teal dark:border-white/[0.1]",
                FOCUS,
              )}
            >
              Pin a link
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-base tabular-nums text-muted-foreground">
            <span>
              <strong className="font-extrabold text-foreground">{openTaskCount}</strong> open task
              {openTaskCount === 1 ? "" : "s"}
            </span>
            <span aria-hidden>·</span>
            <span>
              <strong className="font-extrabold text-foreground">{notes.length}</strong> note
              {notes.length === 1 ? "" : "s"}
            </span>
            <span aria-hidden>·</span>
            <span>
              <strong className="font-extrabold text-foreground">{links.length}</strong> link
              {links.length === 1 ? "" : "s"}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => jumpToWorkspaceSection("tasks")}
              className={cn(
                "inline-flex min-h-11 items-center rounded-xl px-2 text-base font-bold text-teal hover:underline",
                FOCUS,
              )}
            >
              Open tasks
            </button>
            <button
              type="button"
              onClick={() => jumpToWorkspaceSection("notes")}
              className={cn(
                "inline-flex min-h-11 items-center rounded-xl px-2 text-base font-bold text-teal hover:underline",
                FOCUS,
              )}
            >
              Open notes
            </button>
          </div>
        </div>
      )}
    </div>
  )

  const tasksView = (
    <WorkspaceTasks
      teamId={teamId}
      tasks={tasks}
      members={members}
      onTasksChange={setTasks}
      demoMode={demoMode}
    />
  )

  const notesView = (
    <WorkspaceNotes
      teamId={teamId}
      notes={notes}
      onNotesChange={setNotes}
      demoMode={demoMode}
    />
  )

  const linksView = (
    <WorkspaceLinks
      teamId={teamId}
      links={links}
      onLinksChange={setLinks}
      demoMode={demoMode}
    />
  )

  const unreadLabel =
    unreadCount > 0 ? (unreadCapped ? `${unreadCount}+` : String(unreadCount)) : null

  return (
    <div className="min-w-0" data-squad-workspace="">
      {/* Desktop (min-[901px]:) 2-column split with Expand/Collapse chat control */}
      <div
        data-workspace-desktop=""
        className={cn(
          "hidden min-w-0 min-[901px]:grid min-[901px]:items-start",
          chatExpanded
            ? "min-[901px]:grid-cols-[minmax(0,1fr)]"
            : "min-[901px]:grid-cols-[minmax(0,1fr)_22rem] min-[901px]:gap-8 xl:grid-cols-[minmax(0,1fr)_25rem]",
        )}
      >
        {/* Left workspace column (hidden when chat is expanded on desktop) */}
        {!chatExpanded ? (
          <div className="flex min-w-0 flex-col gap-6" data-workspace-left="">
            <div
              role="tablist"
              aria-label="Squad workspace"
              onKeyDown={handleTabKeyDown}
              className="flex flex-wrap items-center gap-1 border-b border-border/60 dark:border-white/[0.07]"
            >
              {WORKSPACE_TABS.map((item) => {
                const selected = activeTab === item.id
                const count = tabCount(item.id)
                return (
                  <button
                    key={item.id}
                    id={`workspace-tab-${item.id}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls={`workspace-panel-${item.id}`}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => setActiveTab(item.id)}
                    className={cn(
                      "relative inline-flex min-h-12 items-center gap-2 px-4 text-base font-extrabold transition-colors",
                      selected ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                      FOCUS,
                    )}
                  >
                    <span>{item.label}</span>
                    {count !== null ? (
                      <span
                        className={cn(
                          "tabular-nums font-bold",
                          selected ? "text-teal" : "text-muted-foreground",
                        )}
                      >
                        {count}
                      </span>
                    ) : null}
                    {selected ? (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-teal"
                      />
                    ) : null}
                  </button>
                )
              })}
            </div>

            <div
              id="workspace-panel-overview"
              role="tabpanel"
              aria-labelledby="workspace-tab-overview"
              hidden={activeTab !== "overview"}
              className="flex min-w-0 flex-col gap-8"
            >
              {workspaceSummaryStrip}
              {overviewContent}
            </div>

            <div
              id="workspace-panel-tasks"
              role="tabpanel"
              aria-labelledby="workspace-tab-tasks"
              hidden={activeTab !== "tasks"}
              className="min-w-0"
            >
              {tasksView}
            </div>

            <div
              id="workspace-panel-notes"
              role="tabpanel"
              aria-labelledby="workspace-tab-notes"
              hidden={activeTab !== "notes"}
              className="min-w-0"
            >
              {notesView}
            </div>

            <div
              id="workspace-panel-links"
              role="tabpanel"
              aria-labelledby="workspace-tab-links"
              hidden={activeTab !== "links"}
              className="min-w-0"
            >
              {linksView}
            </div>
          </div>
        ) : null}

        {/* Right Squad Chat column with Mandatory Adjustment 1: Expand / Collapse chat */}
        <aside
          aria-label="Squad chat"
          data-workspace-chat=""
          data-chat-expanded={chatExpanded ? "true" : "false"}
          className={cn(
            "flex min-w-0 flex-col gap-4",
            !chatExpanded &&
              "border-l border-border/60 pl-6 dark:border-white/[0.07] xl:pl-8",
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3 dark:border-white/[0.07]">
            <div className="inline-flex items-center gap-2">
              <MessageCircle className="size-4 shrink-0 text-teal" aria-hidden />
              <h2 className="text-lg font-extrabold text-foreground">Squad chat</h2>
              {unreadLabel ? (
                <span className="text-base font-extrabold tabular-nums text-teal">
                  ({unreadLabel})
                </span>
              ) : null}
            </div>
            <button
              type="button"
              aria-expanded={chatExpanded}
              onClick={() => setChatExpanded((prev) => !prev)}
              className={cn(
                "inline-flex min-h-11 items-center gap-2 rounded-xl border border-border/70 bg-background px-3.5 text-base font-bold text-foreground transition-colors hover:border-teal dark:border-white/[0.1]",
                FOCUS,
              )}
            >
              {chatExpanded ? (
                <>
                  <Minimize2 className="size-4 shrink-0" aria-hidden />
                  <span>Collapse chat</span>
                </>
              ) : (
                <>
                  <Maximize2 className="size-4 shrink-0" aria-hidden />
                  <span>Expand chat</span>
                </>
              )}
            </button>
          </div>

          <div className="min-w-0">{chatContent}</div>
        </aside>
      </div>

      {/* Mobile (< 901px) Mandatory Adjustment 2: Collapsible/expandable sections */}
      <div
        data-workspace-mobile=""
        className="flex min-w-0 flex-col divide-y divide-border/60 border-y border-border/60 dark:divide-white/[0.07] dark:border-white/[0.07] min-[901px]:hidden"
      >
        {(
          [
            { id: "overview" as const, label: "Overview", meta: null },
            { id: "tasks" as const, label: "Tasks", meta: String(tasks.length) },
            { id: "notes" as const, label: "Notes", meta: String(notes.length) },
            { id: "links" as const, label: "Links", meta: String(links.length) },
            { id: "chat" as const, label: "Squad chat", meta: unreadLabel },
          ] as const
        ).map((sec) => {
          const isOpen = mobileOpen[sec.id]
          const panelId = `mobile-workspace-panel-${sec.id}`
          return (
            <section key={sec.id} className="min-w-0">
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => toggleMobileSection(sec.id)}
                className={cn(
                  "flex min-h-12 w-full items-center justify-between gap-3 py-3 text-left text-lg font-extrabold text-foreground transition-colors hover:text-teal",
                  FOCUS,
                )}
              >
                <span className="inline-flex items-center gap-2">
                  <span>{sec.label}</span>
                  {sec.meta ? (
                    <span className="text-base font-bold tabular-nums text-muted-foreground">
                      {sec.meta}
                    </span>
                  ) : null}
                </span>
                <ChevronDown
                  className={cn(
                    "size-5 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none",
                    isOpen && "rotate-180 text-teal",
                  )}
                  aria-hidden
                />
              </button>
              <div id={panelId} hidden={!isOpen} className="min-w-0 pb-5 pt-2">
                {sec.id === "overview" ? (
                  <div className="flex min-w-0 flex-col gap-6">
                    {workspaceSummaryStrip}
                    {overviewContent}
                  </div>
                ) : sec.id === "tasks" ? (
                  tasksView
                ) : sec.id === "notes" ? (
                  notesView
                ) : sec.id === "links" ? (
                  linksView
                ) : (
                  chatContent
                )}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
