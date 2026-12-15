"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { SHELL_NAV, shellNavActiveId } from "@/components/app-shell/nav-config"
import { SquadDockBadge, useSquadDock } from "@/components/app-shell/squad-dock"
import { AppIcon } from "@/components/ui/app-icon"
import { cn } from "@/lib/utils"

/**
 * INT-1: v4 mobile floating tab bar (below 901 px).
 * Home, Dashboard, Explore, Squad: the same four entries as the desktop top bar.
 * Create, search, notifications and the account menu stay in the top bar.
 */
export function ShellTabBar({ userId }: { userId?: string }) {
  const pathname = usePathname()
  const activeId = shellNavActiveId(pathname)
  const squadDock = useSquadDock(userId)
  const hasSquadBadge = squadDock.total > 0

  return (
    <nav
      className={cn(
        "app-hotbar-mobile fixed left-4 right-4 z-40 flex h-[72px] items-center justify-between rounded-2xl border border-border bg-card px-2 min-[901px]:hidden",
      )}
      style={{ bottom: "max(1rem, env(safe-area-inset-bottom, 0px))" }}
      aria-label="Main"
    >
      {SHELL_NAV.map((item) => {
        const active = activeId === item.id
        return (
          <Link
            key={item.id}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl text-base font-bold leading-tight transition-colors motion-reduce:transition-none",
              active ? "text-teal" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {/* INT-2: unread badge on the icon row, right of the icon, never over it or the label. */}
            <span
              className={cn(
                "flex h-6 w-full shrink-0 items-center justify-center",
                item.badge === "squad" && hasSquadBadge ? "gap-1 px-0.5" : "",
              )}
            >
              <span className="relative inline-flex size-6 shrink-0 items-center justify-center">
                <AppIcon icon={item.icon} size="xl" tone={active ? "teal" : "muted"} />
              </span>
              {item.badge === "squad" ? (
                <SquadDockBadge
                  state={squadDock}
                  className="inline-flex min-h-[22px] min-w-[22px] shrink-0 items-center justify-center rounded-full border border-border bg-pink px-1 text-base font-bold leading-none text-pink-foreground"
                />
              ) : null}
            </span>
            <span className="max-w-full truncate">{item.label}</span>
            <span className={cn("h-1 w-4 rounded-full", active ? "bg-teal" : "bg-transparent")} aria-hidden />
          </Link>
        )
      })}
    </nav>
  )
}
