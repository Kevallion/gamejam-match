"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Ellipsis, LoaderCircle, LogOut, Settings, Share2, UserPlus } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { JoinSquadDiscordButton } from "@/components/join-squad-discord-button"
import { leaveTeam } from "@/app/actions/team-membership-actions"
import { shareLink } from "@/lib/share-link"
import { cn } from "@/lib/utils"

type SquadActionsProps = {
  teamId: string
  teamName: string
  isOwner: boolean
  discordLink: string | null
  /**
   * "inline": header row (lg and up). "bar": thumb-reach bar fixed just above the app's
   * mobile hotbar (below lg), with Manage / Leave in a "More" menu.
   */
  variant?: "inline" | "bar"
}

const SECONDARY = "min-h-11 flex-1 basis-28 gap-2 rounded-xl px-3 text-base lg:flex-none lg:basis-auto lg:px-4"

/**
 * Squad space action bar. Manage and Invite are owner-only; other members get Leave,
 * which calls the existing leaveTeam server action (it keeps its own session and owner checks).
 */
export function SquadActions({ teamId, teamName, isOwner, discordLink, variant = "inline" }: SquadActionsProps) {
  const router = useRouter()
  const [leaveOpen, setLeaveOpen] = useState(false)
  const [leaving, setLeaving] = useState(false)

  async function handleShare() {
    const url = `${window.location.origin}/teams/${teamId}`
    await shareLink({
      title: teamName,
      text: `Check out ${teamName} on GameJamCrew!`,
      url,
      failureMessage: "Could not share this squad.",
    })
  }

  async function confirmLeave() {
    if (leaving) return
    setLeaving(true)
    try {
      const result = await leaveTeam(teamId)
      if (!result.success) {
        toast.error("Could not leave the squad.", { description: result.error })
        return
      }
      toast.success("You left this squad.", { description: "The squad owner has been notified." })
      setLeaveOpen(false)
      router.push("/dashboard")
    } catch (err) {
      toast.error("An error occurred.", {
        description: err instanceof Error ? err.message : "Please try again.",
      })
    } finally {
      setLeaving(false)
    }
  }

  const inlineActions = (
    <div className="flex min-w-0 flex-col gap-2 lg:flex-row lg:flex-wrap lg:items-center">
      {discordLink ? (
        <JoinSquadDiscordButton href={discordLink} label="Open Discord" className="w-full lg:w-auto" />
      ) : null}
      <div className="flex min-w-0 flex-wrap gap-2">
        {isOwner ? (
          <Button asChild variant="outline" className={SECONDARY}>
            <Link prefetch={false} href={`/teams/${teamId}/manage`}>
              <Settings className="size-4" aria-hidden />
              Manage
            </Link>
          </Button>
        ) : (
          <Button type="button" variant="outline" className={SECONDARY} onClick={() => setLeaveOpen(true)}>
            <LogOut className="size-4" aria-hidden />
            Leave
          </Button>
        )}
        {isOwner ? (
          <Button asChild variant="outline" className={SECONDARY}>
            <Link prefetch={false} href="/find-members">
              <UserPlus className="size-4" aria-hidden />
              Invite
            </Link>
          </Button>
        ) : null}
        <Button type="button" variant="outline" className={SECONDARY} onClick={() => void handleShare()}>
          <Share2 className="size-4" aria-hidden />
          Share
        </Button>
      </div>
    </div>
  )

  // Next to the labelled Discord button, Invite and Share are 44 px icon buttons below sm.
  const compact = Boolean(discordLink)
  const barLabel = compact ? "max-sm:sr-only" : undefined
  const BAR_BTN = "min-h-11 min-w-11 shrink-0 gap-2 rounded-xl px-3 text-base"
  const barActions = (
    <div
      className="fixed inset-x-3 z-30 lg:hidden"
      style={{
        bottom: "calc(var(--app-hotbar-h) + max(var(--app-hotbar-inset), env(safe-area-inset-bottom, 0px)) - 0.5rem)",
      }}
    >
      <div
        role="toolbar"
        aria-label="Squad actions"
        className="mx-auto flex max-w-2xl min-w-0 items-center gap-2 rounded-2xl border border-border bg-card p-2"
      >
        {discordLink ? (
          <JoinSquadDiscordButton
            href={discordLink}
            label={
              <>
                <span className="min-[360px]:hidden">Discord</span>
                <span className="max-[359px]:hidden">Open Discord</span>
              </>
            }
            className="min-w-0 flex-1 px-3"
          />
        ) : null}
        {isOwner ? (
          <Button asChild variant="outline" className={cn(BAR_BTN, !discordLink && "flex-1")}>
            <Link prefetch={false} href="/find-members" aria-label={compact ? "Invite jammers" : undefined}>
              <UserPlus className="size-4" aria-hidden />
              <span className={barLabel}>Invite</span>
            </Link>
          </Button>
        ) : null}
        <Button
          type="button"
          variant="outline"
          className={cn(BAR_BTN, !discordLink && "flex-1")}
          aria-label={compact ? "Share squad" : undefined}
          onClick={() => void handleShare()}
        >
          <Share2 className="size-4" aria-hidden />
          <span className={barLabel}>Share</span>
        </Button>
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="outline" size="icon" className="size-11 shrink-0 rounded-xl" aria-label="More squad actions">
              <Ellipsis className="size-5" aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" side="top" sideOffset={8} className="min-w-48 rounded-xl p-1">
            {isOwner ? (
              <DropdownMenuItem asChild className="min-h-11 gap-2 rounded-lg px-3 text-base">
                <Link prefetch={false} href={`/teams/${teamId}/manage`}>
                  <Settings className="size-4" aria-hidden />
                  Manage squad
                </Link>
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem
                variant="destructive"
                className="min-h-11 gap-2 rounded-lg px-3 text-base"
                onSelect={() => setLeaveOpen(true)}
              >
                <LogOut className="size-4" aria-hidden />
                Leave squad
              </DropdownMenuItem>
            )}
            <DropdownMenuItem asChild className="min-h-11 gap-2 rounded-lg px-3 text-base">
              <Link href="/dashboard">Back to dashboard</Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  )

  return (
    <>
      {variant === "bar" ? barActions : inlineActions}

      {!isOwner ? (
        <AlertDialog
          open={leaveOpen}
          onOpenChange={(open) => {
            if (!leaving) setLeaveOpen(open)
          }}
        >
          <AlertDialogContent className="rounded-2xl border border-border bg-card">
            <AlertDialogHeader>
              <AlertDialogTitle className="text-left">Leave this squad?</AlertDialogTitle>
              <AlertDialogDescription className="text-left text-base">
                You will be removed from the squad. The owner is notified, and this cannot be undone from here.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <AlertDialogCancel className="min-h-11 rounded-xl" disabled={leaving}>
                Stay
              </AlertDialogCancel>
              <AlertDialogAction
                className={cn(
                  "min-h-11 gap-2 rounded-xl bg-destructive text-destructive-foreground hover:bg-destructive/90",
                )}
                disabled={leaving}
                onClick={(event) => {
                  event.preventDefault()
                  void confirmLeave()
                }}
              >
                {leaving ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
                {leaving ? "Leaving\u2026" : "Leave squad"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </>
  )
}
