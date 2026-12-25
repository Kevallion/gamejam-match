import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import {
  buildCreateSquadHref,
  buildSeeSquadsHref,
  buildUpcomingJamsApiResponse,
  countRecruitingSquadsByJam,
  extractItchJamSlug,
  normalizeJamMatchKey,
  jamPassesDiscoveryParticipantFilter,
  parseUpcomingJamsLimit,
  resolveTeamsJamRedirect,
  UPCOMING_JAMS_DEFAULT_LIMIT,
  UPCOMING_JAMS_MAX_LIMIT,
  UPCOMING_JAMS_MIN_JOINED_COUNT,
  validateHttpUrl,
} from "../lib/upcoming-jams-api.ts"
import { parseUpcomingJamsPayload } from "../lib/upcoming-jams.ts"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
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

test("validateHttpUrl allows http/https and rejects javascript/data/relative/invalid", () => {
  assert.equal(validateHttpUrl("https://itch.io/jam/gmtk-2026"), "https://itch.io/jam/gmtk-2026")
  assert.equal(validateHttpUrl("http://example.com/jam"), "http://example.com/jam")
  assert.equal(validateHttpUrl("  https://itch.io/jam/test  "), "https://itch.io/jam/test")
  assert.equal(validateHttpUrl("javascript:alert(1)"), null)
  assert.equal(validateHttpUrl("JAVASCRIPT:alert(1)"), null)
  assert.equal(validateHttpUrl("data:text/html,<script>alert(1)</script>"), null)
  assert.equal(validateHttpUrl("vbscript:msgbox(1)"), null)
  assert.equal(validateHttpUrl("/jam/relative"), null)
  assert.equal(validateHttpUrl(""), null)
  assert.equal(validateHttpUrl(null), null)
})

test("extractItchJamSlug extracts lowercase slug from /jam/<slug> and null otherwise", () => {
  assert.equal(extractItchJamSlug("https://itch.io/jam/GMTK-2026"), "gmtk-2026")
  assert.equal(extractItchJamSlug("https://itch.io/jam/mini_jam_200/"), "mini_jam_200")
  assert.equal(extractItchJamSlug("https://itch.io/jam/brackeys-14?ref=home"), "brackeys-14")
  assert.equal(extractItchJamSlug("https://itch.io/jams"), null)
  assert.equal(extractItchJamSlug("javascript:alert(1)"), null)
  assert.equal(extractItchJamSlug(null), null)
})

test("normalizeJamMatchKey trims, collapses whitespace, and lowercases", () => {
  assert.equal(normalizeJamMatchKey("  GMTK   Game Jam 2026  "), "gmtk game jam 2026")
  assert.equal(normalizeJamMatchKey(""), "")
  assert.equal(normalizeJamMatchKey(null), "")
})

