"use client"

import { useState } from "react"
import { LoaderCircle, Trophy } from "lucide-react"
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
import { claimTeamJamCompletedXp } from "@/app/actions/team-gamification-actions"
import { showGamificationRewards } from "@/components/gamification-reward-toasts"
import { gamificationRewardHasToast } from "@/lib/gamification-reward-types"
import { countOtherMembers, isJamUtcDayOver } from "@/lib/jam-completion-claim"
import { SQUAD_FLAT_SURFACE } from "@/lib/squad-surface"
import { cn } from "@/lib/utils"

type ClaimJamXpButtonProps = {
  teamId: string
  ownerId: string
  memberUserIds: string[]
  jamEndDate: string | null
  nowMs: number
  /** Called after a successful claim, or when the action says it was already claimed. */
  onClaimed: () => void
}

/**
 * Owner-only "Claim +150 XP" next to "Jam ended". Same D1 rules, helper copy and
 * confirmation as the manage page; the server action is unchanged and re-checks everything.
 */
export function ClaimJamXpButton({ teamId, ownerId, memberUserIds, jamEndDate, nowMs, onClaimed }: ClaimJamXpButtonProps) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const jamDayOver = isJamUtcDayOver(jamEndDate, nowMs)
  const hasOtherMember = countOtherMembers(memberUserIds.map((user_id) => ({ user_id })), ownerId) >= 1
  const canClaim = jamDayOver && hasOtherMember
  const helpId = `claim-xp-help-${teamId}`
  const helpText = !jamDayOver
    ? jamEndDate
      ? "Available once the jam end date's day is over (00:00 UTC the next day)."
      : "Add a jam end date to your squad to unlock this reward."
    : "Available once at least one member besides you has joined the squad."

  async function claim() {
    setBusy(true)
    try {
      const result = await claimTeamJamCompletedXp(teamId)
      if (!result.success) {
        if ("code" in result && result.code === "ALREADY_CLAIMED") onClaimed()
        toast.error("Could not claim reward.", { description: result.error })
        return
      }
      onClaimed()
      if (result.gamification && gamificationRewardHasToast(result.gamification)) {
        showGamificationRewards("TEAM_COMPLETED", result.gamification)
      } else {
        toast.success("Rewards claimed!")
      }
    } catch (err) {
      toast.error("Something went wrong.", {
        description: err instanceof Error ? err.message : "Try again later.",
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="min-h-11 gap-2 rounded-xl text-base"
        disabled={busy || !canClaim}
        aria-describedby={canClaim ? undefined : helpId}
        onClick={() => setOpen(true)}
      >
        {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Trophy className="size-4" aria-hidden />}
        Claim +150 XP
      </Button>
      {!canClaim ? (
        <p id={helpId} className="basis-full text-base text-muted-foreground">
          {helpText}
        </p>
      ) : null}
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent className={cn("rounded-2xl border border-border bg-card shadow-none", SQUAD_FLAT_SURFACE)}>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-left">Claim jam reward?</AlertDialogTitle>
            <AlertDialogDescription className="text-left">
              Claim one-time rewards for finishing a jam with this squad. You can only do this once per squad listing.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-row gap-2 sm:justify-end">
            <AlertDialogCancel className="min-h-11 rounded-xl">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="min-h-11 rounded-xl"
              onClick={() => {
                setOpen(false)
                void claim()
              }}
            >
              Claim reward
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
