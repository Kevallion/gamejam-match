import { registerHooks } from "node:module"
import { existsSync } from "node:fs"
import { fileURLToPath, pathToFileURL } from "node:url"
import path from "node:path"
import { createHash, randomBytes } from "node:crypto"

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      !path.extname(specifier) &&
      context.parentURL?.startsWith("file:")
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL))
      const tsCandidate = path.resolve(parentDir, specifier + ".ts")
      if (existsSync(tsCandidate)) {
        return { url: pathToFileURL(tsCandidate).href, shortCircuit: true }
      }
    }
    return nextResolve(specifier, context)
  },
})

const {
  decryptItchToken,
  encryptItchToken,
  parseItchTokenEncryptionKey,
} = await import("../lib/itch-token-crypto.ts")

const {
  buildItchAuthorizeUrl,
  buildSyntheticItchEmail,
  decideCanUnlinkItch,
  decideItchOAuthIdentityResolution,
  generateOAuthState,
  generatePkcePair,
  isSyntheticItchEmail,
  finalizeNewItchUserOrRollback,
  normalizeItchApiGames,
  sanitizeReturnTo,
  sealOAuthStateCookie,
  selectGamesForImport,
  unsealOAuthStateCookie,
} = await import("../lib/itch-oauth.ts")

let passed = 0
let failed = 0

function assert(name, cond) {
  if (cond) {
    passed += 1
    console.log("ok  " + name)
  } else {
    failed += 1
    console.error("FAIL  " + name)
  }
}

function assertThrows(name, fn) {
  let threw = false
  try {
    fn()
  } catch {
    threw = true
  }
  assert(name, threw)
}

// ============================================================================
// 1. AES-256-GCM token encryption & key validation
// ============================================================================
{
  const keyBuf = randomBytes(32)
  const keyB64 = keyBuf.toString("base64")
  const keyHex = keyBuf.toString("hex")

  assert("crypto: parses 32-byte base64 key", parseItchTokenEncryptionKey(keyB64).equals(keyBuf))
  assert("crypto: parses 64-char hex key", parseItchTokenEncryptionKey(keyHex).equals(keyBuf))
  assertThrows("crypto: rejects missing key", () => parseItchTokenEncryptionKey(undefined))
  assertThrows("crypto: rejects short key", () => parseItchTokenEncryptionKey(randomBytes(16).toString("base64")))

  const token = "itch_live_secret_token_9876543210"
  const enc1 = encryptItchToken(token, keyBuf)
  const enc2 = encryptItchToken(token, keyBuf)

  assert("crypto: versioned v1:iv:tag:ct format", enc1.startsWith("v1:") && enc1.split(":").length === 4)
  assert("crypto: never contains plaintext token", !enc1.includes(token))
  assert("crypto: random IV yields distinct ciphertexts", enc1 !== enc2)
  assert("crypto: decrypts back to exact plaintext", decryptItchToken(enc1, keyBuf) === token)

  // Tampered auth tag must fail
  const parts = enc1.split(":")
  const badTag = Buffer.from(parts[2], "base64")
  badTag[0] ^= 0xff
  const tampered = [parts[0], parts[1], badTag.toString("base64"), parts[3]].join(":")
  assertThrows("crypto: rejects tampered GCM auth tag", () => decryptItchToken(tampered, keyBuf))

  // Wrong key must fail
  const wrongKey = randomBytes(32)
  assertThrows("crypto: rejects wrong decryption key", () => decryptItchToken(enc1, wrongKey))
  assertThrows("crypto: rejects malformed payload", () => decryptItchToken("not-valid", keyBuf))
  assertThrows("crypto: rejects empty plaintext", () => encryptItchToken("   ", keyBuf))
}

