"use client"

import { useEffect, useRef, useState } from "react"
import { UserAvatar } from "@/components/user-avatar"
import { JammerLevelBadge, JammerTitleBadge } from "@/components/profile-card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardFooter } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { ScrollArea } from "@/components/ui/scroll-area"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Textarea } from "@/components/ui/textarea"
import { supabase } from "@/lib/supabase"
import { cn } from "@/lib/utils"
import {
  CalendarDays,
  Mail,
  Globe,
  ExternalLink,
  LoaderCircle,
  ChevronDown,
  UserRoundPlus,
  UsersRound,
  Send,
  CircleCheck,
  CircleAlert,
  MessageSquareText,
  Target,
  Share2,
} from "lucide-react"
import Link from "next/link"
import { parseISO, isPast, addDays, isBefore } from "date-fns"
import { FLEXIBLE_DATES_LABEL, isUnspecifiedAvailability } from "@/lib/listing-dates"
import { TagIcon, TagIconRow } from "@/components/tag-icon"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { toast } from "sonner"
import { sendTeamInvitation } from "@/app/actions/invite-actions"
import { showGamificationRewards } from "@/components/gamification-reward-toasts"
import { gamificationRewardHasToast } from "@/lib/gamification-reward-types"
import { KudosBadgeRow } from "@/components/kudos-badges"
import { useIdleLoad } from "@/hooks/use-idle-component"
import { AppIcon } from "@/components/ui/app-icon"
import { ICON } from "@/lib/icons"
import type { KudosCounts } from "@/lib/kudos"
import { ENGINE_OPTIONS_WITH_ANY, LANGUAGE_OPTIONS } from "@/lib/constants"
import { fetchPendingInvitationTeamIdsForInvitee } from "@/lib/queries"

const MONTH_DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" })

function isPlaceholderChip(label: string | null | undefined): boolean {
  const trimmed = label?.trim() ?? ""
  return trimmed.length === 0 || trimmed === "—" || trimmed === "-"
}

function languageDisplayLabel(value: string | undefined): string {
  const raw = (value ?? "").trim()
  if (!raw) return ""
  const key = raw.toLowerCase()
  return LANGUAGE_OPTIONS.find((o) => o.value === key)?.label ?? raw
}

function engineDisplayLabel(value: string | undefined): string {
  const raw = (value ?? "").trim()
  if (!raw) return ""
  const key = raw.toLowerCase()
  return ENGINE_OPTIONS_WITH_ANY.find((o) => o.value === key)?.label ?? raw
}

export type JammerCardData = {
  id: string
  username: string
  avatar_url: string | null
  role: {
    key?: string
    label: string
    color: string
  }
  level: {
    label: string
    color: string
    key?: string
  }
  jamStyle?: {
    label: string
    color: string
    key?: string
  }
  engine: string
  bio: string
  language: string
  portfolio_link?: string
  availability?: string
  /** Linked game jam (from external_jams via profile) — title links to url when set */
  jam?: { title: string; url?: string | null }
  /** RPG display title (profiles.current_title) */
  jammerTitle?: string | null
  /** RPG level from XP (not experience tier) */
  jammerLevel?: number
  /** Endorsement counts by category (public aggregate). */
  kudosCounts?: KudosCounts | null
  /** Programming language keys from the jammer profile. */
  programmingLanguages?: string[]
}

export type SquadOption = {
  id: string
  team_name: string
  game_name?: string
  needed_roles?: { key: string; label: string; color: string }[]
  memberIds?: string[]
}

