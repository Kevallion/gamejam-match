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
register("data:text/javascript;base64," + Buffer.from(loaderSource).toString("base64"), pathToFileURL(join(root, "scripts/test-jam-covers-sync.mjs")))

const m = await import("../lib/jam-cover-enrichment.ts")
const { parseItchJamsListing } = await import("../lib/upcoming-jams.ts")

let passed = 0, failed = 0
async function test(name, fn) {
  try { await fn(); passed++; console.log(`PASS ${name}`) }
  catch (err) { failed++; console.error(`FAIL ${name}\n  ${err && err.message}`) }
}

const OG = "https://img.itch.zone/aW1nLzI0Mzg1ODI3LnBuZw==/original/N4iuS3.png"

await test("extracts og:image (property before or after content)", () => {
  assert.equal(m.extractJamCoverFromHtml(`<meta content="${OG}" property="og:image"/>`), OG)
  assert.equal(m.extractJamCoverFromHtml(`<meta property="og:image" content="${OG}">`), OG)
})

await test("falls back to twitter:image then jam header background", () => {
  assert.equal(m.extractJamCoverFromHtml(`<meta name="twitter:image" content="${OG}">`), OG)
  const bg = `<div id="jam_header_widget" class="header"><div style="background-image: url('https://img.itch.zone/aW1hZ2UyL2phbS80MTM0OTYvMjUxNjEwOTgucG5n/original/8XN9XF.png')"></div></div>`
  assert.equal(m.extractJamCoverFromHtml(bg), "https://img.itch.zone/aW1hZ2UyL2phbS80MTM0OTYvMjUxNjEwOTgucG5n/original/8XN9XF.png")
})

await test("no cover and submission thumbnails only -> null", () => {
  assert.equal(m.extractJamCoverFromHtml(`<html><head><title>Jam</title></head><body><img data-lazy_src="https://img.itch.zone/aW1nLzI1NjU5NjgzLnBuZw==/315x250%23c/x.png"></body></html>`), null)
  assert.equal(m.extractJamCoverFromHtml(""), null)
})

await test("og:image pointing outside itch CDN is rejected", () => {
  assert.equal(m.extractJamCoverFromHtml(`<meta property="og:image" content="https://evil.example/x.png">`), null)
})

await test("cover URL validation and SSRF rejection", () => {
  assert.equal(m.normalizeItchCoverUrl(OG), OG)
  assert.equal(m.normalizeItchCoverUrl("https://cdn.itch.io/a.png"), "https://cdn.itch.io/a.png")
  for (const bad of [
    "http://img.itch.zone/a.png",
    "https://img.itch.zone.evil.example/a.png",
    "https://evil.example/a.png",
    "javascript:alert(1)",
    "data:image/png;base64,AAAA",
    "https://127.0.0.1/a.png",
    "https://169.254.169.254/latest/meta-data",
    "https://[::1]/a.png",
    "https://user:pass@img.itch.zone/a.png",
    "https://img.itch.zone:8443/a.png",
    "",
    null,
  ]) assert.equal(m.normalizeItchCoverUrl(bad), null, String(bad))
})

await test("jam page URL allowlist", () => {
  assert.equal(m.isSafeItchJamPageUrl("https://itch.io/jam/makemoves"), true)
  for (const bad of ["http://itch.io/jam/x", "https://evil.example/jam/x", "https://itch.io/games/x", "https://localhost/jam/x", "https://u@itch.io/jam/x"]) {
    assert.equal(m.isSafeItchJamPageUrl(bad), false, bad)
  }
})

const now = new Date("2026-12-24T12:00:00Z")
const jam = (id, extra = {}) => ({
  itchId: id, url: `https://itch.io/jam/j${id}`, imageUrl: null, joinedCount: id,
  startAt: "2026-12-01T00:00:00Z", endAt: "2027-01-01T00:00:00Z", ...extra,
})

