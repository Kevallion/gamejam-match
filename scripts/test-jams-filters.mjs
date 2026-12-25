import assert from "node:assert/strict"
import {
  DEFAULT_JAM_FILTERS,
  computeJamFacetCounts,
  countActiveRailFilters,
  filterJams,
  formatJamDateRange,
  formatJamDetailDateRange,
  formatJamDuration,
  getJamLengthBucket,
  hasAnyJamFilter,
  isJamLive,
  sortJams,
} from "../components/explore/jams-filters.ts"

const NOW = Date.parse("2026-12-22T12:00:00.000Z")

const sampleJams = [
  {
    id: "1",
    slug: "winter-weekend",
    title: "Winter Weekend Jam",
    url: "https://itch.io/jam/winter-weekend",
    starts_at: "2026-12-21T12:00:00.000Z",
    ends_at: "2026-12-24T12:00:00.000Z", // 3d (weekend), live
    is_live: true,
    recruiting_squads_count: 4,
    host: "SnowyStudio",
    joined_count: 520,
  },
  {
    id: "2",
    slug: "pixel-week",
    title: "Pixel Art Week",
    url: "https://itch.io/jam/pixel-week",
    starts_at: "2026-12-26T12:00:00.000Z", // +4d (this week)
    ends_at: "2027-01-02T12:00:00.000Z", // 7d (week)
    is_live: false,
    recruiting_squads_count: 2,
    host: "RetroCollective",
    joined_count: 1400,
  },
  {
    id: "3",
    slug: "godot-month",
    title: "Godot Extended Jam",
    url: "https://itch.io/jam/godot-month",
    starts_at: "2027-01-10T12:00:00.000Z", // +19d (this month)
    ends_at: "2027-01-24T12:00:00.000Z", // 14d (extended)
    is_live: false,
    recruiting_squads_count: 0,
    host: "GodotCommunity",
    joined_count: 900,
  },
  {
    id: "4",
    slug: "spring-marathon",
    title: "Alpha Spring Marathon",
    url: "https://itch.io/jam/spring-marathon",
    starts_at: "2027-02-15T12:00:00.000Z", // +55d (later)
    ends_at: "2027-03-01T12:00:00.000Z", // 14d (extended)
    is_live: false,
    recruiting_squads_count: 7,
    host: "SpringOrg",
    joined_count: 210,
  },
]

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`PASS: ${name}`)
}

test("isJamLive detects live vs upcoming", () => {
  assert.equal(isJamLive(sampleJams[0], NOW), true)
  assert.equal(isJamLive(sampleJams[1], NOW), false)
})

test("getJamLengthBucket classifies weekend / week / extended", () => {
  assert.equal(getJamLengthBucket(sampleJams[0]), "weekend")
  assert.equal(getJamLengthBucket(sampleJams[1]), "week")
  assert.equal(getJamLengthBucket(sampleJams[2]), "extended")
})

test("filterJams filters by title or host query", () => {
  const byTitle = filterJams(sampleJams, { ...DEFAULT_JAM_FILTERS, query: "pixel" }, NOW)
  assert.deepEqual(byTitle.map((j) => j.id), ["2"])

  const byHost = filterJams(sampleJams, { ...DEFAULT_JAM_FILTERS, query: "snowystudio" }, NOW)
  assert.deepEqual(byHost.map((j) => j.id), ["1"])
})

test("filterJams filters by status, recruitingOnly, when, and length", () => {
  assert.deepEqual(
    filterJams(sampleJams, { ...DEFAULT_JAM_FILTERS, status: "live" }, NOW).map((j) => j.id),
    ["1"],
  )
  assert.deepEqual(
    filterJams(sampleJams, { ...DEFAULT_JAM_FILTERS, recruitingOnly: true }, NOW).map((j) => j.id),
    ["1", "2", "4"],
  )
  assert.deepEqual(
    filterJams(sampleJams, { ...DEFAULT_JAM_FILTERS, when: "week" }, NOW).map((j) => j.id),
    ["1", "2"],
  )
  assert.deepEqual(
    filterJams(sampleJams, { ...DEFAULT_JAM_FILTERS, when: "later" }, NOW).map((j) => j.id),
    ["4"],
  )
  assert.deepEqual(
    filterJams(sampleJams, { ...DEFAULT_JAM_FILTERS, length: "extended" }, NOW).map((j) => j.id),
    ["3", "4"],
  )
})

