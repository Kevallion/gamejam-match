import { readFileSync, readdirSync, existsSync } from "node:fs"
import { decideManageAccess } from "../lib/manage-access.ts"
import {
  sanitizeMembersFilters,
  FIND_MEMBERS_MAX_LIMIT,
  FIND_MEMBERS_MAX_OFFSET,
} from "../lib/find-members-input.ts"

let failed = 0
function assert(name, cond) {
  if (cond) {
    console.log(`ok  ${name}`)
  } else {
    failed += 1
    console.error(`fail  ${name}`)
  }
}
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8").replace(/\r\n/g, "\n")

const TEAM = "11111111-1111-4111-8111-111111111111"
const OWNER = "22222222-2222-4222-8222-222222222222"
const OTHER = "33333333-3333-4333-8333-333333333333"

// ---------- 1. guard rule: /teams/<id>/manage ----------
const signedOut = decideManageAccess({ teamId: TEAM, sessionUserId: null, teamOwnerId: OWNER })
assert("guard: signed out -> redirect to /", signedOut.kind === "redirect" && signedOut.to === "/")
assert(
  "guard: signed out + unknown/invalid id -> still redirect to / (no info about squad ids)",
  decideManageAccess({ teamId: "nope", sessionUserId: undefined, teamOwnerId: null }).kind === "redirect",
)
assert(
  "guard: signed in, squad not found -> 404",
  decideManageAccess({ teamId: TEAM, sessionUserId: OWNER, teamOwnerId: null }).kind === "not-found",
)
assert(
  "guard: signed in, malformed id -> 404",
  decideManageAccess({ teamId: "../x", sessionUserId: OWNER, teamOwnerId: OWNER }).kind === "not-found",
)
const stranger = decideManageAccess({ teamId: TEAM, sessionUserId: OTHER, teamOwnerId: OWNER })
assert(
  "guard: signed in non-owner -> redirect to the public squad page",
  stranger.kind === "redirect" && stranger.to === `/teams/${TEAM}`,
)
assert(
  "guard: owner -> allow",
  decideManageAccess({ teamId: TEAM, sessionUserId: OWNER, teamOwnerId: OWNER }).kind === "allow",
)
assert(
  "guard: empty-string session id is not a session",
  decideManageAccess({ teamId: TEAM, sessionUserId: "", teamOwnerId: "" }).kind === "redirect",
)

