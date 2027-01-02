# PWA-2 & PWA-FIX: Offline Service Worker, Static Offline Page, and Push Status

## Summary of Changes

### PWA-2 (base)
- `components/pwa/service-worker-register.tsx`: client component mounted in `app/layout.tsx` that registers `/sw.js` with scope `/` in production on page load without requesting notification permission.
- `next.config.ts`: added `Cache-Control: no-cache, no-store, must-revalidate`, `Content-Type: application/javascript; charset=utf-8`, and `Service-Worker-Allowed: /` headers for `/sw.js`.

### PWA-FIX (addressing QA findings on preview 4e028be)
1. **Standalone static offline page (`public/offline.html`)**:
   - Zero `<script>` tags, zero external JS or CSS chunks to precache, compatible with strict CSP (`style-src 'self' 'unsafe-inline'`).
   - Inline CSS with Nunito + system sans-serif fallback, 16px base typography, 48px touch targets, dark and light themes via `prefers-color-scheme`, inline SVG icon.
   - Plain HTML recovery links: `<a href="">Try again</a>` (reloads the current URL once network returns) and `<a href="/">Go to home page</a>`.
   - Sentinelle's `app/offline/page.tsx` and `app/offline/retry-button.tsx` are kept untouched so `/offline` remains valid online; the Service Worker fallback serves `/offline.html`.
   - `proxy.ts` skips `/offline.html` so static offline requests never trigger Supabase session refresh.
2. **Service Worker (`public/sw.js`) v2 + RSC offline fallback**:
   - Bumped cache versions to `gjc-offline-v2` and `gjc-static-v2`; `activate` purges older `gjc-*` caches (including `v1`).
   - Precaches `/offline.html`, `/icons/icon-192.png`, and `/icons/badge-96.png`.
   - Same-origin GET navigations (`mode === 'navigate'`): network-first, fallback to cached `/offline.html`.
   - Same-origin GET RSC requests (`RSC: 1` header or `_rsc` query param, excluding `Next-Router-Prefetch`): network-first (never cached); when the network fails, returns `200 OK` with `Content-Type: text/html; charset=utf-8` (offline HTML). Because the content type is not `text/x-component`, Next.js App Router performs a full MPA navigation instead of throwing a client-side Application error, and the browser navigation then renders `/offline.html`.
   - Exclusions preserved: non-GET, cross-origin, Supabase (`*.supabase.co`, `*.supabase.in`), `/api/*`, `/auth/*`, Server Actions (`Next-Action`).
   - Push notifications continue to use `/icons/icon-192.png` and `/icons/badge-96.png`.
3. **Settings > Notifications accurate subscription status**:
   - `app/actions/push-actions.ts`: added read-only `hasPushSubscription(endpoint)` using existing `push_subscriptions_select_own` RLS policy (no DB writes, no migrations).
   - `hooks/use-push-notifications.ts`: verifies both `registration.pushManager.getSubscription()` and `hasPushSubscription(endpoint)` before deriving `isSubscribed`. Reuses existing browser subscription on re-enable if present.
   - `components/push-notification-manager.tsx`: shows "Notifications enabled" (disabled) only when `isSubscribed` is true. When permission is granted without an active subscription, shows "Re-enable notifications" and "Notifications are allowed but not active on this device."

## PWA-THEME

- `public/offline.html` declares separate `theme-color` metas for light (`#F3ECDD`) and dark (`#10111A`), matching `viewport.themeColor` in `app/layout.tsx`, plus `color-scheme` set to `light dark`.
- Its inline CSS now uses the light palette by default and overrides it with the dark palette under `prefers-color-scheme: dark`.
- Offline cache bumped to `gjc-offline-v3` so returning visitors get the updated page. The static cache remains `gjc-static-v2`. Activation still deletes older `gjc-*` caches.
