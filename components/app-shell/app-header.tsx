"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useRef, useState } from "react"
import { useTheme } from "next-themes"
import { AppSearch } from "@/components/app-shell/app-search"
import { CreateSheet } from "@/components/app-shell/create-sheet"
import { SHELL_NAV, dashboardHref, shellNavActiveId } from "@/components/app-shell/nav-config"
import { SquadDockBadge, useSquadDock } from "@/components/app-shell/squad-dock"
import { AppIcon } from "@/components/ui/app-icon"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { NotificationsPanel } from "@/components/notifications-panel"
import { SupportNavbarPopover } from "@/components/support-navbar-popover"
import { UserAvatar } from "@/components/user-avatar"
import type { NormalizedNotificationRow } from "@/hooks/use-notifications"
import { useSignOut } from "@/hooks/use-sign-out"
import { ICON } from "@/lib/icons"
import { cn } from "@/lib/utils"

type AppHeaderProps = {
  title: string
  subtitle?: string | null
  /** Greeting mode for Home on mobile */
  greetingName?: string | null
  hideGreetingDesktop?: boolean
  /** True when the page renders its own h1: the hidden bar title is then a plain paragraph (one h1 per page). */
  pageOwnsHeading?: boolean
  levelLabel?: string | null
  /** Shown under the name in the account menu. */
  accountLevelLabel?: string | null
  avatarUrl?: string | null
  /** Stable name for the avatar fallback (never the page title). */
  displayName?: string | null
  userId?: string | null
  meHubHref?: string | null
  availabilityCount?: number
  notifications: NormalizedNotificationRow[]
  unreadCount: number
  notifLoading: boolean
  onMarkRead: (id: string) => void
  onMarkAllRead: () => void
  onRefetch?: () => void
  className?: string
}

const MENU_ITEM =
  "flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 text-base font-bold text-foreground"

