import { readFileSync, readdirSync, statSync } from "node:fs"
import { join, relative, sep } from "node:path"
import { fileURLToPath } from "node:url"
import { hasSupabaseAuthCookie, isPrivateNoStorePath, isSupabaseAuthCookieName } from "../lib/supabase/proxy-rules.ts"

let failed = 0
function assert(name, cond) {
  if (cond) console.log(`ok  ${name}`)
  else {
    failed += 1
    console.error(`fail  ${name}`)
  }
}

const root = fileURLToPath(new URL("..", import.meta.url))
const proxySrc = readFileSync(join(root, "proxy.ts"), "utf8")
const middlewareSrc = readFileSync(join(root, "lib/supabase/middleware.ts"), "utf8")

// ---------- matcher (read from proxy.ts, a single string literal) ----------
const matcherMatch = proxySrc.match(/matcher:\s*\[\s*"((?:[^"\\]|\\.)*)"\s*,?\s*\]/)
assert("proxy.ts: matcher is one string literal", matcherMatch !== null)
const matcherSource = JSON.parse(`"${matcherMatch[1]}"`)
const matcher = new RegExp(`^${matcherSource}$`)
const runsProxy = (pathname) => matcher.test(pathname)

// previous matcher (f81f48e), to prove the new one only removes routes
const oldMatcher = new RegExp(
  "^/((?!_next/static|_next/image|favicon.ico|api/admin|api/cron|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)$",
)

// static assets and metadata files: proxy skipped
for (const p of [
  "/_next/static/chunks/main-abc.js",
  "/_next/static/css/app.css",
  "/_next/image",
  "/_next/data/build/x.json",
  "/favicon.ico",
  "/robots.txt",
  "/sitemap.xml",
  "/manifest.webmanifest",
  "/sw.js",
  "/og-image.png",
  "/logo.png",
  "/icon.svg",
  "/fonts/inter.woff2",
  "/fonts/inter.ttf",
  "/static/app.css",
  "/static/app.js.map",
  "/photo.jpeg",
  "/photo.avif",
  "/clip.mp4",
]) {
  assert(`static: ${p} skips the proxy`, !runsProxy(p))
}

// (site) pages that never read the session on the server: proxy skipped
for (const p of ["/legal", "/privacy", "/unsubscribe", "/auth/auth-code-error"]) {
  assert(`public: ${p} skips the proxy`, !runsProxy(p))
}
// ds20 (U2-1): the (app) layout calls getCurrentUser(), so no (app)/(onboarding) route may skip the proxy
for (const p of ["/teams", "/showcase", "/directory", "/create-team", "/create-profile", "/sync-jams", "/dev/dashboard-preview", "/dev/email-preferences-preview"]) {
  assert(`ds20 (app)/(onboarding) route ${p} KEEPS the proxy (layout reads the session)`, runsProxy(p))
}
// public read-only API without session
assert("api/jams/upcoming (public GET, admin client, no session) skips the proxy", !runsProxy("/api/jams/upcoming"))
assert("api/jams/import-by-url (reads the session) keeps the proxy", runsProxy("/api/jams/import-by-url"))
// routes that read the session on the server (or need the no-store header / the / redirect): proxy kept
const uuid = "11111111-2222-3333-4444-555555555555"
for (const p of [
  "/",
  "/dashboard",
  "/dashboard/anything",
  "/find-members",
  "/jammer/" + uuid,
  `/teams/${uuid}`,
  `/teams/${uuid}/manage`,
  `/invitation/${uuid}`,
  "/sync-jams",
  "/signup",
  "/auth/callback",
  "/api/auth-url",
  "/api/jams/import-by-url",
]) {
  assert(`session route: ${p} still runs the proxy`, runsProxy(p))
}

// cron / admin / secret-header routes: still excluded (behavior unchanged), webhooks and signed-token routes too
for (const p of [
  "/api/cron/cleanup-expired-teams",
  "/api/cron/jam-reminders",
  "/api/cron/sync-itch-jams",
  "/api/admin/broadcast-jam",
  "/api/import-jam",
  "/api/unsubscribe",
  "/api/webhooks/buymeacoffee",
]) {
  assert(`api: ${p} skips the proxy (own secret/token auth)`, !runsProxy(p))
}
for (const p of ["/api/cron/jam-reminders", "/api/admin/broadcast-jam", "/_next/static/x.js", "/favicon.ico", "/logo.png"]) {
  assert(`unchanged: ${p} was already excluded by the old matcher`, !oldMatcher.test(p))
}

