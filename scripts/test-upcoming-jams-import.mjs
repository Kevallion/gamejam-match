import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import {
  addUtcMonths,
  filterJamsForImportHorizon,
  isWithinImportHorizon,
} from "../lib/upcoming-jams.ts"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const now = new Date("2026-12-25T12:00:00.000Z")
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

function jam(id, startAt, extra = {}) {
  return {
    itchId: id,
    title: extra.title ?? `Jam ${id}`,
    url: extra.url ?? `https://itch.io/jam/jam-${id}`,
    imageUrl: null,
    host: null,
    startAt,
    endAt: extra.endAt ?? "2027-06-01T00:00:00.000Z",
    joinedCount: extra.joinedCount ?? 20,
  }
}

test("addUtcMonths clamps month-end rollover in UTC", () => {
  assert.equal(addUtcMonths(new Date("2026-01-31T12:00:00.000Z"), 3).toISOString(), "2026-04-30T12:00:00.000Z")
  assert.equal(addUtcMonths(new Date("2026-11-30T08:15:00.000Z"), 3).toISOString(), "2027-02-28T08:15:00.000Z")
})

test("import horizon keeps +2 months and already-live jams, drops +4 months", () => {
  assert.equal(isWithinImportHorizon("2026-12-20T00:00:00.000Z", now), true)
  assert.equal(isWithinImportHorizon("2027-02-25T12:00:00.000Z", now), true)
  assert.equal(isWithinImportHorizon("2027-04-25T12:00:00.000Z", now), false)
})

test("horizon filter keeps protected far-future jams from bookmarks or active squads", () => {
  const live = jam(1, "2026-12-20T00:00:00.000Z")
  const soon = jam(2, "2027-02-25T12:00:00.000Z")
  const far = jam(3, "2027-04-25T12:00:00.000Z", { title: "Far Jam", url: "https://itch.io/jam/far-jam" })
  const farBookmarked = jam(4, "2027-04-25T12:00:00.000Z", {
    title: "Saved Far Jam",
    url: "https://itch.io/jam/saved-far-jam",
  })
  const farSquad = jam(5, "2027-04-25T12:00:00.000Z", {
    title: "Squad Far Jam",
    url: "https://itch.io/jam/squad-far-jam",
  })

  const kept = filterJamsForImportHorizon(
    [live, soon, far, farBookmarked, farSquad],
    [
      { slug: "saved-far-jam", title: "Saved Far Jam", url: "https://itch.io/jam/saved-far-jam" },
      { itchId: "5", title: "Squad Far Jam", url: "https://itch.io/jam/squad-far-jam" },
    ],
    now,
  )

  assert.deepEqual(
    kept.map((row) => row.itchId),
    [1, 2, 4, 5],
  )
})

test("cron reads squad and bookmark protections and filters before cover enrichment", () => {
  const cron = readFileSync(join(root, "app/api/cron/refresh-upcoming-jams/route.ts"), "utf8")
  assert.match(cron, /from\("teams"\)/)
  assert.match(cron, /\.gt\("expires_at"/)
  assert.match(cron, /external_jams\(itch_id, title, url\)/)
  assert.match(cron, /from\("jam_bookmarks"\)/)
  assert.match(cron, /jam_slug, jam_title, jam_url/)
  assert.match(cron, /squad_protection_read_failed/)
  assert.match(cron, /bookmark_protection_read_failed/)
  assert.match(cron, /filterJamsForImportHorizon/)
  const horizonAt = cron.indexOf("filterJamsForImportHorizon")
  const batchAt = cron.indexOf("selectCoverEnrichmentBatch")
  assert.ok(horizonAt > 0 && batchAt > horizonAt)
  assert.match(cron, /\.lte\("end_at"/)
})

console.log(`\n${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