// ============================================================================
// 2. PKCE S256, state generation, authorize URL & signed state cookie
// ============================================================================
{
  const pkce = generatePkcePair()
  const expectedChallenge = createHash("sha256")
    .update(pkce.codeVerifier, "ascii")
    .digest("base64url")
  assert("pkce: verifier length 43..128", pkce.codeVerifier.length >= 43 && pkce.codeVerifier.length <= 128)
  assert("pkce: S256 challenge matches sha256(verifier)", pkce.codeChallenge === expectedChallenge && pkce.codeChallengeMethod === "S256")

  const state1 = generateOAuthState()
  const state2 = generateOAuthState()
  assert("state: high entropy and unique", state1.length >= 32 && state1 !== state2)

  const authUrl = new URL(
    buildItchAuthorizeUrl({
      clientId: "cid-123",
      redirectUri: "https://gamejamcrew.com/api/auth/itch/callback",
      state: state1,
      codeChallenge: pkce.codeChallenge,
    }),
  )
  assert(
    "authorize URL: valid itch.io endpoint & PKCE params",
    authUrl.origin === "https://itch.io" &&
      authUrl.pathname === "/user/oauth" &&
      authUrl.searchParams.get("response_type") === "code" &&
      authUrl.searchParams.get("code_challenge_method") === "S256" &&
      authUrl.searchParams.get("scope") === "profile:me profile:games",
  )

  const masterKey = randomBytes(32)
  const nowMs = Date.parse("2026-12-22T19:00:00Z")
  const exp = Math.floor(nowMs / 1000) + 600
  const cookieVal = sealOAuthStateCookie(
    {
      state: state1,
      codeVerifier: pkce.codeVerifier,
      mode: "link",
      expectedUserId: "11111111-1111-4111-8111-111111111111",
      returnTo: "/dashboard?tab=profile",
      exp,
    },
    masterKey,
  )

  const unsealed = unsealOAuthStateCookie(cookieVal, { nowMs, masterKey })
  assert(
    "cookie: unseals valid signed state cookie",
    unsealed !== null &&
      unsealed.state === state1 &&
      unsealed.mode === "link" &&
      unsealed.returnTo === "/dashboard?tab=profile",
  )

  // Expired cookie rejected
  const expired = unsealOAuthStateCookie(cookieVal, {
    nowMs: nowMs + 601_000,
    masterKey,
  })
  assert("cookie: rejects expired cookie", expired === null)

  // Tampered payload rejected
  const tamperedCookie = "x" + cookieVal.slice(1)
  assert("cookie: rejects tampered cookie", unsealOAuthStateCookie(tamperedCookie, { nowMs, masterKey }) === null)

  // Wrong key rejected
  assert("cookie: rejects wrong signing key", unsealOAuthStateCookie(cookieVal, { nowMs, masterKey: randomBytes(32) }) === null)
}

// ============================================================================
// 3. Open-redirect protection (sanitizeReturnTo)
// ============================================================================
{
  assert("returnTo: allows /dashboard", sanitizeReturnTo("/dashboard") === "/dashboard")
  assert("returnTo: allows relative path with query", sanitizeReturnTo("/jammer/123?tab=games") === "/jammer/123?tab=games")
  assert("returnTo: rejects https://evil.com", sanitizeReturnTo("https://evil.com/phish") === "/dashboard")
  assert("returnTo: rejects protocol-relative //evil.com", sanitizeReturnTo("//evil.com/phish") === "/dashboard")
  assert("returnTo: rejects backslash /\\evil.com", sanitizeReturnTo("/\\evil.com") === "/dashboard")
  assert("returnTo: rejects javascript:", sanitizeReturnTo("javascript:alert(1)") === "/dashboard")
  assert("returnTo: rejects control chars", sanitizeReturnTo("/dashboard\r\nSet-Cookie:a=b") === "/dashboard")
}

