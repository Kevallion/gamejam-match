import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8')

const sw = read('public/sw.js')
const offlineHtml = read('public/offline.html')
const register = read('components/pwa/service-worker-register.tsx')
const layout = read('app/layout.tsx')
const nextConfig = read('next.config.ts')
const pushHook = read('hooks/use-push-notifications.ts')
const pushManager = read('components/push-notification-manager.tsx')
const pushActions = read('app/actions/push-actions.ts')

const checks = [
  [
    'sw.js registers install, activate, fetch, push and notificationclick',
    () => {
      for (const evt of ['install', 'activate', 'fetch', 'push', 'notificationclick']) {
        assert.match(sw, new RegExp(`addEventListener\\('${evt}'`))
      }
    },
  ],
  [
    'sw.js install precaches /offline.html and PWA icons in v2 cache and calls skipWaiting',
    () => {
      assert.match(sw, /OFFLINE_CACHE\s*=\s*'gjc-offline-v2'/)
      assert.match(sw, /STATIC_CACHE\s*=\s*'gjc-static-v2'/)
      assert.match(sw, /OFFLINE_URL\s*=\s*'\/offline\.html'/)
      assert.match(sw, /'\/icons\/icon-192\.png'/)
      assert.match(sw, /'\/icons\/badge-96\.png'/)
      assert.match(sw, /cache\.addAll\(PRECACHE_URLS\)/)
      assert.match(sw, /self\.skipWaiting\(\)/)
    },
  ],
  [
    'sw.js activate removes outdated gjc-* caches and claims clients',
    () => {
      assert.match(sw, /caches\s*\.keys\(\)/)
      assert.match(sw, /caches\.delete\(key\)/)
      assert.match(sw, /self\.clients\.claim\(\)/)
    },
  ],
  [
    'sw.js fetch handles navigate and RSC offline fallback with all exclusions intact',
    () => {
      assert.match(sw, /request\.method !== 'GET'/)
      assert.match(sw, /url\.origin !== self\.location\.origin/)
      assert.match(sw, /\.supabase\.co/)
      assert.match(sw, /\/api\//)
      assert.match(sw, /\/auth\//)
      assert.match(sw, /Next-Action/)
      assert.match(sw, /request\.headers\.has\('RSC'\)/)
      assert.match(sw, /url\.searchParams\.has\('_rsc'\)/)
      assert.match(sw, /request\.mode === 'navigate'/)
      assert.match(sw, /networkFirstWithOfflineFallback/)
      assert.match(sw, /rscNetworkFirstWithMpaFallback/)
      assert.match(sw, /cache\.match\(OFFLINE_URL\)/)
    },
  ],
  [
    'sw.js static cache is limited to /_next/static/ and /icons/',
    () => {
      assert.match(sw, /url\.pathname\.startsWith\('\/_next\/static\/'\)/)
      assert.match(sw, /url\.pathname\.startsWith\('\/icons\/'\)/)
    },
  ],
  [
    'sw.js push notifications use PWA icons',
    () => {
      assert.match(sw, /icon:\s*payload\.icon \|\| '\/icons\/icon-192\.png'/)
      assert.match(sw, /badge:\s*payload\.badge \|\| '\/icons\/badge-96\.png'/)
    },
  ],
  [
    'ServiceWorkerRegister registers /sw.js on load without asking notification permission',
    () => {
      assert.match(register, /process\.env\.NODE_ENV !== "production"/)
      assert.ok(register.includes('"serviceWorker" in navigator'))
      assert.match(register, /navigator\.serviceWorker\.register\(SW_PATH,\s*\{\s*scope:\s*"\/"\s*\}\)/)
      assert.doesNotMatch(register, /Notification\.requestPermission/)
      assert.match(layout, /import \{ ServiceWorkerRegister \} from '@\/components\/pwa\/service-worker-register'/)
      assert.match(layout, /<ServiceWorkerRegister \/>/)
    },
  ],
  [
    'existing push flow registers /sw.js and verifies getSubscription',
    () => {
      assert.match(pushHook, /const SW_PATH = '\/sw\.js'/)
      assert.match(pushHook, /navigator\.serviceWorker\.register\(SW_PATH/)
      assert.match(pushHook, /pushManager\.getSubscription\(\)/)
      assert.match(pushActions, /export async function hasPushSubscription/)
      assert.match(pushManager, /isSubscribed/)
    },
  ],
  [
    'next.config.ts serves /sw.js with no-cache headers and CSP allows same-origin workers',
    () => {
      assert.match(nextConfig, /source:\s*"\/sw\.js"/)
      assert.match(nextConfig, /no-cache, no-store, must-revalidate/)
      assert.match(nextConfig, /Service-Worker-Allowed/)
      assert.match(nextConfig, /default-src 'self'/)
    },
  ],
  [
    'PWA files contain no em-dash, en-dash, or Sparkles',
    () => {
      for (const [name, content] of [
        ['public/sw.js', sw],
        ['public/offline.html', offlineHtml],
        ['components/pwa/service-worker-register.tsx', register],
        ['components/push-notification-manager.tsx', pushManager],
      ]) {
        assert.doesNotMatch(content, /[\u2013\u2014]/, `${name} contains em/en dash`)
        assert.doesNotMatch(content, /Sparkles/, `${name} contains Sparkles`)
      }
    },
  ],
]

let failed = 0
for (const [name, fn] of checks) {
  try {
    fn()
    console.log(`PASS: ${name}`)
  } catch (err) {
    failed += 1
    console.error(`FAIL: ${name}\n  ${err instanceof Error ? err.message : String(err)}`)
  }
}

if (failed > 0) {
  process.exit(1)
}
console.log(`\nAll ${checks.length} PWA-2 checks passed.`)