/** Parse availability string ("yyyy-MM-dd to yyyy-MM-dd" or "yyyy-MM-dd") into readable display + whether to show warning (past/near expiry) */
function parseAvailability(availability: string | undefined): { label: string; isWarning: boolean; isDate: boolean } {
  if (isUnspecifiedAvailability(availability) || availability == null) {
    return { label: FLEXIBLE_DATES_LABEL, isWarning: false, isDate: false }
  }
  const trimmed = availability.trim()
  const parts = trimmed.split(/\s+to\s+/i).map((s) => s.trim())
  const fromStr = parts[0]
  const toStr = parts[1]
  try {
    const fromDate = parseISO(fromStr)
    if (!Number.isFinite(fromDate.getTime())) {
      return { label: FLEXIBLE_DATES_LABEL, isWarning: false, isDate: false }
    }
    const fromLabel = MONTH_DAY.format(fromDate)
    const endDate = toStr ? parseISO(toStr) : fromDate
    const endLabel = toStr ? MONTH_DAY.format(endDate) : fromLabel
    const now = new Date()
    const sevenDaysFromNow = addDays(now, 7)
    const isPastOrExpired = isPast(endDate)
    const nearExpiry = !isPast(endDate) && isBefore(endDate, sevenDaysFromNow)
    return {
      label: toStr ? `${fromLabel} – ${endLabel}` : fromLabel,
      isWarning: isPastOrExpired || nearExpiry,
      isDate: true,
    }
  } catch {
    return { label: FLEXIBLE_DATES_LABEL, isWarning: false, isDate: false }
  }
}

interface JammerCardProps {
  player: JammerCardData
  mySquads: SquadOption[]
  cardClassName?: string
}

// DS-28: the create-squad form (date picker, wizard) is only shown in a dialog: fetch it on idle.
type CreateTeamFormComponent = typeof import("@/components/create-team-form").CreateTeamForm
let LoadedCreateTeamForm: CreateTeamFormComponent | null = null
const loadCreateTeamForm = () =>
  import("@/components/create-team-form").then((m) => {
    LoadedCreateTeamForm = m.CreateTeamForm
  })
const isCreateTeamFormLoaded = () => LoadedCreateTeamForm !== null