await test("batch cap and prioritization", () => {
  const jams = Array.from({ length: 40 }, (_, i) => jam(i + 1))
  jams.push(jam(999, { imageUrl: OG }))
  jams.push(jam(998, { endAt: "2026-12-01T00:00:00Z" }))
  jams.push(jam(997, { url: "https://evil.example/jam/x", joinedCount: 5000 }))
  const batch = m.selectCoverEnrichmentBatch(jams, now, 25)
  assert.equal(batch.length, 25)
  assert.equal(batch[0].itchId, 40)
  assert.ok(batch.every((j) => !j.imageUrl && j.itchId < 997))
})

await test("existing valid cover is never overwritten by null", () => {
  const existing = new Map([[1, OG], [2, "https://evil.example/x.png"]])
  const out = m.preserveExistingCovers([jam(1), jam(2), jam(3), jam(4, { imageUrl: "https://img.itch.zone/new.png" })], existing)
  assert.equal(out[0].imageUrl, OG)
  assert.equal(out[1].imageUrl, null)
  assert.equal(out[2].imageUrl, null)
  assert.equal(out[3].imageUrl, "https://img.itch.zone/new.png")
})

await test("listing parser: featured card cover read, calendar JSON has no image", () => {
  const html = `<div class="jam"><a href="/jam/featured"><img src="https://img.itch.zone/featured.png"></a></div>
<h3>Browse Jams</h3>
<script>ReactDOM.render(R.Jam.FilteredJamCalendar({"jams":[
{"id":1,"title":"Featured","url":"/jam/featured","start_date":"2026-12-01 00:00:00","end_date":"2027-01-01 00:00:00","joined":10},
{"id":2,"title":"Other","url":"/jam/other","start_date":"2026-12-01 00:00:00","end_date":"2027-01-01 00:00:00","joined":5}
]}), document.getElementById("x"))</script>`
  const r = parseItchJamsListing(html)
  assert.equal(r.ok, true)
  assert.equal(r.jams.find((j) => j.itchId === 1).imageUrl, "https://img.itch.zone/featured.png")
  assert.equal(r.jams.find((j) => j.itchId === 2).imageUrl, null)
})

await test("enrichment fetches pages, applies covers, skips unsafe redirects", async () => {
  const calls = []
  const fakeFetch = async (url) => {
    calls.push(url)
    if (url.endsWith("/j3")) return { ok: true, status: 200, url, text: async () => `<meta property="og:image" content="${OG}">` }
    if (url.endsWith("/j2")) return { ok: true, status: 200, url, text: async () => `<html>no cover</html>` }
    return { ok: true, status: 200, url: "https://evil.example/", text: async () => `<meta property="og:image" content="${OG}">` }
  }
  const batch = [jam(3), jam(2), jam(1)]
  const { covers, stats } = await m.enrichJamCovers(batch, { fetchImpl: fakeFetch })
  assert.equal(calls.length, 3)
  assert.equal(covers.get(3), OG)
  assert.equal(covers.has(1), false)
  assert.equal(stats.found, 1)
  const applied = m.applyEnrichedCovers([jam(3), jam(2), jam(1), jam(9, { imageUrl: "https://img.itch.zone/keep.png" })], covers)
  assert.equal(applied[0].imageUrl, OG)
  assert.equal(applied[1].imageUrl, null)
  assert.equal(applied[3].imageUrl, "https://img.itch.zone/keep.png")
})

await test("enrichment stops on HTTP 429", async () => {
  let calls = 0
  const fakeFetch = async () => { calls++; return { ok: false, status: 429, url: "", text: async () => "" } }
  const batch = Array.from({ length: 10 }, (_, i) => jam(i + 1))
  const { stats } = await m.enrichJamCovers(batch, { fetchImpl: fakeFetch, concurrency: 1 })
  assert.equal(stats.stoppedEarly, true)
  assert.equal(calls, 1)
})

await test("cron keeps CRON_SECRET auth and wires enrichment; no long dashes in new strings", () => {
  const cron = readFileSync(join(root, "app/api/cron/refresh-upcoming-jams/route.ts"), "utf8")
  assert.match(cron, /isValidCronAuthHeader\(auth, secret\)/)
  assert.match(cron, /enrichJamCovers/)
  assert.match(cron, /preserveExistingCovers/)
  const lib = readFileSync(join(root, "lib/jam-cover-enrichment.ts"), "utf8")
  assert.ok(!/[\u2013\u2014]/.test(lib + cron))
})

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
