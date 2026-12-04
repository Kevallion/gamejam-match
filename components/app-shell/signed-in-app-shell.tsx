"use client"

import type { ReactNode } from "react"
import { AppShell, type AppShellAccount } from "@/components/app-shell/app-shell"
import { AppShellProvider } from "@/components/app-shell/app-shell-context"
import { NotificationsScope, useNotifications } from "@/hooks/use-notifications"
import { useAvailabilityCount } from "@/hooks/use-availability-count"

type SignedInAppShellProps = {
  account: AppShellAccount
  /** Active availability posts counted on the server for the first paint. */
  availabilityCount?: number
  children: ReactNode
}

/** Client wrapper: notifications + persistent bento hotbar for every signed-in app route. */
export function SignedInAppShell({ account, availabilityCount: initialAvailabilityCount = 0, children }: SignedInAppShellProps) {
  const availabilityCount = useAvailabilityCount(account.userId, initialAvailabilityCount)
  const {
    notifications,
    unreadCount,
    loading,
    refetch,
    dismissNotification,
    markAllAsRead,
  } = useNotifications(account.userId)

  return (
    <AppShellProvider>
      <NotificationsScope
        value={{
          notifications,
          unreadCount,
          loading,
          refetch,
          dismissNotification,
          markAllAsRead,
        }}
      >
        <AppShell
          account={account}
          inboxCount={unreadCount}
          availabilityCount={availabilityCount}
          notifications={notifications}
          unreadCount={unreadCount}
          notifLoading={loading}
          onMarkRead={(id) => void dismissNotification(id)}
          onMarkAllRead={() => void markAllAsRead()}
          onRefetchNotifications={() => void refetch()}
        >
          {children}
        </AppShell>
      </NotificationsScope>
    </AppShellProvider>
  )
}