// the new matcher never adds a route: everything it matches, the old one matched
const samples = ["/", "/teams", "/teams/" + uuid, "/dashboard", "/find-members", "/api/auth-url", "/api/cron/x", "/sw.js", "/robots.txt", "/legal", "/create-team", "/jammer/" + uuid, "/api/jams/upcoming", "/showcase", "/directory"]
assert("matcher only removes routes (new is a subset of old)", samples.every((p) => !runsProxy(p) || oldMatcher.test(p)))

// ---------- every page/layout/route that reads the Supabase session on the server stays covered ----------
function walk(dir) {
  const out = []
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".next") continue
    const full = join(dir, name)
    if (statSync(full).isDirectory()) out.push(...walk(full))
    else out.push(full)
  }
  return out
}
const appDir = join(root, "app")
const appFiles = walk(appDir).map((f) => relative(appDir, f).split(sep).join("/"))
const entryRe = /(^|\/)(page|layout|route)\.tsx?$/
const entries = appFiles.filter((rel) => !rel.startsWith("actions/") && entryRe.test(rel))
const routeOf = (rel) => {
  // route groups ((app), (site), (onboarding)) do not appear in URLs
  let route = "/" + rel.replace(entryRe, "").split("/").filter((s) => s && !/^\(.*\)$/.test(s)).join("/")
  route = route.replace(/\[[^\]]+\]/g, uuid)
  return route === "/" ? "/" : route.replace(/\/$/, "")
}
const SESSION_SPEC = /lib\/supabase\/server|get-current-user|app-shell-account|next\/headers|dashboard-bootstrap|gamification-snapshot/
const resolveImport = (fromAbs, spec) => {
  let base = null
  if (spec.startsWith("@/")) base = join(root, spec.slice(2))
  else if (spec.startsWith(".")) base = join(fromAbs, "..", spec)
  else return null
  for (const ext of ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]) {
    try {
      if (statSync(base + ext).isFile()) return base + ext
    } catch {}
  }
  return null
}
/** True when the file, or a server-side module it imports (client components stop the walk), reads the session. */
function readsSessionOnServer(abs, seen = new Set()) {
  if (seen.has(abs)) return false
  seen.add(abs)
  const src = readFileSync(abs, "utf8")
  if (/^\s*["']use client["']/.test(src)) return false
  const specs = [...src.matchAll(/(?:import|export)\s[^;]*?from\s*["']([^"']+)["']/g)].map((m) => m[1])
    .concat([...src.matchAll(/import\(\s*["']([^"']+)["']\s*\)/g)].map((m) => m[1]))
  if (specs.some((s) => SESSION_SPEC.test(s))) return true
  return specs.some((s) => {
    const next = resolveImport(abs, s)
    return next !== null && /\.tsx?$/.test(next) && readsSessionOnServer(next, seen)
  })
}
const readsSession = new Map(entries.map((rel) => [rel, readsSessionOnServer(join(appDir, rel))]))
const dirOf = (rel) => rel.split("/").slice(0, -1).join("/")
const layoutsAbove = (rel) => {
  const parts = dirOf(rel).split("/").filter(Boolean)
  const found = []
  for (let n = parts.length; n >= 0; n--) {
    const cand = [...parts.slice(0, n), "layout.tsx"].join("/")
    if (entries.includes(cand)) found.push(cand)
  }
  return found
}
const sessionReaders = entries.filter((rel) => readsSession.get(rel))
assert("found the server session readers", sessionReaders.length >= 8)
for (const rel of sessionReaders) {
  if (/(^|\/)layout\.tsx$/.test(rel)) {
    // a layout that reads the session covers every page/route below it
    const below = entries.filter((e) => !/(^|\/)layout\.tsx$/.test(e) && (dirOf(rel) === "" || e.startsWith(dirOf(rel) + "/")))
    assert(`session layout ${rel}: ${below.length} routes below it`, below.length > 0)
    for (const e of below) assert(`  ${routeOf(e)} (under ${rel}) runs the proxy`, runsProxy(routeOf(e)))
  } else {
    assert(`server session reader ${rel} (${routeOf(rel)}) runs the proxy`, runsProxy(routeOf(rel)))
  }
}
assert("(app) layout reads the session (getCurrentUser) and every (app) route is in the proxy", readsSession.get("(app)/layout.tsx") === true)
assert("(onboarding) layout reads the session and every (onboarding) route is in the proxy", readsSession.get("(onboarding)/layout.tsx") === true)
// converse: every route that SKIPS the proxy provably has no server-side session read (itself or any layout above it)
const skipped = entries.filter((e) => !/(^|\/)layout\.tsx$/.test(e) && !runsProxy(routeOf(e)))
assert("found routes that skip the proxy", skipped.length >= 8)
for (const e of skipped) {
  const chain = [e, ...layoutsAbove(e)]
  assert(`skipped route ${routeOf(e)}: no server session read in ${chain.join(" + ")}`, chain.every((c) => !readsSession.get(c)))
}
for (const p of ["/legal", "/privacy", "/unsubscribe", "/auth/auth-code-error"]) {
  assert(`(site) page ${p} is among the routes that skip the proxy`, skipped.some((e) => routeOf(e) === p))
}
// ---------- cookie gate ----------
assert("cookie: sb-<ref>-auth-token is a session cookie", isSupabaseAuthCookieName("sb-abcdefghij-auth-token"))
assert("cookie: chunked sb-<ref>-auth-token.0 is a session cookie", isSupabaseAuthCookieName("sb-abcdefghij-auth-token.0"))
assert("cookie: chunk .12 is a session cookie", isSupabaseAuthCookieName("sb-abcdefghij-auth-token.12"))
assert("cookie: PKCE code verifier is not a session", !isSupabaseAuthCookieName("sb-abcdefghij-auth-token-code-verifier"))
assert("cookie: unrelated cookies are not sessions", !isSupabaseAuthCookieName("_ga") && !isSupabaseAuthCookieName("consent") && !isSupabaseAuthCookieName("sb-other"))
assert("cookie: anonymous request (no cookies) -> skip getUser", hasSupabaseAuthCookie([]) === false)
assert("cookie: analytics cookies only -> skip getUser", hasSupabaseAuthCookie(["_ga", "_ga_X1", "gjc-consent"]) === false)
assert("cookie: signed-in request -> keep getUser", hasSupabaseAuthCookie(["_ga", "sb-abcdefghij-auth-token.0", "sb-abcdefghij-auth-token.1"]) === true)

// ---------- proxy behavior kept (source checks) ----------
const gateIdx = middlewareSrc.indexOf("hasSupabaseAuthCookie(")
const getUserIdx = middlewareSrc.indexOf("supabase.auth.getUser()")
assert("proxy: the cookie gate runs before getUser()", gateIdx > -1 && getUserIdx > gateIdx)
assert("proxy: no-cookie path still sets the private no-store header", /hasSupabaseAuthCookie\([\s\S]{0,300}applyPrivateNoStore\(request, NextResponse\.next/.test(middlewareSrc))
// INT-7: signed-in users on / get the v4 signed-in home (rewrite to /home, URL stays /, never stored).
assert("proxy: signed-in users on / get the signed-in home (rewrite to /home, no-store)", /pathname === "\/" && user/.test(middlewareSrc) && middlewareSrc.includes('url.pathname = "/home"') && /NextResponse\.rewrite\(url/.test(middlewareSrc) && /rewriteResponse\.headers\.set\("Cache-Control", "private, no-store"\)/.test(middlewareSrc))
assert("proxy: the final response still goes through the no-store header", /return applyPrivateNoStore\(request, supabaseResponse\)/.test(middlewareSrc))
assert("proxy: invalid refresh token still signs out locally", middlewareSrc.includes('signOut({ scope: "local" })'))
assert("proxy: never redirects to a login page", !/redirect\([^)]*login/.test(middlewareSrc))
for (const p of ["/dashboard", "/teams/" + uuid + "/manage", "/invitation/" + uuid, "/sync-jams"]) {
  assert(`no-store: ${p} stays private`, isPrivateNoStorePath(p))
}
assert("no-store: public /teams and / are not private", !isPrivateNoStorePath("/teams") && !isPrivateNoStorePath("/"))

// ---------- protected pages still check the session themselves (logged out -> redirect) ----------
const dash = readFileSync(join(appDir, "(app)/dashboard/page.tsx"), "utf8")
assert("dashboard page: signed-out visitors are redirected to /", /getCurrentUser\(\)[\s\S]{0,200}redirect\("\/"\)/.test(dash))
const signup = readFileSync(join(appDir, "signup/page.tsx"), "utf8")
assert("signup page: signed-in users are redirected to /dashboard", /getUser\(\)[\s\S]{0,120}redirect\("\/dashboard"\)/.test(signup))

// ---------- cron/API auth untouched ----------
for (const r of ["cleanup-expired-teams", "jam-reminders", "refresh-upcoming-jams", "sync-itch-jams"]) {
  const src = readFileSync(join(appDir, "api/cron", r, "route.ts"), "utf8")
  assert(`cron ${r}: still checks the CRON_SECRET`, /CRON_SECRET/.test(src) && /Unauthorized/.test(src))
}
const importJam = readFileSync(join(appDir, "api/import-jam/route.ts"), "utf8")
assert("api/import-jam: still gated by the cron secret", importJam.includes("isCronRequestAuthorized"))
const vercelJson = JSON.parse(readFileSync(join(root, "vercel.json"), "utf8"))
assert("vercel.json: the scheduled crons are cleanup, jam-reminders, and refresh-upcoming-jams", vercelJson.crons.map((c) => c.path).sort().join(",") === "/api/cron/cleanup-expired-teams,/api/cron/jam-reminders,/api/cron/refresh-upcoming-jams")
assert("vercel.json: sync-itch-jams is no longer a scheduled cron", !vercelJson.crons.some((c) => c.path === "/api/cron/sync-itch-jams"))
for (const c of vercelJson.crons) assert(`vercel.json: cron ${c.path} skips the proxy (CRON_SECRET header reaches the handler)`, !runsProxy(c.path))

// ---------- prefetch: list links no longer prefetch ----------
function linkTags(src) {
  const tags = []
  let i = 0
  while (true) {
    const m = src.slice(i).search(/<Link(?=[\s>])/)
    if (m < 0) break
    const start = i + m
    let j = start + 5
    let depth = 0
    let q = null
    for (; j < src.length; j++) {
      const c = src[j]
      if (q) {
        if (c === q && src[j - 1] !== "\\") q = null
        continue
      }
      if (depth === 0 && (c === '"' || c === "'")) { q = c; continue }
      if (c === "`") { q = c; continue }
      if (c === "{") depth++
      else if (c === "}") depth--
      else if (c === ">" && depth === 0) break
    }
    tags.push(src.slice(start, j + 1))
    i = j + 1
  }
  return tags
}
let dynamicLinks = 0
const uiDir = join(root, "components", "ui")
for (const base of ["app", "components"]) {
  for (const f of walk(join(root, base)).filter((p) => /\.tsx$/.test(p) && !p.startsWith(uiDir))) {
    for (const tag of linkTags(readFileSync(f, "utf8"))) {
      if (/href=\{[^}]*`\/(?:teams|jammer)\/\$\{/.test(tag) || /href=\{`\/(?:teams|jammer)\/\$\{/.test(tag)) {
        dynamicLinks += 1
        assert(`prefetch={false} on ${relative(root, f).split(sep).join("/")}: ${tag.replace(/\s+/g, " ").slice(0, 70)}`, /prefetch=\{false\}/.test(tag))
      }
    }
  }
}
assert("prefetch: found the dynamic list links", dynamicLinks >= 15)
const dragLink = readFileSync(join(root, "components/dashboard/click-unless-drag-link.tsx"), "utf8")
assert("prefetch: ds20 squad-card wrapper ClickUnlessDragLink does not prefetch", /<Link prefetch=\{false\} href=\{href\}/.test(dragLink))
const appHeader = readFileSync(join(root, "components/app-shell/app-header.tsx"), "utf8")
assert("prefetch: header account menu links do not prefetch", /<Link href=\{item\.href\} prefetch=\{false\}>/.test(appHeader))

if (failed > 0) {
  console.error(`\n${failed} check(s) failed`)
  process.exit(1)
}
console.log("\nall USAGE-2 checks passed")