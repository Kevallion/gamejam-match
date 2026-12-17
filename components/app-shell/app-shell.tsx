"use client"

import type { ReactNode } from "react"
import { usePathname, useSearchParams } from "next/navigation"
import { AppHeader } from "@/components/app-shell/app-header"
import { MeHub } from "@/components/app-shell/me-hub"
import {
  isDashboardPath,
  sectionTitleForPath,
  tabFromPathname,
} from "@/components/app-shell/nav-config"
import { ShellTabBar } from "@/components/app-shell/shell-tab-bar"
import { BENTO_HOTBAR_OFFSET_CLASS } from "@/components/dashboard/bento-hotbar"
import type { NormalizedNotificationRow } from "@/hooks/use-notifications"
import { levelFromTotalXp } from "@/lib/gamification-level"
import { cn } from "@/lib/utils"

export type AppShellAccount = {
  userId: string
  displayName: string
  avatarUrl?: string | null
  xp?: number
  currentTitle?: string | null
}

type AppShellProps = {
  account: AppShellAccount
  children: ReactNode
  inboxCount?: number
  availabilityCount?: number
  notifications: NormalizedNotificationRow[]
  unreadCount: number
  notifLoading: boolean
  onMarkRead: (id: string) => void
  onMarkAllRead: () => void
  onRefetchNotifications?: () => void
  /** When true, render Me hub instead of children on mobile hub route. */
  showMeHub?: boolean
  className?: string
}

/**
 * INT-1: v4 shell. Top bar with Home / Dashboard / Explore / Squad on desktop (901+),
 * mobile floating tab bar below 901. The Bento hotbar dock is no longer rendered.
 * Legacy AppSidebar / NavRail / MobileTabBar / BentoHotbar remain in the codebase unused by this shell.
 */
export function AppShell({
  account,
  children,
  availabilityCount = 0,
  notifications,
  unreadCount,
  notifLoading,
  onMarkRead,
  onMarkAllRead,
  onRefetchNotifications,
  showMeHub,
  className,
}: AppShellProps) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const tab = tabFromPathname(pathname, searchParams.toString())
  const hubMe = showMeHub ?? searchParams.get("hub") === "me"
  const title = sectionTitleForPath(pathname, searchParams.toString())
  const xp = account.xp ?? 0
  const level = levelFromTotalXp(xp)
  const levelLabel = `Lvl ${level} · ${account.currentTitle?.trim() || "Rookie Jammer"}`
  const isHomeGreeting = !hubMe && tab === "squads" && isDashboardPath(pathname)
  // These routes (and the Bento home greeting) render their own h1, so the bar title must not be a second one.
  // INT-5: the v4 account pages (Inbox, My posts, Rewards, Settings) render their own h1 too.
  // INT-6: /create-profile (onboarding) renders its own h1.
  const accountPageOwnsHeading =
    !hubMe &&
    isDashboardPath(pathname) &&
    ["inbox", "availability", "achievements", "settings"].includes(searchParams.get("tab") ?? "")
  // INT-7: the v4 signed-in home (`/`, served by /home) renders its own h1.
  const pageOwnsHeading =
    isHomeGreeting ||
    accountPageOwnsHeading ||
    pathname === "/" ||
    pathname === "/home" ||
    /^\/(create-team|create-profile|teams\/[^/]+|jammer\/[^/]+|invitation\/[^/]+|sync-jams|showcase)(\/|$)/.test(pathname)

  return (
    <div
      className={cn(
        "app-shell flex min-h-dvh min-w-0 flex-col bg-background",
        className,
      )}
    >
      <AppHeader
        title={title}
        greetingName={isHomeGreeting ? account.displayName : null}
        hideGreetingDesktop={isHomeGreeting}
        pageOwnsHeading={pageOwnsHeading}
        levelLabel={isHomeGreeting ? levelLabel : null}
        accountLevelLabel={`${account.currentTitle?.trim() || "Rookie Jammer"} · Level ${level}`}
        availabilityCount={availabilityCount}
        avatarUrl={account.avatarUrl}
        displayName={account.displayName}
        userId={account.userId}
        meHubHref="/dashboard?hub=me"
        notifications={notifications}
        unreadCount={unreadCount}
        notifLoading={notifLoading}
        onMarkRead={onMarkRead}
        onMarkAllRead={onMarkAllRead}
        onRefetch={onRefetchNotifications}
      />

      <main
        id="main-content"
        tabIndex={-1}
        className={cn(
          "mx-auto flex w-full min-w-0 max-w-7xl flex-1 flex-col px-4 lg:px-6 xl:px-10",
          BENTO_HOTBAR_OFFSET_CLASS,
        )}
      >
        {hubMe ? (
          <div className="min-w-0 flex-1 py-4">
            <MeHub
              userId={account.userId}
              displayName={account.displayName}
              avatarUrl={account.avatarUrl}
              xp={xp}
              currentTitle={account.currentTitle}
              availabilityCount={availabilityCount}
            />
          </div>
        ) : (
          <div className="min-w-0 flex-1 py-3 md:py-4">{children}</div>
        )}
        <div className="app-shell-hotbar-spacer" aria-hidden />
      </main>

      <ShellTabBar userId={account.userId} />
    </div>
  )
}