// ---------- 2. page wiring ----------
const page = read("app/(app)/teams/[id]/manage/page.tsx")
const client = read("app/(app)/teams/[id]/manage/manage-client.tsx")
assert("page: is a server component (no use client)", !/^\s*["']use client["']/m.test(page))
assert("page: client UI moved to manage-client.tsx with use client", /^\s*["']use client["']/.test(client))
assert("page: uses the server Supabase client", page.includes('from "@/lib/supabase/server"'))
assert("page: verifies the session with auth.getUser()", page.includes("supabase.auth.getUser()"))
assert("page: does not trust getSession()", !page.includes("getSession"))
assert("page: reads the owner with the viewer's session (no admin client)", page.includes("user_id") && !/createAdminClient|service/i.test(page))
assert("page: decides with decideManageAccess", page.includes("decideManageAccess("))
assert("page: redirects and 404s on the decision", page.includes("redirect(decision.to)") && page.includes("notFound()"))
assert(
  "page: the client component is rendered only after the guard",
  page.indexOf("notFound()") < page.indexOf("<TeamManageClient />"),
)
assert("client: keeps its own owner check (defense in depth)", client.includes("teamData.user_id !== session.user.id"))
assert("layout: manage layout still provides the metadata", existsSync(new URL("../app/(app)/teams/[id]/manage/layout.tsx", import.meta.url)))
const rules = read("lib/supabase/proxy-rules.ts")
assert("proxy: manage page stays private/no-store", rules.includes("/^\\/teams\\/[^/]+\\/manage(?:\\/|$)/"))

// ---------- 3. every server action used by the manage page checks session + owner ----------
const importedActions = new Set()
for (const m of client.matchAll(/import\s*\{([^}]*)\}\s*from\s*"@\/app\/actions\/([\w-]+)"/g)) {
  for (const n of m[1].split(",").map((s) => s.trim()).filter(Boolean)) importedActions.add(`${m[2]}:${n}`)
}
const audited = {
  "team-actions:notifyMemberDiscordLink": ["auth.getUser()", "authorizeMemberDiscordInvite("],
  "team-membership-actions:kickTeamMember": ["auth.getUser()", "team.user_id !== user.id", "Only the squad owner can remove a member."],
  "team-actions:notifyTeamDiscordUpdated": ["auth.getUser()", "authorizeDiscordUpdatedNotification("],
  "team-gamification-actions:claimTeamJamCompletedXp": ["auth.getUser()", "decideJamCompletionClaim(", '.eq("user_id", sessionUserId)'],
  "create-team-actions:updateTeamJamListing": ["auth.getUser()", "existing.user_id !== user.id", "Only the squad owner"],
  "team-discord-actions:updateTeamDiscordLink": ["auth.getUser()", "team.user_id !== user.id", "Only the squad owner"], // ds20 only (U2-3 port)
  // SQUAD-MANAGE-APPS: applications reused from the dashboard inbox (accept action + decline notification helpers).
  "team-membership-actions:acceptJoinApplication": ["auth.getUser()", "teamMeta.user_id !== user.id", "You are not allowed to accept this application."],
  "team-actions:markNotificationsReadForJoinRequest": ["authorizeMarkNotificationsRead({", "teamOwnerId"],
  "team-actions:notifyApplicantDeclined": ["authorizeApplicantDeclinedNotification({", "teamOwnerId"],
}
assert(
  "actions: the manage page imports exactly the audited actions (a new one must be audited here)",
  [...importedActions].sort().join(",") === Object.keys(audited).sort().join(","),
)
function functionBody(src, name) {
  const re = /export async function (\w+)/g
  const hits = []
  let m
  while ((m = re.exec(src))) hits.push([m[1], m.index])
  const i = hits.findIndex(([n]) => n === name)
  if (i < 0) return ""
  return src.slice(hits[i][1], i + 1 < hits.length ? hits[i + 1][1] : src.length)
}
for (const [key, needles] of Object.entries(audited)) {
  const [file, fn] = key.split(":")
  const body = functionBody(read(`app/actions/${file}.ts`), fn)
  assert(`action ${fn}: found`, body.length > 0)
  for (const needle of needles) assert(`action ${fn}: contains ${needle}`, body.includes(needle))
  assert(`action ${fn}: session check comes before any admin/db read`, (() => {
    const s = Math.max(body.indexOf("getUser()"), body.indexOf("getSessionUserId()"))
    const a = [body.indexOf("createAdminClient()"), body.indexOf('.from("teams")')].filter((x) => x >= 0)
    return s >= 0 && a.every((x) => x > s)
  })())
}

// ---------- 4. all actions: session check, or explicitly public ----------
const PUBLIC_ACTIONS = new Set([
  "auth-otp-actions:requestSignInMagicLink",
  "auth-otp-actions:requestSignUpMagicLink",
  "directory-actions:loadDirectoryJammers", // refused by the database for signed-out viewers
  "email-preferences-actions:getEmailPreferences", // delegates to updateEmailPreferences (guarded)
  "find-members-actions:loadMoreAvailablePlayers", // public list, card fields only (see below)
  "jam-actions:getExternalJams", // public jam catalogue
  "unsubscribe-actions:confirmUnsubscribe", // signed token from the email link
])
const unguarded = []
for (const f of readdirSync(new URL("../app/actions/", import.meta.url)).filter((n) => n.endsWith(".ts"))) {
  const src = read(`app/actions/${f}`)
  const re = /export async function (\w+)/g
  const hits = []
  let m
  while ((m = re.exec(src))) hits.push([m[1], m.index])
  hits.forEach(([name, start], i) => {
    const body = src.slice(start, i + 1 < hits.length ? hits[i + 1][1] : src.length)
    const guarded = /auth\.getUser\(|getSessionUserId\(|getSession\(|requireTeamMember\(|saveOnboardingStep\(/.test(body)
    if (!guarded && !PUBLIC_ACTIONS.has(`${f.replace(/\.ts$/, "")}:${name}`)) unguarded.push(`${f}:${name}`)
  })
}
assert(`actions: no server action without a session check outside the public list (${unguarded.join(", ") || "none"})`, unguarded.length === 0)
const workspaceActions = read("app/actions/team-workspace-actions.ts")
assert("workspace helper: requireTeamMember checks the session with auth.getUser()", /async function requireTeamMember[\s\S]{0,400}auth\.getUser\(\)/.test(workspaceActions))
const onboardingActions = read("app/actions/onboarding-actions.ts")
assert("onboarding helper: saveOnboardingStep checks the session with auth.getUser()", /export async function saveOnboardingStep[\s\S]{0,800}auth\.getUser\(\)/.test(onboardingActions))

// ---------- 5. public player list: whitelist of what a signed-out visitor receives ----------
const queries = read("lib/queries.ts")
const publicFn = queries.slice(
  queries.indexOf("async function getPublicAvailablePlayers("),
  queries.indexOf("export async function getAvailablePlayers("),
)
assert("public list: signed-out path goes through the RPC only", publicFn.includes('client.rpc("get_public_availability_posts"') && !publicFn.includes(".from("))
const mapped = publicFn.slice(publicFn.indexOf("return {\n      id: row.user_id"), publicFn.indexOf("  })\n  return {"))
assert("public list: mapping block found", mapped.length > 200)
const publicKeys = [...mapped.matchAll(/^\s{6}(\w+):/gm)].map((x) => x[1]).sort()
const WHITELIST = [
  "availability", "availabilityPostId", "avatar_url", "bio", "engine", "id", "jamStyle", "jammerTitle",
  "kudosCounts", "language", "level", "programmingLanguages", "rawEngine", "rawLevel", "rawRole", "role", "username",
].sort()
assert(`public list: returned item keys are exactly the whitelist (${publicKeys.join(", ")})`, publicKeys.join(",") === WHITELIST.join(","))
for (const banned of ["email", "discord", "birth", "portfolio", "auth_id", "phone", "xp", "external_jam", "created_at", "updated_at", "expires_at"]) {
  assert(`public list: no ${banned} in the signed-out mapping`, !mapped.toLowerCase().includes(banned.toLowerCase()))
}
assert("public list: signed-out jammerTitle and kudos are null", mapped.includes("jammerTitle: null") && mapped.includes("kudosCounts: null"))
const rpcSql = read("supabase/migrations/20261121010000_public_availability_posts_bio.sql")
const returns = rpcSql.slice(rpcSql.indexOf("RETURNS TABLE ("), rpcSql.indexOf(")\nLANGUAGE sql"))
const rpcCols = [...returns.matchAll(/^\s+(\w+)\s+(?:uuid|text|timestamptz|text\[\])/gm)].map((x) => x[1]).sort()
assert(
  `rpc: get_public_availability_posts returns only card columns (${rpcCols.join(", ")})`,
  rpcCols.join(",") ===
    ["availability", "avatar_url", "bio", "created_at", "engine", "experience", "expires_at", "jam_style", "language", "post_id", "programming_languages", "role", "updated_at", "user_id", "username"].sort().join(","),
)
assert("rpc: no email/discord/birth/portfolio column returned", !/email|discord|birth|portfolio/i.test(returns))
assert("rpc: not callable via PUBLIC, only anon/authenticated/service_role", rpcSql.includes("FROM PUBLIC;") && rpcSql.includes("TO anon, authenticated, service_role"))

// ---------- 6. the public server actions sanitize their input ----------
const fm = read("app/actions/find-members-actions.ts")
const dir = read("app/actions/directory-actions.ts")
assert("loadMoreAvailablePlayers: sanitizes filters before the query", fm.includes("getAvailablePlayers(sanitizeMembersFilters(filters), supabase)"))
assert("loadDirectoryJammers: sanitizes filters before the query", dir.includes("sanitizeMembersFilters(filters)"))
const hostile = sanitizeMembersFilters({
  searchQuery: "x".repeat(5000),
  role: { $ne: 1 },
  jamId: 42,
  limit: 1_000_000,
  offset: -50,
  evil: "drop table",
  __proto__: { polluted: true },
})
assert("sanitize: limit capped", hostile.limit === FIND_MEMBERS_MAX_LIMIT)
assert("sanitize: negative offset -> 0", hostile.offset === 0)
assert("sanitize: long strings truncated", hostile.searchQuery.length === 100)
assert("sanitize: non-string filters dropped", !("role" in hostile) && !("jamId" in hostile))
assert("sanitize: unknown keys dropped", !("evil" in hostile) && !("polluted" in hostile))
assert("sanitize: huge offset capped", sanitizeMembersFilters({ offset: 1e12 }).offset === FIND_MEMBERS_MAX_OFFSET)
assert("sanitize: NaN limit -> default 24", sanitizeMembersFilters({ limit: Number.NaN }).limit === 24)
assert("sanitize: null/undefined/array input is safe", sanitizeMembersFilters(null).limit === 24 && sanitizeMembersFilters(undefined).offset === 0)
const normal = sanitizeMembersFilters({ searchQuery: "ana", role: "artist", offset: 24, limit: 24 })
assert("sanitize: normal filters unchanged", normal.searchQuery === "ana" && normal.role === "artist" && normal.offset === 24 && normal.limit === 24)

// ---------- 7. find-members page: signed-out never gets the directory ----------
const fmPage = read("app/(app)/find-members/page.tsx")
assert("find-members page: signed-out branch passes an empty directory", fmPage.includes("initialDirectory={[]}") && fmPage.includes("signedIn={false}"))

if (failed > 0) {
  console.error(`\n${failed} check(s) failed`)
  process.exit(1)
}
console.log("\nU2-3: all checks passed")