function AccountMenu({
  userId,
  displayName,
  avatarUrl,
  levelLabel,
  meHubHref,
}: {
  userId?: string | null
  displayName: string
  avatarUrl?: string | null
  levelLabel?: string | null
  meHubHref?: string | null
}) {
  const { theme, setTheme, resolvedTheme } = useTheme()
  const { signOut, pending } = useSignOut()
  const current = theme === "system" ? resolvedTheme : theme
  const isLight = current === "light"
  const items: { label: string; href: string; icon: typeof ICON.jammer }[] = [
    ...(userId ? [{ label: "My profile", href: `/jammer/${userId}`, icon: ICON.jammer }] : []),
    { label: "Dashboard", href: dashboardHref("squads"), icon: ICON.dashboard },
    { label: "Inbox", href: dashboardHref("inbox"), icon: ICON.applications },
    { label: "My posts", href: dashboardHref("availability"), icon: ICON.available },
    { label: "Rewards", href: dashboardHref("achievements"), icon: ICON.achievement },
    { label: "Settings", href: dashboardHref("settings"), icon: ICON.settings },
    ...(meHubHref ? [{ label: "Me", href: meHubHref, icon: ICON.jammer }] : []),
    { label: "How it works", href: "/showcase", icon: ICON.recommended },
  ]

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="flex size-11 shrink-0 items-center justify-center rounded-[14px]"
          aria-label={`Account menu: ${displayName}`}
        >
          <UserAvatar
            src={avatarUrl ?? null}
            fallbackName={displayName}
            size="md"
            className="size-9 rounded-[14px] border-2 border-[var(--neo-shadow)]"
          />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="w-64 rounded-xl border border-border bg-card p-2 shadow-none">
        <div className="px-3 py-2">
          <p className="truncate text-base font-extrabold text-foreground">{displayName}</p>
          {levelLabel ? <p className="truncate text-base text-muted-foreground">{levelLabel}</p> : null}
        </div>
        <DropdownMenuSeparator />
        {items.map((item) => (
          <DropdownMenuItem key={item.label} asChild className={MENU_ITEM}>
            <Link href={item.href} prefetch={false}>
              <AppIcon icon={item.icon} size="lg" tone="muted" />
              {item.label}
            </Link>
          </DropdownMenuItem>
        ))}
        <DropdownMenuItem
          className={MENU_ITEM}
          onSelect={(event) => {
            event.preventDefault()
            setTheme(isLight ? "dark" : "light")
          }}
        >
          <AppIcon icon={ICON.settings} size="lg" tone="muted" />
          {isLight ? "Dark theme" : "Light theme"}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className={MENU_ITEM}
          disabled={pending !== null}
          onSelect={() => void signOut("local")}
        >
          <AppIcon icon={ICON.signOut} size="lg" tone="muted" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * INT-1: v4 top bar.
 * Desktop (901+): logo tile + wordmark, Home / Dashboard / Explore / Squad, search, pink Create, support, bell, account menu.
 * 901–1279: the search field becomes a search icon and the wordmark is hidden (mockup v4 fix for the 1024 overflow).
 * Below 901: mobile header (logo tile, search icon, Create icon, support, bell, avatar); main navigation moves to the floating tab bar.
 */
export function AppHeader({
  title,
  greetingName,
  pageOwnsHeading = false,
  accountLevelLabel,
  avatarUrl,
  displayName,
  userId,
  meHubHref,
  availabilityCount = 0,
  notifications,
  unreadCount,
  notifLoading,
  onMarkRead,
  onMarkAllRead,
  onRefetch,
  className,
}: AppHeaderProps) {
  const pathname = usePathname()
  const activeId = shellNavActiveId(pathname)
  const squadDock = useSquadDock(userId ?? undefined)
  const avatarFallback = displayName?.trim() || greetingName?.trim() || "Jammer"
  const TitleTag = pageOwnsHeading ? "p" : "h1"
  const [createOpen, setCreateOpen] = useState(false)
  const createTriggerRef = useRef<HTMLButtonElement>(null)

  const bell = (
    <button
      type="button"
      className="relative grid size-11 shrink-0 place-items-center rounded-xl border border-border bg-background text-foreground transition-colors hover:border-teal motion-reduce:transition-none"
      aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
    >
      <AppIcon icon={ICON.notifications} size="lg" />
      {unreadCount > 0 ? (
        <span className="absolute -right-2 -top-2 flex min-h-6 min-w-6 items-center justify-center rounded-full border-2 border-card bg-peach px-1 text-base font-extrabold leading-none tabular-nums text-[oklch(0.22_0.04_55)]">
          {unreadCount > 9 ? "9+" : unreadCount}
        </span>
      ) : null}
    </button>
  )

  const notifProps = {
    notifications,
    unreadCount,
    loading: notifLoading,
    onMarkRead,
    onMarkAllRead,
    onOpenChange: (open: boolean) => open && onRefetch?.(),
  }

  return (
    <header
      className={cn(
        "app-topbar sticky top-0 z-30 border-b border-border bg-card",
        "pt-[env(safe-area-inset-top,0px)]",
        className,
      )}
    >
      <div className="relative mx-auto flex min-h-16 w-full max-w-7xl items-center gap-2 px-4 py-2 min-[901px]:gap-3 min-[901px]:px-4 min-[901px]:py-2 lg:px-6 xl:gap-4">
        <Link
          href="/"
          className="flex min-h-11 shrink-0 items-center gap-2 rounded-xl"
          aria-label="GameJamCrew home"
        >
          <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-border bg-primary text-primary-foreground">
            <AppIcon icon={ICON.jam} size="xl" className="text-primary-foreground" />
          </span>
          <span
            className="hidden truncate font-display text-lg font-extrabold tracking-tight min-[901px]:max-[1279px]:hidden min-[1280px]:inline"
            translate="no"
          >
            GameJamCrew
          </span>
        </Link>

        {/* The page title stays the document heading where the page has none; the v4 bar shows navigation instead. */}
        <TitleTag className="sr-only">{title}</TitleTag>

        <nav aria-label="Main" className="ml-2 hidden items-center gap-2 min-[901px]:flex">
          {SHELL_NAV.map((item) => {
            const active = activeId === item.id
            return (
              <Link
                key={item.id}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative inline-flex min-h-11 items-center gap-2 rounded-xl border px-3 text-base font-extrabold transition-colors motion-reduce:transition-none xl:px-4",
                  active
                    ? "border-teal/55 bg-teal/15 text-teal"
                    : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
                )}
              >
                <AppIcon icon={item.icon} size="lg" tone={active ? "teal" : undefined} />
                <span>{item.label}</span>
                {item.badge === "squad" ? <SquadDockBadge state={squadDock} className="absolute -right-5 -top-4 flex min-h-[22px] min-w-[22px] items-center justify-center rounded-full border border-border bg-pink px-1 text-base font-bold text-pink-foreground" /> : null}
              </Link>
            )
          })}
        </nav>

        <div className="ml-auto flex min-w-0 shrink-0 items-center gap-2">
          <div className="hidden xl:block">
            <AppSearch variant="desktop" className="w-60 flex-none" />
          </div>
          <AppSearch
            variant="mobile"
            className="[&_button]:border [&_button]:border-border [&_button]:bg-background [&_button]:text-foreground"
          />

          <button
            ref={createTriggerRef}
            type="button"
            onClick={(event) => {
              createTriggerRef.current = event.currentTarget
              setCreateOpen(true)
            }}
            aria-label="Create"
            aria-haspopup="dialog"
            aria-expanded={createOpen}
            className="inline-flex size-11 shrink-0 items-center justify-center gap-2 rounded-xl border-2 border-[var(--neo-shadow)] bg-pink text-base font-extrabold text-pink-foreground transition-opacity hover:opacity-90 motion-reduce:transition-none min-[901px]:w-auto min-[901px]:px-4"
          >
            <AppIcon icon={ICON.create} size="xl" className="text-pink-foreground" />
            <span className="hidden min-[901px]:inline">Create</span>
          </button>

          <SupportNavbarPopover className="size-11 rounded-xl" />

          <div className="md:hidden">
            <NotificationsPanel variant="mobile" {...notifProps}>
              {bell}
            </NotificationsPanel>
          </div>
          <div className="hidden md:block lg:hidden">
            <NotificationsPanel variant="tablet" {...notifProps}>
              {bell}
            </NotificationsPanel>
          </div>
          <div className="hidden lg:block">
            <NotificationsPanel variant="desktop" {...notifProps}>
              {bell}
            </NotificationsPanel>
          </div>

          <AccountMenu
            userId={userId}
            displayName={avatarFallback}
            avatarUrl={avatarUrl}
            levelLabel={accountLevelLabel}
            meHubHref={meHubHref}
          />
        </div>
      </div>

      <CreateSheet
        open={createOpen}
        onOpenChange={setCreateOpen}
        availabilityCount={availabilityCount}
        triggerRef={createTriggerRef}
      />
    </header>
  )
}
