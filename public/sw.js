/**
 * Service Worker for GameJamCrew.
 * - Web Push notifications (push, notificationclick).
 * - PWA-2: precaches the /offline fallback page and serves it when a page
 *   navigation fails because the network is unavailable.
 */

const OFFLINE_CACHE = 'gjc-offline-v1'
const STATIC_CACHE = 'gjc-static-v1'
const CURRENT_CACHES = [OFFLINE_CACHE, STATIC_CACHE]
const OFFLINE_URL = '/offline'
const PRECACHE_URLS = [OFFLINE_URL, '/icons/icon-192.png', '/icons/badge-96.png']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(OFFLINE_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => name.startsWith('gjc-') && !CURRENT_CACHES.includes(name))
            .map((name) => caches.delete(name))
        )
      )
      .then(() => self.clients.claim())
  )
})

function isSupabaseUrl(url) {
  return /(^|\.)supabase\.co$/i.test(url.hostname)
}

function isExcludedPath(pathname) {
  return (
    pathname === '/api' ||
    pathname.startsWith('/api/') ||
    pathname === '/auth' ||
    pathname.startsWith('/auth/')
  )
}

function isStaticAssetPath(pathname) {
  return pathname.startsWith('/_next/static/') || pathname.startsWith('/icons/')
}

function isNavigationRequest(request, url) {
  if (request.method !== 'GET') return false
  if (request.mode !== 'navigate') return false
  if (url.origin !== self.location.origin) return false
  if (isSupabaseUrl(url)) return false
  if (isExcludedPath(url.pathname)) return false
  if (request.headers.has('Next-Action')) return false
  if (request.headers.has('RSC') || url.searchParams.has('_rsc')) return false
  return true
}

async function networkFirstWithOfflineFallback(request) {
  try {
    return await fetch(request)
  } catch {
    const cache = await caches.open(OFFLINE_CACHE)
    const cached = await cache.match(OFFLINE_URL)
    return cached || Response.error()
  }
}

async function cacheFirstStatic(request) {
  const cache = await caches.open(STATIC_CACHE)
  const cached = await cache.match(request)
  if (cached) return cached
  const response = await fetch(request)
  if (response && response.ok && response.type === 'basic') {
    cache.put(request, response.clone()).catch(() => {})
  }
  return response
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return

  let url
  try {
    url = new URL(request.url)
  } catch {
    return
  }
  if (url.origin !== self.location.origin || isSupabaseUrl(url)) return

  if (isNavigationRequest(request, url)) {
    event.respondWith(networkFirstWithOfflineFallback(request))
    return
  }

  if (request.mode !== 'navigate' && isStaticAssetPath(url.pathname) && !request.headers.has('Next-Action')) {
    event.respondWith(cacheFirstStatic(request))
  }
})

self.addEventListener('push', (event) => {
  if (!event.data) return

  let data
  try {
    data = event.data.json()
  } catch {
    data = { title: 'GameJamCrew', message: event.data.text(), link: '/' }
  }

  const title = data.title || 'GameJamCrew'
  const options = {
    body: data.message || data.body || 'New notification',
    icon: '/icons/icon-192.png',
    badge: '/icons/badge-96.png',
    data: {
      url: data.link || '/',
      ...data,
    },
  }

  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()

  const url = event.notification.data?.url || '/'

  event.waitUntil(
    clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url.includes(self.location.origin) && 'focus' in client) {
            client.navigate(url)
            return client.focus()
          }
        }
        if (clients.openWindow) {
          return clients.openWindow(self.location.origin + (url.startsWith('/') ? url : '/' + url))
        }
      })
  )
})
