import { registerHooks } from "node:module"
import { existsSync } from "node:fs"
import { fileURLToPath, pathToFileURL } from "node:url"
import path from "node:path"

// Resolve extensionless relative TS imports (e.g. "./itch-game-url") when running under plain Node.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      !path.extname(specifier) &&
      context.parentURL?.startsWith("file:")
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL))
      const tsCandidate = path.resolve(parentDir, `${specifier}.ts`)
      if (existsSync(tsCandidate)) {
        return { url: pathToFileURL(tsCandidate).href, shortCircuit: true }
      }
    }
    return nextResolve(specifier, context)
  },
})

const {
  MAX_ITCH_GAMES_PER_PROFILE,
  parseItchGameUrl,
  resolveSafeItchRedirectTarget,
  slugToFallbackTitle,
  validateItchThumbnailUrl,
} = await import("../lib/itch-game-url.ts")
const {
  extractItchGameMetadataFromHtml,
  fetchItchGameMetadata,
  parseItchDataJson,
  readResponseTextWithLimit,
} = await import("../lib/itch-game-metadata.ts")
const {
  deleteItchGameSchema,
  importItchGameSchema,
  reorderItchGamesSchema,
  updateItchGameSchema,
} = await import("../lib/itch-games-schema.ts")

let passed = 0
let failed = 0

function assert(name, cond) {
  if (cond) {
    passed += 1
    console.log(`ok  ${name}`)
  } else {
    failed += 1
    console.error(`FAIL  ${name}`)
  }
}

// ============================================================================
// 1. Valid itch.io game URLs
// ============================================================================
{
  const r1 = parseItchGameUrl("https://kevallion.itch.io/star-hopper")
  assert(
    "valid: standard game URL",
    r1.ok &&
      r1.creator === "kevallion" &&
      r1.slug === "star-hopper" &&
      r1.canonical === "https://kevallion.itch.io/star-hopper" &&
      r1.dataJsonUrl === "https://kevallion.itch.io/star-hopper/data.json",
  )

  const r2 = parseItchGameUrl("  https://Pixel-Team42.ITCH.IO/Cyber_Duck.v2/  ")
  assert(
    "valid: trimmed, uppercased host/slug normalized, trailing slash stripped",
    r2.ok &&
      r2.creator === "pixel-team42" &&
      r2.slug === "cyber_duck.v2" &&
      r2.canonical === "https://pixel-team42.itch.io/cyber_duck.v2",
  )

  const r3 = parseItchGameUrl("https://a.itch.io/x")
  assert(
    "valid: single-char creator and slug",
    r3.ok && r3.creator === "a" && r3.slug === "x",
  )
}

// ============================================================================
// 2. SSRF & malformed URL rejection
// ============================================================================
const badUrls = [
  ["non-string", null],
  ["empty string", "   "],
  ["http instead of https", "http://creator.itch.io/my-game"],
  ["javascript scheme", "javascript:alert(1)"],
  ["file scheme", "file:///etc/passwd"],
  ["IPv4 loopback", "https://127.0.0.1/my-game"],
  ["AWS metadata IP", "https://169.254.169.254/latest/meta-data/"],
  ["private 10.x IP", "https://10.0.0.1/my-game"],
  ["private 192.168.x IP", "https://192.168.1.10/my-game"],
  ["IPv6 loopback", "https://[::1]/my-game"],
  ["localhost", "https://localhost/my-game"],
  ["localhost.itch.io reserved", "https://localhost.itch.io/my-game"],
  ["lookalike evil-itch.io", "https://creator.evil-itch.io/my-game"],
  ["suffix itch.io.evil.com", "https://creator.itch.io.evil.com/my-game"],
  ["multi-level subdomain", "https://a.b.itch.io/my-game"],
  ["apex itch.io", "https://itch.io/my-game"],
  ["www.itch.io reserved", "https://www.itch.io/my-game"],
  ["api.itch.io reserved", "https://api.itch.io/profile"],
  ["cdn.itch.io reserved", "https://cdn.itch.io/my-game"],
  ["userinfo credentials", "https://user:pass@creator.itch.io/my-game"],
  ["userinfo @ trick", "https://creator.itch.io@evil.com/my-game"],
  ["explicit port 443", "https://creator.itch.io:443/my-game"],
  ["custom port 8080", "https://creator.itch.io:8080/my-game"],
  ["query string (secret leak risk)", "https://creator.itch.io/my-game?secret=abc"],
  ["hash fragment", "https://creator.itch.io/my-game#comments"],
  ["missing slug (root)", "https://creator.itch.io/"],
  ["extra path segment", "https://creator.itch.io/my-game/devlog"],
  ["path traversal ..", "https://creator.itch.io/../admin"],
  ["encoded traversal %2e%2e", "https://creator.itch.io/%2e%2e/admin"],
  ["encoded slash %2f", "https://creator.itch.io/my-game%2fadmin"],
  ["backslash", "https://creator.itch.io\\evil.com/game"],
  ["double slash path", "https://creator.itch.io//my-game"],
  ["reserved slug data.json", "https://creator.itch.io/data.json"],
  ["reserved slug devlog", "https://creator.itch.io/devlog"],
  ["leading hyphen subdomain", "https://-bad.itch.io/my-game"],
  ["trailing hyphen subdomain", "https://bad-.itch.io/my-game"],
  ["overly long URL", `https://creator.itch.io/${"a".repeat(300)}`],
]

