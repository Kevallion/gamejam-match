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
register("data:text/javascript;base64," + Buffer.from(loaderSource).toString("base64"), pathToFileURL(join(root, "scripts/test-s8-style-back.mjs")))

const style = await import("../lib/team-style-schema.ts")
const { createTeamFormSchema, updateTeamJamListingSchema } = await import("../lib/team-listing-schema.ts")
const {
  CARD_STYLES, DEFAULT_CARD_STYLE, ACCENT_COLORS, DEFAULT_ACCENT_COLOR,
  LISTING_TAG_SLUGS, LISTING_TAG_LABELS, MAX_LISTING_TAGS, TEAM_STYLE_COLUMNS,
  normalizeTeamStyle, buildTeamStylePatch,
} = style

let passed = 0
let failed = 0
function test(name, fn) {
  try { fn(); passed++; console.log(`PASS ${name}`) }
  catch (err) { failed++; console.error(`FAIL ${name}\n  ${err.message}`) }
}

const LONG_DASH = /[\u2013\u2014]/
const baseCreate = {
  teamName: "Neon Lanterns", jamName: "Brackeys Game Jam 2027", description: "",
  engine: "godot", language: "english", lookingFor: [{ role: "developer", level: "regular" }],
}
const baseUpdate = {
  teamId: "8a3f9c21-0000-4000-8000-000000000001", teamName: "Neon Lanterns", gameName: "My Game",
  description: "", lookingFor: [{ role: "developer", level: "regular" }],
}

test("constants", () => {
  assert.deepEqual([...CARD_STYLES], ["banner", "minimal"])
  assert.equal(DEFAULT_CARD_STYLE, "banner")
  assert.deepEqual([...ACCENT_COLORS], ["teal", "lavender", "amber", "rose", "sky", "neutral"])
  assert.equal(DEFAULT_ACCENT_COLOR, "teal")
  assert.equal(LISTING_TAG_SLUGS.length, 10)
  assert.equal(MAX_LISTING_TAGS, 4)
  assert.equal(TEAM_STYLE_COLUMNS, "card_style, accent_color, listing_tags")
  assert.deepEqual(LISTING_TAG_LABELS, {
    "2d": "2D", "3d": "3D", "pixel-art": "Pixel Art", cozy: "Cozy", horror: "Horror",
    narrative: "Narrative", puzzle: "Puzzle", "beginner-friendly": "Beginner-friendly",
    "voice-chat": "Voice chat", "async-friendly": "Async-friendly",
  })
})

test("create defaults", () => {
  assert.deepEqual(normalizeTeamStyle({}), { card_style: "banner", accent_color: "teal", listing_tags: [] })
  const r = createTeamFormSchema.safeParse(baseCreate)
  assert.equal(r.success, true)
  assert.deepEqual(normalizeTeamStyle(r.data), { card_style: "banner", accent_color: "teal", listing_tags: [] })
  const n = createTeamFormSchema.safeParse({ ...baseCreate, cardStyle: "", accentColor: null, listingTags: null })
  assert.equal(n.success, true)
  assert.deepEqual(normalizeTeamStyle(n.data), { card_style: "banner", accent_color: "teal", listing_tags: [] })
})

test("invalid cardStyle / accentColor rejected", () => {
  assert.equal(createTeamFormSchema.safeParse({ ...baseCreate, cardStyle: "hero" }).success, false)
  assert.equal(createTeamFormSchema.safeParse({ ...baseCreate, accentColor: "#14b8a6" }).success, false)
  assert.equal(updateTeamJamListingSchema.safeParse({ ...baseUpdate, cardStyle: "Banner" }).success, false)
  assert.equal(updateTeamJamListingSchema.safeParse({ ...baseUpdate, accentColor: "red" }).success, false)
})

test("all enum values accepted", () => {
  for (const s of CARD_STYLES) assert.equal(createTeamFormSchema.safeParse({ ...baseCreate, cardStyle: s }).data.cardStyle, s)
  for (const c of ACCENT_COLORS) assert.equal(createTeamFormSchema.safeParse({ ...baseCreate, accentColor: c }).data.accentColor, c)
})

test("duplicates deduplicated preserving order", () => {
  const r = createTeamFormSchema.safeParse({ ...baseCreate, listingTags: ["cozy", "2d", "cozy", "puzzle", "horror"] })
  assert.equal(r.success, true)
  assert.deepEqual(r.data.listingTags, ["cozy", "2d", "puzzle", "horror"])
  const r2 = createTeamFormSchema.safeParse({ ...baseCreate, listingTags: ["2d", "2d", "cozy"] })
  assert.deepEqual(r2.data.listingTags, ["2d", "cozy"])
  assert.deepEqual(normalizeTeamStyle(r.data).listing_tags, ["cozy", "2d", "puzzle", "horror"])
})

test("more than 4 distinct tags rejected", () => {
  const r = createTeamFormSchema.safeParse({ ...baseCreate, listingTags: ["2d", "3d", "cozy", "horror", "puzzle"] })
  assert.equal(r.success, false)
  assert.ok(r.error.issues.some((i) => i.message === "Choose up to 4 listing tags."))
  // 5 entries but 4 unique: accepted
  assert.equal(createTeamFormSchema.safeParse({ ...baseCreate, listingTags: ["2d", "3d", "cozy", "horror", "2d"] }).success, true)
})

