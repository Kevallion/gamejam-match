import { readFileSync, existsSync } from "node:fs"
import { isCronRequestAuthorized } from "../lib/cron-auth.ts"
import { parseItchJamUrl } from "../lib/itch-jam-url.ts"

let failed = 0
function assert(name, cond) {
  if (cond) {
    console.log(`ok  ${name}`)
  } else {
    failed += 1
    console.error(`fail  ${name}`)
  }
}

const secret = "cron-secret-abcdef"

// ---------- /api/import-jam: cron secret gate ----------
assert("import-jam: no Authorization header -> denied", isCronRequestAuthorized(null, secret) === false)
assert("import-jam: wrong secret -> denied", isCronRequestAuthorized("Bearer wrong", secret) === false)
assert("import-jam: secret not configured -> denied", isCronRequestAuthorized(`Bearer ${secret}`, undefined) === false)
assert("import-jam: correct Bearer secret -> allowed", isCronRequestAuthorized(`Bearer ${secret}`, secret) === true)

const route = readFileSync(new URL("../app/api/import-jam/route.ts", import.meta.url), "utf8")
assert("import-jam: route checks the cron secret before doing anything",
  route.includes("isCronRequestAuthorized(request.headers.get(\"authorization\"), process.env.CRON_SECRET)"))
assert("import-jam: route uses the shared strict import (validated URL, no redirects)",
  route.includes("importItchJamByUrl") && !route.includes("createClient("))
assert("import-jam: no session-free fallback left in the route", !/SUPABASE_SERVICE_ROLE_KEY/.test(route))

// ---------- strict URL rules apply to this route too ----------
assert("url: https itch.io jam accepted", parseItchJamUrl("https://itch.io/jam/gmtk-2026").ok === true)
assert("url: http rejected", parseItchJamUrl("http://itch.io/jam/gmtk-2026").ok === false)
assert("url: non-jam itch.io path rejected (old route allowed it)", parseItchJamUrl("https://itch.io/games/x").ok === false)
assert("url: credentials rejected", parseItchJamUrl("https://a:b@itch.io/jam/x").ok === false)
assert("url: port rejected", parseItchJamUrl("https://itch.io:443/jam/x").ok === false)
assert("url: other host rejected", parseItchJamUrl("https://evil.example/jam/x").ok === false)

// ---------- /api/test-fetch-jams: removed ----------
assert("test-fetch-jams: route file deleted", !existsSync(new URL("../app/api/test-fetch-jams/route.ts", import.meta.url)))
const vercel = readFileSync(new URL("../vercel.json", import.meta.url), "utf8")
assert("vercel.json: no cron points to test-fetch-jams", !vercel.includes("test-fetch-jams"))
assert("vercel.json: daily itch.io upcoming refresh cron kept", vercel.includes("/api/cron/refresh-upcoming-jams"))
assert("vercel.json: unscheduled sync-itch-jams is not a Vercel cron", !vercel.includes("/api/cron/sync-itch-jams"))
const leftoverSync = readFileSync(new URL("../app/api/cron/sync-itch-jams/route.ts", import.meta.url), "utf8")
assert("sync-itch-jams: leftover route still checks CRON_SECRET", leftoverSync.includes("isCronRequestAuthorized") && leftoverSync.includes("CRON_SECRET"))
const refreshCron = readFileSync(new URL("../app/api/cron/refresh-upcoming-jams/route.ts", import.meta.url), "utf8")
assert("refresh-upcoming-jams: scheduled cron still checks CRON_SECRET", refreshCron.includes("isValidCronAuthHeader") && refreshCron.includes("CRON_SECRET"))

if (failed > 0) {
  console.error(`\n${failed} check(s) failed`)
  process.exit(1)
}
console.log("\nall SEC-6 checks passed")