for (const [label, candidate] of badUrls) {
  const res = parseItchGameUrl(candidate)
  assert(`reject URL: ${label}`, res.ok === false)
}

// ============================================================================
// 3. Thumbnail URL validation
// ============================================================================
{
  const ok1 = validateItchThumbnailUrl("https://img.itch.zone/aW1nLzEyMzQ1LnBuZw==/315x250%23c/abc.png")
  assert("thumb: img.itch.zone accepted", ok1.ok && Boolean(ok1.value))

  const ok2 = validateItchThumbnailUrl("https://cdn.itch.io/cover.jpg")
  assert("thumb: cdn.itch.io accepted", ok2.ok && Boolean(ok2.value))

  const ok3 = validateItchThumbnailUrl("https://kevallion.itch.io/cover.png")
  assert("thumb: creator.itch.io rejected (SQL CHECK parity)", ok3.ok === false)
  assert("thumb: lookalike img.itch.zone.evil.com rejected", validateItchThumbnailUrl("https://img.itch.zone.evil.com/a.png").ok === false)
  assert("thumb: static.itch.io rejected", validateItchThumbnailUrl("https://static.itch.io/a.png").ok === false)

  const okNull = validateItchThumbnailUrl("")
  assert("thumb: empty string -> null", okNull.ok && okNull.value === null)

  assert("thumb: http rejected", validateItchThumbnailUrl("http://img.itch.zone/a.png").ok === false)
  assert("thumb: external host rejected", validateItchThumbnailUrl("https://evil.com/a.png").ok === false)
  assert("thumb: IP rejected", validateItchThumbnailUrl("https://169.254.169.254/a.png").ok === false)
  assert("thumb: port rejected", validateItchThumbnailUrl("https://img.itch.zone:443/a.png").ok === false)
  assert("thumb: credentials rejected", validateItchThumbnailUrl("https://u:p@img.itch.zone/a.png").ok === false)
}

// ============================================================================
// 4. Redirect target validation
// ============================================================================
{
  const base = "https://creator.itch.io/old-slug"
  assert(
    "redirect: canonical itch.io game allowed",
    resolveSafeItchRedirectTarget("https://creator.itch.io/new-slug", base) ===
      "https://creator.itch.io/new-slug",
  )
  assert(
    "redirect: relative game slug allowed",
    resolveSafeItchRedirectTarget("/renamed-game", base) ===
      "https://creator.itch.io/renamed-game",
  )
  assert(
    "redirect: data.json allowed when flag is true",
    resolveSafeItchRedirectTarget("https://creator.itch.io/new-slug/data.json", base, true) ===
      "https://creator.itch.io/new-slug/data.json",
  )
  assert(
    "redirect: AWS metadata IP blocked",
    resolveSafeItchRedirectTarget("http://169.254.169.254/latest/meta-data/", base) === null,
  )
  assert(
    "redirect: external domain blocked",
    resolveSafeItchRedirectTarget("https://evil.com/steal", base) === null,
  )
  assert(
    "redirect: http downgrade blocked",
    resolveSafeItchRedirectTarget("http://creator.itch.io/new-slug", base) === null,
  )
  assert(
    "redirect: localhost blocked",
    resolveSafeItchRedirectTarget("https://localhost/secret", base) === null,
  )
}