test("out-of-allowlist / free-text tags rejected", () => {
  for (const bad of [["rpg"], ["<b>hi</b>"], ["Cozy"], [""], [1], "cozy"]) {
    assert.equal(createTeamFormSchema.safeParse({ ...baseCreate, listingTags: bad }).success, false, JSON.stringify(bad))
    assert.equal(updateTeamJamListingSchema.safeParse({ ...baseUpdate, listingTags: bad }).success, false, JSON.stringify(bad))
  }
  for (const slug of LISTING_TAG_SLUGS) {
    assert.equal(createTeamFormSchema.safeParse({ ...baseCreate, listingTags: [slug] }).success, true, slug)
  }
})

test("combined cover + style in createTeamFormSchema", () => {
  const r = createTeamFormSchema.safeParse({
    ...baseCreate, coverMode: "genre", gameGenre: "horror",
    cardStyle: "minimal", accentColor: "lavender", listingTags: ["horror", "pixel-art", "horror"],
  })
  assert.equal(r.success, true)
  assert.equal(r.data.coverMode, "genre")
  assert.equal(r.data.gameGenre, "horror")
  assert.deepEqual(normalizeTeamStyle(r.data), { card_style: "minimal", accent_color: "lavender", listing_tags: ["horror", "pixel-art"] })
  // cover rule still enforced
  assert.equal(createTeamFormSchema.safeParse({ ...baseCreate, coverMode: "genre", cardStyle: "minimal" }).success, false)
})

test("update schema keeps omitted style fields undefined", () => {
  const r = updateTeamJamListingSchema.safeParse(baseUpdate)
  assert.equal(r.success, true)
  assert.equal(r.data.cardStyle, undefined)
  assert.equal(r.data.accentColor, undefined)
  assert.equal(r.data.listingTags, undefined)
  assert.deepEqual(buildTeamStylePatch(r.data), {})
})

test("update patch only includes provided fields", () => {
  const r = updateTeamJamListingSchema.safeParse({ ...baseUpdate, accentColor: "rose" })
  assert.deepEqual(buildTeamStylePatch(r.data), { accent_color: "rose" })
  const r2 = updateTeamJamListingSchema.safeParse({ ...baseUpdate, listingTags: [] })
  assert.deepEqual(buildTeamStylePatch(r2.data), { listing_tags: [] })
  const r3 = updateTeamJamListingSchema.safeParse({ ...baseUpdate, cardStyle: "minimal", listingTags: ["3d", "3d"], coverMode: "engine" })
  assert.deepEqual(buildTeamStylePatch(r3.data), { card_style: "minimal", listing_tags: ["3d"] })
  assert.equal(r3.data.coverMode, "engine")
})

test("zero long dash in labels and error messages", () => {
  for (const label of Object.values(LISTING_TAG_LABELS)) assert.ok(!LONG_DASH.test(label))
  const bad = [
    createTeamFormSchema.safeParse({ ...baseCreate, cardStyle: "x" }),
    createTeamFormSchema.safeParse({ ...baseCreate, accentColor: "x" }),
    createTeamFormSchema.safeParse({ ...baseCreate, listingTags: ["x"] }),
    createTeamFormSchema.safeParse({ ...baseCreate, listingTags: ["2d", "3d", "cozy", "horror", "puzzle"] }),
    createTeamFormSchema.safeParse({ ...baseCreate, listingTags: "x" }),
  ]
  for (const r of bad) {
    assert.equal(r.success, false)
    for (const i of r.error.issues) assert.ok(!LONG_DASH.test(i.message), i.message)
  }
  const src = readFileSync(join(root, "lib/team-style-schema.ts"), "utf8")
  assert.ok(!LONG_DASH.test(src))
})

test("migration SQL sanity", () => {
  const dir = join(root, "supabase/migrations")
  const file = readdirSync(dir).find((f) => f.endsWith("_s8_listing_customization.sql"))
  assert.ok(file, "migration file missing")
  const sql = readFileSync(join(dir, file), "utf8")
  for (const needle of [
    "ADD COLUMN IF NOT EXISTS card_style text NOT NULL DEFAULT 'banner'",
    "ADD COLUMN IF NOT EXISTS accent_color text NOT NULL DEFAULT 'teal'",
    "ADD COLUMN IF NOT EXISTS listing_tags text[] NOT NULL DEFAULT '{}'",
    "teams_card_style_check", "teams_accent_color_check",
    "teams_listing_tags_max_check", "cardinality(listing_tags) <= 4",
    "teams_listing_tags_allowlist_check",
    "GRANT SELECT (card_style, accent_color, listing_tags) ON TABLE public.teams TO anon, authenticated;",
  ]) assert.ok(sql.includes(needle), `missing ${needle}`)
  for (const slug of LISTING_TAG_SLUGS) assert.ok(sql.includes(`'${slug}'`), slug)
})

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
