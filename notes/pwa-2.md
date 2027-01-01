# PWA-2: service worker offline fallback and registration

Branch: `feat/pwa-installable` (base `origin/feat/pwa-installable` `ca6f9af`, Sentinelle PWA-1).
No Supabase access. Sentinelle PWA-1 files (`app/manifest.ts`, `app/offline/*`, `public/icons/*`) unchanged.

## Changes

- `public/sw.js`
  - `install`: precaches `/offline`, `/icons/icon-192.png`, `/icons/badge-96.png` into `gjc-offline-v1`, then `skipWaiting()`.
  - `activate`: deletes caches whose name starts with `gjc-` and is not `gjc-offline-v1` or `gjc-static-v1`, then `clients.claim()`.
  - `fetch`: only GET, same-origin, non-Supabase requests are considered.
    - Page navigations (`request.mode === 'navigate'`): network first; on network failure, serve cached `/offline`. Navigation responses are never written to a cache.
    - Excluded from the navigation fallback: `/api`, `/api/*`, `/auth`, `/auth/*`, requests with a `Next-Action` header (Server Actions), RSC requests (`RSC` header or `_rsc` query), non-GET (POST etc.), cross-origin and `*.supabase.co`.
    - Static cache-first (`gjc-static-v1`): same-origin `/_next/static/*` and `/icons/*` only, storing only `ok` `basic` responses.
    - Everything else: `respondWith` is not called (browser default).
  - `push` / `notificationclick`: logic unchanged; `icon` is now `/icons/icon-192.png` and `badge` is `/icons/badge-96.png` (both exist on the branch).
- `components/pwa/service-worker-register.tsx` (new): client component that registers `/sw.js` with scope `/` after `window` `load`, only when `'serviceWorker' in navigator` and `NODE_ENV === 'production'`. It never calls `Notification.requestPermission`.
- `app/layout.tsx`: mounts `<ServiceWorkerRegister />` next to `BfcacheAuthGuard`.
- `next.config.ts`: `/sw.js` headers `Cache-Control: no-cache, no-store, must-revalidate`, `Content-Type: application/javascript; charset=utf-8`, `Service-Worker-Allowed: /`. CSP unchanged: no `worker-src`, so workers fall back to `script-src 'self'`; `connect-src` unaffected.
- `hooks/use-push-notifications.ts` unchanged: it still registers `/sw.js` (same script and scope) when the user enables push, so it reuses the registration created on load.

## Registration before PWA-2

`sw.js` was only registered inside `usePushNotifications().activate()`, after the user granted notification permission. Visitors who never enabled push had no service worker, so no offline fallback.

## Checks

- `node scripts/test-pwa-2.mjs`: 11/11 PASS
- `node scripts/test-usage-2.mjs` (references `/sw.js` in proxy exclusions): PASS
- `npx eslint` on touched files: 0 errors
- `npx tsc --noEmit`: 0 errors
- `npx next build --webpack`: PASS
- Local `next start` (port 4317, placeholder env): `/sw.js` 200 with the three headers above, `/offline` 200, `/manifest.webmanifest` 200 `application/manifest+json`. Server stopped afterwards.

## To verify on the Vercel preview

- Service worker registers on first load without a permission prompt (Application tab).
- Offline mode: navigating to a page shows `/offline`; Retry works once back online.
- Push notifications still display with the new icon and badge.
- A new deploy updates `sw.js` (no stale caching thanks to `no-cache`).
