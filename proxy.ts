import { type NextRequest } from "next/server"
import { updateSession } from "@/lib/supabase/middleware"

export async function proxy(request: NextRequest) {
  return updateSession(request)
}

/**
 * USAGE-2: the proxy refreshes the Supabase session (supabase.auth.getUser()), which costs CPU
 * on every request it matches. It now skips everything that never reads the session on the server:
 *  - Next internals and static files (fonts, images, css/js, maps, manifests, robots, sitemap, sw.js);
 *  - API routes that do their own auth or none: api/admin and api/cron (secret header must reach the
 *    handler untouched), api/webhooks, api/unsubscribe (signed token), api/import-jam (cron secret);
 *  - pages that never call supabase.auth on the server (the browser client handles their session):
 *    /teams (list), /showcase, /legal, /privacy, /unsubscribe, /directory (redirect), /create-team,
 *    /create-profile, /auth/auth-code-error, /dev/*.
 * Everything else keeps the proxy: `/` (redirect to /dashboard when signed in), /dashboard,
 * /find-members, /jammer/*, /teams/<id>*, /invitation/*, /sync-jams, /signup, /auth/callback,
 * /api/auth-url, /api/jams/import-by-url. A new route is covered by default (deny list).
 * Inside the proxy, requests without a Supabase auth cookie also skip getUser().
 * scripts/test-usage-2.mjs reads this matcher: keep it a single string literal.
 */
export const config = {
  matcher: [
    "/((?!_next/|favicon\\.ico$|robots\\.txt$|sitemap\\.xml$|manifest\\.webmanifest$|sw\\.js$|api/admin|api/cron|api/webhooks/|api/unsubscribe|api/import-jam|(?:teams|showcase|legal|privacy|unsubscribe|directory|create-team|create-profile)$|auth/auth-code-error$|dev/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|bmp|woff2?|ttf|otf|eot|css|js|map|json|txt|xml|mp4|webm|mp3|pdf)$).*)",
  ],
}