"use client"

import { useRouter } from "next/navigation"
import { AppIcon } from "@/components/ui/app-icon"
import { UserAvatar } from "@/components/user-avatar"
import type { NormalizedNotificationRow } from "@/hooks/use-notifications"
import { getNotificationDetailPath } from "@/lib/notification-detail-link"
import { isSystemNotificationType } from "@/lib/notifications-enriched"
import { ICON } from "@/lib/icons"
import { cn } from "@/lib/utils"
import type { LucideIcon } from "lucide-react"

function relativeTimeLabel(dateIso: string): string {
  const diffMs = Date.now() - new Date(dateIso).getTime()
  if (!Number.isFinite(diffMs)) return "now"
  const minutes = Math.floor(diffMs / 60000)
  if (minutes < 1) return "now"
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  return `${days}d ago`
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/** One sentence, name at most once; drop a quoted squad name when that name is already in the context line. */
export function notificationDisplaySentence(
  message: string,
  teamName?: string | null,
): string {
  let text = message.trim()
  if (!text) return text
  const team = teamName?.trim()
  if (team) {
    const quoted = new RegExp(`\\s*[\"“”']${escapeRegExp(team)}[\"“”']\\.?`, "g")
    text = text.replace(quoted, ".").replace(/\s+\./g, ".")
  }
  return text.replace(/\s+/g, " ").trim()
}

function typeIcon(type: string): LucideIcon {
  switch (type) {
    case "application_received":
    case "application_accepted":
    case "application_declined":
      return ICON.applications
    case "team_invitation":
    case "invitation_declined":
      return ICON.invitations
    case "player_joined":
    case "member_left":
    case "team_kicked":
      return ICON.squad
    case "team_chat":
    case "discord_updated":
      return ICON.chat
    case "gamification_squad_complete":
      return ICON.achievement
    default:
      return ICON.notifications
  }
}

export function NavbarNotificationRow({
  notification: n,
  onMarkRead,
  compact,
}: {
  notification: NormalizedNotificationRow
  onMarkRead: (id: string) => void
  compact?: boolean
}) {
  const router = useRouter()
  const isSystem = isSystemNotificationType(n.type)
  const sender = n.senderResolved
  const team = n.teamResolved
  const jamTitle = team?.external_jams?.title ?? null
  const displayName = isSystem ? "GameJamCrew" : (sender?.username?.trim() || "Jammer").trim()
  const sentence = notificationDisplaySentence(n.message, team?.team_name) || displayName
  const context = [team?.team_name, jamTitle].filter(Boolean).join(" · ")
  const time = relativeTimeLabel(n.created_at)
  const meta = [context, time].filter(Boolean).join(" · ")
  const detailHref = getNotificationDetailPath(n)
  const Icon = typeIcon(n.type)
  const unread = !n.is_read

  const go = () => {
    onMarkRead(n.id)
    router.push(detailHref)
  }

  return (
    <button
      type="button"
      onClick={go}
      aria-label={unread ? `Unread. ${sentence}. ${meta}` : `${sentence}. ${meta}`}
      className={cn(
        "relative flex w-full min-h-11 items-start gap-3 rounded-xl border border-transparent px-3 py-3 text-left transition-colors",
        "hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        compact ? "py-2" : "py-3",
      )}
    >
      {unread ? (
        <span className="mt-2 size-2 shrink-0 rounded-full bg-teal" aria-hidden />
      ) : (
        <span className="mt-2 size-2 shrink-0" aria-hidden />
      )}

      {isSystem ? (
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full border border-peach/30 bg-peach/10">
          <AppIcon icon={ICON.achievement} size="md" tone="peach" />
        </span>
      ) : (
        <UserAvatar
          src={sender?.avatar_url ?? null}
          fallbackName={displayName}
          size="md"
          className="size-11 shrink-0 border border-border/50"
        />
      )}

      <span className="min-w-0 flex-1 space-y-1">
        <span className="block text-base font-semibold leading-snug text-foreground [overflow-wrap:anywhere]">
          {sentence}
        </span>
        {meta ? (
          <span className="block text-base leading-snug text-muted-foreground [overflow-wrap:anywhere]">
            {meta}
          </span>
        ) : null}
      </span>

      <span className="mt-1 flex size-11 shrink-0 items-center justify-center text-muted-foreground" aria-hidden>
        <AppIcon icon={Icon} size="md" tone="muted" />
      </span>
    </button>
  )
}
