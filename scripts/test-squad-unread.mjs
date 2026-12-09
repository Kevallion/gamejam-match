import { readFileSync, existsSync } from "node:fs"
import {
  UNREAD_COUNT_CAP,
  MAX_TEAM_IDS,
  isUuid,
  normalizeTeamIds,
  isTeamChatMember,
  mapUnreadRows,
} from "../lib/team-chat-reads.ts"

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

const A = "11111111-1111-4111-8111-111111111111"
const B = "22222222-2222-4222-8222-222222222222"
const USER = "33333333-3333-4333-8333-333333333333"
const OTHER = "44444444-4444-4444-8444-444444444444"

// ---------- 1. input validation ----------
assert("isUuid: accepts a v4 uuid (any case)", isUuid(A) && isUuid(A.toUpperCase()))
assert(
  "isUuid: refuses junk, empty, SQL, path, non-strings",
  ![ "", "nope", "1; drop table teams", "../x", `${A}x`, ` ${A}`, null, undefined, 12, {}, [A] ].some(isUuid),
)
assert("normalizeTeamIds: undefined / null -> all squads (ids null)", (() => {
  const a = normalizeTeamIds(undefined)
  const b = normalizeTeamIds(null)
  return a.ok && a.ids === null && b.ok && b.ids === null
})())
assert("normalizeTeamIds: [] -> empty list (no query needed)", (() => {
  const r = normalizeTeamIds([])
  return r.ok && Array.isArray(r.ids) && r.ids.length === 0
})())
assert("normalizeTeamIds: dedupes and lower-cases", (() => {
  const r = normalizeTeamIds([A, A.toUpperCase(), B])
  return r.ok && r.ids.length === 2 && r.ids[0] === A && r.ids[1] === B
})())
assert("normalizeTeamIds: one bad id -> refused", normalizeTeamIds([A, "nope"]).ok === false)
assert("normalizeTeamIds: not an array -> refused", normalizeTeamIds(A).ok === false && normalizeTeamIds({}).ok === false)
assert("normalizeTeamIds: more than MAX_TEAM_IDS -> refused", (() => {
  const many = Array.from({ length: MAX_TEAM_IDS + 1 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`)
  const ok = Array.from({ length: MAX_TEAM_IDS }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`)
  return normalizeTeamIds(many).ok === false && normalizeTeamIds(ok).ok === true
})())

// ---------- 2. membership rule (same as the chat RLS: owner or team_members row) ----------
assert("member: signed out -> no", !isTeamChatMember({ sessionUserId: null, teamOwnerId: USER, memberUserIds: [USER] }))
assert("member: empty session id -> no", !isTeamChatMember({ sessionUserId: "", teamOwnerId: "", memberUserIds: [""] }))
assert("member: owner without a team_members row -> yes", isTeamChatMember({ sessionUserId: USER, teamOwnerId: USER, memberUserIds: [] }))
assert("member: listed member -> yes", isTeamChatMember({ sessionUserId: USER, teamOwnerId: OTHER, memberUserIds: [OTHER, USER] }))
assert("member: stranger -> no", !isTeamChatMember({ sessionUserId: USER, teamOwnerId: OTHER, memberUserIds: [OTHER] }))
assert("member: unknown squad (no owner, no members) -> no", !isTeamChatMember({ sessionUserId: USER, teamOwnerId: null, memberUserIds: [] }))

// ---------- 3. counting result mapping ----------
const rows = [
  { team_id: A, unread_count: 3 },
  { team_id: B.toUpperCase(), unread_count: "250" },
  { team_id: "bad", unread_count: 2 },
  { team_id: A, unread_count: "abc" },
  { team_id: B, unread_count: -4 },
  null,
]
const mapped = mapUnreadRows(rows)
assert("map: keeps valid rows only", mapped.length === 3 && mapped[0].teamId === A && mapped[0].unread === 3 && mapped[0].capped === false)
assert("map: caps at UNREAD_COUNT_CAP and flags it", mapped[1].unread === UNREAD_COUNT_CAP && mapped[1].capped === true && UNREAD_COUNT_CAP === 100)
assert("map: negative -> 0", mapped[2].unread === 0 && mapped[2].capped === false)
assert("map: only requested squads are kept", mapUnreadRows(rows, [A]).every((r) => r.teamId === A))
assert("map: not an array -> []", mapUnreadRows(null).length === 0 && mapUnreadRows({}).length === 0)

// ---------- 4. server actions (source checks) ----------
const actions = read("app/actions/team-chat-reads-actions.ts")
assert('actions: "use server" first line', actions.startsWith('"use server"'))
assert("actions: exports getUnreadCounts and markTeamChatRead", /export async function getUnreadCounts\(teamIds\?: string\[\]\)/.test(actions) && /export async function markTeamChatRead\(\s*teamId: string,\s*messageId\?: string,?\s*\)/.test(actions))
const exportsList = [...actions.matchAll(/^export (async function|function|const|let|var) (\w+)/gm)]
assert("actions: only async functions exported (Next 'use server' rule)", exportsList.length === 2 && exportsList.every((m) => m[1] === "async function"))
const body = (name) => {
  const start = actions.indexOf(`export async function ${name}`)
  const next = actions.indexOf("export async function", start + 10)
  return actions.slice(start, next === -1 ? undefined : next)
}
for (const name of ["getUnreadCounts", "markTeamChatRead"]) {
  const b = body(name)
  assert(`${name}: verified auth.getUser() (not getSession)`, b.includes("auth.getUser(") && !b.includes("getSession("))
  assert(`${name}: input validated before any auth / database call`, (() => {
    const v = Math.max(b.indexOf("normalizeTeamIds("), b.indexOf("isUuid("))
    return v !== -1 && v < b.indexOf("createClient(")
  })())
  assert(`${name}: unauthenticated -> UNAUTHORIZED before any database access`, (() => {
    const u = b.indexOf('"UNAUTHORIZED"')
    const firstDb = Math.min(...[b.indexOf(".rpc("), b.indexOf(".from(")].filter((i) => i !== -1))
    return u !== -1 && u < firstDb
  })())
  assert(`${name}: uses the user's own session client (no service role)`, !/service_role|SERVICE_ROLE|createAdminClient|createServiceClient/.test(b))
}
const mark = body("markTeamChatRead")
assert("markTeamChatRead: server-side membership check, FORBIDDEN otherwise", mark.includes("isTeamChatMember(") && mark.includes('"FORBIDDEN"') && mark.indexOf("isTeamChatMember(") < mark.indexOf('.rpc("mark_team_chat_read"'))
assert("markTeamChatRead: membership queries scoped to the session user", mark.includes('.eq("user_id", user.id)') && mark.includes("sessionUserId: user.id"))
assert("markTeamChatRead: db errors mapped (42501 / P0002), message never leaked", mark.includes('"42501"') && mark.includes('"P0002"') && !/error: error\.message/.test(mark))
const get = body("getUnreadCounts")
assert("getUnreadCounts: a single rpc call (no per-squad loop, no N+1)", (get.match(/\.rpc\(/g) ?? []).length === 1 && !/for \(|\.map\(async|forEach|Promise\.all/.test(get))
assert("getUnreadCounts: empty id list short-circuits", get.includes("parsed.ids.length === 0"))
assert("getUnreadCounts: result filtered to the requested ids", get.includes("mapUnreadRows(data, parsed.ids)"))
assert("getUnreadCounts: db error message not leaked", !/error: error\.message/.test(get))

// ---------- 5. migration (static checks of the SQL file) ----------
const migPath = "supabase/migrations/20261209150000_team_chat_reads.sql"
assert("migration file exists", existsSync(new URL(`../${migPath}`, import.meta.url)))
const sql = read(migPath)
const flat = sql.replace(/--.*$/gm, "").replace(/\s+/g, " ")
assert("sql: table with composite PK and cascades", /CREATE TABLE IF NOT EXISTS public\.team_chat_reads/i.test(flat) && /PRIMARY KEY \(team_id, user_id\)/i.test(flat) && /REFERENCES public\.teams\(id\) ON DELETE CASCADE/i.test(flat) && /REFERENCES auth\.users\(id\) ON DELETE CASCADE/i.test(flat))
assert("sql: RLS enabled", /ALTER TABLE public\.team_chat_reads ENABLE ROW LEVEL SECURITY/i.test(flat))
const policies = [...flat.matchAll(/CREATE POLICY (\w+) ON public\.team_chat_reads FOR (\w+) TO (\w+)/gi)]
assert("sql: exactly select / insert / update policies, authenticated only, no delete", policies.length === 3 && policies.every((p) => p[3] === "authenticated") && ["SELECT", "INSERT", "UPDATE"].every((c) => policies.some((p) => p[2].toUpperCase() === c)) && !policies.some((p) => /DELETE|ALL/i.test(p[2])))
assert("sql: every policy pins user_id = auth.uid() and the membership (member or owner)", (flat.match(/user_id = auth\.uid\(\)/g) ?? []).length >= 6 && (flat.match(/FROM public\.team_members tm/gi) ?? []).length >= 5 && (flat.match(/FROM public\.teams t /gi) ?? []).length >= 5)
assert("sql: future markers refused in insert/update checks", (flat.match(/last_read_at <= pg_catalog\.now\(\) \+ interval '1 minute'/g) ?? []).length === 2)
assert("sql: anon and public revoked, authenticated limited to select/insert/update", /REVOKE ALL ON TABLE public\.team_chat_reads FROM PUBLIC, anon, authenticated/i.test(flat) && /GRANT SELECT, INSERT, UPDATE ON TABLE public\.team_chat_reads TO authenticated/i.test(flat) && !/GRANT[^;]*DELETE[^;]*TO authenticated/i.test(flat))
assert("sql: indexes (user_id, and messages (team_id, created_at))", /idx_team_chat_reads_user_id/.test(flat) && /idx_team_messages_team_created_at ON public\.team_messages \(team_id, created_at\)/i.test(flat))
assert("sql: leave handled by an AFTER DELETE trigger on team_members, secdef with fixed search_path", /CREATE TRIGGER team_chat_reads_forget_member AFTER DELETE ON public\.team_members FOR EACH ROW/i.test(flat) && /team_chat_reads_forget_member\(\)[^$]*SECURITY DEFINER SET search_path = ''/i.test(flat))
assert("sql: both rpc are SECURITY INVOKER with search_path '' and not executable by anon", (flat.match(/SECURITY INVOKER/gi) ?? []).length === 2 && /REVOKE ALL ON FUNCTION public\.get_team_chat_unread_counts\(uuid\[\]\) FROM PUBLIC, anon/i.test(flat) && /REVOKE ALL ON FUNCTION public\.mark_team_chat_read\(uuid, uuid\) FROM PUBLIC, anon/i.test(flat))
assert("sql: own messages excluded, marker never moves back, count capped", /sender_id <> auth\.uid\(\)/.test(flat) && /GREATEST\(/i.test(flat) && /LIMIT 100/.test(flat))
assert("sql: rejoin baseline = joined_at", /COALESCE\(tm\.joined_at, t\.created_at\)/.test(flat))

// ---------- 6. SQL RLS test shipped for staging ----------
assert("scripts/sql/test-team-chat-reads-rls.sql is rollback-only (ends in RAISE EXCEPTION)", existsSync(new URL("../scripts/sql/test-team-chat-reads-rls.sql", import.meta.url)) && /RAISE EXCEPTION/.test(read("scripts/sql/test-team-chat-reads-rls.sql")))

if (failed > 0) {
  console.error(`\n${failed} assertion(s) failed`)
  process.exit(1)
}
console.log("\nall squad-unread checks passed")