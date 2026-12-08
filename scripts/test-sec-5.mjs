import {
  isRedirectStatus,
  parseItchJamUrl,
  redirectTargetIsItchJam,
} from "../lib/itch-jam-url.ts"
import { isCronRequestAuthorized } from "../lib/cron-auth.ts"
import { decideJamCompletionClaim } from "../lib/jam-completion-claim.ts"

let failed = 0
function assert(name, cond) {
  if (cond) {
    console.log(`ok  ${name}`)
  } else {
    failed += 1
    console.error(`fail  ${name}`)
  }
}

// ---------- 2) URL validation ----------
{
  const r = parseItchJamUrl("https://itch.io/jam/ludum-dare-55")
  assert("url: canonical itch.io jam accepted", r.ok && r.slug === "ludum-dare-55" && r.canonical === "https://itch.io/jam/ludum-dare-55")
  const w = parseItchJamUrl("https://www.itch.io/jam/ludum-dare-55/")
  assert("url: www.itch.io with trailing slash accepted, canonical is itch.io", w.ok && w.canonical === "https://itch.io/jam/ludum-dare-55")
  const u = parseItchJamUrl("  https://itch.io/jam/Ludum_Dare_55  ")
  assert("url: trimmed, slug lower-cased, underscore to dash", u.ok && u.slug === "ludum-dare-55")
}
const rejected = [
  ["http (not https)", "http://itch.io/jam/ludum-dare-55"],
  ["credentials", "https://user:pass@itch.io/jam/ludum-dare-55"],
  ["username only", "https://user@itch.io/jam/ludum-dare-55"],
  ["port", "https://itch.io:8443/jam/ludum-dare-55"],
  ["port 443 explicit", "https://itch.io:443/jam/ludum-dare-55"],
  ["other host", "https://example.com/jam/ludum-dare-55"],
  ["look-alike host suffix", "https://itch.io.evil.example/jam/ludum-dare-55"],
  ["subdomain", "https://evil.itch.io/jam/ludum-dare-55"],
  ["ip address", "https://169.254.169.254/jam/ludum-dare-55"],
  ["localhost", "https://localhost/jam/ludum-dare-55"],
  ["other path", "https://itch.io/games/ludum-dare-55"],
  ["deeper path", "https://itch.io/jam/ludum-dare-55/entries"],
  ["query string", "https://itch.io/jam/ludum-dare-55?next=https://evil.example"],
  ["fragment", "https://itch.io/jam/ludum-dare-55#x"],
  ["javascript scheme", "javascript:alert(1)"],
  ["file scheme", "file:///etc/passwd"],
  ["protocol-relative", "//itch.io/jam/ludum-dare-55"],
  ["empty slug", "https://itch.io/jam/"],
  ["encoded slash in slug", "https://itch.io/jam/a%2Fb"],
  ["empty string", ""],
  ["not a string", 42],
  ["null", null],
]
for (const [name, value] of rejected) {
  assert(`url: ${name} rejected`, parseItchJamUrl(value).ok === false)
}

assert("redirect: 3xx detected", isRedirectStatus(301) && isRedirectStatus(302) && isRedirectStatus(307) && !isRedirectStatus(200) && !isRedirectStatus(404))
assert("redirect: to another host is not an itch jam", redirectTargetIsItchJam("https://evil.example/x", "https://itch.io/jam/a-b") === false)
assert("redirect: to itch.io root is not a jam page", redirectTargetIsItchJam("/", "https://itch.io/jam/a-b") === false)
assert("redirect: relative to another itch jam page is allowed-host", redirectTargetIsItchJam("/jam/other-jam", "https://itch.io/jam/a-b") === true)
assert("redirect: missing location", redirectTargetIsItchJam(null, "https://itch.io/jam/a-b") === false)

// ---------- 1) cron secret ----------
const secret = "s3cr3t-value-123"
assert("cron: missing secret config -> denied", isCronRequestAuthorized(`Bearer ${secret}`, undefined) === false)
assert("cron: empty secret config -> denied", isCronRequestAuthorized("Bearer ", "") === false)
assert("cron: no header -> denied", isCronRequestAuthorized(null, secret) === false)
assert("cron: wrong secret -> denied", isCronRequestAuthorized("Bearer nope", secret) === false)
assert("cron: same length wrong secret -> denied", isCronRequestAuthorized(`Bearer ${"x".repeat(secret.length)}`, secret) === false)
assert("cron: secret without Bearer prefix -> denied", isCronRequestAuthorized(secret, secret) === false)
assert("cron: correct Bearer secret -> allowed", isCronRequestAuthorized(`Bearer ${secret}`, secret) === true)
assert("cron: case-insensitive scheme", isCronRequestAuthorized(`bearer ${secret}`, secret) === true)

// ---------- 3) jam completion claim ----------
const owner = "11111111-1111-4111-8111-111111111111"
const other = "22222222-2222-4222-8222-222222222222"
const now = Date.parse("2026-12-08T12:00:00Z")
const ended = { user_id: owner, jam_completion_xp_claimed: false, jam_end_date: "2026-12-01T00:00:00Z" }
const code = (r, c) => r.ok === false && r.code === c
assert("claim: no session -> UNAUTHORIZED", code(decideJamCompletionClaim({ otherMemberCount: 1, sessionUserId: null, team: ended, nowMs: now }), "UNAUTHORIZED"))
assert("claim: unknown team -> NOT_FOUND", code(decideJamCompletionClaim({ otherMemberCount: 1, sessionUserId: owner, team: null, nowMs: now }), "NOT_FOUND"))
assert("claim: not the owner -> FORBIDDEN", code(decideJamCompletionClaim({ otherMemberCount: 1, sessionUserId: other, team: ended, nowMs: now }), "FORBIDDEN"))
assert("claim: already claimed -> ALREADY_CLAIMED", code(decideJamCompletionClaim({ otherMemberCount: 1, sessionUserId: owner, team: { ...ended, jam_completion_xp_claimed: true }, nowMs: now }), "ALREADY_CLAIMED"))
assert("claim: jam still running -> JAM_NOT_FINISHED", code(decideJamCompletionClaim({ otherMemberCount: 1, sessionUserId: owner, team: { ...ended, jam_end_date: "2027-01-01T00:00:00Z" }, nowMs: now }), "JAM_NOT_FINISHED"))
assert("claim: no jam end date -> JAM_NOT_FINISHED", code(decideJamCompletionClaim({ otherMemberCount: 1, sessionUserId: owner, team: { ...ended, jam_end_date: null }, nowMs: now }), "JAM_NOT_FINISHED"))
assert("claim: invalid jam end date -> JAM_NOT_FINISHED", code(decideJamCompletionClaim({ otherMemberCount: 1, sessionUserId: owner, team: { ...ended, jam_end_date: "nope" }, nowMs: now }), "JAM_NOT_FINISHED"))
assert("claim: owner, ended jam, not claimed -> ok", decideJamCompletionClaim({ otherMemberCount: 1, sessionUserId: owner, team: ended, nowMs: now }).ok === true)

if (failed > 0) {
  console.error(`\n${failed} check(s) failed`)
  process.exit(1)
}
console.log("\nall SEC-5 checks passed")