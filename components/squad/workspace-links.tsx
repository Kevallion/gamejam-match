"use client"

import { useState, type FormEvent } from "react"
import { ExternalLink, Link2, Plus, Trash2 } from "lucide-react"
import { createTeamLink, deleteTeamLink } from "@/app/actions/team-workspace-actions"
import { TEAM_LINK_KINDS, type TeamLinkKind, type TeamLinkRow } from "@/lib/team-workspace-schema"
import { toSafeExternalUrl } from "@/lib/safe-url"
import { cn } from "@/lib/utils"
import { SquadMobileShowMore } from "@/components/squad/squad-mobile-accordion"

const LINK_KIND_LABEL: Record<TeamLinkKind, string> = {
  repo: "Repo",
  design: "Design",
  discord: "Discord",
  itch: "itch.io",
  other: "Other",
}

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"

export type WorkspaceLinksProps = {
  teamId: string
  links: TeamLinkRow[]
  onLinksChange: (updater: (prev: TeamLinkRow[]) => TeamLinkRow[]) => void
  demoMode?: boolean
  layout?: "default" | "mobile"
}

export function WorkspaceLinks({
  teamId,
  links,
  onLinksChange,
  demoMode = false,
  layout = "default",
}: WorkspaceLinksProps) {
  const [label, setLabel] = useState("")
  const [kind, setKind] = useState<TeamLinkKind>("repo")
  const [url, setUrl] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const fieldSuffix = layout === "mobile" ? "-mobile" : ""

  const handleAdd = async (event: FormEvent) => {
    event.preventDefault()
    const cleanLabel = label.trim()
    const safeUrl = toSafeExternalUrl(url.trim())
    if (!cleanLabel) {
      setError("Enter a label for the link.")
      return
    }
    if (!safeUrl) {
      setError("Enter a valid URL starting with http:// or https://.")
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      if (demoMode) {
        const created: TeamLinkRow = {
          id: `demo-link-${Date.now()}`,
          team_id: teamId,
          label: cleanLabel,
          kind,
          url: safeUrl,
          note: null,
          created_by: null,
          created_at: new Date().toISOString(),
        }
        onLinksChange((prev) => [...prev, created])
        setLabel("")
        setUrl("")
        return
      }

      const res = await createTeamLink({
        teamId,
        label: cleanLabel,
        kind,
        url: safeUrl,
        note: null,
      })
      if (!res.success) {
        setError(res.error)
        return
      }
      onLinksChange((prev) =>
        prev.some((l) => l.id === res.link.id) ? prev : [...prev, res.link],
      )
      setLabel("")
      setUrl("")
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async (linkId: string) => {
    setError(null)
    if (demoMode) {
      onLinksChange((prev) => prev.filter((row) => row.id !== linkId))
      return
    }
    setBusyId(linkId)
    try {
      const res = await deleteTeamLink({ teamId, linkId })
      if (!res.success) {
        setError(res.error)
        return
      }
      onLinksChange((prev) => prev.filter((row) => row.id !== linkId))
    } finally {
      setBusyId(null)
    }
  }

  const addForm = (
      <form onSubmit={handleAdd} className="flex min-w-0 flex-col gap-2.5" aria-label="Add squad link">
        <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_10rem]">
          <div>
            <label htmlFor={`workspace-link-label${fieldSuffix}`} className="sr-only">
              Link label
            </label>
            <input
              id={`workspace-link-label${fieldSuffix}`}
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              maxLength={60}
              placeholder="Label (e.g. GitHub repo, Figma board)"
              className={cn(
                "min-h-11 w-full rounded-xl border border-border/70 bg-background px-3.5 text-base font-semibold text-foreground placeholder:text-muted-foreground dark:border-white/[0.1]",
                FOCUS,
              )}
            />
          </div>
          <div>
            <label htmlFor={`workspace-link-kind${fieldSuffix}`} className="sr-only">
              Link category
            </label>
            <select
              id={`workspace-link-kind${fieldSuffix}`}
              value={kind}
              onChange={(e) => setKind(e.target.value as TeamLinkKind)}
              className={cn(
                "min-h-11 w-full rounded-xl border border-border/70 bg-background px-3 text-base font-semibold text-foreground dark:border-white/[0.1]",
                FOCUS,
              )}
            >
              {TEAM_LINK_KINDS.map((k) => (
                <option key={k} value={k}>
                  {LINK_KIND_LABEL[k]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
          <label htmlFor={`workspace-link-url${fieldSuffix}`} className="sr-only">
            Link URL
          </label>
          <input
            id={`workspace-link-url${fieldSuffix}`}
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            maxLength={500}
            placeholder="https://github.com/..."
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
            <span>{submitting ? "Adding..." : "Add link"}</span>
          </button>
        </div>

        {error ? (
          <p role="alert" className="text-base font-bold text-destructive">
            {error}
          </p>
        ) : null}
      </form>
  )

  const visibleLinks = layout === "mobile" && !showAll ? links.slice(0, 3) : links

  const linksList = links.length === 0 ? (
        <p role="status" className="border-t border-border/60 py-5 text-base text-muted-foreground dark:border-white/[0.07]">
          No links yet. Pin your repo, Figma board, or itch.io submission page above.
        </p>
      ) : (
        <ul
          aria-label="Useful squad links"
          className="divide-y divide-border/60 border-y border-border/60 dark:divide-white/[0.07] dark:border-white/[0.07]"
        >
          {visibleLinks.map((item) => {
            const safeUrl = toSafeExternalUrl(item.url)
            const isBusy = busyId === item.id
            return (
              <li
                key={item.id}
                className="flex min-w-0 items-center justify-between gap-3 py-3 transition-colors hover:bg-muted/30"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 text-base">
                    <Link2 className="size-4 shrink-0 text-teal" aria-hidden />
                    {safeUrl ? (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={cn(
                          "inline-flex min-h-11 items-center gap-1.5 font-extrabold text-foreground transition-colors hover:text-teal hover:underline [overflow-wrap:anywhere]",
                          FOCUS,
                        )}
                      >
                        <span>{item.label}</span>
                        <ExternalLink className="size-4 shrink-0" aria-hidden />
                        <span className="sr-only"> (opens in a new tab)</span>
                      </a>
                    ) : (
                      <span className="font-extrabold text-foreground [overflow-wrap:anywhere]">
                        {item.label}
                      </span>
                    )}
                    <span aria-hidden className="text-muted-foreground/60">·</span>
                    <span className="font-semibold text-muted-foreground">
                      {LINK_KIND_LABEL[item.kind]}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isBusy}
                  aria-label={`Delete link ${item.label}`}
                  onClick={() => void handleDelete(item.id)}
                  className={cn(
                    "inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted/60 hover:text-destructive disabled:opacity-50",
                    FOCUS,
                  )}
                >
                  <Trash2 className="size-4" aria-hidden />
                </button>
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
            Add a link
          </button>
        )}
        {linksList}
        <SquadMobileShowMore
          expanded={showAll}
          hiddenCount={Math.max(0, links.length - 3)}
          onToggle={() => setShowAll((value) => !value)}
        />
      </div>
    )
  }

  return (
    <div className="flex min-w-0 flex-col gap-5">
      {addForm}
      {linksList}
    </div>
  )
}
