"use client"

import { useState, type ReactNode } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Navbar } from "@/components/navbar"
import { UserAvatar } from "@/components/user-avatar"
import { acceptTeamInvitation } from "@/app/actions/team-membership-actions"
import {
  markNotificationsReadForJoinRequest,
  notifyOwnerInvitationDeclined,
} from "@/app/actions/team-actions"
import { ENGINE_OPTIONS, EXPERIENCE_STYLES, ROLE_STYLES } from "@/lib/constants"
import { TagLabel } from "@/components/tag-icon"
import { supabase } from "@/lib/supabase"
import { Check, LoaderCircle, X } from "lucide-react"
import { toast } from "sonner"
import { showGamificationRewards } from "@/components/gamification-reward-toasts"
import { gamificationRewardHasToast } from "@/lib/gamification-reward-types"
import { MainRegion } from "@/components/main-region"

const BTN =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 text-base font-bold text-foreground transition-colors hover:border-teal disabled:opacity-60 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
const BTN_PRIMARY =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-base font-extrabold text-primary-foreground transition-colors hover:bg-primary/85 disabled:opacity-60 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"

export type InvitationPageTeam = {
  team_name: string | null
  game_name: string | null
  engine: string | null
  description: string | null
  team_vibe: string | null
  experience_required: string | null
  discord_link: string | null
  jam_title: string | null
}