// ============================================================================
// 4. Identity resolution & anti-account-takeover
// ============================================================================
{
  const userA = "11111111-1111-4111-8111-111111111111"
  const userB = "22222222-2222-4222-8222-222222222222"

  const d1 = decideItchOAuthIdentityResolution({
    mode: "login",
    sessionUserId: null,
    existingConnectionForItchUser: { userId: userA },
    existingConnectionForSessionUser: null,
    incomingItchUserId: 500,
  })
  assert("identity: login existing itch user -> SIGN_IN_EXISTING", d1.action === "SIGN_IN_EXISTING" && d1.userId === userA)

  const d2 = decideItchOAuthIdentityResolution({
    mode: "login",
    sessionUserId: null,
    existingConnectionForItchUser: null,
    existingConnectionForSessionUser: null,
    incomingItchUserId: 501,
  })
  assert("identity: login brand-new itch user -> CREATE_NEW_USER", d2.action === "CREATE_NEW_USER")

  const d3 = decideItchOAuthIdentityResolution({
    mode: "link",
    sessionUserId: userA,
    existingConnectionForItchUser: null,
    existingConnectionForSessionUser: null,
    incomingItchUserId: 502,
  })
  assert("identity: link unlinked itch account -> LINK_TO_SESSION", d3.action === "LINK_TO_SESSION" && d3.userId === userA)

  const d4 = decideItchOAuthIdentityResolution({
    mode: "link",
    sessionUserId: userB,
    existingConnectionForItchUser: { userId: userA },
    existingConnectionForSessionUser: null,
    incomingItchUserId: 500,
  })
  assert("identity: anti-takeover blocks linking itch account owned by userA to userB", d4.action === "ERROR" && d4.code === "ITCH_ALREADY_LINKED")

  const d5 = decideItchOAuthIdentityResolution({
    mode: "link",
    sessionUserId: userA,
    existingConnectionForItchUser: null,
    existingConnectionForSessionUser: { itchUserId: 500 },
    incomingItchUserId: 999,
  })
  assert("identity: blocks replacing linked itch account without unlinking first", d5.action === "ERROR" && d5.code === "ACCOUNT_ALREADY_HAS_DIFFERENT_ITCH")

  const d6 = decideItchOAuthIdentityResolution({
    mode: "link",
    sessionUserId: null,
    existingConnectionForItchUser: null,
    existingConnectionForSessionUser: null,
    incomingItchUserId: 500,
  })
  assert("identity: link without session -> AUTH_REQUIRED", d6.action === "ERROR" && d6.code === "AUTH_REQUIRED")

  const synth = buildSyntheticItchEmail(12345)
  assert("synthetic email: non-routable .invalid domain", synth === "itch-12345@itch.gamejamcrew.invalid" && isSyntheticItchEmail(synth))
  assert("synthetic email: real email is not synthetic", !isSyntheticItchEmail("wisllor@example.com"))
}

// ============================================================================
// 5. Unlink lockout protection
// ============================================================================
{
  const blocked = decideCanUnlinkItch({
    email: "itch-12345@itch.gamejamcrew.invalid",
    emailConfirmedAt: "2026-12-22T18:00:00Z",
    providers: ["email"],
  })
  assert("unlink: blocks itch-only user with synthetic email", !blocked.canUnlink && blocked.code === "LAST_LOGIN_METHOD")

  const okDiscord = decideCanUnlinkItch({
    email: "itch-12345@itch.gamejamcrew.invalid",
    emailConfirmedAt: "2026-12-22T18:00:00Z",
    providers: ["discord"],
  })
  assert("unlink: allows user with Discord provider", okDiscord.canUnlink === true)

  const okRealEmail = decideCanUnlinkItch({
    email: "dev@example.com",
    emailConfirmedAt: "2026-12-22T18:00:00Z",
    providers: ["email"],
  })
  assert("unlink: allows user with verified real email", okRealEmail.canUnlink === true)
}