test("buildUpcomingJamsApiResponse filters ended jams & bad URLs, computes is_live, sorts live-first then starts_at asc", () => {
  const rows = [
    // Ended before now -> excluded
    {
      itch_id: 100,
      title: "Ended Jam",
      url: "https://itch.io/jam/ended-jam",
      image_url: null,
      host: null,
      start_at: "2026-12-01T00:00:00.000Z",
      end_at: "2026-12-20T00:00:00.000Z",
      joined_count: 9999,
    },
    // Ends exactly at now -> excluded (end_at <= now)
    {
      itch_id: 101,
      title: "Ending Exactly Now",
      url: "https://itch.io/jam/ending-now",
      image_url: null,
      host: null,
      start_at: "2026-12-20T00:00:00.000Z",
      end_at: "2026-12-22T12:00:00.000Z",
      joined_count: 500,
    },
    // Unsafe URL -> excluded
    {
      itch_id: 102,
      title: "Evil Jam",
      url: "javascript:alert(1)",
      image_url: null,
      host: null,
      start_at: "2026-12-23T00:00:00.000Z",
      end_at: "2026-12-25T00:00:00.000Z",
      joined_count: 5000,
    },
    // Upcoming later (Dec 28)
    {
      itch_id: 202,
      title: "Later Upcoming Jam",
      url: "https://itch.io/jam/later-upcoming",
      image_url: "https://img.itch.zone/later.png",
      host: "Host B",
      start_at: "2026-12-28T10:00:00.000Z",
      end_at: "2026-12-30T10:00:00.000Z",
      joined_count: 5000,
    },
    // Upcoming sooner (Dec 24)
    {
      itch_id: 201,
      title: "Sooner Upcoming Jam",
      url: "https://itch.io/jam/sooner-upcoming",
      image_url: "javascript:alert(2)", // unsafe imageUrl gets nullified
      host: "Host A",
      start_at: "2026-12-24T10:00:00.000Z",
      end_at: "2026-12-26T10:00:00.000Z",
      joined_count: 100,
    },
    // Live now (started Dec 22 12:00 exactly -> is_live = true)
    {
      itch_id: 302,
      title: "Live Started Just Now",
      url: "https://itch.io/jam/live-now-2",
      image_url: null,
      host: null,
      start_at: "2026-12-22T12:00:00.000Z",
      end_at: "2026-12-25T12:00:00.000Z",
      joined_count: 10,
    },
    // Live now (started earlier Dec 21) -> must come before Live Started Just Now
    {
      itch_id: 301,
      title: "Live Started Yesterday",
      url: "https://itch.io/jam/live-now-1",
      image_url: "https://img.itch.zone/live1.png",
      host: "Live Host",
      start_at: "2026-12-21T00:00:00.000Z",
      end_at: "2026-12-24T00:00:00.000Z",
      joined_count: 50,
    },
  ]

  const result = buildUpcomingJamsApiResponse(rows, [], now, 50)
  assert.deepEqual(
    result.map((j) => j.id),
    ["301", "302", "201", "202"],
  )
  assert.deepEqual(
    result.map((j) => j.is_live),
    [true, true, false, false],
  )
  assert.equal(result[0].slug, "live-now-1")
  assert.equal(result[0].starts_at, "2026-12-21T00:00:00.000Z")
  assert.equal(result[0].ends_at, "2026-12-24T00:00:00.000Z")
  assert.equal(result[0].startAt, "2026-12-21T00:00:00.000Z")
  assert.equal(result[0].endAt, "2026-12-24T00:00:00.000Z")
  assert.equal(result[0].recruiting_squads_count, 0)
  // Unsafe image_url on 201 is nullified without dropping the jam
  assert.equal(result[2].imageUrl, null)

  // Backward compatibility: landing carousel parser accepts the API response unchanged
  const legacyParsed = parseUpcomingJamsPayload(result)
  assert.ok(legacyParsed)
  assert.equal(legacyParsed.length, 4)
  assert.deepEqual(
    legacyParsed.map((j) => j.id),
    ["301", "302", "201", "202"],
  )
})

test("countRecruitingSquadsByJam matches by itch_id, slug, and normalized title without double-counting", () => {
  const jams = [
    { id: "420", slug: "gmtk-2026", title: "GMTK Game Jam 2026" },
    { id: "421", slug: "mini-jam-200", title: "Mini Jam 200" },
    { id: "422", slug: "empty-jam", title: "Empty Jam" },
  ]
  const squads = [
    // Matches jam 420 by itch_id AND title AND slug -> counted once
    {
      id: "team-1",
      game_name: "  gmtk   game jam 2026 ",
      external_jam_itch_id: 420,
      external_jam_title: "GMTK Game Jam 2026",
      external_jam_url: "https://itch.io/jam/gmtk-2026",
    },
    // Matches jam 420 by game_name only
    {
      id: "team-2",
      game_name: "GMTK Game Jam 2026",
      external_jam_itch_id: null,
      external_jam_title: null,
      external_jam_url: null,
    },
    // Matches jam 421 by external_jam_url slug only
    {
      id: "team-3",
      game_name: "Custom Name",
      external_jam_itch_id: null,
      external_jam_title: null,
      external_jam_url: "https://itch.io/jam/MINI-JAM-200/",
    },
    // Unrelated squad
    {
      id: "team-4",
      game_name: "Other Random Jam",
      external_jam_itch_id: 999,
      external_jam_title: "Other Random Jam",
      external_jam_url: "https://itch.io/jam/other-random",
    },
  ]

  const counts = countRecruitingSquadsByJam(jams, squads)
  assert.equal(counts.get("420"), 2)
  assert.equal(counts.get("421"), 1)
  assert.equal(counts.get("422"), 0)
})

