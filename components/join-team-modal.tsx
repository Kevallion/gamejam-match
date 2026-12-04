"use client"

import { cn } from "@/lib/utils"
import { useState, useEffect, useRef } from "react"
import { supabase } from "@/lib/supabase"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  Drawer,
  DrawerContent,
  DrawerTrigger,
} from "@/components/ui/drawer"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import {
  LoaderCircle,
  Send,
  Rocket,
  CircleCheck,
  CircleAlert,
  MessageSquareText,
  Target,
  Lock,
} from "lucide-react"
import { toast } from "sonner"
import { track } from "@vercel/analytics"
import { notifyOwnerNewApplication } from "@/app/actions/team-actions"
import { useIsMobile } from "@/hooks/use-mobile"
import { hasPendingApplicationToTeam } from "@/lib/queries"
import { TagLabel } from "@/components/tag-icon"

const MOTIVATION_MAX_CHARS = 500

function buildDefaultMotivation(role: string | null, engine: string | null): string {
  const r = role?.trim() || null
  const e = engine?.trim() || null
  if (r && e) {
    return `Hi! I'm a ${r} using ${e}. Your project looks awesome and I'd love to join the squad for this jam!`
  }
  if (r) {
    return `Hi! I'm a ${r}. Your project looks awesome and I'd love to join the squad for this jam!`
  }
  if (e) {
    return `Hi! I'm using ${e}. Your project looks awesome and I'd love to join the squad for this jam!`
  }
  return "Hi! I'm really interested in your project and I'd love to join the squad for this jam!"
}

function clampMotivation(text: string): string {
  return text.length > MOTIVATION_MAX_CHARS ? text.slice(0, MOTIVATION_MAX_CHARS) : text
}

export type ApplicantProfileDefaults = {
  default_role?: string | null
  default_engine?: string | null
}

type RoleOption = {
  key: string
  label: string
  color: string
  filled?: boolean
}

interface JoinTeamModalProps {
  teamId: string
  teamName: string
  availableRoles: RoleOption[]
  ownerUserId?: string
  /** If set, used to pre-fill the motivation text without fetching `profiles`. Omit to load defaults when the modal opens. */
  applicantProfile?: ApplicantProfileDefaults
  /** True when opened from the smart-match / recommended section (TeamCard). */
  isRecommended?: boolean
  children: React.ReactNode
  /** Opens the modal on mount (e.g. returning from sign-in with ?apply=1). */
  autoOpen?: boolean
}