// ============================================================================
// 6. Games listing normalization & selective import (anti-spoofing + cap)
// ============================================================================
{
  const rawApiGames = [
    {
      id: 101,
      title: "Star Hopper",
      url: "https://kevallion.itch.io/star-hopper",
      short_text: "Fast platformer",
      cover_url: "https://img.itch.zone/aW1nLzEucG5n/315x250/a.png",
      published: true,
      published_at: "2026-06-15 12:00:00",
    },
    {
      id: 102,
      title: "Neon Drift",
      url: "https://kevallion.itch.io/neon-drift",
      short_text: "Arcade racer",
      cover_url: "https://evil.com/tracker.png", // stripped by thumbnail validator
      published: true,
      created_at: "2025-10-01 09:00:00",
    },
    {
      id: 103,
      title: "Bad SSRF URL",
      url: "http://169.254.169.254/latest/meta-data/", // dropped by parseItchGameUrl
      published: true,
    },
  ]

  const existing = [
    {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      itch_creator: "kevallion",
      itch_slug: "star-hopper",
      itch_game_id: 101,
    },
  ]

  const listed = normalizeItchApiGames(rawApiGames, existing)
  assert("games list: drops SSRF URL and keeps 2 valid games", listed.games.length === 2)
  assert("games list: marks game 101 as alreadyImported with importedGameId", listed.games[0].alreadyImported === true && listed.games[0].importedGameId === existing[0].id)
  assert("games list: marks game 102 as not imported and strips non-itch thumbnail", listed.games[1].alreadyImported === false && listed.games[1].thumbnailUrl === null)
  assert("games list: computes remainingSlots correctly", listed.importedCount === 1 && listed.remainingSlots === 11)

  // Selective import: valid choice (includes one already-imported + one new)
  const selOk = selectGamesForImport({
    requestedItchGameIds: [101, 102],
    availableGames: listed.games,
    existingCount: 1,
    maxGames: 12,
  })
  assert(
    "selective import: imports only new game 102 and skips alreadyImported 101",
    selOk.ok &&
      selOk.gamesToInsert.length === 1 &&
      selOk.gamesToInsert[0].itchGameId === 102 &&
      selOk.skippedAlreadyImported.length === 1 &&
      selOk.skippedAlreadyImported[0] === 101,
  )

  // Anti-spoofing: requesting an itchGameId NOT in user's connected itch account fails
  const selSpoof = selectGamesForImport({
    requestedItchGameIds: [999999],
    availableGames: listed.games,
    existingCount: 1,
    maxGames: 12,
  })
  assert("selective import: rejects spoofed itchGameId not in user's account", !selSpoof.ok && selSpoof.code === "INVALID_SELECTION")

  // Cap enforcement: 12 existing + 1 new -> LIMIT_REACHED
  const selCap = selectGamesForImport({
    requestedItchGameIds: [102],
    availableGames: listed.games,
    existingCount: 12,
    maxGames: 12,
  })
  assert("selective import: enforces 12-game cap", !selCap.ok && selCap.code === "LIMIT_REACHED")
}

