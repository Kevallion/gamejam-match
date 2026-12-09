"use client"

import Link from "next/link"
import { Heart } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { UserAvatar } from "@/components/user-avatar"
import { DiscordIcon } from "@/components/brand-icons"
import { ROLE_STYLES } from "@/lib/constants"
import { cn } from "@/lib/utils"

export type SquadMemberView = {
  userId: string
  username: string
  avatarUrl: string | null
  roleKey: string | null
  roleLabel: string
  isLeader: boolean
  discordUsername?: string | null
}

/** Members: role under the name, kudos as a 44 px icon link, "You" marker. Divided list below lg, two columns of tiles on desktop. */
export function SquadMembers({ members, currentUserId }: { members: SquadMemberView[]; currentUserId: string }) {
  return (
    <ul
      className="grid grid-cols-[minmax(0,1fr)] divide-y divide-border/60 border-y border-border/60 lg:grid-cols-2 lg:gap-2 lg:divide-y-0 lg:border-y-0"
      aria-label="Squad members"
    >
      {members.map((member) => {
        const isYou = member.userId === currentUserId
        const roleClasses = member.isLeader
          ? "bg-primary/10 text-primary"
          : member.roleKey && ROLE_STYLES[member.roleKey]
            ? ROLE_STYLES[member.roleKey].color
            : "bg-muted text-muted-foreground"
        return (
          <li
            key={member.userId}
            className="grid min-h-18 min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-2 lg:rounded-xl lg:border lg:border-border/60 lg:bg-card/60 lg:p-2"
          >
            <UserAvatar src={member.avatarUrl} fallbackName={member.username} size="xs" />
            <div className="min-w-0">
              <p className="text-base font-semibold text-foreground [overflow-wrap:anywhere]">
                {member.username}
                {isYou ? <span className="font-normal text-muted-foreground">{" \u00b7 You"}</span> : null}
              </p>
              <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <Badge
                  variant="outline"
                  className={cn("shrink-0 rounded-full px-3 py-0.5 text-base font-semibold", roleClasses)}
                >
                  {member.roleLabel}
                </Badge>
                {member.discordUsername ? (
                  <span className="inline-flex min-w-0 max-w-full items-center gap-1 text-base text-muted-foreground">
                    <DiscordIcon className="size-4 shrink-0" aria-hidden />
                    <span className="sr-only">Discord: </span>
                    <span className="truncate">{member.discordUsername}</span>
                  </span>
                ) : null}
              </div>
            </div>
            {isYou ? (
              <span className="size-11" aria-hidden />
            ) : (
              <Button
                asChild
                variant="outline"
                size="icon"
                className="size-11 rounded-xl border-lavender/40 bg-lavender/10 text-lavender-text hover:bg-lavender/20"
              >
                <Link prefetch={false} href={`/jammer/${member.userId}`} aria-label={`Give kudos to ${member.username}`}>
                  <Heart className="size-4" aria-hidden />
                </Link>
              </Button>
            )}
          </li>
        )
      })}
    </ul>
  )
}