test("sortJams supports soonest, squads, popular, and az", () => {
  assert.deepEqual(sortJams(sampleJams, "soonest", NOW).map((j) => j.id), ["1", "2", "3", "4"])
  assert.deepEqual(sortJams(sampleJams, "squads", NOW).map((j) => j.id), ["4", "1", "2", "3"])
  assert.deepEqual(sortJams(sampleJams, "popular", NOW).map((j) => j.id), ["2", "3", "1", "4"])
  assert.deepEqual(sortJams(sampleJams, "az", NOW).map((j) => j.id), ["4", "3", "2", "1"])
})

test("computeJamFacetCounts calculates dynamic cross-filtered counts", () => {
  const base = computeJamFacetCounts(sampleJams, DEFAULT_JAM_FILTERS, NOW)
  assert.deepEqual(base.status, { all: 4, live: 1, upcoming: 3 })
  assert.equal(base.recruitingOnly, 3)
  assert.deepEqual(base.when, { any: 4, week: 2, month: 3, later: 1 })
  assert.deepEqual(base.length, { any: 4, weekend: 1, week: 1, extended: 2 })

  // When recruitingOnly=true, extended length drops from 2 to 1 (id 3 has 0 squads)
  const rec = computeJamFacetCounts(sampleJams, { ...DEFAULT_JAM_FILTERS, recruitingOnly: true }, NOW)
  assert.equal(rec.length.extended, 1)
  assert.equal(rec.status.upcoming, 2)
})

test("formatJamDateRange & formatJamDuration omit redundant countdowns", () => {
  const range = formatJamDateRange(sampleJams[0])
  assert.equal(range, "Dec 21 - Dec 24")
  assert.ok(!/starts in/i.test(range))
  assert.equal(formatJamDuration(sampleJams[0]), "3d")
  assert.equal(formatJamDuration(sampleJams[1]), "7d")
})

test("formatJamDateRange keeps same-year ranges concise and adds years when start and end differ", () => {
  const sameYear = formatJamDateRange({
    starts_at: "2026-12-21T12:00:00.000Z",
    ends_at: "2026-12-24T12:00:00.000Z",
  })
  assert.equal(sameYear, "Dec 21 - Dec 24")

  const sameDay = formatJamDateRange({
    starts_at: "2026-12-21T12:00:00.000Z",
    ends_at: "2026-12-21T18:00:00.000Z",
  })
  assert.equal(sameDay, "Dec 21")

  const crossYear = formatJamDateRange({
    starts_at: "2025-12-31T12:00:00.000Z",
    ends_at: "2026-12-31T12:00:00.000Z",
  })
  assert.equal(crossYear, "Dec 31, 2025 - Dec 31, 2026")

  const sampleCrossYear = formatJamDateRange(sampleJams[1])
  assert.equal(sampleCrossYear, "Dec 26, 2026 - Jan 2, 2027")
})

test("formatJamDetailDateRange keeps same-year ranges concise and adds years across calendar years", () => {
  assert.equal(
    formatJamDetailDateRange("2026-12-21T12:00:00.000Z", "2026-12-24T12:00:00.000Z"),
    "Dec 21 - Dec 24",
  )
  assert.equal(
    formatJamDetailDateRange("2026-12-21T12:00:00.000Z", "2026-12-21T18:00:00.000Z"),
    "Dec 21 - Dec 21",
  )
  assert.equal(
    formatJamDetailDateRange("2025-12-31T12:00:00.000Z", "2026-12-31T12:00:00.000Z"),
    "Dec 31, 2025 - Dec 31, 2026",
  )
})

test("active filter counters work", () => {
  assert.equal(hasAnyJamFilter(DEFAULT_JAM_FILTERS), false)
  assert.equal(countActiveRailFilters(DEFAULT_JAM_FILTERS), 0)
  const active = { ...DEFAULT_JAM_FILTERS, query: "jam", status: "live", recruitingOnly: true }
  assert.equal(hasAnyJamFilter(active), true)
  assert.equal(countActiveRailFilters(active), 2)
})

console.log(`All ${passed} jams filter tests passed.`)