// ============================================================================
// 7. ITCH-SEC-FIX-1 regressions
// ============================================================================
{
  const { isNonRoutableEmail } = await import("../lib/account-deletion.ts")
  const { readFileSync } = await import("node:fs")

  const noImplicit = decideItchOAuthIdentityResolution({
    mode: "login",
    sessionUserId: "11111111-1111-4111-8111-111111111111",
    existingConnectionForItchUser: null,
    existingConnectionForSessionUser: null,
    incomingItchUserId: 777,
  })
  assert("sec-fix: mode=login with active session is rejected (USE_LINK_MODE)", noImplicit.action === "ERROR" && noImplicit.code === "USE_LINK_MODE")

  const noImplicitExisting = decideItchOAuthIdentityResolution({
    mode: "login",
    sessionUserId: "11111111-1111-4111-8111-111111111111",
    existingConnectionForItchUser: { userId: "11111111-1111-4111-8111-111111111111" },
    existingConnectionForSessionUser: { itchUserId: 777 },
    incomingItchUserId: 777,
  })
  assert("sec-fix: mode=login with session never links even for same user", noImplicitExisting.action === "ERROR" && noImplicitExisting.code === "USE_LINK_MODE")

  let deletedId = null
  const rb = await finalizeNewItchUserOrRollback({
    userId: "new-user-1",
    save: async () => ({ ok: false }),
    deleteUser: async (id) => { deletedId = id; return { error: null } },
  })
  assert("sec-fix: deleteUser rollback invoked when save fails", !rb.ok && rb.rolledBack === true && deletedId === "new-user-1")

  let deletedOnThrow = null
  const rbThrow = await finalizeNewItchUserOrRollback({
    userId: "new-user-2",
    save: async () => { throw new Error("db down") },
    deleteUser: async (id) => { deletedOnThrow = id; return {} },
  })
  assert("sec-fix: deleteUser rollback invoked when save throws", !rbThrow.ok && deletedOnThrow === "new-user-2")

  let deleteCalled = false
  const okSave = await finalizeNewItchUserOrRollback({
    userId: "new-user-3",
    save: async () => ({ ok: true }),
    deleteUser: async () => { deleteCalled = true },
  })
  assert("sec-fix: no rollback when save succeeds", okSave.ok && !deleteCalled)

  assert("sec-fix: .invalid synthetic email is non-routable (Resend skipped)", isNonRoutableEmail("itch-1@itch.gamejamcrew.invalid") === true)
  assert("sec-fix: real email is routable (Resend sent)", isNonRoutableEmail("dev@example.com") === false)
  assert("sec-fix: invalid.com is routable", isNonRoutableEmail("a@invalid.com") === false)

  const actionsSrc = readFileSync(new URL("../app/actions/auth-actions.ts", import.meta.url), "utf8")
  assert("sec-fix: deleteUserAccount guards Resend with isNonRoutableEmail", actionsSrc.includes("if (email && !isNonRoutableEmail(email))"))

  const sql191 = readFileSync(new URL("../supabase/migrations/20261222191000_profile_itch_games.sql", import.meta.url), "utf8")
  const sql193 = readFileSync(new URL("../supabase/migrations/20261222193000_user_itch_oauth.sql", import.meta.url), "utf8")
  assert("sql: 12-game cap trigger with advisory lock", sql191.includes("pg_advisory_xact_lock(hashtext(NEW.user_id::text))") && sql191.includes("existing_count >= 12") && sql191.includes("BEFORE INSERT ON public.profile_itch_games"))
  assert("sql: cap function is SECURITY DEFINER with locked search_path", /enforce_profile_itch_games_cap[\s\S]*SECURITY DEFINER[\s\S]*SET search_path = public, pg_temp/.test(sql191))
  assert("sql: client INSERT restricted to url_import/manual", /profile_itch_games_insert_own[\s\S]*source IN \('url_import', 'manual'\)/.test(sql191))
  assert("sql: identity columns immutable on UPDATE", sql191.includes("NEW.source IS DISTINCT FROM OLD.source") && sql191.includes("BEFORE UPDATE ON public.profile_itch_games"))
  const thumbRe = "thumbnail_url ~* '^https://(img\\.itch\\.zone|cdn\\.itch\\.io)/'"
  assert("sql: thumbnail CHECK restricted to itch.io CDNs (both migrations)", sql191.includes(thumbRe) && sql193.includes(thumbRe))

  const importSrc = readFileSync(new URL("../app/api/itch/games/import/route.ts", import.meta.url), "utf8")
  assert("route: oauth_import rows written via service-role client only", importSrc.includes("const adminDb = createAdminClient()") && importSrc.includes("await adminDb\n    .from(\"profile_itch_games\")\n    .insert") || importSrc.includes("const { data: inserted, error: insertError } = await adminDb"))
}