// ============================================================================
// 5. Metadata parsing & sanitization
// ============================================================================
{
  const fromJson = parseItchDataJson(
    {
      id: 987654,
      title: "  Star   Hopper\u0007 by kevallion ",
      short_text: "A fast 48h jam platformer!",
      cover_image: "https://img.itch.zone/aW1nLzEucG5n/original/abc.png",
    },
    "kevallion",
  )
  assert(
    "parseItchDataJson: extracts id, cleaned title, summary, valid thumbnail",
    fromJson !== null &&
      fromJson.itchGameId === 987654 &&
      fromJson.title === "Star Hopper" &&
      fromJson.summary === "A fast 48h jam platformer!" &&
      fromJson.thumbnailUrl === "https://img.itch.zone/aW1nLzEucG5n/original/abc.png",
  )

  const badThumbJson = parseItchDataJson({
    id: -5,
    title: "Test Game",
    cover_image: "https://evil.com/tracker.png",
  })
  assert(
    "parseItchDataJson: strips invalid thumbnail and non-positive id",
    badThumbJson !== null &&
      badThumbJson.thumbnailUrl === null &&
      badThumbJson.itchGameId === null,
  )

  const html = `<!doctype html><html><head>
    <meta property="og:title" content="Neon Drift by PixelStudio" />
    <meta property="og:description" content="Arcade racer built in Godot 4." />
    <meta property="og:image" content="https://img.itch.zone/aW1nLzIucG5n/315x250/xyz.png" />
  </head><body></body></html>`
  const fromHtml = extractItchGameMetadataFromHtml(html, "pixelstudio")
  assert(
    "extractItchGameMetadataFromHtml: extracts title (stripped creator), summary, thumbnail",
    fromHtml.title === "Neon Drift" &&
      fromHtml.summary === "Arcade racer built in Godot 4." &&
      fromHtml.thumbnailUrl === "https://img.itch.zone/aW1nLzIucG5n/315x250/xyz.png",
  )

  assert(
    "slugToFallbackTitle: formats slug cleanly",
    slugToFallbackTitle("cyber-duck_2026") === "Cyber Duck 2026",
  )
}

