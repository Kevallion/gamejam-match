"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, Ellipsis, LoaderCircle, LogOut, Settings, Share2, UserRoundPlus } from "lucide-react"
import { toast } from "sonner"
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { DiscordIcon } from "@/components/brand-icons"
import { leaveTeam } from "@/app/actions/team-membership-actions"
import { shareLink } from "@/lib/share-link"
import { toSafeExternalUrl } from "@/lib/safe-url"
import { getJamListingStatus } from "@/lib/jam-calendar-status"
import { squadStatus } from "@/components/squad/squad-header"
import { useIsInAppShell } from "@/components/app-shell/app-shell-context"
import { cn } from "@/lib/utils"

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"

function statusDotClass(phase: string | undefined): string {
  if (phase === "live") return "bg-destructive"
  if (phase === "upcoming") return "bg-teal"
  if (phase === "ended") return "bg-muted-foreground"
  return "bg-muted-foreground"
}

export function SquadMobileHeader({
  teamId,
  teamName,
  isOwner,
  discordLink,
  jamStartDate,
  jamEndDate,
  createdAt,
  nowMs,
}: {
  teamId: string
  teamName: string
  isOwner: boolean
  discordLink: string | null
  jamStartDate: string | null
  jamEndDate: string | null
  createdAt: string | null
  nowMs: number | null
}) {
  const router = useRouter()
  const inAppShell = useIsInAppShell()
  const safeDiscord = toSafeExternalUrl(discordLink)
  const [leaveOpen, setLeaveOpen] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [discordOpen, setDiscordOpen] = useState(false)
  const status =
    nowMs !== null ? getJamListingStatus(jamStartDate, jamEndDate, { createdAtIso: createdAt, nowMs }) : null
  const statusView = status && status.phase !== "dates_pending" ? squadStatus(status) : null

  function goBack() {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back()
      return
    }
    router.push("/dashboard")
  }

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

  return (
    <div
      data-squad-mobile-header=""
      className={cn(
        "sticky z-20 -mx-4 border-b border-border/60 bg-background px-2 min-[901px]:hidden",
        inAppShell ? "top-[calc(4rem+env(safe-area-inset-top,0px))]" : "top-0",
      )}
    >
      <div className="flex min-h-11 min-w-0 items-center gap-1">
        <button
          type="button"
          onClick={goBack}
          aria-label="Back"
          className={cn("inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-foreground", FOCUS)}
        >
          <ArrowLeft className="size-5" aria-hidden />
        </button>
        <h1 className="min-w-0 flex-1 truncate text-base font-extrabold tracking-tight text-foreground">{teamName}</h1>
        {statusView ? (
          <p className="flex max-w-[42%] shrink-0 items-center gap-1.5 text-base font-semibold text-muted-foreground">
            <span aria-hidden className={cn("size-2 shrink-0 rounded-full", statusDotClass(statusView.phase))} />
            <span className="truncate">{statusView.label}</span>
          </p>
        ) : null}
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Squad actions"
              className={cn(
                "inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-foreground",
                FOCUS,
              )}
            >
              <Ellipsis className="size-5" aria-hidden />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" sideOffset={8} className="min-w-48 rounded-xl p-1">
            {safeDiscord ? (
              <DropdownMenuItem
                className="min-h-11 gap-2 rounded-lg px-3 text-base"
                onSelect={() => setDiscordOpen(true)}
              >
                <DiscordIcon className="size-4" aria-hidden />
                Open Discord
              </DropdownMenuItem>
            ) : null}
            {isOwner ? (
              <DropdownMenuItem asChild className="min-h-11 gap-2 rounded-lg px-3 text-base">
                <Link prefetch={false} href="/find-members">
                  <UserRoundPlus className="size-4" aria-hidden />
                  Invite
                </Link>
              </DropdownMenuItem>
            ) : null}
            {isOwner ? (
              <DropdownMenuItem asChild className="min-h-11 gap-2 rounded-lg px-3 text-base">
                <Link prefetch={false} href={`/teams/${teamId}/manage`}>
                  <Settings className="size-4" aria-hidden />
                  Manage
                </Link>
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem
                variant="destructive"
                className="min-h-11 gap-2 rounded-lg px-3 text-base"
                onSelect={() => setLeaveOpen(true)}
              >
                <LogOut className="size-4" aria-hidden />
                Leave
              </DropdownMenuItem>
            )}
            <DropdownMenuItem
              className="min-h-11 gap-2 rounded-lg px-3 text-base"
              onSelect={() => void handleShare()}
            >
              <Share2 className="size-4" aria-hidden />
              Share
            </DropdownMenuItem>
            <DropdownMenuItem asChild className="min-h-11 gap-2 rounded-lg px-3 text-base">
              <Link prefetch={false} href="/dashboard">
                Back to dashboard
              </Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {safeDiscord ? (
        <Dialog open={discordOpen} onOpenChange={setDiscordOpen}>
          <DialogContent className="max-w-md rounded-2xl border-border bg-card p-6">
            <DialogHeader className="text-left">
              <DialogTitle className="text-left text-base font-bold tracking-tight text-foreground">
                Join the squad Discord?
              </DialogTitle>
              <DialogDescription className="text-left text-base leading-relaxed text-muted-foreground">
                This opens the squad Discord invite in a new tab.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                className="min-h-11 rounded-xl text-base"
                onClick={() => setDiscordOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                className="min-h-11 rounded-xl text-base"
                onClick={() => {
                  setDiscordOpen(false)
                  window.open(safeDiscord, "_blank", "noopener,noreferrer")
                }}
              >
                Join
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}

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
                {leaving ? "Leaving..." : "Leave squad"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </div>
  )
}
