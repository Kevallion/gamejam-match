// GameJamCrew service worker: PWA offline fallback, immutable static asset cache, and Web Push.

const OFFLINE_CACHE = 'gjc-offline-v3'
const STATIC_CACHE = 'gjc-static-v2'
const CACHE_PREFIX = 'gjc-'
const OFFLINE_URL = '/offline.html'
const PRECACHE_URLS = [
  OFFLINE_URL,
  '/icons/icon-192.png',
  '/icons/badge-96.png',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(OFFLINE_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  const validCaches = new Set([OFFLINE_CACHE, STATIC_CACHE])
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && !validCaches.has(key))
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

function isSupabaseOrigin(url) {
  return (
    url.hostname.endsWith('.supabase.co') ||
    url.hostname.endsWith('.supabase.in')
  )
}

function isExcludedRequest(request, url) {
  if (request.method !== 'GET') return true
  if (url.origin !== self.location.origin) return true
  if (isSupabaseOrigin(url)) return true
  if (url.pathname.startsWith('/api/')) return true
  if (url.pathname.startsWith('/auth/')) return true
  if (request.headers.has('Next-Action')) return true
  return false
}

function isRscRequest(request, url) {
  return request.headers.has('RSC') || url.searchParams.has('_rsc')
}

function isPrefetchRequest(request) {
  return (
    request.headers.has('Next-Router-Prefetch') ||
    request.headers.get('Purpose') === 'prefetch'
  )
}

function isStaticAsset(url) {
  return (
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/icons/')
  )
}

async function getOfflineHtmlResponse() {
  const cache = await caches.open(OFFLINE_CACHE)
  const cached = await cache.match(OFFLINE_URL)
  if (cached) {
    return new Response(await cached.arrayBuffer(), {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    })
  }
  return new Response('Offline', {
    status: 503,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  })
}

async function networkFirstWithOfflineFallback(request) {
  try {
    return await fetch(request)
  } catch {
    return getOfflineHtmlResponse()
  }
}

async function rscNetworkFirstWithMpaFallback(request) {
  try {
    return await fetch(request)
  } catch {
    // Next.js App Router falls back to a full MPA navigation when an RSC fetch
    // resolves with a non-RSC content-type (text/html instead of text/x-component).
    // That full navigation then hits networkFirstWithOfflineFallback and renders
    // /offline.html without triggering a client-side Application error.
    return getOfflineHtmlResponse()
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
  const { request } = event
  let url
  try {
    url = new URL(request.url)
  } catch {
    return
  }

  if (isExcludedRequest(request, url)) return

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstWithOfflineFallback(request))
    return
  }

  if (isRscRequest(request, url)) {
    if (isPrefetchRequest(request)) return
    event.respondWith(rscNetworkFirstWithMpaFallback(request))
    return
  }

  if (isStaticAsset(url)) {
    event.respondWith(cacheFirstStatic(request))
  }
})

self.addEventListener('push', (event) => {
  if (!event.data) return

  let payload
  try {
    payload = event.data.json()
  } catch {
    payload = { title: 'GameJamCrew', body: event.data.text() }
  }

  const title = payload.title || 'GameJamCrew'
  const options = {
    body: payload.body || '',
    icon: payload.icon || '/icons/icon-192.png',
    badge: payload.badge || '/icons/badge-96.png',
    data: {
      url: payload.url || '/',
    },
    tag: payload.tag || 'gamejam-notification',
    renotify: true,
  }

  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()

  const url = event.notification.data?.url || '/'

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          client.navigate(url)
          return client.focus()
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(url)
      }
    }),
  )
})