import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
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
register("data:text/javascript;base64," + Buffer.from(loaderSource).toString("base64"), pathToFileURL(join(root, "scripts/test-jam-detail.mjs")))

const {
  buildJamDetailHref,
  buildUpcomingJamsApiResponse,
  countRecruitingSquadsByJam,
  resolveJamSlug,
  squadMatchesJam,
} = await import("../lib/upcoming-jams-api.ts")
const {
  filterSquadRowsForJam,
  findMatchingJamRow,
  formatSquadToTeamCardData,
  toJamDetailSummary,
} = await import("../lib/jams/jam-detail-helpers.ts")
const now = new Date("2026-12-22T12:00:00.000Z")
let passed = 0
let failed = 0

function test(name, fn) {
  try {
    fn()
    passed += 1
    console.log(`ok  ${name}`)
  } catch (err) {
    failed += 1
    console.error(`not ok  ${name}`)
    console.error(err)
  }
}

const sampleRows = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    itch_id: 420993,
    title: "GMTK Game Jam 2026",
    url: "https://itch.io/jam/GMTK-2026",
    image_url: "https://img.itch.zone/gmtk.png",
    host: "Mark Brown",
    start_at: "2026-12-21T12:00:00.000Z",
    end_at: "2026-12-24T12:00:00.000Z",
    joined_count: 32000,
  },
  {
    itch_id: 555001,
    title: "Custom Domain Jam",
    url: "https://example.org/events/winter-jam",
    image_url: "javascript:alert(1)",
    host: null,
    start_at: "2026-12-26T00:00:00.000Z",
    end_at: "2026-12-29T00:00:00.000Z",
    joined_count: 150,
  },
  {
    itch_id: 777001,
    title: "Already Ended Jam",
    url: "https://itch.io/jam/ended-jam-2026",
    image_url: null,
    host: "Old Host",
    start_at: "2026-12-01T00:00:00.000Z",
    end_at: "2026-12-10T00:00:00.000Z",
    joined_count: 800,
  },
]

test("resolveJamSlug is deterministic and never empty (falls back to jam-<itch_id>)", () => {
  assert.equal(resolveJamSlug({ itch_id: 420993, url: "https://itch.io/jam/GMTK-2026" }), "gmtk-2026")
  assert.equal(resolveJamSlug({ itch_id: 555001, url: "https://example.org/events/winter-jam" }), "jam-555001")
  assert.equal(resolveJamSlug({ itch_id: 999, url: null }), "jam-999")
  assert.equal(buildJamDetailHref("gmtk-2026"), "/jams/gmtk-2026")
  assert.equal(buildJamDetailHref("  "), "/teams?tab=jams")
})

test("buildUpcomingJamsApiResponse guarantees non-empty slug on every returned jam", () => {
  const res = buildUpcomingJamsApiResponse(sampleRows, [], now, 50)
  assert.equal(res.length, 2)
  assert.deepEqual(
    res.map((j) => j.slug),
    ["gmtk-2026", "jam-555001"],
  )
})

test("findMatchingJamRow resolves by slug (case-insensitive), jam-<itch_id>, itch_id, and UUID; returns null otherwise", () => {
  assert.equal(findMatchingJamRow(sampleRows, "gmtk-2026")?.itch_id, 420993)
  assert.equal(findMatchingJamRow(sampleRows, "GMTK-2026")?.itch_id, 420993)
  assert.equal(findMatchingJamRow(sampleRows, "jam-555001")?.itch_id, 555001)
  assert.equal(findMatchingJamRow(sampleRows, "555001")?.itch_id, 555001)
  assert.equal(findMatchingJamRow(sampleRows, "11111111-1111-4111-8111-111111111111")?.itch_id, 420993)
  assert.equal(findMatchingJamRow(sampleRows, "does-not-exist"), null)
  assert.equal(findMatchingJamRow(sampleRows, "   "), null)
})

test("toJamDetailSummary computes is_live / is_ended and validates http(s) URLs strictly", () => {
  const live = toJamDetailSummary(sampleRows[0], 3, now)
  assert.ok(live)
  assert.equal(live.id, "420993")
  assert.equal(live.slug, "gmtk-2026")
  assert.equal(live.is_live, true)
  assert.equal(live.is_ended, false)
  assert.equal(live.recruiting_squads_count, 3)
  assert.equal(live.imageUrl, "https://img.itch.zone/gmtk.png")

  const upcoming = toJamDetailSummary(sampleRows[1], 0, now)
  assert.ok(upcoming)
  assert.equal(upcoming.slug, "jam-555001")
  assert.equal(upcoming.is_live, false)
  assert.equal(upcoming.is_ended, false)
  // Unsafe image_url is nullified
  assert.equal(upcoming.imageUrl, null)

  const ended = toJamDetailSummary(sampleRows[2], 0, now)
  assert.ok(ended)
  assert.equal(ended.is_live, false)
  assert.equal(ended.is_ended, true)

  // Unsafe jam url -> null
  const evil = toJamDetailSummary(
    { ...sampleRows[0], url: "javascript:alert(1)" },
    0,
    now,
  )
  assert.equal(evil, null)
})

