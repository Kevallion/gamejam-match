import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const bootstrap = readFileSync(join(root, "lib/dashboard-bootstrap.ts"), "utf8")
const dashboard = readFileSync(join(root, "components/dashboard-client.tsx"), "utf8")
const picker = readFileSync(join(root, "components/profile/profile-style-picker.tsx"), "utf8")
const settings = readFileSync(join(root, "components/profile-settings.tsx"), "utf8")

let passed = 0
let failed = 0
function test(name, fn) {
  try {
    fn()
    passed++
    console.log(`PASS ${name}`)
  } catch (err) {
    failed++
    console.error(`FAIL ${name}\n  ${err instanceof Error ? err.message : err}`)
  }
}

test("dashboard bootstrap selects saved appearance columns", () => {
  assert.ok(bootstrap.includes("PROFILE_STYLE_COLUMNS"), "bootstrap must import PROFILE_STYLE_COLUMNS")
  assert.ok(
    bootstrap.includes("${PROFILE_SELECT}, programming_languages, ${PROFILE_STYLE_COLUMNS}"),
    "first profile select must include style columns",
  )
  assert.ok(bootstrap.includes("banner_preset: row.banner_preset ?? null"))
  assert.ok(bootstrap.includes("profile_accent: row.profile_accent ?? null"))
  assert.ok(bootstrap.includes("profile_section_order: Array.isArray(row.profile_section_order)"))
})

test("direct dashboard load copies bootstrap appearance into settings profile", () => {
  const skipBlock = dashboard.slice(
    dashboard.indexOf("skipCoreFetch && bootstrap"),
    dashboard.indexOf(": (async () => {"),
  )
  assert.ok(skipBlock.includes("banner_preset: bootstrap.profile.banner_preset ?? null"))
  assert.ok(skipBlock.includes("profile_accent: bootstrap.profile.profile_accent ?? null"))
  assert.ok(skipBlock.includes("profile_section_order: bootstrap.profile.profile_section_order ?? null"))
})

test("settings picker remounts from saved banner, accent, and section order", () => {
  assert.ok(settings.includes("initialBannerPreset={profile.banner_preset}"))
  assert.ok(settings.includes("initialProfileAccent={profile.profile_accent}"))
  assert.ok(settings.includes("initialSectionOrder={profile.profile_section_order}"))
  assert.ok(settings.includes('(profile.profile_section_order ?? []).join(",")'))
})

test("save appearance writes the values currently shown in the form", () => {
  assert.ok(picker.includes("bannerPreset,"))
  assert.ok(picker.includes("profileAccent,"))
  assert.ok(picker.includes("profileSectionOrder: sectionOrder"))
  assert.ok(picker.includes("resolveBannerPreset(initialBannerPreset)"))
  assert.ok(picker.includes("resolveProfileAccent(initialProfileAccent)"))
  assert.ok(picker.includes("resolveProfileSectionOrder(initialSectionOrder)"))
})

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
