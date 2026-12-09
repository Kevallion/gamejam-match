"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { LoaderCircle, LogOut, Settings, Share2, UserPlus } from "lucide-react"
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
import { JoinSquadDiscordButton } from "@/components/join-squad-discord-button"
import { leaveTeam } from "@/app/actions/team-membership-actions"
import { shareLink } from "@/lib/share-link"
import { cn } from "@/lib/utils"

type SquadActionsProps = {
  teamId: string
  teamName: string
  isOwner: boolean
  discordLink: string | null
}

const SECONDARY = "min-h-11 flex-1 basis-28 gap-2 rounded-xl px-3 text-base lg:flex-none lg:basis-auto lg:px-4"

/**
 * Squad space action bar. Manage and Invite are owner-only; other members get Leave,
 * which calls the existing leaveTeam server action (it keeps its own session and owner checks).
 */
export function SquadActions({ teamId, teamName, isOwner, discordLink }: SquadActionsProps) {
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

  return (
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
    </div>
  )
}