export function JoinTeamModal({
  teamId,
  teamName,
  availableRoles,
  ownerUserId,
  applicantProfile,
  isRecommended = false,
  children,
  autoOpen = false,
}: JoinTeamModalProps) {
  const [selectedRoleIdx, setSelectedRoleIdx] = useState<number | null>(null)
  const selectedRole = selectedRoleIdx !== null ? availableRoles[selectedRoleIdx] ?? null : null
  const [message, setMessage] = useState("")
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(autoOpen)
  const [isOwnTeam, setIsOwnTeam] = useState(false)
  const [statusMsg, setStatusMsg] = useState<{
    type: "error" | "success"
    text: string
  } | null>(null)
  const [hasPendingApplication, setHasPendingApplication] = useState(false)
  const [alreadyMember, setAlreadyMember] = useState(false)
  const isMobile = useIsMobile()
  const userEditedMessageRef = useRef(false)
  const closeTimer = useRef<number | null>(null)
  useEffect(() => () => {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current)
  }, [])

  useEffect(() => {
    if (open && ownerUserId) {
      supabase.auth.getSession().then(({ data: { session } }) => {
        setIsOwnTeam(session?.user?.id === ownerUserId)
      })
    } else {
      setIsOwnTeam(false)
    }
  }, [open, ownerUserId])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session?.user || cancelled) return
      if (ownerUserId && session.user.id === ownerUserId) {
        if (!cancelled) setIsOwnTeam(true)
        return
      }
      const [pending, membership] = await Promise.all([
        hasPendingApplicationToTeam(session.user.id, teamId, supabase),
        supabase
          .from("team_members")
          .select("id")
          .eq("team_id", teamId)
          .eq("user_id", session.user.id)
          .maybeSingle(),
      ])
      if (cancelled) return
      setHasPendingApplication(pending)
      setAlreadyMember(Boolean(membership.data))
    })()
    return () => {
      cancelled = true
    }
  }, [teamId, ownerUserId, open])

  useEffect(() => {
    if (!open) return

    let cancelled = false

    const applyFromValues = (role: string | null, engine: string | null) => {
      if (cancelled) return
      setMessage(clampMotivation(buildDefaultMotivation(role, engine)))
    }

    if (applicantProfile !== undefined) {
      if (!userEditedMessageRef.current) {
        applyFromValues(
          applicantProfile.default_role?.trim() || null,
          applicantProfile.default_engine?.trim() || null,
        )
      }
      return () => {
        cancelled = true
      }
    }

    if (!userEditedMessageRef.current) {
      applyFromValues(null, null)
    }

    ;(async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (cancelled || userEditedMessageRef.current) return
      if (!session?.user) return

      const { data: profile } = await supabase
        .from("profiles")
        .select("default_role, default_engine")
        .eq("id", session.user.id)
        .maybeSingle()

      if (cancelled || userEditedMessageRef.current) return
      applyFromValues(
        profile?.default_role?.trim() || null,
        profile?.default_engine?.trim() || null,
      )
    })()

    return () => {
      cancelled = true
    }
  }, [open, applicantProfile])

  const charCount = message.length
  const maxChars = MOTIVATION_MAX_CHARS
  const openRoles = availableRoles.filter((r) => !r.filled)

  useEffect(() => {
    if (!open) return
    setSelectedRoleIdx((current) => {
      if (current !== null) return current
      const openIndexes = availableRoles
        .map((role, index) => (role.filled ? -1 : index))
        .filter((index) => index >= 0)
      return openIndexes.length === 1 ? openIndexes[0] : null
    })
  }, [open, availableRoles])

  const handleOpen = (isOpen: boolean) => {
    setOpen(isOpen)
    if (!isOpen) {
      setSelectedRoleIdx(null)
      setMessage("")
      setStatusMsg(null)
      userEditedMessageRef.current = false
    } else {
      userEditedMessageRef.current = false
    }
  }

  const handleSendRequest = async () => {
    if (!selectedRole) {
      setStatusMsg({ type: "error", text: "Please select a role you're applying for." })
      return
    }
    if (!message.trim()) {
      setStatusMsg({ type: "error", text: "Please write a short motivation message." })
      return
    }

    setLoading(true)
    setStatusMsg(null)

    try {
      const { data: { session } } = await supabase.auth.getSession()

      if (!session) {
        setStatusMsg({ type: "error", text: "You must be logged in to apply." })
        setLoading(false)
        return
      }

      if (ownerUserId && session.user.id === ownerUserId) {
        setStatusMsg({ type: "error", text: "You cannot join your own squad." })
        setLoading(false)
        return
      }

      const { data: membership } = await supabase
        .from("team_members")
        .select("id")
        .eq("team_id", teamId)
        .eq("user_id", session.user.id)
        .maybeSingle()
      if (membership) {
        setAlreadyMember(true)
        setStatusMsg({ type: "error", text: "You are already a member of this squad." })
        setLoading(false)
        return
      }

      const alreadyPending = await hasPendingApplicationToTeam(session.user.id, teamId, supabase)
      if (alreadyPending) {
        setStatusMsg({
          type: "error",
          text: "You already have a pending application for this squad.",
        })
        setHasPendingApplication(true)
        setLoading(false)
        return
      }

      // Prefer profile username, then Discord metadata
      const { data: profile } = await supabase
        .from("profiles")
        .select("username")
        .eq("id", session.user.id)
        .single()
      const meta = session.user.user_metadata as Record<string, string> | undefined
      const metaName = [meta?.full_name, meta?.name, meta?.user_name, meta?.username].find(
        (value) => value?.trim() && !value.includes("@") && !value.includes("+"),
      )
      const senderName = profile?.username?.trim() || metaName?.trim() || "A Jammer"

      const { data: insertedRequest, error } = await supabase
        .from("join_requests")
        .insert({
          team_id: teamId,
          sender_id: session.user.id,
          sender_name: senderName,
          message: message.trim(),
          status: "pending",
          type: "application",
          target_role: selectedRole.key,
        })
        .select("id")
        .single()

      if (error) {
        if (error.code === "23505") {
          setStatusMsg({
            type: "error",
            text: "You already have a pending application for this squad.",
          })
          setHasPendingApplication(true)
          setLoading(false)
          return
        }
        throw error
      }

      track("Applied to Team", {
        smart_match: isRecommended ? "true" : "false",
        prefilled_template: userEditedMessageRef.current ? "false" : "true",
      })

      // Notification e-mail au propriétaire de l'équipe (asynchrone, non bloquant)
      if (ownerUserId && insertedRequest?.id) {
        void notifyOwnerNewApplication(ownerUserId, senderName, teamName, {
          candidateUserId: session.user.id,
          teamId,
          joinRequestId: insertedRequest.id,
        })
      }

      setHasPendingApplication(true)
      setStatusMsg({
        type: "success",
        text: `Application sent for the role of ${selectedRole.label}!`,
      })

      toast.success(`Application sent for the role of ${selectedRole.label}!`, {
        description: `You applied to join ${teamName}.`,
        duration: 5000,
      })

      closeTimer.current = window.setTimeout(() => {
        handleOpen(false)
      }, 2000)
    } catch (err: unknown) {
      const isFkError = err && typeof err === "object" && "code" in err && (err as { code?: string }).code === "23503"
      const msg = isFkError
        ? "This squad may have been removed. Please refresh the page."
        : (err instanceof Error ? err.message : (err as { message?: string }).message ?? "An error occurred. Please try again.")
      setStatusMsg({ type: "error", text: msg })
      toast.error("Could not send the application.", { description: msg })
    } finally {
      setLoading(false)
    }
  }

  const content = (
    <>
      {/* Header */}
      <div className="relative min-w-0 shrink-0 overflow-hidden rounded-t-2xl px-6 pt-6 pb-4">

        <DialogHeader className="space-y-3 text-left">
          <div className="flex items-center gap-2">
            <div className="flex size-9 items-center justify-center rounded-xl bg-teal/15">
              <Rocket className="size-4 text-teal" />
            </div>
            <DialogTitle className="text-lg font-extrabold tracking-tight text-foreground">
              Join Team
            </DialogTitle>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted-foreground">Applying to</span>
            <Badge className="h-auto min-w-0 max-w-full justify-start whitespace-normal rounded-full border-0 bg-teal/15 px-3 py-0.5 text-left text-xs font-bold text-teal [overflow-wrap:anywhere]">
              {teamName}
            </Badge>
          </div>

          <DialogDescription className="text-sm leading-relaxed text-muted-foreground">
            Select the role you want to fill, then introduce yourself.
          </DialogDescription>
        </DialogHeader>
      </div>

      {/* Body */}
      <div className="px-6 pb-2">
        <div className="flex flex-col gap-4">

          {isOwnTeam && (
            <div
              aria-live="polite"
              className="flex items-center gap-3 rounded-xl border border-amber/30 bg-amber/10 px-4 py-3 text-sm font-medium text-amber-ink"
            >
              <CircleAlert className="size-4 shrink-0" />
              <p className="leading-snug">You cannot join your own squad.</p>
            </div>
          )}

          {hasPendingApplication && !isOwnTeam && (
            <div
              aria-live="polite"
              className="flex items-center gap-3 rounded-xl border border-mint/30 bg-mint/10 px-4 py-3 text-sm font-medium text-mint"
            >
              <CircleCheck className="size-4 shrink-0" />
              <p className="leading-snug">Application already sent — check your dashboard (Sent) for status.</p>
            </div>
          )}

          {/* Role selector */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <Target className="size-4 text-primary" />
              <span className="text-sm font-bold text-foreground">Choose a role</span>
            </div>

            {availableRoles.length === 0 ? (
              <p className="text-xs text-muted-foreground">This squad hasn&apos;t listed any roles.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {availableRoles.map((role, idx) => {
                  const isSelected = selectedRoleIdx === idx
                  return (
                    <button
                      key={`${role.key}-${idx}`}
                      type="button"
                      disabled={role.filled || loading || statusMsg?.type === "success"}
                      onClick={() => !role.filled && setSelectedRoleIdx(idx)}
                      className={[
                        "inline-flex items-center gap-2 rounded-full px-3 py-2 text-xs font-semibold transition-colors motion-reduce:transition-none",
                        role.filled
                          ? "cursor-not-allowed opacity-40 line-through bg-muted text-muted-foreground"
                          : isSelected
                          ? `ring-2 ring-offset-2 ring-offset-card ring-primary ${role.color} `
                          : "cursor-pointer border border-border/70 bg-secondary/40 text-foreground hover:border-primary/40",
                      ].join(" ")}
                    >
                      {role.filled && <Lock className="size-3" />}
                      <TagLabel kind="role" value={role.key || "other"} size="xs" />
                      {role.filled && <span className="ml-0.5 text-xs">Filled</span>}
                    </button>
                  )
                })}
              </div>
            )}

            {openRoles.length === 0 && availableRoles.length > 0 && (
              <p className="text-xs font-semibold text-muted-foreground">
                All roles are already filled for this team.
              </p>
            )}
          </div>

          {/* Motivation message */}
          <div className="flex flex-col gap-2 pb-2">
            <div className="flex items-center gap-2">
              <MessageSquareText className="size-4 text-lavender" />
              <label htmlFor="join-message" className="text-sm font-bold text-foreground">
                Motivation message
              </label>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Mention your skills, your experience with game jams and what excites you about this project.
            </p>

            <div className="relative">
              <Textarea
                id="join-message" name="message" autoComplete="off"
                placeholder="Hi! I'm a 3D artist and I'd love to help with environment design, props and lighting…"
                value={message}
                onChange={(e) => {
                  userEditedMessageRef.current = true
                  if (e.target.value.length <= maxChars) setMessage(e.target.value)
                }}
                className="min-h-[120px] resize-none rounded-xl border-border/60 bg-secondary/50 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground/60 transition-colors focus-visible:border-teal/40 focus-visible:ring-2 focus-visible:ring-teal/20 focus-visible:ring-offset-0"
                disabled={loading || statusMsg?.type === "success" || isOwnTeam || hasPendingApplication}
              />
              <span className="absolute right-3 bottom-3 text-xs tabular-nums text-muted-foreground/50">
                {charCount}/{maxChars}
              </span>
            </div>
          </div>

          {/* Status */}
          {statusMsg && (
            <div
              aria-live="polite"
              className={cn("flex items-center gap-3 rounded-xl border px-4 py-3 text-sm font-medium", statusMsg.type === "error"
                  ? "border-destructive/30 bg-destructive/10 text-destructive"
                  : "border-teal/30 bg-teal/10 text-teal")}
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
      <DialogFooter className="flex-row flex-wrap justify-end gap-2 px-6 pt-2 pb-8">
        <Button
          variant="ghost"
          onClick={() => handleOpen(false)}
          disabled={loading}
          className="rounded-xl text-muted-foreground hover:text-foreground"
        >
          Cancel
        </Button>
        <Button
          onClick={handleSendRequest}
          disabled={
            loading ||
            statusMsg?.type === "success" ||
            !selectedRole ||
            charCount === 0 ||
            openRoles.length === 0 ||
            isOwnTeam ||
            hasPendingApplication
          }
          className="gap-2 rounded-xl bg-primary font-bold text-primary-foreground transition-colors motion-reduce:transition-none hover:bg-primary/90 disabled:opacity-50 sm:h-11"
        >
          {loading ? (
            <LoaderCircle className="size-4 animate-spin" />
          ) : statusMsg?.type === "success" ? (
            <CircleCheck className="size-4" />
          ) : (
            <Send className="size-4" />
          )}
          {statusMsg?.type === "success" ? "Sent!" : "Send Application"}
        </Button>
      </DialogFooter>
    </>
  )

  if (alreadyMember || hasPendingApplication) {
    return (
      <Button type="button" disabled className="w-full cursor-not-allowed rounded-xl">
        {alreadyMember ? "Already a member" : "Application pending"}
      </Button>
    )
  }

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={handleOpen}>
        <DrawerTrigger asChild>{children}</DrawerTrigger>
        <DrawerContent className="w-full rounded-t-3xl border-border/60 bg-card p-0 shadow-[3px_3px_0_0_var(--neo-shadow)]">
          {content}
        </DrawerContent>
      </Drawer>
    )
  }

  return (
    <Dialog open={open} onOpenChange={handleOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="w-[calc(100%-2rem)] max-w-md rounded-2xl border-border/60 bg-card p-0 shadow-[3px_3px_0_0_var(--neo-shadow)]">
        {content}
      </DialogContent>
    </Dialog>
  )
}
