import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, "..")

const { isValidCronAuthHeader } = await import("../lib/cron-auth.ts")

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

test("P2-5 cron-auth rejects missing secret or header", () => {
  assert.equal(isValidCronAuthHeader(null, "secret123"), false)
  assert.equal(isValidCronAuthHeader("", "secret123"), false)
  assert.equal(isValidCronAuthHeader("Bearer secret123", undefined), false)
  assert.equal(isValidCronAuthHeader("Bearer secret123", ""), false)
})

test("P2-5 cron-auth rejects mismatched lengths and multibyte UTF-8 without throwing", () => {
  assert.equal(isValidCronAuthHeader("Bearer short", "much-longer-secret"), false)
  assert.equal(isValidCronAuthHeader("Bearer much-longer-secret", "short"), false)
  assert.equal(isValidCronAuthHeader("Bearer ééé", "aaa"), false)
  assert.equal(isValidCronAuthHeader("secret123", "secret123"), false)
})

test("P2-5 cron-auth rejects same-length wrong secret and accepts exact match", () => {
  assert.equal(isValidCronAuthHeader("Bearer secret124", "secret123"), false)
  assert.equal(isValidCronAuthHeader("Bearer secret123", "secret123"), true)
})

test("P2-5 both cron routes use timing-safe isValidCronAuthHeader", () => {
  for (const rel of [
    "app/api/cron/jam-reminders/route.ts",
    "app/api/cron/refresh-upcoming-jams/route.ts",
  ]) {
    const src = fs.readFileSync(path.join(root, rel), "utf8")
    assert.ok(src.includes("isValidCronAuthHeader"), `${rel} must use isValidCronAuthHeader`)
    assert.ok(!src.includes("auth !== `Bearer ${secret}`"), `${rel} must not use raw !== on CRON_SECRET`)
  }
})

test("P2-3 jam-reminders reserves reminded_1d_at and reminded_7d_at atomically before inserting notification", () => {
  const src = fs.readFileSync(path.join(root, "app/api/cron/jam-reminders/route.ts"), "utf8")

  const idxReserve1d = src.indexOf("update({ reminded_1d_at: nowIso })")
  const idxIsNull1d = src.indexOf('.is("reminded_1d_at", null)')
  const idxNotify1d = src.indexOf("starts tomorrow")
  assert.ok(idxReserve1d > 0 && idxIsNull1d > idxReserve1d, "1d atomic update with IS NULL missing")
  assert.ok(idxNotify1d > idxIsNull1d, "1d notification insert must happen after atomic reservation")

  const idxReserve7d = src.indexOf("update({ reminded_7d_at: nowIso })")
  const idxIsNull7d = src.indexOf('.is("reminded_7d_at", null)')
  const idxNotify7d = src.indexOf("starts in less than a week")
  assert.ok(idxReserve7d > 0 && idxIsNull7d > idxReserve7d, "7d atomic update with IS NULL missing")
  assert.ok(idxNotify7d > idxIsNull7d, "7d notification insert must happen after atomic reservation")

  assert.equal((src.match(/\.select\("id"\)\r?\n\s*\.maybeSingle\(\)/g) ?? []).length, 2)
})

test("P2-4 quota constants match DB caps", () => {
  const wsSchema = fs.readFileSync(path.join(root, "lib/team-workspace-schema.ts"), "utf8")
  const bmSchema = fs.readFileSync(path.join(root, "lib/jam-bookmarks-schema.ts"), "utf8")
  assert.ok(wsSchema.includes("export const MAX_TEAM_TASKS = 200"))
  assert.ok(wsSchema.includes("export const MAX_TEAM_NOTES = 50"))
  assert.ok(wsSchema.includes("export const MAX_TEAM_LINKS = 50"))
  assert.ok(bmSchema.includes("export const MAX_JAM_BOOKMARKS = 200"))
})

test("P2-5 & P2-7 server actions use neutral squad error and return zero raw error.message", () => {
  const ws = fs.readFileSync(path.join(root, "app/actions/team-workspace-actions.ts"), "utf8")
  assert.ok(ws.includes('"Squad not found or access denied."'))
  assert.ok(!ws.includes('"Squad not found."'))
  assert.ok(!ws.includes('"Only squad members can access this workspace."'))
  assert.ok(!/return\s*\{[^}]*error\s*:\s*(err|error|insertError|deleteError|lookupError)\??\.message/.test(ws))

  const bm = fs.readFileSync(path.join(root, "app/actions/jam-bookmark-actions.ts"), "utf8")
  assert.ok(!/return\s*\{[^}]*error\s*:\s*(err|error|insertError|deleteError|lookupError)\??\.message/.test(bm))
})

test("P2-2..P2-5 SQL migration contains expected triggers, locks, search_path, and revokes", () => {
  const sql = fs.readFileSync(
    path.join(root, "supabase/migrations/20261224190500_qa_p2_s7_s9_s10_hardening.sql"),
    "utf8",
  )
  assert.ok(sql.includes("trg_team_tasks_check_assignee"))
  assert.ok(sql.includes("trg_jam_bookmarks_protect_reminded_at"))
  assert.ok(sql.includes("trg_team_tasks_quota"))
  assert.ok(sql.includes("trg_team_notes_quota"))
  assert.ok(sql.includes("trg_team_links_quota"))
  assert.ok(sql.includes("trg_jam_bookmarks_quota"))
  assert.equal((sql.match(/pg_advisory_xact_lock/g) ?? []).length, 4)
  assert.ok(sql.includes("ALTER FUNCTION public.is_team_owner_or_member(uuid)"))
  assert.ok(sql.includes("SET search_path = public, pg_temp"))
  assert.ok(sql.includes("REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE"))
  assert.ok(sql.includes("REVOKE UPDATE ON TABLE public.team_links"))
})

test("P2-6 privacy page documents saved jams/reminders and private squad workspace without dashes or Sparkles", () => {
  const src = fs.readFileSync(path.join(root, "app/(site)/privacy/page.tsx"), "utf8")
  assert.ok(src.includes("Saved jams and reminders"))
  assert.ok(src.includes("Private squad workspace"))
  assert.ok(src.includes("deleted automatically when the squad is"))
  assert.ok(!src.includes("\u2014"), "privacy page must not contain em-dash")
  assert.ok(!src.includes("\u2013"), "privacy page must not contain en-dash")
  assert.ok(!src.includes("Sparkles"), "privacy page must not contain Sparkles")
})

console.log(`ALL ${passed} TESTS PASSED`)