test("filterSquadRowsForJam has 100% parity with countRecruitingSquadsByJam and formats TeamCardData cleanly", () => {
  const jamKey = { id: "420993", slug: "gmtk-2026", title: "GMTK Game Jam 2026" }
  const squadRows = [
    {
      id: "squad-1",
      user_id: "user-1",
      team_name: "Pixel Wizards",
      game_name: "  gmtk   game jam 2026 ",
      engine: "godot",
      language: "english",
      description: "Building a cozy puzzle game",
      team_vibe: "chill",
      looking_for: [{ role: "developer", level: "intermediate" }, { role: "artist", level: "beginner" }],
      team_members: [{ id: "m1", role: "developer" }],
      jam_start_date: "2026-12-21T12:00:00.000Z",
      jam_end_date: "2026-12-24T12:00:00.000Z",
      created_at: "2026-12-20T10:00:00.000Z",
      external_jams: { itch_id: 420993, title: "GMTK Game Jam 2026", url: "https://itch.io/jam/gmtk-2026" },
    },
    {
      id: "squad-2",
      user_id: "user-2",
      team_name: "Slug Matchers",
      game_name: "Custom Jam Title",
      engine: "unity",
      language: "french",
      description: "Action roguelike",
      team_vibe: null,
      looking_for: [{ role: "audio", level: "beginner" }],
      team_members: [],
      external_jams: { itch_id: null, title: null, url: "https://itch.io/jam/GMTK-2026/" },
    },
    {
      id: "squad-3",
      user_id: "user-3",
      team_name: "Unrelated Squad",
      game_name: "Other Jam",
      engine: "unity",
      language: "english",
      description: "Different jam",
      team_vibe: null,
      looking_for: [],
      team_members: [],
      external_jams: { itch_id: 999999, title: "Other Jam", url: "https://itch.io/jam/other" },
    },
  ]

  const matched = filterSquadRowsForJam(jamKey, squadRows)
  assert.deepEqual(
    matched.map((s) => s.id),
    ["squad-1", "squad-2"],
  )

  const counts = countRecruitingSquadsByJam(
    [jamKey],
    squadRows.map((r) => ({
      id: r.id,
      game_name: r.game_name,
      external_jam_itch_id: r.external_jams?.itch_id ?? null,
      external_jam_title: r.external_jams?.title ?? null,
      external_jam_url: r.external_jams?.url ?? null,
    })),
  )
  assert.equal(counts.get("420993"), matched.length)
  assert.equal(
    squadMatchesJam(jamKey, { id: "squad-3", game_name: "Other Jam" }),
    false,
  )

  const card = formatSquadToTeamCardData(matched[0], {
    username: "AliceDev",
    avatar_url: "https://example.com/a.png",
  })
  assert.equal(card.id, "squad-1")
  assert.equal(card.name, "Pixel Wizards")
  assert.equal(card.ownerUsername, "AliceDev")
  assert.equal(card.ownerProfileExists, true)
  assert.equal(card.members, 2) // 1 owner + 1 accepted member
  assert.equal(card.maxMembers, 3) // 1 owner + 2 looking_for slots
  assert.deepEqual(card.filledRoleKeys, ["developer"])
  assert.equal(card.itchJam?.url, "https://itch.io/jam/gmtk-2026")
})

test("get-jam-detail.ts and /api/jams/[slug]/route.ts keep server-only read-only wiring", () => {
  const helperSrc = readFileSync(join(root, "lib/jams/get-jam-detail.ts"), "utf8")
  const routeSrc = readFileSync(join(root, "app/api/jams/[slug]/route.ts"), "utf8")

  assert.match(helperSrc, /import "server-only"/)
  assert.match(helperSrc, /export async function getJamDetail/)
  assert.match(helperSrc, /TEAMS_READABLE_COLUMNS/)
  assert.match(helperSrc, /fetchPublicProfileDisplays/)
  assert.match(helperSrc, /getAvailablePlayers/)
  assert.doesNotMatch(helperSrc, /\.insert\(|\.update\(|\.upsert\(|\.delete\(/)

  assert.match(routeSrc, /getJamDetail/)
  assert.match(routeSrc, /status: 404/)
  assert.match(routeSrc, /s-maxage=60/)
})

console.log(`\n${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