export function InvitationRespondClient(props: {
  requestId: string
  status: string
  targetRole: string | null
  inviteMessage: string | null
  teamId: string
  team: InvitationPageTeam
  captainUserId: string | null
  captainUsername: string | null
  captainAvatarUrl: string | null
}) {
  const router = useRouter()
  const [busy, setBusy] = useState<"accept" | "decline" | null>(null)

  const engineLabel = props.team.engine?.trim()
    ? ENGINE_OPTIONS.find((o) => o.value === props.team.engine)?.label ?? props.team.engine
    : null
  const roleKey = props.targetRole?.trim().toLowerCase() ?? ""
  const roleValue = roleKey ? (ROLE_STYLES[roleKey] ? roleKey : "other") : ""
  const expKey = props.team.experience_required?.trim().toLowerCase() ?? ""
  const expLabel = expKey
    ? EXPERIENCE_STYLES[expKey]?.label ?? props.team.experience_required
    : null

  const handleAccept = async () => {
    setBusy("accept")
    try {
      const result = await acceptTeamInvitation(props.requestId)
      if (!result.success) {
        toast.error("Could not join the squad.", { description: result.error })
        return
      }
      void markNotificationsReadForJoinRequest(props.requestId)
      if (result.gamification && gamificationRewardHasToast(result.gamification)) {
        showGamificationRewards("JOIN_TEAM", result.gamification)
      }
      toast.success(`You joined ${props.team.team_name ?? "the squad"}!`)
      router.push(`/teams/${props.teamId}`)
      router.refresh()
    } catch (err) {
      toast.error("Something went wrong.", {
        description: err instanceof Error ? err.message : "Try again.",
      })
    } finally {
      setBusy(null)
    }
  }

  const handleDecline = async () => {
    setBusy("decline")
    try {
      const { error } = await supabase
        .from("join_requests")
        .update({ status: "rejected" })
        .eq("id", props.requestId)

      if (error) {
        toast.error("Could not decline the invitation.", { description: error.message })
        return
      }

      void markNotificationsReadForJoinRequest(props.requestId)
      void notifyOwnerInvitationDeclined(props.requestId)

      toast.success("Invitation declined.", {
        description: "The squad captain has been notified.",
      })
      router.push("/dashboard?tab=inbox")
      router.refresh()
    } catch (err) {
      toast.error("Something went wrong.", {
        description: err instanceof Error ? err.message : "Try again.",
      })
    } finally {
      setBusy(null)
    }
  }

  const crumbs = (
    <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-base font-bold text-muted-foreground">
      <Link href="/dashboard?tab=inbox" className="inline-flex min-h-11 items-center rounded text-teal underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-teal">
        Inbox
      </Link>
      <span aria-hidden>/</span>
      <span>Invitation</span>
    </nav>
  )

  if (props.status !== "pending") {
    return (
      <div className="flex min-h-dvh flex-col bg-background min-[901px]:min-h-0">
        <Navbar />
        <MainRegion className="flex-1">
          <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 pb-8">
            {crumbs}
            <section className="flex flex-col items-start gap-4 rounded-2xl border border-border bg-card p-6">
              <h1 className="text-2xl font-extrabold text-foreground">This invitation is no longer available</h1>
              <p className="text-base text-muted-foreground">
                It may have been accepted, declined, or cancelled. Check your inbox or your squads.
              </p>
              <Link href="/dashboard?tab=inbox" className={BTN_PRIMARY}>
                Back to inbox
              </Link>
            </section>
          </div>
        </MainRegion>
      </div>
    )
  }

  const squadName = props.team.team_name ?? "a squad"
  const facts: { label: string; value: ReactNode }[] = []
  if (roleValue) facts.push({ label: "Your role", value: <TagLabel kind="role" value={roleValue} size="sm" wrap /> })
  if (props.team.jam_title?.trim() || props.team.game_name?.trim())
    facts.push({ label: "Jam", value: props.team.jam_title?.trim() || props.team.game_name?.trim() })
  if (engineLabel) facts.push({ label: "Engine", value: engineLabel })
  if (props.team.team_vibe?.trim()) facts.push({ label: "Style", value: props.team.team_vibe.trim() })
  if (expLabel) facts.push({ label: "Experience", value: expLabel })

  return (
    <div className="flex min-h-dvh flex-col bg-background min-[901px]:min-h-0">
      <Navbar />
      <MainRegion className="flex-1">
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 pb-8">
          {crumbs}
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h1 className="text-2xl font-extrabold tracking-tight text-foreground min-[901px]:text-3xl">Squad invitation</h1>
            <Link prefetch={false} href={`/teams/${props.teamId}`} className={BTN}>
              View squad
            </Link>
          </div>

          <section aria-labelledby="invitation-squad" className="flex min-w-0 flex-col gap-6 rounded-2xl border border-border bg-card p-6">
            <div className="flex min-w-0 flex-col gap-2">
              <h2 id="invitation-squad" className="text-2xl font-extrabold text-foreground [overflow-wrap:anywhere]">
                You&apos;re invited to <span className="text-teal">{squadName}</span>
              </h2>
              {props.captainUserId ? (
                <div className="flex min-w-0 flex-wrap items-center gap-3 text-base text-muted-foreground">
                  <UserAvatar src={props.captainAvatarUrl} fallbackName={props.captainUsername ?? "Captain"} size="xs" decorative />
                  <span>
                    Invited by{" "}
                    <Link
                      prefetch={false}
                      href={`/jammer/${props.captainUserId}`}
                      className="inline-flex min-h-11 items-center rounded font-extrabold text-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-teal"
                    >
                      {props.captainUsername ?? "Squad captain"}
                    </Link>
                  </span>
                </div>
              ) : null}
            </div>

            {props.inviteMessage?.trim() ? (
              <blockquote className="rounded-2xl border border-lavender/35 bg-lavender/10 p-4">
                <p className="mb-2 text-base font-bold text-lavender-text">Message from the captain</p>
                <p className="whitespace-pre-wrap text-base leading-relaxed text-foreground [overflow-wrap:anywhere]">
                  {props.inviteMessage.trim()}
                </p>
              </blockquote>
            ) : null}

            {facts.length > 0 ? (
              <dl className="flex min-w-0 flex-col gap-3 text-base">
                {facts.map((fact) => (
                  <div key={fact.label} className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1">
                    <dt className="font-bold text-muted-foreground">{fact.label}</dt>
                    <dd className="min-w-0 text-right font-extrabold text-foreground [overflow-wrap:anywhere]">{fact.value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}

            {props.team.description?.trim() ? (
              <div className="flex min-w-0 flex-col gap-2">
                <h3 className="text-lg font-extrabold text-foreground">About this squad</h3>
                <p className="line-clamp-6 whitespace-pre-wrap text-base leading-relaxed text-foreground/90 [overflow-wrap:anywhere]">
                  {props.team.description.trim()}
                </p>
              </div>
            ) : null}

            <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 min-[561px]:flex-row min-[561px]:justify-end">
              <button type="button" className={BTN} disabled={busy !== null} onClick={() => void handleDecline()}>
                {busy === "decline" ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <X className="size-4" aria-hidden />}
                Decline
              </button>
              <button type="button" className={BTN_PRIMARY} disabled={busy !== null} onClick={() => void handleAccept()}>
                {busy === "accept" ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Check className="size-4" aria-hidden />}
                Accept invitation
              </button>
            </div>

            {props.team.discord_link?.trim() ? (
              <p className="text-base text-muted-foreground">
                After joining, the Discord link is on the{" "}
                <Link prefetch={false} href={`/teams/${props.teamId}`} className="inline-flex min-h-11 items-center rounded font-bold text-teal underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-teal">
                  squad page
                </Link>
                .
              </p>
            ) : null}
          </section>
        </div>
      </MainRegion>
    </div>
  )
}
