import { readFileSync } from "node:fs"
import {
  isJamEndDatePast,
  utcDayKey,
  validateJamEndDateChange,
  validateNewJamEndDate,
} from "../lib/jam-end-date-rules.ts"

let failed = 0
function assert(name, cond) {
  if (cond) {
    console.log(`ok  ${name}`)
  } else {
    failed += 1
    console.error(`fail  ${name}`)
  }
}

const NOW = Date.parse("2026-12-08T15:00:00.000Z") // after the 12:00 UTC noon of "today"

// ---------- 1) pure rules ----------
assert("utcDayKey: noon", utcDayKey("2026-12-08T12:00:00.000Z") === "2026-12-08")
assert("utcDayKey: legacy end of day", utcDayKey("2026-12-08T23:59:59.999Z") === "2026-12-08")
assert("utcDayKey: invalid/empty -> null", utcDayKey("nope") === null && utcDayKey(null) === null && utcDayKey("") === null)
assert("past: yesterday is past", isJamEndDatePast("2026-12-07T12:00:00.000Z", NOW))
assert("past: today noon (already elapsed) is NOT past (UTC calendar day)", !isJamEndDatePast("2026-12-08T12:00:00.000Z", NOW))
assert("past: tomorrow is not past", !isJamEndDatePast("2026-12-09T12:00:00.000Z", NOW))

assert("new: future ok", validateNewJamEndDate({ endIso: "2027-01-10T12:00:00.000Z", nowMs: NOW }).ok)
assert("new: today ok", validateNewJamEndDate({ endIso: "2026-12-08T12:00:00.000Z", nowMs: NOW }).ok)
{
  const r = validateNewJamEndDate({ endIso: "2026-12-07T12:00:00.000Z", nowMs: NOW })
  assert("new: past day refused (PAST_END_DATE)", !r.ok && r.code === "PAST_END_DATE")
  const bad = validateNewJamEndDate({ endIso: "garbage", nowMs: NOW })
  assert("new: invalid refused (INVALID_DATE)", !bad.ok && bad.code === "INVALID_DATE")
}

const existing = "2026-12-20T12:00:00.000Z"
assert(
  "change: unchanged day ok even if claimed",
  validateJamEndDateChange({ existingEndIso: existing, nextEndIso: "2026-12-20T23:59:59.999Z", alreadyClaimed: true, nowMs: NOW }).ok,
)
assert(
  "change: unchanged past day ok (legacy ended listing, other edits)",
  validateJamEndDateChange({ existingEndIso: "2026-11-01T23:59:59.999Z", nextEndIso: "2026-11-01T12:00:00.000Z", alreadyClaimed: false, nowMs: NOW }).ok,
)
{
  const r = validateJamEndDateChange({ existingEndIso: existing, nextEndIso: "2026-12-25T12:00:00.000Z", alreadyClaimed: true, nowMs: NOW })
  assert("change: new day after claim refused (ALREADY_CLAIMED)", !r.ok && r.code === "ALREADY_CLAIMED")
  const p = validateJamEndDateChange({ existingEndIso: existing, nextEndIso: "2026-12-01T12:00:00.000Z", alreadyClaimed: false, nowMs: NOW })
  assert("change: move to past day refused (PAST_END_DATE)", !p.ok && p.code === "PAST_END_DATE")
  const f = validateJamEndDateChange({ existingEndIso: existing, nextEndIso: "2027-01-05T12:00:00.000Z", alreadyClaimed: false, nowMs: NOW })
  assert("change: renew into the future ok", f.ok)
  const n = validateJamEndDateChange({ existingEndIso: null, nextEndIso: "2027-01-05T12:00:00.000Z", alreadyClaimed: false, nowMs: NOW })
  assert("change: legacy row without end date can get a future one", n.ok)
  const i = validateJamEndDateChange({ existingEndIso: existing, nextEndIso: "x", alreadyClaimed: false, nowMs: NOW })
  assert("change: invalid refused", !i.ok && i.code === "INVALID_DATE")
}

// ---------- 2) migration guards (static) ----------
const sql = readFileSync(new URL("../supabase/migrations/20261208120000_teams_protect_jam_reward.sql", import.meta.url), "utf8")
const code = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n")
assert("sql: function pinned search_path = ''", /SET search_path = ''/.test(code))
assert("sql: trigger function is SECURITY INVOKER (current_user = real caller)", !/SECURITY DEFINER/i.test(code))
assert("sql: trusted roles exempt (service_role, postgres, supabase_admin)", /current_user IN \('service_role', 'postgres', 'supabase_admin'\)/.test(code))
assert("sql: claimed flag change refused", /jam_completion_xp_claimed IS DISTINCT FROM OLD\.jam_completion_xp_claimed/.test(code))
assert("sql: claimed=true on INSERT refused", /NEW\.jam_completion_xp_claimed IS DISTINCT FROM false/.test(code))
assert("sql: end date locked after claim", /IF OLD\.jam_completion_xp_claimed THEN/.test(code))
assert("sql: past end day refused", (code.match(/< today_utc/g) ?? []).length === 2)
assert("sql: idempotent (OR REPLACE + DROP TRIGGER IF EXISTS)", /CREATE OR REPLACE FUNCTION public\.teams_protect_jam_reward/.test(code) && /DROP TRIGGER IF EXISTS teams_protect_jam_reward_trg/.test(code))
assert("sql: BEFORE INSERT OR UPDATE per row", /BEFORE INSERT OR UPDATE ON public\.teams\s+FOR EACH ROW/.test(code))
assert("sql: EXECUTE revoked from API roles", /REVOKE EXECUTE ON FUNCTION public\.teams_protect_jam_reward\(\) FROM PUBLIC, anon, authenticated/.test(code))
assert("sql: no data writes", !/\b(INSERT INTO|UPDATE\s+public|DELETE FROM)\b/i.test(code))

// ---------- 3) server code wiring (static) ----------
const actions = readFileSync(new URL("../app/actions/create-team-actions.ts", import.meta.url), "utf8")
assert("actions: createTeam refuses past end date", /validateNewJamEndDate\(/.test(actions))
assert("actions: updateTeamJamListing uses change rule + reads claimed flag", /validateJamEndDateChange\(/.test(actions) && /jam_completion_xp_claimed/.test(actions))
const claim = readFileSync(new URL("../app/actions/team-gamification-actions.ts", import.meta.url), "utf8")
const claimWrites = claim.split("\n").filter((l) => /\.update\(\{ jam_completion_xp_claimed/.test(l))
assert("claim: both writes (claim + rollback) present", claimWrites.length === 2)
assert("claim: writes go through admin client", /const admin = createAdminClient\(\)/.test(claim) && !/supabase\s*\.from\("teams"\)\s*\.update/.test(claim))

if (failed > 0) {
  console.error(`\n${failed} check(s) failed`)
  process.exit(1)
}
console.log("\nall D1 checks passed")