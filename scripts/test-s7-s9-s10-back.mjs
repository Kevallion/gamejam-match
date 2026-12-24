import assert from "node:assert/strict"
import { readFileSync, readdirSync } from "node:fs"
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
register("data:text/javascript;base64," + Buffer.from(loaderSource).toString("base64"), pathToFileURL(join(root, "scripts/test-s7-s9-s10-back.mjs")))

const s7 = await import("../lib/profile-style-schema.ts")
const s9 = await import("../lib/jam-bookmarks-schema.ts")
const ics = await import("../lib/jam-ics.ts")
const s10 = await import("../lib/team-workspace-schema.ts")

let passed = 0
let failed = 0
function test(name, fn) {
  try { fn(); passed++; console.log(`PASS ${name}`) }
  catch (err) { failed++; console.error(`FAIL ${name}\n  ${err.message}`) }
}

const LONG_DASH = /[\u2013\u2014]/
const UUID1 = "8a3f9c21-0000-4000-8000-000000000001"
const UUID2 = "8a3f9c21-0000-4000-8000-000000000002"

// --- S7 ---
test("S7 constants & defaults", () => {
  assert.equal(s7.DEFAULT_BANNER_PRESET, "none")
  assert.equal(s7.BANNER_PRESETS.length, 7)
  assert.equal(s7.DEFAULT_PROFILE_ACCENT, "teal")
  assert.equal(s7.PROFILE_ACCENTS.length, 6)
  assert.deepEqual([...s7.DEFAULT_PROFILE_SECTION_ORDER], ["about", "games", "squads", "badges"])
  assert.equal(s7.PROFILE_STYLE_COLUMNS, "banner_preset, profile_accent, profile_section_order")
})

test("S7 partial update omits untouched fields", () => {
  const r = s7.profileCustomizationSchema.safeParse({ profileAccent: "lavender" })
  assert.equal(r.success, true)
  assert.deepEqual(s7.normalizeProfileStyle(r.data), { profile_accent: "lavender" })
  const empty = s7.profileCustomizationSchema.safeParse({ bannerPreset: "", profileAccent: null, profileSectionOrder: null })
  assert.equal(empty.success, true)
  assert.deepEqual(s7.normalizeProfileStyle(empty.data), {})
})

test("S7 section order deduplication preserving order", () => {
  const r = s7.profileCustomizationSchema.safeParse({ profileSectionOrder: ["games", "about", "games", "badges"] })
  assert.equal(r.success, true)
  assert.deepEqual(r.data.profileSectionOrder, ["games", "about", "badges"])
  assert.deepEqual(s7.normalizeProfileStyle(r.data), { profile_section_order: ["games", "about", "badges"] })
})

test("S7 rejects invalid presets, accents, sections and nulls", () => {
  assert.equal(s7.profileCustomizationSchema.safeParse({ bannerPreset: "custom-img" }).success, false)
  assert.equal(s7.profileCustomizationSchema.safeParse({ profileAccent: "#14b8a6" }).success, false)
  assert.equal(s7.profileCustomizationSchema.safeParse({ profileSectionOrder: ["about", "secret"] }).success, false)
  assert.equal(s7.profileCustomizationSchema.safeParse({ profileSectionOrder: ["about", null] }).success, false)
})

// --- S9 bookmarks ---
test("S9 toggleJamBookmark valid + URL normalization", () => {
  const r = s9.toggleJamBookmarkSchema.safeParse({
    jamSlug: "brackeys-2027",
    jamTitle: "  Brackeys Game Jam 2027  ",
    startsAt: "2027-02-15T18:00:00Z",
    endAt: "2027-02-22T18:00:00Z",
    jamUrl: "https://itch.io/jam/brackeys-2027",
  })
  assert.equal(r.success, true)
  assert.equal(r.data.jamTitle, "Brackeys Game Jam 2027")
  assert.equal(r.data.jamUrl, "https://itch.io/jam/brackeys-2027")
})

