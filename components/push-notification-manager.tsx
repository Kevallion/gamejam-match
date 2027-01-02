'use client'

import { Button } from '@/components/ui/button'
import { usePushNotifications } from '@/hooks/use-push-notifications'
import { AppIcon } from '@/components/ui/app-icon'
import { ICON } from '@/lib/icons'

export function PushNotificationManager() {
  const {
    isSubscribed,
    isPermissionGrantedWithoutSubscription,
    isCheckingSubscription,
    activate,
    isActivating,
    error,
  } = usePushNotifications()

  const label = isActivating
    ? 'Activating...'
    : isCheckingSubscription
      ? 'Checking notifications...'
      : isSubscribed
        ? 'Notifications enabled'
        : isPermissionGrantedWithoutSubscription
          ? 'Re-enable notifications'
          : 'Enable notifications'

  return (
    <div className="flex flex-col gap-2">
      <Button
        variant="outline"
        onClick={activate}
        disabled={isActivating || isCheckingSubscription || isSubscribed}
        className="min-h-11 gap-2 text-base"
      >
        <AppIcon icon={ICON.notifications} size="md" />
        {label}
      </Button>
      {isPermissionGrantedWithoutSubscription && !error && (
        <p className="text-xs text-muted-foreground">
          Notifications are allowed but not active on this device.
        </p>
      )}
      {error && (
        <p className="text-xs text-muted-foreground">{error}</p>
      )}
    </div>
  )
}