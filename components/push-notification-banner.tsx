'use client'

import { Bell } from 'lucide-react'
import { IconTile } from '@/components/ui/app-icon'
import { Button } from '@/components/ui/button'
import { usePushNotifications } from '@/hooks/use-push-notifications'

export function PushNotificationBanner() {
  const { permission, activate, isActivating } = usePushNotifications()

  if (permission !== 'default') return null

  return (
    <div className="mb-8 overflow-hidden rounded-2xl border-2 border-teal/30 bg-teal/5 shadow-[3px_3px_0_0_var(--neo-shadow)]">
      <div className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-4">
          <IconTile icon={Bell} tone="teal" />
          <div>
            <p className="font-medium text-foreground">
              Don&apos;t miss any Jam opportunity!
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Enable notifications to be alerted immediately about your applications and messages.
            </p>
          </div>
        </div>
        <Button
          onClick={activate}
          disabled={isActivating}
          className="shrink-0 gap-2 bg-teal text-teal-foreground hover:bg-teal/90"
        >
          <Bell className="size-4" />
          {isActivating ? 'Activating…' : 'Enable notifications'}
        </Button>
      </div>
    </div>
  )
}
