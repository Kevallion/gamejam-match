import { type NextRequest } from "next/server"
import { updateSession } from "@/lib/supabase/middleware"

export async function proxy(request: NextRequest) {
  return updateSession(request)
}

/**
 * USAGE-2 (ds20 port): the proxy refreshes the Supabase session (supabase.auth.getUser()), which costs
 * CPU on every request it matches. It skips what never reads the session on the server:
 *  - Next internals and static files (fonts, images, css/js, maps, manifests, robots, sitemap, sw.js);
 *  - API routes that do their own auth or none: api/admin and api/cron (secret header must reach the
 *    handler untouched), api/webhooks, api/unsubscribe (signed token), api/import-jam (cron secret), and the\n *    public read-only GET api/jams/upcoming (no session, called by the landing carousel);
 *  - the (site) pages /legal, /privacy, /unsubscribe and /auth/auth-code-error: (site)/layout.tsx and
 *    these pages never read the session on the server (proved by scripts/test-usage-2.mjs).
 * Everything else keeps the proxy, on purpose:
 *  - every (app) and (onboarding) route (/teams, /showcase, /create-team, /directory, /sync-jams,
 *    /dev/*, /dashboard, /find-members, /jammer/*, /teams/<id>*, /invitation/*, /create-profile):
 *    their layout calls getCurrentUser() on the server (U2-1), so the session must be refreshed first;
 *  - `/`: signed-in users get the v4 signed-in home (INT-7: proxy rewrite to /home, private no-store;
 *    the public page stays static for visitors);
 *  - /signup, /auth/callback, /api/auth-url, /api/jams/import-by-url (read the session).
 * A new route is covered by default (deny list). Inside the proxy, requests without a Supabase auth
 * cookie also skip getUser(). scripts/test-usage-2.mjs reads this matcher: keep it a single string literal.
 */
export const config = {
  matcher: [
    "/((?!_next/|favicon\\.ico$|robots\\.txt$|sitemap\\.xml$|manifest\\.webmanifest$|sw\\.js$|offline\\.html$|api/admin|api/cron|api/webhooks/|api/unsubscribe|api/import-jam|api/jams/upcoming$|(?:legal|privacy|unsubscribe)$|auth/auth-code-error$|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|bmp|woff2?|ttf|otf|eot|css|js|map|json|txt|xml|mp4|webm|mp3|pdf)$).*)",
  ],
}