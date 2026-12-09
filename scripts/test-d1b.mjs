import { existsSync, readFileSync } from "node:fs"
import {
  countOtherMembers,
  decideJamCompletionClaim,
  isJamUtcDayOver,
  jamFinishedAtMs,
  startOfUtcDayIso,
} from "../lib/jam-completion-claim.ts"

let failed = 0
function assert(name, cond) {
  if (cond) {
    console.log(`ok  ${name}`)
  } else {
    failed += 1
    console.error(`fail  ${name}`)
  }
}
const code = (r, c) => r.ok === false && r.code === c

const owner = "11111111-1111-4111-8111-111111111111"
const m1 = "22222222-2222-4222-8222-222222222222"
const m2 = "33333333-3333-4333-8333-333333333333"

// ---------- 1) jam finished = end of its UTC day ----------
assert("finished-at: noon storage -> next day 00:00 UTC", jamFinishedAtMs("2026-12-08T12:00:00.000Z") === Date.parse("2026-12-09T00:00:00.000Z"))
assert("finished-at: legacy 23:59:59.999 -> next day 00:00 UTC", jamFinishedAtMs("2026-12-08T23:59:59.999Z") === Date.parse("2026-12-09T00:00:00.000Z"))
assert("finished-at: month rollover", jamFinishedAtMs("2026-12-31T12:00:00.000Z") === Date.parse("2027-01-01T00:00:00.000Z"))
assert("finished-at: offset timestamp uses its UTC day (2026-12-09T00:30+02 = Dec 8 UTC)", jamFinishedAtMs("2026-12-09T00:30:00+02:00") === Date.parse("2026-12-09T00:00:00.000Z"))
assert("day over: end day 12:00, now 15:00 same day -> NOT over (old SEC-5 would allow)", !isJamUtcDayOver("2026-12-08T12:00:00.000Z", Date.parse("2026-12-08T15:00:00.000Z")))
assert("day over: 23:59:59.999 same day -> not over", !isJamUtcDayOver("2026-12-08T12:00:00.000Z", Date.parse("2026-12-08T23:59:59.999Z")))
assert("day over: exactly next day 00:00 -> over", isJamUtcDayOver("2026-12-08T12:00:00.000Z", Date.parse("2026-12-09T00:00:00.000Z")))
assert("day over: next day later -> over", isJamUtcDayOver("2026-12-08T23:59:59.999Z", Date.parse("2026-12-10T08:00:00.000Z")))
assert("day over: null / invalid -> not over", !isJamUtcDayOver(null, Date.now()) && !isJamUtcDayOver("nope", Date.now()))
assert("cutoff: start of today UTC", startOfUtcDayIso(Date.parse("2026-12-09T13:45:00.000Z")) === "2026-12-09T00:00:00.000Z")
// equivalence: jam_end_date < startOfUtcDay(now)  <=>  isJamUtcDayOver
for (const [end, now] of [
  ["2026-12-08T12:00:00.000Z", "2026-12-08T15:00:00.000Z"],
  ["2026-12-08T23:59:59.999Z", "2026-12-09T00:00:00.000Z"],
  ["2026-12-08T00:00:00.000Z", "2026-12-08T00:00:00.000Z"],
  ["2026-12-07T12:00:00.000Z", "2026-12-08T00:00:00.001Z"],
]) {
  const sqlLike = Date.parse(end) < Date.parse(startOfUtcDayIso(Date.parse(now)))
  assert(`cutoff equivalence ${end} / ${now}`, sqlLike === isJamUtcDayOver(end, Date.parse(now)))
}

