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
              "flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl text-base font-bold leading-tight transition-colors motion-reduce:transition-none",
              active ? "text-teal" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <span className="relative inline-flex size-6 shrink-0 items-center justify-center">
              <AppIcon icon={item.icon} size="xl" tone={active ? "teal" : "muted"} />
              {item.badge === "squad" ? (
                <SquadDockBadge
                  state={squadDock}
                  className="absolute -right-6 -top-3 flex min-h-[22px] min-w-[22px] items-center justify-center rounded-full border border-border bg-pink px-1 text-base font-bold text-pink-foreground"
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