test("parseUpcomingJamsLimit clamps to 1..1000, accepts all, and falls back to default", () => {
  assert.equal(UPCOMING_JAMS_DEFAULT_LIMIT, 50)
  assert.equal(UPCOMING_JAMS_MAX_LIMIT, 1000)
  assert.equal(parseUpcomingJamsLimit(null), 50)
  assert.equal(parseUpcomingJamsLimit("10"), 10)
  assert.equal(parseUpcomingJamsLimit("50"), 50)
  assert.equal(parseUpcomingJamsLimit("999"), 999)
  assert.equal(parseUpcomingJamsLimit("1000"), 1000)
  assert.equal(parseUpcomingJamsLimit("1001"), 1000)
  assert.equal(parseUpcomingJamsLimit("all"), 1000)
  assert.equal(parseUpcomingJamsLimit("ALL"), 1000)
  assert.equal(parseUpcomingJamsLimit("0"), 50)
  assert.equal(parseUpcomingJamsLimit("abc"), 50)
})

test("limit=all returns live and upcoming jams even when more than 100 jams are live", () => {
  const rows = []
  for (let i = 0; i < 120; i += 1) {
    rows.push({
      itch_id: 1000 + i,
      title: `Live Jam ${i}`,
      url: `https://itch.io/jam/live-jam-${i}`,
      image_url: null,
      host: null,
      start_at: "2026-12-20T00:00:00.000Z",
      end_at: "2026-12-28T00:00:00.000Z",
      joined_count: 200 - i,
    })
  }
  for (let i = 0; i < 8; i += 1) {
    rows.push({
      itch_id: 2000 + i,
      title: `Upcoming Jam ${i}`,
      url: `https://itch.io/jam/upcoming-jam-${i}`,
      image_url: null,
      host: null,
      start_at: `2026-12-${String(24 + i).padStart(2, "0")}T00:00:00.000Z`,
      end_at: "2026-12-31T00:00:00.000Z",
      joined_count: 10,
    })
  }

  const defaultCap = buildUpcomingJamsApiResponse(rows, [], now, parseUpcomingJamsLimit(null))
  assert.equal(defaultCap.length, 50)
  assert.equal(defaultCap.every((jam) => jam.is_live), true)
  assert.equal(defaultCap.some((jam) => !jam.is_live), false)

  const previousMax = buildUpcomingJamsApiResponse(rows, [], now, 100)
  assert.equal(previousMax.length, 100)
  assert.equal(previousMax.every((jam) => jam.is_live), true)

  const small = buildUpcomingJamsApiResponse(rows, [], now, parseUpcomingJamsLimit("12"))
  assert.equal(small.length, 12)
  assert.equal(small.every((jam) => jam.is_live), true)

  const exploreAll = buildUpcomingJamsApiResponse(rows, [], now, parseUpcomingJamsLimit("all"))
  assert.equal(exploreAll.length, 128)
  assert.equal(exploreAll.filter((jam) => jam.is_live).length, 120)
  assert.equal(exploreAll.filter((jam) => !jam.is_live).length, 8)
})

test("buildUpcomingJamsApiResponse hides joined_count below 10 unless a squad is recruiting", () => {
  assert.equal(UPCOMING_JAMS_MIN_JOINED_COUNT, 10)
  assert.equal(jamPassesDiscoveryParticipantFilter(9, 0), false)
  assert.equal(jamPassesDiscoveryParticipantFilter(9, 1), true)
  assert.equal(jamPassesDiscoveryParticipantFilter(10, 0), true)

  const rows = [
    {
      itch_id: 9,
      title: "Quiet Jam",
      url: "https://itch.io/jam/quiet-jam",
      image_url: null,
      host: null,
      start_at: "2026-12-21T00:00:00.000Z",
      end_at: "2026-12-28T00:00:00.000Z",
      joined_count: 9,
    },
    {
      itch_id: 10,
      title: "Ten Jam",
      url: "https://itch.io/jam/ten-jam",
      image_url: null,
      host: null,
      start_at: "2026-12-21T00:00:00.000Z",
      end_at: "2026-12-28T00:00:00.000Z",
      joined_count: 10,
    },
    {
      itch_id: 11,
      title: "Squad Jam",
      url: "https://itch.io/jam/squad-jam",
      image_url: null,
      host: null,
      start_at: "2026-12-21T00:00:00.000Z",
      end_at: "2026-12-28T00:00:00.000Z",
      joined_count: 9,
    },
  ]
  const squads = [
    {
      id: "squad-1",
      game_name: "Squad Jam",
      external_jam_itch_id: 11,
      external_jam_title: "Squad Jam",
      external_jam_url: "https://itch.io/jam/squad-jam",
    },
  ]

  const result = buildUpcomingJamsApiResponse(rows, squads, now, 50)
  assert.deepEqual(
    result.map((jam) => jam.id),
    ["10", "11"],
  )
  assert.equal(result.find((jam) => jam.id === "11")?.recruiting_squads_count, 1)
  assert.equal(result.some((jam) => jam.id === "9"), false)
})