export function JammerCard({ player, mySquads, cardClassName }: JammerCardProps) {
  const [selectedSquad, setSelectedSquad] = useState<SquadOption | null>(null)
  const [selectedRoleIdx, setSelectedRoleIdx] = useState<number | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [message, setMessage] = useState("")
  const [loading, setLoading] = useState(false)
  const [sentSquadIds, setSentSquadIds] = useState<Set<string>>(new Set())
  const [pendingInviteTeamIds, setPendingInviteTeamIds] = useState<Set<string>>(new Set())
  const [statusMsg, setStatusMsg] = useState<{ type: "error" | "success"; text: string } | null>(null)
  const [createSquadDialogOpen, setCreateSquadDialogOpen] = useState(false)
  const createTeamFormReady = useIdleLoad(loadCreateTeamForm, isCreateTeamFormLoaded)
  const closeTimer = useRef<number | null>(null)
  useEffect(() => () => {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current)
  }, [])

  const mySquadIdsKey = mySquads
    .map((s) => s.id)
    .sort()
    .join(",")

  useEffect(() => {
    let cancelled = false
    const teamIds = mySquadIdsKey ? mySquadIdsKey.split(",") : []
    if (teamIds.length === 0) {
      setPendingInviteTeamIds(new Set())
      return
    }
    void (async () => {
      const pending = await fetchPendingInvitationTeamIdsForInvitee(player.id, teamIds, supabase)
      if (!cancelled) setPendingInviteTeamIds(pending)
    })()
    return () => {
      cancelled = true
    }
  }, [player.id, mySquadIdsKey])

  const maxChars = 500
  const languageLabel = languageDisplayLabel(player.language)
  const engineLabel = engineDisplayLabel(player.engine)

  async function handleShare(e: React.MouseEvent) {
    e.preventDefault()
    e.stopPropagation()
    const title = player.username
    const enginePart = engineLabel ? ` using ${engineLabel}` : ""
    const text = `${player.username} is looking for a squad as a ${player.role.label}${enginePart}! View their GameJamCrew profile:`
    const profileUrl = `${typeof window !== "undefined" ? window.location.origin : ""}/jammer/${player.id}`
    const url = profileUrl
    try {
      if (typeof navigator !== "undefined" && navigator.share) {
        await navigator.share({ title, text, url })
        toast.success("Shared!")
      } else {
        throw new Error("Share not supported")
      }
    } catch {
      try {
        await navigator.clipboard.writeText(`${text} ${url}`)
        toast.success("Link copied to clipboard!")
      } catch {
        toast.error("Could not copy link")
      }
    }
  }

  const squadRoles = selectedSquad?.needed_roles ?? []
  const selectedRole = selectedRoleIdx !== null ? squadRoles[selectedRoleIdx] ?? null : null

  function openInviteDialog(squad: SquadOption) {
    const announcementRoleKey = player.role.key?.trim().toLowerCase() ?? ""
    const preselectedIdx = announcementRoleKey
      ? squad.needed_roles?.findIndex((r) => r.key.trim().toLowerCase() === announcementRoleKey) ?? -1
      : -1
    const onlyRoleIdx = (squad.needed_roles?.length ?? 0) === 1 ? 0 : null
    setSelectedSquad(squad)
    setSelectedRoleIdx(preselectedIdx >= 0 ? preselectedIdx : onlyRoleIdx)
    setMessage("")
    setStatusMsg(null)
    setDialogOpen(true)
  }

  function handleDialogClose(open: boolean) {
    if (!open && !loading) {
      setDialogOpen(false)
      setSelectedSquad(null)
      setSelectedRoleIdx(null)
      setMessage("")
      setStatusMsg(null)
    }
  }

  async function handleSendInvite() {
    if (!selectedRole) {
      setStatusMsg({ type: "error", text: "Please select the role you're inviting this jammer for." })
      return
    }
    if (!message.trim()) {
      setStatusMsg({ type: "error", text: "Please write a short message for this jammer." })
      return
    }
    if (!selectedSquad) return

    setLoading(true)
    setStatusMsg(null)

    try {
      const result = await sendTeamInvitation({
        teamId: selectedSquad.id,
        inviteeUserId: player.id,
        inviteeUsername: player.username,
        message: message.trim(),
        targetRole: selectedRole.key,
      })

      if (!result.success) {
        throw new Error(result.error)
      }

      if (result.gamification && gamificationRewardHasToast(result.gamification)) {
        showGamificationRewards("INVITE_MEMBER", result.gamification)
      }

      setSentSquadIds((prev) => new Set(prev).add(selectedSquad.id))
      setStatusMsg({ type: "success", text: `Invite sent for the role of ${selectedRole.label}!` })

      toast.success(`Invitation sent to ${player.username}!`, {
        description: `Proposed role: ${selectedRole.label} in ${selectedSquad.team_name}.`,
      })

      closeTimer.current = window.setTimeout(() => {
        setDialogOpen(false)
        setSelectedSquad(null)
        setSelectedRoleIdx(null)
        setMessage("")
        setStatusMsg(null)
      }, 2000)
    } catch (err: unknown) {
      const code = err && typeof err === "object" && "message" in err ? String((err as Error).message) : ""
      const isDup =
        (err && typeof err === "object" && "code" in err && (err as { code?: string }).code === "23505") ||
        code.includes("already pending")
      const msg = isDup
        ? "An invitation is already pending for this player on this squad."
        : err instanceof Error
          ? err.message
          : "An error occurred. Please try again."
      setStatusMsg({ type: "error", text: msg })
      toast.error("Could not send the invitation.", { description: msg })
    } finally {
      setLoading(false)
    }
  }

  const memberLockedForSquad = (squadId: string) =>
    mySquads.find((squad) => squad.id === squadId)?.memberIds?.includes(player.id) ?? false
  const inviteLockedForSquad = (squadId: string) =>
    memberLockedForSquad(squadId) || sentSquadIds.has(squadId) || pendingInviteTeamIds.has(squadId)
  const allSent = mySquads.length > 0 && mySquads.every((s) => inviteLockedForSquad(s.id))
  const showRoleChip = !isPlaceholderChip(player.role.label)
  const showLevelChip = !isPlaceholderChip(player.level.label)
  const availabilityInfo = parseAvailability(player.availability)
  function openCreateSquadDialog(e?: React.MouseEvent) {
    if (e) {
      e.preventDefault()
      e.stopPropagation()
    }
    setDialogOpen(false)
    setCreateSquadDialogOpen(true)
  }

  return (
    <>
      <Dialog>
        <DialogTrigger asChild>
          <Card className={cn("card-interactive group relative flex h-full min-w-0 w-full cursor-pointer flex-col overflow-hidden py-4 transition-colors motion-reduce:transition-none hover:ring-2 hover:ring-primary/50 sm:py-6", cardClassName)}>
            <CardContent className="flex flex-1 flex-col gap-4 px-4 pt-0 sm:px-6 sm:pt-0">
              {/* Avatar + Username + Share */}
              <div className="flex min-w-0 items-start gap-4">
                <UserAvatar
                  src={player.avatar_url}
                  fallbackName={player.username}
                  size="md"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex min-h-8 min-w-0 flex-nowrap items-center gap-2">
                    <h3 className="min-w-0 flex-1 truncate text-lg font-bold text-foreground">
                      <Link
                        href={`/jammer/${player.id}`}
                        title={player.username}
                        className="block min-w-0 truncate cursor-pointer transition-colors hover:text-teal"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {player.username}
                      </Link>
                    </h3>
                    {typeof player.jammerLevel === "number" ? (
                      <JammerLevelBadge level={player.jammerLevel} className="shrink-0 text-xs" />
                    ) : null}
                  </div>
                  <div className="min-h-7">
                    {player.jammerTitle?.trim() ? (
                      <JammerTitleBadge title={player.jammerTitle.trim()} className="text-xs" />
                    ) : null}
                  </div>
                  <div className="flex min-h-6 min-w-0 items-center gap-2 text-sm text-muted-foreground">
                    {languageLabel ? (
                      <>
                        <Globe className="size-3.5 shrink-0 text-teal" />
                        <span className="truncate">{languageLabel}</span>
                      </>
                    ) : null}
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8 shrink-0 rounded-full"
                  onClick={handleShare}
                  aria-label="Share profile"
                >
                  <Share2 className="size-4" />
                </Button>
              </div>

              <div className="min-h-8">
                <TagIconRow
                  items={[
                    ...(showRoleChip && player.role.key ? [{ kind: "role" as const, value: player.role.key }] : []),
                    ...(showLevelChip && player.level.key ? [{ kind: "level" as const, value: player.level.key }] : []),
                    ...(player.jamStyle?.key ? [{ kind: "style" as const, value: player.jamStyle.key }] : []),
                    ...(engineLabel ? [{ kind: "engine" as const, value: player.engine }] : []),
                    ...(languageLabel ? [{ kind: "language" as const, value: player.language }] : []),
                  ]}
                />
              </div>

              <div className="min-h-8">
                {player.programmingLanguages && player.programmingLanguages.length > 0 ? (
                  <TagIconRow
                    items={player.programmingLanguages.map((value) => ({ kind: "code" as const, value }))}
                    max={3}
                    size="xs"
                  />
                ) : null}
              </div>

              <div className="min-h-8">
                <KudosBadgeRow counts={player.kudosCounts} className="gap-2" size="xs" />
              </div>

              <div className="min-h-9">
                {player.jam?.title ? (
                  <div className="inline-flex min-w-0 max-w-full items-center gap-2 rounded-lg border border-border/60 bg-muted/30 px-3 py-1 text-xs font-medium text-muted-foreground">
                    <Target className="size-3.5 shrink-0 text-lavender" />
                    {player.jam.url ? (
                      <a
                        href={player.jam.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-w-0 max-w-full cursor-pointer items-center gap-1 truncate font-medium text-lavender hover:underline"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span className="truncate">{player.jam.title}</span>
                        <ExternalLink className="size-3 shrink-0 opacity-70" aria-hidden />
                      <span className="sr-only"> (opens in a new tab)</span></a>
                    ) : (
                      <span className="min-w-0 truncate">{player.jam.title}</span>
                    )}
                  </div>
                ) : null}
              </div>

              <p className="line-clamp-2 min-h-[3.25rem] text-sm leading-relaxed text-muted-foreground">
                {player.bio?.trim() ?? ""}
              </p>
            </CardContent>

            <CardFooter className="mt-auto flex flex-row items-center justify-between gap-2 px-4 sm:px-6">
              <div
                className={cn(
                  "inline-flex min-w-0 items-center gap-2 rounded-lg border px-3 py-1 text-xs font-medium",
                  availabilityInfo.isWarning
                    ? "border-amber/40 bg-amber/10 text-amber-ink"
                    : "border-border/60 bg-muted/50 text-muted-foreground",
                )}
              >
                <CalendarDays className="size-3.5 shrink-0" />
                <span className="min-w-0 truncate">{availabilityInfo.label}</span>
              </div>
              {mySquads.length === 0 ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      size="icon"
                      onClick={openCreateSquadDialog}
                      className="shrink-0 rounded-xl"
                      aria-label="Create a Squad and invite this jammer"
                    >
                      <UserRoundPlus className="size-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Create a Squad and invite this jammer</TooltipContent>
                </Tooltip>
              ) : (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      size="icon"
                      variant="outline"
                      className="shrink-0 rounded-xl"
                      aria-label="Invite from my squads"
                    >
                      <Mail className="size-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Invite from my squads</TooltipContent>
                </Tooltip>
              )}
            </CardFooter>
          </Card>
        </DialogTrigger>

        {/* Profile Details Modal */}
        <DialogContent className="max-w-lg overflow-hidden rounded-2xl border-border bg-card p-0 shadow-[3px_3px_0_0_var(--neo-shadow)]">
          <DialogHeader className="px-6 pt-6 pb-4 space-y-1 text-left border-b border-border/60">
            <div className="flex items-center gap-4">
              <UserAvatar
                src={player.avatar_url}
                fallbackName={player.username}
                size="lg"
              />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 gap-y-1">
                  <DialogTitle className="text-xl font-bold text-foreground">
                    <Link
                      href={`/jammer/${player.id}`}
                      className="cursor-pointer transition-colors hover:text-teal"
                    >
                      {player.username}
                    </Link>
                  </DialogTitle>
                  {typeof player.jammerLevel === "number" ? (
                    <JammerLevelBadge level={player.jammerLevel} />
                  ) : null}
                </div>
                <DialogDescription className="sr-only">
                  Jammer profile details and invite actions.
                </DialogDescription>
                {player.jammerTitle?.trim() ? (
                  <JammerTitleBadge title={player.jammerTitle.trim()} className="mt-1 text-sm" />
                ) : null}
                {languageLabel ? (
                  <div className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
                    <Globe className="size-3.5 text-teal" />
                    {languageLabel}
                  </div>
                ) : null}
              </div>
            </div>
          </DialogHeader>

          <ScrollArea className="max-h-[60vh] px-6 py-4">
            <div className="flex flex-col gap-4 pr-4">
              {(showRoleChip || showLevelChip || player.jamStyle || engineLabel) ? (
              <div className="flex flex-wrap items-center gap-2">
                {showRoleChip ? (
                  <TagIcon
                    kind="role"
                    value={player.role.key || "other"}
                    size="xs"
                    showLabel
                    withTooltip={false}
                  />
                ) : null}
                {showLevelChip && player.level.key ? (
                  <TagIcon kind="level" value={player.level.key} size="xs" showLabel withTooltip={false} />
                ) : null}
                {player.jamStyle?.key ? (
                  <TagIcon kind="style" value={player.jamStyle.key} size="xs" showLabel withTooltip={false} />
                ) : null}
                {engineLabel ? (
                  <TagIcon kind="engine" value={player.engine} size="xs" showLabel withTooltip={false} />
                ) : null}
              </div>
              ) : null}

              {/* Availability */}
              {availabilityInfo && (
                <div
                  className={cn(
                    "inline-flex w-fit items-center gap-2 rounded-lg border px-3 py-1 text-xs font-medium",
                    availabilityInfo.isWarning
                      ? "border-amber/40 bg-amber/10 text-amber-ink"
                      : "border-border/60 bg-muted/50 text-muted-foreground",
                  )}
                >
                  <CalendarDays className="size-3.5 shrink-0" />
                  <span>Available: {availabilityInfo.label}</span>
                </div>
              )}

              {/* Linked game jam */}
              {player.jam?.title && (
                <div className="flex items-center gap-2 rounded-xl border border-border/60 bg-muted/30 px-3 py-2 text-sm">
                  <Target className="size-4 shrink-0 text-lavender" />
                  {player.jam.url ? (
                    <a
                      href={player.jam.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex cursor-pointer items-center gap-2 font-medium text-lavender hover:underline"
                    >
                      {player.jam.title}
                      <ExternalLink className="size-3.5 shrink-0 opacity-70" aria-hidden />
                    <span className="sr-only"> (opens in a new tab)</span></a>
                  ) : (
                    <span className="font-medium text-foreground">{player.jam.title}</span>
                  )}
                </div>
              )}

              {/* Full bio */}
              <div>
                <h4 className="mb-2 text-sm font-semibold text-foreground">
                  About
                </h4>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
                  {player.bio}
                </p>
              </div>

              {/* Portfolio */}
              {player.portfolio_link && (
                <a
                  href={player.portfolio_link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-border/60 px-4 py-3 text-sm font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
                >
                  <ExternalLink className="size-4" />
                  View portfolio
                <span className="sr-only"> (opens in a new tab)</span></a>
              )}
            </div>
          </ScrollArea>

          {/* Pied de page avec Inviter */}
          <div className="border-t border-border/60 px-6 py-4 bg-muted/20">
            {mySquads.length === 0 ? (
              <Button
                type="button"
                onClick={openCreateSquadDialog}
                className="flex h-auto w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-primary/40 bg-primary px-4 py-3 text-sm text-primary-foreground hover:bg-primary/90 hover:border-primary"
              >
                <UsersRound className="size-4" />
                Create a Squad and invite this jammer
              </Button>
            ) : (
              <div className="flex flex-col gap-2">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      disabled={allSent}
                      className="w-full gap-2 rounded-xl bg-primary text-primary-foreground transition-colors motion-reduce:transition-none hover:bg-primary/85"
                    >
                      <Mail className="size-4" />
                      {allSent ? (
                        <span className="inline-flex items-center gap-2">
                          All invitations sent
                          <AppIcon icon={ICON.confirm} size="xs" />
                        </span>
                      ) : (
                        "Invite to my squad"
                      )}
                      {!allSent && <ChevronDown className="size-3.5 ml-auto" />}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-52">
                    <DropdownMenuLabel className="text-xs text-muted-foreground">
                      Choose a team
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    {mySquads.map((squad) => {
                      const locked = inviteLockedForSquad(squad.id)
                      return (
                        <DropdownMenuItem
                          key={squad.id}
                          disabled={locked}
                          onSelect={() => openInviteDialog(squad)}
                          className="cursor-pointer"
                        >
                          {locked ? <AppIcon icon={ICON.confirm} size="xs" /> : null}
                          {squad.team_name}
                          {locked && (
                            <span className="ml-auto text-xs text-muted-foreground">
                              {memberLockedForSquad(squad.id) ? "Already a member" : "Invitation sent"}
                            </span>
                          )}
                        </DropdownMenuItem>
                      )
                    })}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Invite Dialog */}
      <Dialog open={dialogOpen} onOpenChange={handleDialogClose}>
        <DialogContent className="w-[calc(100%-2rem)] max-w-md rounded-2xl border-border bg-card p-0 shadow-[3px_3px_0_0_var(--neo-shadow)]">

          {/* Header */}
          <div className="relative overflow-hidden rounded-t-2xl px-6 pt-6 pb-4">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-lavender" />

            <DialogHeader className="space-y-3 text-left">
              <div className="flex items-center gap-2">
                <div className="flex size-9 items-center justify-center rounded-xl bg-lavender/15">
                  <Mail className="size-4 text-lavender" />
                </div>
                <DialogTitle className="text-lg font-extrabold tracking-tight text-foreground">
                  Invite Jammer
                </DialogTitle>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted-foreground">Inviting</span>
                <Badge className="rounded-full border-0 bg-lavender/15 px-3 py-0.5 text-xs font-bold text-lavender">
                  {player.username}
                </Badge>
                <span className="text-sm text-muted-foreground">to</span>
                <Badge className="rounded-full border-0 bg-teal/15 px-3 py-0.5 text-xs font-bold text-teal">
                  {selectedSquad?.team_name}
                </Badge>
                {selectedSquad?.game_name && (
                  <>
                    <span className="text-sm text-muted-foreground">for</span>
                    <Badge className="rounded-full border-0 bg-peach/15 px-3 py-0.5 text-xs font-bold text-peach">
                      {selectedSquad.game_name}
                    </Badge>
                  </>
                )}
              </div>

              <DialogDescription className="text-sm leading-relaxed text-muted-foreground">
                Specify the role you need and write a message to convince this jammer.
              </DialogDescription>
            </DialogHeader>
          </div>

          {/* Body */}
          <div className="px-6 pb-2">
            <div className="flex flex-col gap-4">

              {/* Role selector */}
              {squadRoles.length > 0 && (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-2">
                    <Target className="size-4 text-primary" />
                    <span className="text-sm font-bold text-foreground">Role offered</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {squadRoles.map((role, idx) => {
                      const isSelected = selectedRoleIdx === idx
                      return (
                        <button
                          key={`${role.key}-${idx}`}
                          type="button"
                          disabled={loading || statusMsg?.type === "success"}
                          onClick={() => setSelectedRoleIdx(idx)}
                          className={[
                            "inline-flex items-center gap-2 rounded-full px-3 py-2 text-xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer",
                            isSelected
                              ? `ring-2 ring-offset-2 ring-offset-card ring-primary ${role.color} `
                              : "border border-border/70 bg-secondary/40 text-foreground hover:border-primary/40",
                          ].join(" ")}
                        >
                          <TagIcon kind="role" value={role.key || "other"} size="xs" showLabel withTooltip={false} />
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Motivation message */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <MessageSquareText className="size-4 text-lavender" />
                  <label htmlFor="invite-message" className="text-sm font-bold text-foreground">
                    Your message
                  </label>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Tell them about your project and what makes your squad exciting to join.
                </p>

                <div className="relative">
                  <Textarea
                    id="invite-message" name="message" autoComplete="off"
                    placeholder="Hey! We're building a platformer for the GMTK Jam and we'd love to have you on board as our…"
                    value={message}
                    onChange={(e) => {
                      if (e.target.value.length <= maxChars) setMessage(e.target.value)
                    }}
                    className="min-h-[120px] resize-none rounded-xl border-border/60 bg-secondary/50 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground/60 transition-colors focus-visible:border-primary/40 focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:ring-offset-0"
                    disabled={loading || statusMsg?.type === "success"}
                  />
                  <span className="absolute right-3 bottom-3 text-xs tabular-nums text-muted-foreground/50">
                    {message.length}/{maxChars}
                  </span>
                </div>
              </div>

              {/* Status message */}
              {statusMsg && (
                <div
                  aria-live="polite"
                  className={cn("flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium", statusMsg.type === "error" ? "status-error" : "status-success")}
                >
                  {statusMsg.type === "error" ? (
                    <CircleAlert className="size-4 shrink-0" />
                  ) : (
                    <CircleCheck className="size-4 shrink-0" />
                  )}
                  <p className="leading-snug">{statusMsg.text}</p>
                </div>
              )}
            </div>
          </div>

          {/* Footer */}
          <DialogFooter className="gap-2 px-6 pt-2 pb-8 flex-row justify-end">
            <Button
              variant="ghost"
              onClick={() => handleDialogClose(false)}
              disabled={loading}
              className="rounded-xl text-muted-foreground hover:text-foreground"
            >
              Cancel
            </Button>
            <Button
              onClick={handleSendInvite}
              disabled={loading || statusMsg?.type === "success" || message.length === 0 || !selectedRole}
              className="gap-2 rounded-xl bg-primary font-bold text-primary-foreground transition-colors motion-reduce:transition-none hover:bg-primary/85 disabled:opacity-50 sm:h-11"
            >
              {loading ? (
                <LoaderCircle className="size-4 animate-spin" />
              ) : statusMsg?.type === "success" ? (
                <CircleCheck className="size-4" />
              ) : (
                <Send className="size-4" />
              )}
              {statusMsg?.type === "success" ? "Sent!" : "Send Invite"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={createSquadDialogOpen} onOpenChange={setCreateSquadDialogOpen}>
        <DialogContent className="top-0 left-0 h-[100dvh] w-screen max-w-none translate-x-0 translate-y-0 overflow-y-auto border-0 bg-card p-0 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden sm:top-[50%] sm:left-[50%] sm:h-auto sm:max-h-[90vh] sm:w-[calc(100%-1rem)] sm:max-w-3xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border sm:border-border/60">
          <DialogHeader className="sr-only">
            <DialogTitle>Create a Squad and invite this jammer</DialogTitle>
            <DialogDescription>
              Complete the squad form and send an invitation to this jammer.
            </DialogDescription>
          </DialogHeader>
          <div className="p-4 sm:p-6">
            {createTeamFormReady && LoadedCreateTeamForm ? (
            <LoadedCreateTeamForm
              embeddedInvite={{
                inviteeId: player.id,
                inviteeUsername: player.username,
                targetRole: player.role.key ?? null,
              }}
              onCompleted={() => {
                setCreateSquadDialogOpen(false)
                toast.success("You can now manage your new squad from the dashboard.")
              }}
            />
            ) : (
              <p className="text-base text-muted-foreground" role="status">
                Loading the squad form…
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

/** Read-only member card for settings / marketing previews (no invite actions). */
export function JammerCardPreview({ player, className }: { player: JammerCardData; className?: string }) {
  const languageLabel = languageDisplayLabel(player.language)
  const engineLabel = engineDisplayLabel(player.engine)
  const showRoleChip = !isPlaceholderChip(player.role.label)
  const showLevelChip = !isPlaceholderChip(player.level.label)

  return (
    <Card
      className={cn(
        "relative flex w-full flex-col overflow-hidden rounded-2xl border-border/50 bg-card py-4 shadow-[3px_3px_0_0_var(--neo-shadow)]",
        className,
      )}
    >
      <CardContent className="flex flex-1 flex-col gap-4 px-4 pt-0 sm:px-5">
        <div className="flex min-w-0 items-center gap-4">
          <UserAvatar src={player.avatar_url} fallbackName={player.username} size="md" />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-2 gap-y-1">
              <h3 className="truncate text-lg font-bold text-foreground">{player.username}</h3>
              {typeof player.jammerLevel === "number" ? (
                <JammerLevelBadge level={player.jammerLevel} className="text-xs" />
              ) : null}
            </div>
            {player.jammerTitle?.trim() ? (
              <JammerTitleBadge title={player.jammerTitle.trim()} className="text-xs" />
            ) : null}
            {languageLabel ? (
              <div className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
                <Globe className="size-3.5 shrink-0 text-teal" />
                <span className="truncate">{languageLabel}</span>
              </div>
            ) : null}
          </div>
        </div>

        <TagIconRow
          items={[
            ...(showRoleChip && player.role.key ? [{ kind: "role" as const, value: player.role.key }] : []),
            ...(showLevelChip && player.level.key ? [{ kind: "level" as const, value: player.level.key }] : []),
            ...(player.jamStyle?.key ? [{ kind: "style" as const, value: player.jamStyle.key }] : []),
            ...(engineLabel ? [{ kind: "engine" as const, value: player.engine }] : []),
            ...(languageLabel ? [{ kind: "language" as const, value: player.language }] : []),
          ]}
        />

        {player.programmingLanguages && player.programmingLanguages.length > 0 ? (
          <TagIconRow
            items={player.programmingLanguages.map((value) => ({ kind: "code" as const, value }))}
            max={3}
            size="xs"
          />
        ) : null}

        {player.bio?.trim() ? (
          <p className="line-clamp-2 text-sm leading-relaxed text-muted-foreground">{player.bio}</p>
        ) : null}
      </CardContent>
    </Card>
  )
}

// Backward-compatible aliases
export { JammerCard as PlayerCard }
export type { JammerCardData as PlayerCardData }
export type { SquadOption as TeamOption }
