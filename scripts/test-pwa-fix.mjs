import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8')

const offlineHtml = read('public/offline.html')
const sw = read('public/sw.js')
const proxyTs = read('proxy.ts')
const pushHook = read('hooks/use-push-notifications.ts')
const pushManager = read('components/push-notification-manager.tsx')
const pushActions = read('app/actions/push-actions.ts')

const checks = [
  [
    'Finding 2: public/offline.html is standalone with zero <script> tags and plain reload/home links',
    () => {
      assert.doesNotMatch(offlineHtml, /<script\b/i, 'offline.html must not contain any <script> tag')
      assert.match(offlineHtml, /<style>[\s\S]*<\/style>/)
      assert.match(offlineHtml, /prefers-color-scheme:\s*light/)
      assert.match(offlineHtml, /font-family:\s*"Nunito"/)
      assert.match(offlineHtml, /font-size:\s*16px/)
      assert.match(offlineHtml, /min-height:\s*48px/)
      assert.match(offlineHtml, /<a[^>]*href=""[^>]*>Try again<\/a>/)
      assert.match(offlineHtml, /<a[^>]*href="\/"[^>]*>Go to home page<\/a>/)
      assert.doesNotMatch(offlineHtml, /[\u2013\u2014]/)
      assert.doesNotMatch(offlineHtml, /Sparkles/)
    },
  ],
  [
    'Finding 1: sw.js precaches /offline.html in v2 cache and handles both navigate and RSC offline fallback',
    () => {
      assert.match(sw, /OFFLINE_CACHE\s*=\s*'gjc-offline-v2'/)
      assert.match(sw, /STATIC_CACHE\s*=\s*'gjc-static-v2'/)
      assert.match(sw, /OFFLINE_URL\s*=\s*'\/offline\.html'/)
      assert.match(sw, /function isRscRequest\(request, url\)/)
      assert.match(sw, /function isPrefetchRequest\(request\)/)
      assert.match(sw, /Next-Router-Prefetch/)
      assert.match(sw, /if \(isRscRequest\(request, url\)\)/)
      assert.match(sw, /rscNetworkFirstWithMpaFallback\(request\)/)
      assert.match(sw, /'Content-Type': 'text\/html; charset=utf-8'/)
      // RSC payloads are never written to any cache
      const rscFnMatch = sw.match(/async function rscNetworkFirstWithMpaFallback[\s\S]*?\n\}/)
      assert.ok(rscFnMatch, 'rscNetworkFirstWithMpaFallback must exist')
      assert.doesNotMatch(rscFnMatch[0], /cache\.put/)
    },
  ],
  [
    'Exclusions remain intact in sw.js and proxy.ts skips /offline.html',
    () => {
      assert.match(sw, /request\.method !== 'GET'/)
      assert.match(sw, /url\.origin !== self\.location\.origin/)
      assert.match(sw, /\.supabase\.co/)
      assert.match(sw, /\.supabase\.in/)
      assert.match(sw, /\/api\//)
      assert.match(sw, /\/auth\//)
      assert.match(sw, /Next-Action/)
      assert.match(proxyTs, /offline\\\\\.html\$/)
    },
  ],
  [
    'Finding 3: Notifications enabled depends on pushManager.getSubscription() and server verification',
    () => {
      assert.match(pushHook, /registration\.pushManager\.getSubscription\(\)/)
      assert.match(pushHook, /hasPushSubscription\(subscription\.endpoint\)/)
      assert.match(pushHook, /const isSubscribed = permission === 'granted' && hasSubscription === true/)
      assert.match(pushHook, /const isPermissionGrantedWithoutSubscription =\s*permission === 'granted' && hasSubscription === false/)
      assert.match(pushActions, /export async function hasPushSubscription/)
      assert.match(pushActions, /\.from\('push_subscriptions'\)/)
      assert.match(pushActions, /\.eq\('user_id', user\.id\)/)
      assert.match(pushActions, /\.eq\('endpoint', endpoint\)/)
    },
  ],
  [
    'Finding 3 UI: PushNotificationManager only shows Notifications enabled when isSubscribed is true',
    () => {
      assert.doesNotMatch(pushManager, /permission === 'granted'/)
      assert.match(pushManager, /isSubscribed\s*\?\s*'Notifications enabled'/)
      assert.match(pushManager, /Notifications are allowed but not active on this device\./)
      assert.match(pushManager, /Re-enable notifications/)
      assert.doesNotMatch(pushManager, /[\u2013\u2014]/)
      assert.doesNotMatch(pushManager, /Sparkles/)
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
console.log(`\nAll ${checks.length} PWA-FIX checks passed.`)