test("S9 rejects unsafe slugs, bad URLs, empty/long titles", () => {
  for (const badSlug of ["", "../etc", "a/b", "a\r\nb", "bad slug"]) {
    assert.equal(s9.toggleJamBookmarkSchema.safeParse({ jamSlug: badSlug, jamTitle: "Jam" }).success, false, badSlug)
  }
  for (const badUrl of ["javascript:alert(1)", "data:text/html,x", "//evil.com", "ftp://example.com"]) {
    assert.equal(s9.toggleJamBookmarkSchema.safeParse({ jamSlug: "jam-1", jamTitle: "Jam", jamUrl: badUrl }).success, false, badUrl)
  }
  assert.equal(s9.toggleJamBookmarkSchema.safeParse({ jamSlug: "jam-1", jamTitle: "   " }).success, false)
  assert.equal(s9.toggleJamBookmarkSchema.safeParse({ jamSlug: "jam-1", jamTitle: "a".repeat(121) }).success, false)
  assert.equal(s9.updateJamBookmarkRemindersSchema.safeParse({ jamSlug: "jam-1" }).success, false)
  assert.equal(s9.updateJamBookmarkRemindersSchema.safeParse({ jamSlug: "jam-1", reminder1d: false }).success, true)
})

// --- S9 ICS ---
test("S9 ICS format: UTC, CRLF, escaping, fallback +24h, safe filename", () => {
  const out = ics.buildJamIcs({
    slug: "brackeys-2027",
    title: "Brackeys, Jam; Vol\\1\nLine2",
    startsAt: "2027-02-15T18:00:00Z",
    endAt: null,
    url: "https://itch.io/jam/brackeys-2027",
    description: "Build a game, have fun;\nSee you there!",
    now: new Date("2026-12-23T22:50:00Z"),
  })
  assert.equal(out.filename, "brackeys-2027.ics")
  assert.ok(out.content.includes("\r\n"))
  assert.ok(!/(?<!\r)\n/.test(out.content), "bare LF found")
  assert.ok(out.content.includes("DTSTART:20270215T180000Z\r\n"))
  assert.ok(out.content.includes("DTEND:20270216T180000Z\r\n"))
  assert.ok(out.content.includes("DTSTAMP:20261223T225000Z\r\n"))
  assert.ok(out.content.includes("SUMMARY:Brackeys\\, Jam\\; Vol\\\\1\\nLine2\r\n"))
  assert.ok(out.content.includes("URL:https://itch.io/jam/brackeys-2027\r\n"))
})

test("S9 ICS strips CRLF injection and rejects unsafe URL", () => {
  const out = ics.buildJamIcs({
    slug: "bad\r\nX-Injected:1",
    title: "Jam\r\nBEGIN:VEVENT",
    startsAt: "2027-02-15T18:00:00Z",
    url: "javascript:alert(1)",
  })
  assert.ok(!/[\r\n]/.test(out.filename))
  assert.ok(!out.content.includes("javascript:"))
  assert.ok(!out.content.includes("\r\nX-Injected:"))
  assert.equal(out.content.split("\r\n").filter((l) => l === "BEGIN:VEVENT").length, 1)
})

// --- S10 ---
test("S10 task schema validation", () => {
  assert.equal(s10.createTeamTaskSchema.safeParse({ teamId: UUID1, title: "Build HUD", status: "doing", assigneeId: UUID2, dueLabel: "Day 1", position: 2 }).success, true)
  assert.equal(s10.createTeamTaskSchema.safeParse({ teamId: UUID1, title: "   " }).success, false)
  assert.equal(s10.createTeamTaskSchema.safeParse({ teamId: UUID1, title: "x", status: "blocked" }).success, false)
  assert.equal(s10.createTeamTaskSchema.safeParse({ teamId: UUID1, title: "x", dueLabel: "a".repeat(41) }).success, false)
  assert.equal(s10.updateTeamTaskSchema.safeParse({ teamId: UUID1, taskId: UUID2 }).success, false)
  assert.equal(s10.updateTeamTaskSchema.safeParse({ teamId: UUID1, taskId: UUID2, status: "done" }).success, true)
})

