import assert from "node:assert/strict"
import { register } from "node:module"
import { dirname, join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const loaderSource = `
import { existsSync } from "node:fs"
import { resolve as presolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
const root = ${JSON.stringify(root)}
export async function resolve(specifier, context, next) {
  let spec = specifier
  if (spec.startsWith("@/")) spec = pathToFileURL(presolve(root, spec.slice(2))).href
  try {
    return await next(spec, context)
  } catch (err) {
    if ((spec.startsWith(".") || spec.startsWith("file:")) && !spec.endsWith(".ts") && !spec.endsWith(".tsx") && !spec.endsWith(".js") && !spec.endsWith(".mjs")) {
      const base = spec.startsWith("file:") ? fileURLToPath(spec) : presolve(dirnamePath(context.parentURL), spec)
      for (const ext of [".ts", ".tsx", "/index.ts"]) {
        if (existsSync(base + ext)) return next(pathToFileURL(base + ext).href, context)
      }
    }
    throw err
  }
}
function dirnamePath(u) {
  const p = fileURLToPath(u)
  return p.slice(0, Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\\\")))
}
`
register("data:text/javascript;base64," + Buffer.from(loaderSource).toString("base64"), pathToFileURL(join(root, "scripts/test-batch-back-1.mjs")))

const { buildTeamCreationFollowUpEmail, safeHttpUrl, TEAM_CREATION_FOLLOW_UP_SUBJECT } = await import("../lib/team-creation-email.ts")
const { getEmailLayout } = await import("../lib/mail-template.ts")
const { COVER_MODES, GAME_GENRE_SLUGS, normalizeTeamCover } = await import("../lib/team-cover-schema.ts")
const { createTeamFormSchema, updateTeamJamListingSchema } = await import("../lib/team-listing-schema.ts")

let passed = 0
let failed = 0
function test(name, fn) {
  try {
    fn()
    passed++
    console.log(`PASS ${name}`)
  } catch (err) {
    failed++
    console.error(`FAIL ${name}\n  ${err.message}`)
  }
}

const LONG_DASH = /[\u2013\u2014]/
const XSS = `<script>alert("x")</script>&'`
const SITE = "https://gamejamcrew.com"
const full = {
  teamId: "8a3f9c21-0000-4000-8000-000000000001",
  teamName: "Neon Lanterns",
  jamName: "Brackeys Game Jam 2027",
  engine: "Godot",
  language: "English",
  openRoles: ["2D Artist", "Sound Designer"],
  teamUrl: `${SITE}/teams/8a3f9c21-0000-4000-8000-000000000001`,
  siteUrl: SITE,
}

test("exact subject", () => {
  const mail = buildTeamCreationFollowUpEmail(full)
  assert.equal(mail.subject, "Your squad is live: 3 quick steps to fill it")
  assert.equal(TEAM_CREATION_FOLLOW_UP_SUBJECT, mail.subject)
})

test("full render contains every field and links", () => {
  const mail = buildTeamCreationFollowUpEmail(full)
  for (const s of ["Neon Lanterns", "Brackeys Game Jam 2027", "Godot", "English", "2D Artist, Sound Designer", full.teamUrl, `${full.teamUrl}/manage?section=settings`, `${SITE}/find-members`, "Open &amp; Share Your Squad"]) {
    assert.ok(mail.contentHtml.includes(s), `missing ${s}`)
  }
  assert.ok(mail.text.includes(full.teamUrl))
})

for (const field of ["teamName", "jamName", "engine", "language"]) {
  test(`escapes ${field}`, () => {
    const mail = buildTeamCreationFollowUpEmail({ ...full, [field]: XSS })
    assert.ok(!mail.contentHtml.includes("<script>"), "raw <script> in HTML")
    assert.ok(mail.contentHtml.includes("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;&amp;&#039;"))
  })
}

test("escapes openRoles", () => {
  const mail = buildTeamCreationFollowUpEmail({ ...full, openRoles: [XSS, "<img src=x onerror=1>"] })
  assert.ok(!mail.contentHtml.includes("<script>"))
  assert.ok(!mail.contentHtml.includes("<img"))
})

test("escapes teamId in fallback URL", () => {
  const mail = buildTeamCreationFollowUpEmail({ ...full, teamUrl: null, teamId: `"><script>` })
  assert.ok(!mail.contentHtml.includes("<script>"))
  assert.ok(mail.contentHtml.includes("/teams/%22%3E%3Cscript%3E"))
})

test("unsafe teamUrl falls back to site team URL", () => {
  for (const bad of ["javascript:alert(1)", "data:text/html,hi", "//evil.example", "not a url", "https://u:p@evil.example/"]) {
    const mail = buildTeamCreationFollowUpEmail({ ...full, teamUrl: bad })
    assert.ok(!mail.contentHtml.includes("javascript:"), bad)
    assert.ok(!mail.contentHtml.includes("data:text"), bad)
    assert.ok(mail.contentHtml.includes(`${SITE}/teams/${full.teamId}`), bad)
  }
  assert.equal(safeHttpUrl("javascript:alert(1)"), null)
  assert.equal(safeHttpUrl("https://gamejamcrew.com/teams/x"), "https://gamejamcrew.com/teams/x")
})

test("teamUrl with quotes is escaped in href", () => {
  const mail = buildTeamCreationFollowUpEmail({ ...full, teamUrl: `${SITE}/teams/a"onmouseover="x` })
  assert.ok(!mail.contentHtml.includes(`"onmouseover="`))
})

test("zero long dash in subject, html, text and layout (even with dashed input)", () => {
  const mail = buildTeamCreationFollowUpEmail({ ...full, teamName: "Neon \u2014 Lanterns", jamName: "Jam \u2013 2027", openRoles: ["Audio \u2014 Music"] })
  assert.ok(!LONG_DASH.test(mail.subject))
  assert.ok(!LONG_DASH.test(mail.contentHtml))
  assert.ok(!LONG_DASH.test(mail.text))
  const page = getEmailLayout(mail.layoutTitle, mail.contentHtml, { unsubscribeUrl: `${SITE}/unsubscribe?t=abc` })
  const body = page.slice(page.indexOf("<body"))
  assert.ok(!LONG_DASH.test(body), "long dash in layout body")
})

test("layout keeps footer and unsubscribe link", () => {
  const mail = buildTeamCreationFollowUpEmail(full)
  const page = getEmailLayout(mail.layoutTitle, mail.contentHtml, { unsubscribeUrl: `${SITE}/unsubscribe?t=abc` })
  assert.ok(page.includes(`${SITE}/unsubscribe?t=abc`))
  assert.ok(page.includes("Unsubscribe"))
  assert.ok(page.includes("Follow GameJamCrew"))
})

test("fallbacks when optional fields are missing", () => {
  for (const empty of [undefined, null, "", "   "]) {
    const mail = buildTeamCreationFollowUpEmail({ teamId: full.teamId, teamName: "Solo", jamName: empty, engine: empty, language: empty, openRoles: empty == null ? empty : [empty], teamUrl: empty, siteUrl: SITE })
    assert.ok(mail.contentHtml.includes("<strong style=\"color:#1f2937;\">Solo</strong> is now live. Here"))
    assert.ok(!mail.contentHtml.includes("Looking for:"))
    assert.ok(!mail.contentHtml.includes("Engine:"))
    assert.ok(!mail.contentHtml.includes("()"))
    assert.ok(!mail.contentHtml.includes("undefined") && !mail.contentHtml.includes("null"))
    assert.ok(mail.contentHtml.includes("Looking for teammates for &quot;Solo&quot;!"))
    assert.ok(!mail.text.includes("undefined") && !mail.text.includes("null"))
  }
})

test("empty team name falls back", () => {
  const mail = buildTeamCreationFollowUpEmail({ ...full, teamName: "  " })
  assert.ok(mail.contentHtml.includes("Your squad"))
})

test("cover constants", () => {
  assert.deepEqual([...COVER_MODES], ["engine", "genre"])
  assert.equal(GAME_GENRE_SLUGS.length, 12)
})

test("cover default is engine with null genre", () => {
  assert.deepEqual(normalizeTeamCover({}), { ok: true, value: { cover_mode: "engine", game_genre: null } })
  assert.deepEqual(normalizeTeamCover({ coverMode: "", gameGenre: "" }), { ok: true, value: { cover_mode: "engine", game_genre: null } })
})

test("engine normalizes genre to null", () => {
  assert.deepEqual(normalizeTeamCover({ coverMode: "engine", gameGenre: "horror" }).value, { cover_mode: "engine", game_genre: null })
})

test("genre without game_genre is rejected", () => {
  const r = normalizeTeamCover({ coverMode: "genre" })
  assert.equal(r.ok, false)
  assert.equal(r.path, "gameGenre")
})

test("genre with invalid slug is rejected", () => {
  assert.equal(normalizeTeamCover({ coverMode: "genre", gameGenre: "moba" }).ok, false)
  assert.equal(normalizeTeamCover({ coverMode: "genre", gameGenre: "Horror" }).ok, false)
})

test("invalid cover mode is rejected", () => {
  assert.equal(normalizeTeamCover({ coverMode: "image" }).ok, false)
})

test("all 12 genre slugs accepted", () => {
  for (const slug of GAME_GENRE_SLUGS) {
    assert.deepEqual(normalizeTeamCover({ coverMode: "genre", gameGenre: slug }).value, { cover_mode: "genre", game_genre: slug })
  }
})

const baseCreate = {
  teamName: "Neon Lanterns",
  jamName: "Brackeys Game Jam 2027",
  description: "",
  engine: "godot",
  language: "english",
  lookingFor: [{ role: "developer", level: "regular" }],
}

test("createTeamFormSchema: cover optional, genre rule enforced", () => {
  assert.equal(createTeamFormSchema.safeParse(baseCreate).success, true)
  assert.equal(createTeamFormSchema.safeParse({ ...baseCreate, coverMode: "genre" }).success, false)
  assert.equal(createTeamFormSchema.safeParse({ ...baseCreate, coverMode: "genre", gameGenre: "cozy" }).success, true)
  assert.equal(createTeamFormSchema.safeParse({ ...baseCreate, coverMode: "genre", gameGenre: "moba" }).success, false)
})

test("updateTeamJamListingSchema: genre rule enforced", () => {
  const base = { teamId: "8a3f9c21-0000-4000-8000-000000000001", teamName: "Neon Lanterns", gameName: "My Game", description: "", lookingFor: [{ role: "developer", level: "regular" }] }
  assert.equal(updateTeamJamListingSchema.safeParse(base).success, true)
  assert.equal(updateTeamJamListingSchema.safeParse({ ...base, coverMode: "genre" }).success, false)
  assert.equal(updateTeamJamListingSchema.safeParse({ ...base, coverMode: "genre", gameGenre: "rpg" }).success, true)
})

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
