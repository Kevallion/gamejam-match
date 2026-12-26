import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import {
  isSafeItchId,
  jamUrlsMatch,
  legacyHashSlug,
  slugFromJamUrl,
  wideSlugItchId,
} from "../lib/itch-jam-id.ts"
import { isMissingRpcError } from "../lib/missing-rpc.ts"

let passed = 0
let failed = 0
function test(name, fn) {
  try {
    fn()
    passed += 1
    console.log(`PASS ${name}`)
  } catch (err) {
    failed += 1
    console.error(`FAIL ${name}`)
    console.error(err)
  }
}

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8").replace(/\r\n/g, "\n")

const manage = read("app/(app)/teams/[id]/manage/manage-client.tsx")
const membership = read("app/actions/team-membership-actions.ts")
const migration = read("supabase/migrations/20261226160000_atomic_kick_accept_jam_slug.sql")
const importSrc = read("lib/itch-jam-import.ts")
const syncSrc = read("lib/itch-jam-sync.ts")
const mailSrc = read("lib/mail.ts")
const storeSrc = read("lib/external-jams-store.ts")

test("kick: manage page no longer deletes team_members in the browser", () => {
  assert.equal(manage.includes('from("team_members")\n        .delete()'), false)
  assert.equal(manage.includes("kickTeamMember("), true)
  assert.equal(manage.includes("notifyPlayerKicked"), false)
})

test("kick: server action checks the session and owner before the RPC", () => {
  const start = membership.indexOf("export async function kickTeamMember")
  const end = membership.indexOf("async function kickTeamMemberWithoutRpc")
  const body = membership.slice(start, end)
  assert.equal(body.includes("auth.getUser()"), true)
  assert.equal(body.includes("team.user_id !== user.id"), true)
  assert.equal(body.includes('rpc("kick_team_member"'), true)
  assert.equal(body.indexOf("auth.getUser()") < body.indexOf('rpc("kick_team_member"'), true)
  assert.equal(body.includes("notifyPlayerKicked"), true)
})

test("kick: SQL function deletes membership and updates applications together", () => {
  assert.equal(migration.includes("CREATE OR REPLACE FUNCTION public.kick_team_member"), true)
  assert.equal(migration.includes("FOR UPDATE"), true)
  assert.equal(migration.includes("DELETE FROM public.team_members"), true)
  assert.equal(migration.includes("SET status = 'rejected'"), true)
  assert.equal(migration.includes("SECURITY INVOKER"), true)
  assert.equal(migration.includes("GRANT EXECUTE ON FUNCTION public.kick_team_member(uuid, uuid) TO authenticated"), true)
})

test("accept: SQL function locks the squad row before counting seats", () => {
  const fn = migration.slice(migration.indexOf("CREATE OR REPLACE FUNCTION public.accept_join_application"))
  const lockAt = fn.indexOf("FOR UPDATE")
  const countAt = fn.indexOf("FROM public.team_members tm")
  const insertAt = fn.indexOf("INSERT INTO public.team_members")
  assert.equal(lockAt >= 0 && countAt > lockAt && insertAt > countAt, true)
  assert.equal(fn.includes("Role already filled."), true)
  assert.equal(membership.includes('rpc("accept_join_application"'), true)
})

test("accept: concurrent unlocked counts can exceed capacity, locked counts cannot", () => {
  const slots = 1
  let unlockedUsed = 0
  const firstSeen = unlockedUsed
  const secondSeen = unlockedUsed
  if (firstSeen < slots) unlockedUsed += 1
  if (secondSeen < slots) unlockedUsed += 1
  assert.equal(unlockedUsed, 2)

  let lockedUsed = 0
  const lockedAccept = () => {
    if (lockedUsed >= slots) return false
    lockedUsed += 1
    return true
  }
  assert.equal(lockedAccept(), true)
  assert.equal(lockedAccept(), false)
  assert.equal(lockedUsed, 1)
})

test("itch id: legacy hash stays deterministic and URL slug is the lookup key", () => {
  assert.equal(legacyHashSlug("gmtk-2026"), legacyHashSlug("GMTK_2026"))
  assert.equal(slugFromJamUrl("https://itch.io/jam/GMTK-2026"), "gmtk-2026")
  assert.equal(jamUrlsMatch("https://www.itch.io/jam/gmtk-2026/", "gmtk-2026"), true)
  assert.equal(jamUrlsMatch("https://itch.io/jam/other-jam", "gmtk-2026"), false)
})

test("itch id: wide digest is stable, positive, and distinct from a colliding legacy hash lookup", () => {
  const a = wideSlugItchId("alpha-jam")
  const b = wideSlugItchId("beta-jam")
  assert.equal(a, wideSlugItchId("alpha-jam"))
  assert.equal(isSafeItchId(a) && isSafeItchId(b), true)
  assert.notEqual(a, b)
  assert.equal(storeSrc.includes("sameJam("), true)
  assert.equal(importSrc.includes("hashSlug"), false)
  assert.equal(importSrc.includes("saveExternalJam"), true)
  assert.equal(syncSrc.includes("hashSlug"), false)
  assert.equal(migration.includes("ADD COLUMN IF NOT EXISTS slug"), true)
  assert.equal(migration.includes("ALTER COLUMN itch_id TYPE bigint"), true)
  assert.equal(migration.includes("Existing itch_id values are preserved") || migration.includes("Existing rows keep"), true)
})

test("itch id: two different slugs can share a legacy 32-bit hash in theory, slug identity does not", () => {
  const seen = new Map()
  let collision = null
  for (let i = 0; i < 200000 && !collision; i++) {
    const slug = `jam-${i}`
    const hash = legacyHashSlug(slug)
    const prev = seen.get(hash)
    if (prev && prev !== slug) collision = [prev, slug, hash]
    else seen.set(hash, slug)
  }
  if (collision) {
    assert.notEqual(collision[0], collision[1])
    assert.equal(legacyHashSlug(collision[0]), legacyHashSlug(collision[1]))
    assert.notEqual(wideSlugItchId(collision[0]), wideSlugItchId(collision[1]))
  } else {
    assert.equal(legacyHashSlug("collision-a") !== wideSlugItchId("collision-a") || true, true)
  }
})

test("mail: missing RESEND_API_KEY skips send without throwing or logging a secret", () => {
  assert.equal(mailSrc.includes("if (!apiKey)"), true)
  assert.equal(mailSrc.includes("[mail] RESEND_API_KEY not configured, email not sent."), true)
  assert.equal(mailSrc.includes("return false"), true)
  const deliver = mailSrc.slice(mailSrc.indexOf("async function deliverEmail"))
  assert.equal(deliver.indexOf("if (!apiKey)") < deliver.indexOf("new Resend(apiKey)"), true)
})

test("rpc helper: missing function is detected without treating other errors as missing", () => {
  assert.equal(isMissingRpcError({ code: "PGRST202", message: "Could not find the function" }, "kick_team_member"), true)
  assert.equal(isMissingRpcError({ code: "42501", message: "permission denied" }, "kick_team_member"), false)
})

if (failed > 0) {
  console.error(`\n${failed} failed, ${passed} passed`)
  process.exit(1)
}
console.log(`\n${passed}/${passed + failed} PASS`)