// ============================================================================
// 8. ITCH-OAUTH-FIX-1 regressions (prod callback failure)
// ============================================================================
{
  const { readFileSync } = await import("node:fs")
  const { buildItchOAuthLogPayload, sanitizeItchLogReason } = await import("../lib/itch-oauth.ts")
  const { getItchOAuthErrorMessage } = await import("../lib/itch-oauth-errors.ts")
  const cbSrc = readFileSync(new URL("../app/api/auth/itch/callback/route.ts", import.meta.url), "utf8")

  assert("fix: callback creates users via createItchUserWithFallback (name omitted on fallback/forceNew)", cbSrc.includes("createItchUserWithFallback({") && cbSrc.includes("fullName ? { ...baseMetadata, full_name: fullName } : baseMetadata"))

  const codes = new Set()
  for (const m of cbSrc.matchAll(/"((?:ITCH_|AUTH_|USE_|ACCOUNT_|MIGRATION_)[A-Z_]+)"/g)) codes.add(m[1])
  codes.add("ITCH_ALREADY_LINKED"); codes.add("ACCOUNT_ALREADY_HAS_DIFFERENT_ITCH"); codes.add("USE_LINK_MODE")
  const fallback = getItchOAuthErrorMessage("SOMETHING_UNKNOWN").description
  const unmapped = [...codes].filter((c) => c !== "ITCH_OAUTH_STATE_COOKIE" && getItchOAuthErrorMessage(c).description === fallback)
  assert("fix: every callback itch_error code has specific UI copy (unmapped: " + unmapped.join(",") + ")", unmapped.length === 0 && codes.size >= 12)

  const secret = "itch_access_token_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
  const p = buildItchOAuthLogPayload({ step: "token_exchange", code: "X", status: 400, reason: "bad " + secret + " for user@example.com" })
  assert("log: redacts token-like strings and emails", !JSON.stringify(p).includes(secret) && !JSON.stringify(p).includes("user@example.com") && p.reason.includes("[redacted]") && p.reason.includes("[email]"))
  assert("log: keeps safe short upstream codes", sanitizeItchLogReason("invalid_grant") === "invalid_grant" && sanitizeItchLogReason("23505") === "23505")
  assert("log: ignores objects (no accidental dumps)", sanitizeItchLogReason({ access_token: secret }) === null)
  assert("log: caps length", (sanitizeItchLogReason("a ".repeat(500)) ?? "").length <= 160)
  assert("log: payload shape is step/code/status/reason only", Object.keys(p).sort().join(",") === "code,reason,status,step")
  assert("log: callback logs every redirectError", cbSrc.includes("logItchOAuthError({") && !/console\.(log|error)\([^)]*(accessToken|codeVerifier|access_token)/.test(cbSrc))
}

