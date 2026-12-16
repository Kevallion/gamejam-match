'use client'

import { Button } from '@/components/ui/button'
import { usePushNotifications } from '@/hooks/use-push-notifications'
import { AppIcon } from '@/components/ui/app-icon'
import { ICON } from '@/lib/icons'

export function PushNotificationManager() {
  const { permission, activate, isActivating, error } = usePushNotifications()

  return (
    <div className="flex flex-col gap-2">
      <Button
        variant="outline"
        onClick={activate}
        disabled={isActivating || permission === 'granted'}
        className="min-h-11 gap-2 text-base"
      >
        <AppIcon icon={ICON.notifications} size="md" />
        {isActivating
          ? 'Activating…'
          : permission === 'granted'
            ? 'Notifications enabled'
            : 'Enable notifications'}
      </Button>
      {error && (
        <p className="text-xs text-muted-foreground">{error}</p>
      )}
    </div>
  )
}