// ---------- 2) members besides the owner ----------
assert("members: empty -> 0", countOtherMembers([], owner) === 0 && countOtherMembers(null, owner) === 0)
assert("members: only the owner -> 0", countOtherMembers([{ user_id: owner }], owner) === 0)
assert("members: one other -> 1", countOtherMembers([{ user_id: m1 }], owner) === 1)
assert("members: owner + one other -> 1", countOtherMembers([{ user_id: owner }, { user_id: m1 }], owner) === 1)
assert("members: duplicates counted once", countOtherMembers([{ user_id: m1 }, { user_id: m1 }], owner) === 1)
assert("members: null user_id ignored", countOtherMembers([{ user_id: null }, { user_id: m2 }], owner) === 1)

// ---------- 3) decision ----------
const finished = { user_id: owner, jam_completion_xp_claimed: false, jam_end_date: "2026-12-07T12:00:00.000Z" }
const now = Date.parse("2026-12-08T10:00:00.000Z")
const base = { sessionUserId: owner, team: finished, otherMemberCount: 1, nowMs: now }
assert("decide: finished day + 1 other member -> ok", decideJamCompletionClaim(base).ok === true)
assert("decide: no session -> UNAUTHORIZED", code(decideJamCompletionClaim({ ...base, sessionUserId: null }), "UNAUTHORIZED"))
assert("decide: not owner -> FORBIDDEN", code(decideJamCompletionClaim({ ...base, sessionUserId: m1 }), "FORBIDDEN"))
assert("decide: claimed -> ALREADY_CLAIMED", code(decideJamCompletionClaim({ ...base, team: { ...finished, jam_completion_xp_claimed: true } }), "ALREADY_CLAIMED"))
assert(
  "decide: jam end today (noon) and now later today -> JAM_NOT_FINISHED",
  code(decideJamCompletionClaim({ ...base, team: { ...finished, jam_end_date: "2026-12-08T12:00:00.000Z" } }), "JAM_NOT_FINISHED"),
)
assert(
  "decide: end yesterday, now just after 00:00 UTC -> ok",
  decideJamCompletionClaim({ ...base, nowMs: Date.parse("2026-12-08T00:00:00.000Z") }).ok === true,
)
assert("decide: 0 other members -> NOT_ENOUGH_MEMBERS", code(decideJamCompletionClaim({ ...base, otherMemberCount: 0 }), "NOT_ENOUGH_MEMBERS"))
assert("decide: NaN member count -> NOT_ENOUGH_MEMBERS", code(decideJamCompletionClaim({ ...base, otherMemberCount: Number.NaN }), "NOT_ENOUGH_MEMBERS"))
assert(
  "decide: jam not finished beats member check",
  code(decideJamCompletionClaim({ ...base, otherMemberCount: 0, team: { ...finished, jam_end_date: "2026-12-20T12:00:00.000Z" } }), "JAM_NOT_FINISHED"),
)

// ---------- 4) static wiring ----------
const action = readFileSync(new URL("../app/actions/team-gamification-actions.ts", import.meta.url), "utf8")
assert("action: conditional update uses .lt(jam_end_date, start of today UTC)", /\.lt\("jam_end_date", dayCutoffIso\)/.test(action) && /const dayCutoffIso = startOfUtcDayIso\(nowMs\)/.test(action))
assert("action: no old .lte(jam_end_date, now)", !/\.lte\("jam_end_date"/.test(action))
assert("action: members read via admin client", /admin\s*\.from\("team_members"\)\s*\.select\("user_id"\)/.test(action))
assert("action: codes returned", /code: decision\.code/.test(action))
// ds20 keeps pages under the (app) route group; master keeps them at the app root.
const managePagePaths = ["../app/(app)/teams/[id]/manage/manage-client.tsx", "../app/teams/[id]/manage/manage-client.tsx"]
const managePagePath = managePagePaths.find((p) => existsSync(new URL(p, import.meta.url)))
const page = readFileSync(new URL(managePagePath, import.meta.url), "utf8")
assert("manage page: claim button disabled until both rules hold", /disabled=\{jamXpClaimBusy \|\| !canClaim\}/.test(page))

if (failed > 0) {
  console.error(`\n${failed} check(s) failed`)
  process.exit(1)
}
console.log("\nall D1b checks passed")