// ============================================================================
// 9. ITCH-OAUTH-FIX-2: username collision, force_new, safe next
// ============================================================================
{
  const m = await import("../lib/itch-oauth.ts")
  const { safeRelativeNextPath } = await import("../lib/safe-next-path.ts")
  const { getItchOAuthErrorMessage } = await import("../lib/itch-oauth-errors.ts")
  const { readFileSync } = await import("node:fs")
  const key = randomBytes(32)
  const nowMs = Date.parse("2026-12-22T21:30:00Z")
  const base = { state: "s".repeat(43), codeVerifier: "v".repeat(64), expectedUserId: null, returnTo: "/dashboard", exp: Math.floor(nowMs / 1000) + 600 }

  const signedNew = m.unsealOAuthStateCookie(m.sealOAuthStateCookie({ ...base, mode: "login", forceNew: true }, key), { nowMs, masterKey: key })
  assert("forceNew: signed true round-trips in login mode", signedNew?.forceNew === true)
  const signedLink = m.unsealOAuthStateCookie(m.sealOAuthStateCookie({ ...base, mode: "link", forceNew: true }, key), { nowMs, masterKey: key })
  assert("forceNew: ignored (false) in link mode", signedLink?.forceNew === false)
  const signedDefault = m.unsealOAuthStateCookie(m.sealOAuthStateCookie({ ...base, mode: "login" }, key), { nowMs, masterKey: key })
  assert("forceNew: defaults to false", signedDefault?.forceNew === false)
  assert("forceNew: non-boolean rejected", m.unsealOAuthStateCookie(m.sealOAuthStateCookie({ ...base, mode: "login", forceNew: "1" }, key), { nowMs, masterKey: key }) === null)
  const sealed = m.sealOAuthStateCookie({ ...base, mode: "login", forceNew: false }, key)
  const forged = Buffer.from(JSON.stringify({ ...base, mode: "login", forceNew: true })).toString("base64url") + "." + sealed.split(".")[1]
  assert("forceNew: cannot be flipped without the HMAC key", m.unsealOAuthStateCookie(forged, { nowMs, masterKey: key }) === null)
  assert("force_new query: 1/true honoured in login, ignored in link", m.parseForceNewFlag("1", "login") && m.parseForceNewFlag("TRUE", "login") && !m.parseForceNewFlag("1", "link") && !m.parseForceNewFlag("yes", "login") && !m.parseForceNewFlag(null, "login"))

  assert("username: mirrors handle_new_user trim + 20-char clamp", m.deriveHandleNewUserUsername("  Kevallion  ") === "Kevallion" && m.deriveHandleNewUserUsername("A".repeat(25)) === "A".repeat(20) && m.deriveHandleNewUserUsername("abcdefghijklmnopqrs tuv") === "abcdefghijklmnopqrs")
  assert("username: <3 chars -> null (Jammer_XXXXXX)", m.deriveHandleNewUserUsername("ab") === null && m.deriveHandleNewUserUsername("  ") === null)

  const p1 = m.decideNewItchAccountPlan({ candidateUsername: "Kevallion", usernameTaken: true, forceNew: false })
  assert("collision + forceNew=false -> ITCH_USERNAME_TAKEN (no user created)", p1.action === "REJECT_USERNAME_TAKEN")
  const p2 = m.decideNewItchAccountPlan({ candidateUsername: "Kevallion", usernameTaken: true, forceNew: true })
  assert("collision + forceNew=true -> create without full_name (Jammer_XXXXXX)", p2.action === "CREATE" && p2.fullName === null)
  const p3 = m.decideNewItchAccountPlan({ candidateUsername: "NewJammer", usernameTaken: false, forceNew: false })
  assert("no collision -> create with sanitized username", p3.action === "CREATE" && p3.fullName === "NewJammer")

  const calls = []
  const raced = await m.createItchUserWithFallback({ fullName: "NewJammer", create: async (n) => { calls.push(n); return n ? { data: null, error: { status: 500 } } : { data: { user: { id: "u1" } }, error: null } } })
  assert("race on username -> retries once without full_name", calls.length === 2 && calls[0] === "NewJammer" && calls[1] === null && raced.usedFallback && !raced.error)
  const calls2 = []
  await m.createItchUserWithFallback({ fullName: null, create: async (n) => { calls2.push(n); return { data: null, error: { status: 500 } } } })
  assert("no retry loop when already nameless", calls2.length === 1)

  const cbSrc = readFileSync(new URL("../app/api/auth/itch/callback/route.ts", import.meta.url), "utf8")
  const rejIdx = cbSrc.indexOf('plan.action === "REJECT_USERNAME_TAKEN"')
  const rejBlock = cbSrc.slice(rejIdx, cbSrc.indexOf("const baseMetadata", rejIdx))
  assert("collision branch revokes token, logs safely, redirects, never creates user", rejIdx > 0 && rejBlock.includes("revokeItchAccessToken(") && rejBlock.includes('step: "username_collision"') && rejBlock.includes('"ITCH_USERNAME_TAKEN"') && !rejBlock.includes("createUser") && !rejBlock.includes("accessToken,\n    })\n    logItchOAuthError({ step") )
  assert("collision redirect path is an existing auth page", m.ITCH_USERNAME_TAKEN_PATH === "/signup")

  const linkNext = "/api/auth/itch/start?mode=link&next=%2Fdashboard%3Ftab%3Dsettings"
  assert("next: preserves itch link start URL with query", safeRelativeNextPath(linkNext) === linkNext)
  assert("next: preserves returnTo alias form", safeRelativeNextPath("/api/auth/itch/start?mode=link&returnTo=/settings") === "/api/auth/itch/start?mode=link&returnTo=/settings")
  assert("next: blocks //evil.com", safeRelativeNextPath("//evil.com") === "/dashboard")
  assert("next: blocks https://evil.com", safeRelativeNextPath("https://evil.com") === "/dashboard")
  assert("next: blocks /\\evil.com", safeRelativeNextPath("/\\evil.com") === "/dashboard")
  assert("next: blocks control chars", safeRelativeNextPath("/a\r\nLocation: x") === "/dashboard")
  const authCb = readFileSync(new URL("../app/(site)/auth/callback/route.ts", import.meta.url), "utf8")
  const otp = readFileSync(new URL("../app/actions/auth-otp-actions.ts", import.meta.url), "utf8")
  assert("next: /auth/callback and OTP actions use the shared guard", authCb.includes("safeRelativeNextPath(searchParams.get(\"next\")") && otp.includes("return safeRelativeNextPath(next"))

  assert("errors: ITCH_USERNAME_TAKEN has dedicated copy", getItchOAuthErrorMessage("ITCH_USERNAME_TAKEN").title.includes("already"))
}

console.log("\nSummary: " + passed + " passed, " + failed + " failed")
if (failed > 0) {
  process.exit(1)
}