// ============================================================================
// 6. fetchItchGameMetadata with mocked fetchFn (429, SSRF redirect, fallback, size cap)
// ============================================================================
{
  // 6a. Happy path via data.json
  const resJson = await fetchItchGameMetadata("https://kevallion.itch.io/star-hopper", {
    fetchFn: async (url) => {
      assert("fetch 6a: requests canonical data.json first", url === "https://kevallion.itch.io/star-hopper/data.json")
      return new Response(
        JSON.stringify({
          id: 4242,
          title: "Star Hopper",
          short_text: "Made in 48h",
          cover_image: "https://img.itch.zone/cover.png",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      )
    },
  })
  assert(
    "fetch 6a: returns ok metadata from data.json",
    resJson.ok &&
      resJson.status === "ok" &&
      resJson.metadata.title === "Star Hopper" &&
      resJson.metadata.itchGameId === 4242,
  )

  // 6b. data.json 404 -> falls back to HTML OpenGraph
  let calls6b = 0
  const resHtml = await fetchItchGameMetadata("https://kevallion.itch.io/neon-drift", {
    fetchFn: async (url) => {
      calls6b += 1
      if (String(url).endsWith("/data.json")) {
        return new Response("Not Found", { status: 404 })
      }
      return new Response(
        `<html><head><meta property="og:title" content="Neon Drift by kevallion" /><meta property="og:description" content="Retro racer" /></head></html>`,
        { status: 200, headers: { "content-type": "text/html" } },
      )
    },
  })
  assert(
    "fetch 6b: falls back to HTML OG when data.json is 404",
    calls6b === 2 &&
      resHtml.ok &&
      resHtml.status === "ok" &&
      resHtml.metadata.title === "Neon Drift" &&
      resHtml.metadata.summary === "Retro racer",
  )

  // 6c. HTTP 429 rate-limit -> graceful fallback (NOT an error!)
  const res429 = await fetchItchGameMetadata("https://kevallion.itch.io/cyber-duck", {
    fetchFn: async () => new Response("Too Many Requests", { status: 429 }),
  })
  assert(
    "fetch 6c: HTTP 429 returns graceful fallback with slug title & warning",
    res429.ok &&
      res429.status === "rate_limited" &&
      res429.metadata.title === "Cyber Duck" &&
      typeof res429.warning === "string" &&
      res429.warning.includes("429"),
  )

  // 6d. Network error / timeout -> graceful unavailable fallback
  const resNetErr = await fetchItchGameMetadata("https://kevallion.itch.io/offline-quest", {
    fetchFn: async () => {
      throw new Error("ETIMEDOUT")
    },
  })
  assert(
    "fetch 6d: network error returns graceful unavailable fallback",
    resNetErr.ok &&
      resNetErr.status === "unavailable" &&
      resNetErr.metadata.title === "Offline Quest",
  )

  // 6e. HTTP 404 on game page -> NOT_FOUND error
  const res404 = await fetchItchGameMetadata("https://kevallion.itch.io/does-not-exist", {
    fetchFn: async () => new Response("Not Found", { status: 404 }),
  })
  assert(
    "fetch 6e: HTTP 404 on game page returns NOT_FOUND",
    res404.ok === false && res404.code === "NOT_FOUND",
  )

  // 6f. SSRF redirect to AWS metadata IP -> SSRF_BLOCKED
  const resSsrf = await fetchItchGameMetadata("https://kevallion.itch.io/redirect-trap", {
    fetchFn: async () =>
      new Response(null, {
        status: 302,
        headers: { location: "http://169.254.169.254/latest/meta-data/" },
      }),
  })
  assert(
    "fetch 6f: 302 redirect to internal IP is blocked with SSRF_BLOCKED",
    resSsrf.ok === false && resSsrf.code === "SSRF_BLOCKED",
  )

  // 6g. Safe redirect (301 to canonical itch.io data.json) succeeds
  let hopCount = 0
  const resSafeRedir = await fetchItchGameMetadata("https://kevallion.itch.io/old-name", {
    fetchFn: async (url) => {
      hopCount += 1
      if (hopCount === 1) {
        return new Response(null, {
          status: 301,
          headers: { location: "https://kevallion.itch.io/new-name/data.json" },
        })
      }
      assert("fetch 6g: followed safe itch.io redirect", url === "https://kevallion.itch.io/new-name/data.json")
      return new Response(JSON.stringify({ id: 77, title: "New Name" }), { status: 200 })
    },
  })
  assert(
    "fetch 6g: safe 301 redirect within *.itch.io succeeds",
    resSafeRedir.ok && resSafeRedir.metadata.title === "New Name",
  )

  // 6h. Response size cap enforced
  const bigBody = "x".repeat(5000)
  const limited = await readResponseTextWithLimit(new Response(bigBody), 1024)
  assert(
    "readResponseTextWithLimit: truncates oversized body cleanly",
    limited.truncated === true && limited.text.length <= 1024,
  )
}

// ============================================================================
// 7. Zod schemas validation
// ============================================================================
{
  const validImport = importItchGameSchema.safeParse({
    itchUrl: "https://kevallion.itch.io/star-hopper",
    title: "Star Hopper",
    engine: "Godot",
    publishedYear: 2026,
  })
  assert("schema: valid import accepted", validImport.success === true)

  const invalidImport = importItchGameSchema.safeParse({
    itchUrl: "http://127.0.0.1/evil",
  })
  assert("schema: SSRF URL rejected by importItchGameSchema", invalidImport.success === false)

  const invalidThumb = importItchGameSchema.safeParse({
    itchUrl: "https://kevallion.itch.io/star-hopper",
    thumbnailUrl: "https://evil.com/img.png",
  })
  assert("schema: non-itch thumbnail rejected", invalidThumb.success === false)

  const validUpdate = updateItchGameSchema.safeParse({
    id: "11111111-1111-4111-8111-111111111111",
    title: "Updated Title",
    role: "Lead Programmer",
  })
  assert("schema: valid update accepted", validUpdate.success === true)

  const dupReorder = reorderItchGamesSchema.safeParse({
    orderedIds: [
      "11111111-1111-4111-8111-111111111111",
      "11111111-1111-4111-8111-111111111111",
    ],
  })
  assert("schema: duplicate IDs rejected by reorderItchGamesSchema", dupReorder.success === false)

  const overCapReorder = reorderItchGamesSchema.safeParse({
    orderedIds: Array.from(
      { length: MAX_ITCH_GAMES_PER_PROFILE + 1 },
      (_, i) => `11111111-1111-4111-8111-${String(i).padStart(12, "0")}`,
    ),
  })
  assert("schema: >12 IDs rejected by reorderItchGamesSchema", overCapReorder.success === false)

  const validDelete = deleteItchGameSchema.safeParse({
    id: "11111111-1111-4111-8111-111111111111",
  })
  assert("schema: valid delete accepted", validDelete.success === true)
}

console.log(`\nSummary: ${passed} passed, ${failed} failed`)
if (failed > 0) {
  process.exit(1)
}