test("jam detail lookup does not apply the discovery participant filter", () => {
  const detail = readFileSync(join(root, "lib/jams/get-jam-detail.ts"), "utf8")
  const page = readFileSync(join(root, "app/(app)/jams/[slug]/page.tsx"), "utf8")
  assert.equal(detail.includes("UPCOMING_JAMS_MIN_JOINED_COUNT"), false)
  assert.equal(detail.includes("jamPassesDiscoveryParticipantFilter"), false)
  assert.equal(page.includes("UPCOMING_JAMS_MIN_JOINED_COUNT"), false)
  assert.equal(page.includes("joined_count < 10"), false)
})

test("Explore requests every active jam while Home and the landing carousel keep the default cap", () => {
  const panel = readFileSync(join(root, "components/explore/jams-panel.tsx"), "utf8")
  const list = readFileSync(join(root, "components/explore/jams-list.tsx"), "utf8")
  const home = readFileSync(join(root, "components/home/home-v4.tsx"), "utf8")
  const landingHook = readFileSync(join(root, "hooks/use-upcoming-jams.ts"), "utf8")
  const route = readFileSync(join(root, "app/api/jams/upcoming/route.ts"), "utf8")

  assert.equal(panel.includes("useJams(EXPLORE_JAMS_FETCH_LIMIT)"), true)
  assert.equal(list.includes('export const EXPLORE_JAMS_FETCH_LIMIT: JamsFetchLimit = "all"'), true)
  assert.equal(list.includes("useJams(limit: JamsFetchLimit = UPCOMING_JAMS_DEFAULT_LIMIT)"), true)
  assert.equal(list.includes("Math.min(100, Math.floor(limit))"), false)
  assert.equal(home.includes("useJams()"), true)
  assert.equal(home.includes("EXPLORE_JAMS_FETCH_LIMIT"), false)
  assert.equal(landingHook.includes("fetch(UPCOMING_JAMS_API_PATH"), true)
  assert.equal(landingHook.includes("limit="), false)
  assert.equal(route.includes("parseUpcomingJamsLimit"), true)
})

test("CTA link helpers & /teams ?jam= redirect normalization", () => {
  assert.equal(buildSeeSquadsHref("GMTK Game Jam 2026"), "/teams?q=GMTK%20Game%20Jam%202026")
  assert.equal(buildSeeSquadsHref("   "), "/teams")
  assert.equal(buildCreateSquadHref("GMTK Game Jam 2026"), "/create-team?jam=GMTK%20Game%20Jam%202026")
  assert.equal(buildCreateSquadHref(""), "/create-team")

  assert.equal(
    resolveTeamsJamRedirect({ jam: "GMTK Game Jam 2026" }),
    "/teams?q=GMTK+Game+Jam+2026",
  )
  assert.equal(
    resolveTeamsJamRedirect({ jam: "Mini Jam", engine: "godot" }),
    "/teams?engine=godot&q=Mini+Jam",
  )
  assert.equal(resolveTeamsJamRedirect({ jam: "Mini Jam", q: "already" }), null)
  assert.equal(resolveTeamsJamRedirect({ q: "already" }), null)
})

test("vercel.json keeps /api/cron/refresh-upcoming-jams and removes /api/cron/sync-itch-jams", () => {
  const vercel = JSON.parse(readFileSync(join(root, "vercel.json"), "utf8"))
  const paths = (vercel.crons ?? []).map((c) => c.path)
  assert.equal(paths.includes("/api/cron/refresh-upcoming-jams"), true)
  assert.equal(paths.includes("/api/cron/sync-itch-jams"), false)
})

console.log(`\n${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
