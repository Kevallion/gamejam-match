import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8")

const sw = read("public/sw.js")
const register = read("components/pwa/service-worker-register.tsx")
const layout = read("app/layout.tsx")
const config = read("next.config.ts")
const pushHook = read("hooks/use-push-notifications.ts")

let passed = 0
function test(name, fn) {
  try {
    fn()
    console.log(`PASS: ${name}`)
    passed++
  } catch (err) {
    console.error(`FAIL: ${name}`)
    throw err
  }
}

test("sw.js registers install, activate, fetch, push and notificationclick handlers", () => {
  for (const ev of ["install", "activate", "fetch", "push", "notificationclick"]) {
    assert.ok(sw.includes(`self.addEventListener('${ev}'`), `missing ${ev} handler`)
  }
})

test("install precaches /offline and icons in a versioned cache and calls skipWaiting", () => {
  assert.ok(sw.includes("'gjc-offline-v1'"))
  assert.ok(sw.includes("const OFFLINE_URL = '/offline'"))
  assert.ok(sw.includes("'/icons/icon-192.png'"))
  assert.ok(sw.includes("'/icons/badge-96.png'"))
  assert.ok(sw.includes("self.skipWaiting()"))
})

test("activate removes outdated gjc caches and claims clients", () => {
  assert.ok(sw.includes("name.startsWith('gjc-') && !CURRENT_CACHES.includes(name)"))
  assert.ok(sw.includes("self.clients.claim()"))
})

test("fetch handles navigation only, network first, /offline fallback", () => {
  assert.ok(sw.includes("request.mode !== 'navigate'") || sw.includes("request.mode === 'navigate'"))
  assert.ok(sw.includes("isNavigationRequest(request, url)"))
  const nav = sw.slice(sw.indexOf("async function networkFirstWithOfflineFallback"))
  const body = nav.slice(0, nav.indexOf("\n}\n"))
  assert.ok(body.indexOf("await fetch(request)") < body.indexOf("cache.match(OFFLINE_URL)"))
  assert.ok(!sw.includes("cache.put(request, response.clone()).catch(() => {})\n  return response\n}\n\nasync function networkFirst"), "navigations must not be cached")
})

test("fetch excludes non-GET, cross-origin, supabase, /api, /auth, Server Actions and RSC", () => {
  assert.ok(sw.includes("if (request.method !== 'GET') return false"))
  assert.ok(sw.includes("if (request.method !== 'GET') return"))
  assert.ok(sw.includes("url.origin !== self.location.origin"))
  assert.ok(sw.includes("supabase\\.co"))
  assert.ok(sw.includes("pathname.startsWith('/api/')"))
  assert.ok(sw.includes("pathname.startsWith('/auth/')"))
  assert.ok(sw.includes("request.headers.has('Next-Action')"))
  assert.ok(sw.includes("request.headers.has('RSC')"))
})

test("static cache is limited to same-origin /_next/static and /icons", () => {
  assert.ok(sw.includes("pathname.startsWith('/_next/static/') || pathname.startsWith('/icons/')"))
  assert.ok(sw.includes("response.type === 'basic'"))
})

test("notifications use PWA icons instead of og-image.png", () => {
  assert.ok(!sw.includes("og-image.png"))
  assert.ok(sw.includes("icon: '/icons/icon-192.png'"))
  assert.ok(sw.includes("badge: '/icons/badge-96.png'"))
  assert.ok(fs.existsSync(path.join(root, "public/icons/icon-192.png")))
  assert.ok(fs.existsSync(path.join(root, "public/icons/badge-96.png")))
})

test("service worker registers on load without requesting notification permission", () => {
  assert.ok(register.includes('"use client"'))
  assert.ok(register.includes('"serviceWorker" in navigator'))
  assert.ok(register.includes('window.addEventListener("load", register'))
  assert.ok(register.includes('navigator.serviceWorker.register(SW_PATH, { scope: "/" })'))
  assert.ok(!register.includes("requestPermission"))
  assert.ok(!register.includes("pushManager"))
  assert.ok(layout.includes("<ServiceWorkerRegister />"))
})

test("existing push subscribe flow still registers /sw.js", () => {
  assert.ok(pushHook.includes("const SW_PATH = '/sw.js'"))
  assert.ok(pushHook.includes("navigator.serviceWorker.register(SW_PATH)"))
  assert.ok(pushHook.includes("Notification.requestPermission()"))
})

test("/sw.js headers revalidate and CSP allows same-origin workers", () => {
  assert.ok(config.includes('source: "/sw.js"'))
  assert.ok(config.includes('"no-cache, no-store, must-revalidate"'))
  assert.ok(config.includes("application/javascript"))
  assert.ok(/script-src 'self'/.test(config))
  assert.ok(!/worker-src (?!'self')/.test(config))
})

test("no em-dash, en-dash or Sparkles in new PWA-2 files", () => {
  for (const [name, src] of [["sw.js", sw], ["register", register]]) {
    assert.ok(!src.includes("\u2014"), `em-dash in ${name}`)
    assert.ok(!src.includes("\u2013"), `en-dash in ${name}`)
    assert.ok(!src.includes("Sparkles"), `Sparkles in ${name}`)
  }
})

console.log(`ALL ${passed} TESTS PASSED`)
