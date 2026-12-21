import { readFileSync, existsSync } from "node:fs"
import { register } from "node:module"
import { dirname, join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const loaderSource = `
import { resolve as presolve } from "node:path"
import { pathToFileURL } from "node:url"
const root = ${JSON.stringify(root)}
export async function resolve(specifier, context, next) {
  let spec = specifier
  if (spec.startsWith("@/")) spec = pathToFileURL(presolve(root, spec.slice(2))).href
  try {
    return await next(spec, context)
  } catch (err) {
    if (spec.startsWith(".") || spec.startsWith("file:")) {
      for (const ext of [".ts", ".tsx", "/index.ts"]) {
        try { return await next(spec + ext, context) } catch {}
      }
    }
    throw err
  }
}
`
register(`data:text/javascript,${encodeURIComponent(loaderSource)}`, pathToFileURL(join(root, "scripts/")))

const { normalizePortfolioUrl, validatePortfolioUrl, PORTFOLIO_URL_ERROR } = await import("../lib/portfolio-url.ts")
const { saveProfileSettingsSchema } = await import("../lib/profile-settings-schema.ts")

let failed = 0
function assert(name, cond) {
  if (cond) console.log(`ok  ${name}`)
  else {
    failed += 1
    console.error(`fail  ${name}`)
  }
}
const read = (p) => readFileSync(join(root, p), "utf8").replace(/\r\n/g, "\n")

// ---------- 1. valid URLs & empty ----------
assert("empty / null / undefined -> null", normalizePortfolioUrl("") === null && normalizePortfolioUrl("   ") === null && normalizePortfolioUrl(null) === null && normalizePortfolioUrl(undefined) === null)
assert("https URL preserved", normalizePortfolioUrl("https://itch.io/me") === "https://itch.io/me")
assert("http URL preserved", normalizePortfolioUrl("http://example.com/work?a=1") === "http://example.com/work?a=1")
assert("uppercase HTTPS:// normalized", normalizePortfolioUrl("HTTPS://GitHub.com/user") === "https://github.com/user")
assert("schemeless domain normalized to https://", normalizePortfolioUrl("itch.io/me") === "https://itch.io/me" && normalizePortfolioUrl("github.com/user") === "https://github.com/user")
assert("surrounding spaces trimmed", normalizePortfolioUrl("  https://itch.io/me  ") === "https://itch.io/me")

// ---------- 2. dangerous / invalid schemes REJECTED (never prefixed with https://) ----------
const BAD = [
  "javascript:alert(1)",
  "JAVASCRIPT:alert(1)",
  "JaVaScRiPt:alert(document.cookie)",
  "  javascript:alert(1)  ",
  "java\tscript:alert(1)",
  "java\nscript:alert(1)",
  "\u0001javascript:alert(1)",
  "data:text/html,<script>alert(1)</script>",
  "DATA:text/html;base64,PHNjcmlwdD4=",
  "vbscript:msgbox(1)",
  "file:///etc/passwd",
  "mailto:user@example.com",
  "ftp://example.com/file",
  "blob:https://example.com/uuid",
  "//evil.com/path",
  "/relative/path",
  "http:example.com",
  "https:example.com",
  "not a url",
  "localhost",
]
for (const bad of BAD) {
  const label = JSON.stringify(bad)
  assert(`normalizePortfolioUrl rejects ${label}`, normalizePortfolioUrl(bad) === null)
  const v = validatePortfolioUrl(bad)
  assert(`validatePortfolioUrl rejects ${label}`, v.ok === false && v.error === PORTFOLIO_URL_ERROR)
}

// ---------- 3. validatePortfolioUrl empty & max length ----------
assert("validatePortfolioUrl: empty/null ok with null", (() => {
  const a = validatePortfolioUrl("")
  const b = validatePortfolioUrl("   ")
  const c = validatePortfolioUrl(null)
  const d = validatePortfolioUrl(undefined)
  return a.ok && a.value === null && b.ok && b.value === null && c.ok && c.value === null && d.ok && d.value === null
})())
assert("validatePortfolioUrl: >500 chars rejected", !validatePortfolioUrl(`https://example.com/${"a".repeat(500)}`).ok)

// ---------- 4. saveProfileSettingsSchema ----------
const parseSettings = (portfolioUrl) => saveProfileSettingsSchema.safeParse({ username: "Pixel", roles: [], portfolioUrl })
assert("settings schema: valid https accepted", parseSettings("https://itch.io/me").success)
assert("settings schema: schemeless domain accepted", parseSettings("itch.io/me").success)
assert("settings schema: empty / null / undefined accepted", parseSettings("").success && parseSettings(null).success && parseSettings(undefined).success)
assert("settings schema: javascript: rejected with clear error", (() => {
  const r = parseSettings("javascript:alert(1)")
  return !r.success && r.error.issues.some((i) => i.path[0] === "portfolioUrl" && i.message === PORTFOLIO_URL_ERROR)
})())
assert("settings schema: data: rejected", !parseSettings("data:text/html,hi").success)
assert("settings schema: vbscript: rejected", !parseSettings("vbscript:msgbox(1)").success)

// ---------- 5. onboarding action & migrations static checks ----------
const onboarding = read("app/actions/onboarding-actions.ts")
assert("onboarding: validates portfolioUrl via validatePortfolioUrl before DB write", onboarding.includes("validatePortfolioUrl(input.portfolioUrl)") && onboarding.indexOf("validatePortfolioUrl(input.portfolioUrl)") < onboarding.indexOf('.from("profiles")'))
assert("onboarding: normalizes merged existing portfolio_link/portfolio_url", onboarding.includes("normalizePortfolioUrl(existingProfile?.portfolio_link)"))

const mig1 = "supabase/migrations/20261221210000_rls_hardening_team_members_join_requests.sql"
const mig2 = "supabase/migrations/20261221210100_nom1_name_limits.sql"
assert("RLS hardening migration exists & drops the 2 flawed policies", existsSync(join(root, mig1)) && read(mig1).includes("DROP POLICY IF EXISTS team_members_insert_owner_or_invitee") && read(mig1).includes("DROP POLICY IF EXISTS join_requests_update_team_owner_or_sender"))
assert("NOM-1 migration exists & uses trigger + handle_new_user clamp", existsSync(join(root, mig2)) && read(mig2).includes("profiles_enforce_username_length") && read(mig2).includes("handle_new_user"))

if (failed > 0) {
  console.error(`\n${failed} assertion(s) failed`)
  process.exit(1)
}
console.log("\nall portfolio-url & sec-back-1 checks passed")