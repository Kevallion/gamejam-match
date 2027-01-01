'use client'

import { useState, useEffect, useCallback } from 'react'
import { hasPushSubscription, savePushSubscription } from '@/app/actions/push-actions'

const SW_PATH = '/sw.js'

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const outputArray = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

export type PushPermission = 'default' | 'granted' | 'denied' | 'unsupported' | null

export function usePushNotifications() {
  const [permission, setPermission] = useState<PushPermission>(null)
  const [hasSubscription, setHasSubscription] = useState<boolean | null>(null)
  const [isActivating, setIsActivating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (typeof window === 'undefined') return
    if (!('Notification' in window)) {
      setPermission('unsupported')
      setHasSubscription(false)
      return
    }

    const currentPermission = Notification.permission as PushPermission
    setPermission(currentPermission)

    if (currentPermission !== 'granted') {
      setHasSubscription(false)
      return
    }

    if (!('serviceWorker' in navigator)) {
      setHasSubscription(false)
      return
    }

    let cancelled = false

    const checkSubscription = async () => {
      try {
        const directReg = await navigator.serviceWorker.getRegistration('/')
        const registration =
          directReg ?? (await navigator.serviceWorker.getRegistrations())[0]

        if (!registration || !('pushManager' in registration)) {
          if (!cancelled) setHasSubscription(false)
          return
        }

        const subscription = await registration.pushManager.getSubscription()
        if (!subscription?.endpoint) {
          if (!cancelled) setHasSubscription(false)
          return
        }

        const serverCheck = await hasPushSubscription(subscription.endpoint)
        if (!cancelled) {
          setHasSubscription(Boolean(serverCheck?.subscribed))
        }
      } catch (err) {
        console.warn('Push subscription check failed:', err)
        if (!cancelled) setHasSubscription(false)
      }
    }

    void checkSubscription()

    return () => {
      cancelled = true
    }
  }, [])

  const activate = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setError('Notifications are not supported by this browser.')
      return
    }

    if (!('serviceWorker' in navigator)) {
      setError('Service workers are not supported by this browser.')
      return
    }

    setIsActivating(true)
    setError(null)

    try {
      const result = await Notification.requestPermission()
      setPermission(result as PushPermission)

      if (result !== 'granted') {
        setHasSubscription(false)
        setError('Permission denied. You will not receive push notifications.')
        setIsActivating(false)
        return
      }

      const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
      if (!vapidPublicKey) {
        setHasSubscription(false)
        setError('VAPID key missing. Please contact the administrator.')
        setIsActivating(false)
        return
      }

      await navigator.serviceWorker.register(SW_PATH, { scope: '/' })
      const readyRegistration = await navigator.serviceWorker.ready

      const existingSubscription =
        await readyRegistration.pushManager.getSubscription()
      const subscription =
        existingSubscription ??
        (await readyRegistration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) as BufferSource,
        }))

      const subscriptionJson = subscription.toJSON()
      const saveResult = await savePushSubscription({
        endpoint: subscriptionJson.endpoint!,
        keys: {
          p256dh: subscriptionJson.keys?.p256dh ?? '',
          auth: subscriptionJson.keys?.auth ?? '',
        },
      })

      if (saveResult?.error) {
        setHasSubscription(false)
        setError(saveResult.error)
      } else {
        setHasSubscription(true)
      }
    } catch (err) {
      console.error('Push subscription error:', err)
      setHasSubscription(false)
      setError(err instanceof Error ? err.message : 'Error while activating.')
    } finally {
      setIsActivating(false)
    }
  }, [])

  const isSubscribed = permission === 'granted' && hasSubscription === true
  const isPermissionGrantedWithoutSubscription =
    permission === 'granted' && hasSubscription === false
  const isCheckingSubscription =
    permission === 'granted' && hasSubscription === null

  return {
    permission,
    hasSubscription,
    isSubscribed,
    isPermissionGrantedWithoutSubscription,
    isCheckingSubscription,
    activate,
    isActivating,
    error,
  }
}