test("S10 note & link schema validation", () => {
  assert.equal(s10.createTeamNoteSchema.safeParse({ teamId: UUID1, title: "Pitch", body: "Cozy puzzle" }).success, true)
  assert.equal(s10.createTeamNoteSchema.safeParse({ teamId: UUID1, title: "a".repeat(81), body: "" }).success, false)
  assert.equal(s10.createTeamNoteSchema.safeParse({ teamId: UUID1, title: "Ok", body: "a".repeat(4001) }).success, false)
  assert.equal(s10.updateTeamNoteSchema.safeParse({ teamId: UUID1, noteId: UUID2 }).success, false)
  assert.equal(s10.createTeamLinkSchema.safeParse({ teamId: UUID1, label: "GitHub", kind: "repo", url: "https://github.com/org/repo", note: "Main" }).success, true)
  assert.equal(s10.createTeamLinkSchema.safeParse({ teamId: UUID1, label: "Bad", kind: "repo", url: "javascript:alert(1)" }).success, false)
  assert.equal(s10.createTeamLinkSchema.safeParse({ teamId: UUID1, label: "Bad", kind: "wiki", url: "https://example.com" }).success, false)
  assert.equal(s10.createTeamLinkSchema.safeParse({ teamId: UUID1, label: "a".repeat(61), url: "https://example.com" }).success, false)
  assert.equal(s10.createTeamLinkSchema.safeParse({ teamId: UUID1, label: "Ok", url: "https://example.com", note: "a".repeat(141) }).success, false)
})

// --- Zero long dashes across new files ---
test("zero em-dash / en-dash in new backend files", () => {
  const files = [
    "lib/profile-style-schema.ts",
    "app/actions/profile-style-actions.ts",
    "lib/jam-bookmarks-schema.ts",
    "app/actions/jam-bookmark-actions.ts",
    "lib/jam-ics.ts",
    "app/api/jams/[slug]/ics/route.ts",
    "app/api/cron/jam-reminders/route.ts",
    "lib/team-workspace-schema.ts",
    "app/actions/team-workspace-actions.ts",
  ]
  for (const rel of files) {
    const src = readFileSync(join(root, rel), "utf8")
    assert.ok(!LONG_DASH.test(src), `long dash found in ${rel}`)
  }
})

// --- SQL migrations static checks ---
test("SQL migrations static checks (S7, S9, S10)", () => {
  const dir = join(root, "supabase/migrations")
  const files = readdirSync(dir)
  const f7 = files.find((f) => f.endsWith("_s7_profile_customization.sql"))
  const f9 = files.find((f) => f.endsWith("_s9_jam_bookmarks_reminders.sql"))
  const f10 = files.find((f) => f.endsWith("_s10_squad_workspace.sql"))
  assert.ok(f7 && f9 && f10, "missing one of S7/S9/S10 migration files")

  const sql7 = readFileSync(join(dir, f7), "utf8")
  for (const n of ["banner_preset", "profile_accent", "profile_section_order", "array_position(profile_section_order, NULL) IS NULL", "GRANT SELECT (banner_preset, profile_accent, profile_section_order) ON TABLE public.profiles TO anon, authenticated;"]) {
    assert.ok(sql7.includes(n), `S7 missing ${n}`)
  }

  const sql9 = readFileSync(join(dir, f9), "utf8")
  for (const n of ["CREATE TABLE IF NOT EXISTS public.jam_bookmarks", "ENABLE ROW LEVEL SECURITY", "REVOKE ALL ON TABLE public.jam_bookmarks FROM anon, public;", "UNIQUE (user_id, jam_slug)"]) {
    assert.ok(sql9.includes(n), `S9 missing ${n}`)
  }

  const sql10 = readFileSync(join(dir, f10), "utf8")
  for (const n of ["CREATE TABLE IF NOT EXISTS public.team_tasks", "CREATE TABLE IF NOT EXISTS public.team_notes", "CREATE TABLE IF NOT EXISTS public.team_links", "ENABLE ROW LEVEL SECURITY", "REVOKE ALL ON TABLE public.team_tasks FROM anon, public;", "public.is_team_owner_or_member(team_id)", "supabase_realtime"]) {
    assert.ok(sql10.includes(n), `S10 missing ${n}`)
  }
})

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
