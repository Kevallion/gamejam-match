import { readFileSync, readdirSync, statSync } from "node:fs"
import { register } from "node:module"
import { dirname, join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")

// The schemas import "@/lib/..." and extensionless relative paths; resolve them like the bundler does.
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

const limits = await import("../lib/name-limits.ts")
const { saveProfileSettingsSchema } = await import("../lib/profile-settings-schema.ts")
const { resolveUsernameSubmission } = limits
const { createTeamFormSchema, updateTeamJamListingSchema } = await import("../lib/team-listing-schema.ts")
const {
  USERNAME_LIMITS,
  TEAM_NAME_LIMITS,
  JAM_NAME_LIMITS,
  GAME_NAME_LIMITS,
  NAME_LIMITS,
  checkNameLength,
  countNameCharacters,
} = limits

let failed = 0
function assert(name, cond) {
  if (cond) console.log(`ok  ${name}`)
  else {
    failed += 1
    console.error(`fail  ${name}`)
  }
}
const read = (p) => readFileSync(join(root, p), "utf8").replace(/\r\n/g, "\n")
const rep = (n, ch = "a") => ch.repeat(n)

// ---------- 1. constants ----------
assert("limits: username 3-20", USERNAME_LIMITS.min === 3 && USERNAME_LIMITS.max === 20)
assert("limits: squad name 3-32", TEAM_NAME_LIMITS.min === 3 && TEAM_NAME_LIMITS.max === 32)
assert("limits: jam name 3-60", JAM_NAME_LIMITS.min === 3 && JAM_NAME_LIMITS.max === 60)
assert("limits: game name 3-60", GAME_NAME_LIMITS.min === 3 && GAME_NAME_LIMITS.max === 60)
assert("limits: NAME_LIMITS groups the four", Object.keys(NAME_LIMITS).sort().join() === "gameName,jamName,teamName,username")

// ---------- 2. checkNameLength: trim, boundaries, messages, code points ----------
assert("check: trim before counting (spaces around 3 chars ok)", checkNameLength("  abc  ", USERNAME_LIMITS).ok)
assert("check: spaces only -> too short", !checkNameLength("     ", USERNAME_LIMITS).ok)
assert("check: non-string -> too short", !checkNameLength(undefined, USERNAME_LIMITS).ok && !checkNameLength(null, USERNAME_LIMITS).ok)
assert("check: trimmed value returned", checkNameLength("  Pixel  ", USERNAME_LIMITS).value === "Pixel")
for (const [kind, limit] of Object.entries(NAME_LIMITS)) {
  assert(`${kind}: ${limit.min - 1} refused (too short)`, (() => { const r = checkNameLength(rep(limit.min - 1), limit); return !r.ok && r.error === `${limit.label} must be at least ${limit.min} characters.` })())
  assert(`${kind}: ${limit.min} accepted`, checkNameLength(rep(limit.min), limit).ok)
  assert(`${kind}: ${limit.max} accepted`, checkNameLength(rep(limit.max), limit).ok)
  assert(`${kind}: ${limit.max + 1} refused (too long)`, (() => { const r = checkNameLength(rep(limit.max + 1), limit); return !r.ok && r.error === `${limit.label} must be ${limit.max} characters or fewer.` })())
  assert(`${kind}: ${limit.max} chars padded with spaces accepted`, checkNameLength(`  ${rep(limit.max)}  `, limit).ok)
  assert(`${kind}: ${limit.max} emoji (astral) accepted, counted as code points`, checkNameLength(rep(limit.max, "\u{1F600}"), limit).ok)
  assert(`${kind}: ${limit.max + 1} emoji refused`, !checkNameLength(rep(limit.max + 1, "\u{1F600}"), limit).ok)
}
assert("count: emoji = 1 code point", countNameCharacters("\u{1F600}") === 1 && "\u{1F600}".length === 2)

// ---------- 3. profile settings schema (username) ----------
// The schema only trims: the 3-20 limit is applied by the actions, and only when the username changes.
const profile = (username) => ({ username, roles: [] })
assert("settings schema: trims the username", (() => { const r = saveProfileSettingsSchema.safeParse(profile(`  ${rep(20)}  `)); return r.success && r.data.username === rep(20) })())
assert("settings schema: accepts an out-of-limit username (checked later against the stored one)", saveProfileSettingsSchema.safeParse(profile(rep(25))).success && saveProfileSettingsSchema.safeParse(profile("ab")).success)
assert("settings schema: non-string username refused", !saveProfileSettingsSchema.safeParse(profile(42)).success && !saveProfileSettingsSchema.safeParse({ roles: [] }).success)

// ---------- 3b. username tolerance: limit only when the username changes ----------
const LONG = "ExistingVeryLongUsername" // 24
const SHORT = "ab"
const tooLong = "Username must be 20 characters or fewer."
const tooShort = "Username must be at least 3 characters."
const accepted = (r) => r.ok === true
// settings
assert("settings: unchanged long username (24) passes as is", (() => { const r = resolveUsernameSubmission(LONG, LONG); return accepted(r) && r.value === LONG && r.unchanged === true })())
assert("settings: unchanged short username (2) passes as is", (() => { const r = resolveUsernameSubmission(SHORT, SHORT); return accepted(r) && r.value === SHORT })())
assert("settings: unchanged long username passes despite surrounding spaces (trim before compare)", (() => { const r = resolveUsernameSubmission(`  ${LONG} `, LONG); return accepted(r) && r.value === LONG })())
assert("settings: unchanged username keeps the stored value exactly", (() => { const r = resolveUsernameSubmission(LONG, ` ${LONG} `); return accepted(r) && r.value === ` ${LONG} ` })())
assert("settings: changed to a long username (21) is refused", (() => { const r = resolveUsernameSubmission(rep(21), LONG); return !r.ok && r.error === tooLong })())
assert("settings: changed to a short username (2) is refused", (() => { const r = resolveUsernameSubmission(SHORT, "Pixel"); return !r.ok && r.error === tooShort })())
assert("settings: changed to a valid username (3 and 20) passes", accepted(resolveUsernameSubmission("abc", LONG)) && accepted(resolveUsernameSubmission(rep(20), LONG)))
assert("settings: changed to empty is refused", (() => { const r = resolveUsernameSubmission("   ", LONG); return !r.ok && r.empty === true })())
assert("settings: no stored username -> limits apply", !resolveUsernameSubmission(rep(21), null).ok && accepted(resolveUsernameSubmission("Pixel", null)))
// onboarding (same rule, same helper)
assert("onboarding: unchanged long username (24) passes as is", (() => { const r = resolveUsernameSubmission(LONG, LONG); return accepted(r) && r.value === LONG && r.unchanged === true })())
assert("onboarding: unchanged short username (2) passes as is", accepted(resolveUsernameSubmission(SHORT, SHORT)))
assert("onboarding: changed to a long username (25) is refused", (() => { const r = resolveUsernameSubmission(rep(25), LONG); return !r.ok && r.error === tooLong })())
assert("onboarding: changed to a short username (1) is refused", (() => { const r = resolveUsernameSubmission("a", SHORT); return !r.ok && r.error === tooShort })())
assert("onboarding: new user (no stored username) with 21 chars is refused", !resolveUsernameSubmission(rep(21), null).ok)
assert("onboarding: missing submitted username with a stored one is refused", !resolveUsernameSubmission(undefined, "Pixel").ok)

// ---------- 4. team schemas ----------
const createBase = {
  description: "A description",
  engine: "Unity",
  language: "English",
  lookingFor: [{ role: "coder", level: "beginner" }],
}
const updateBase = { teamId: "11111111-1111-4111-8111-111111111111", description: "d", lookingFor: [{ role: "coder", level: "beginner" }] }
const fieldErr = (schema, input, field) => {
  const r = schema.safeParse(input)
  return r.success ? null : r.error.issues.find((i) => i.path[0] === field)?.message ?? "(other)"
}
const createErr = (teamName, jamName, field) => fieldErr(createTeamFormSchema, { ...createBase, teamName, jamName }, field)
const updateErr = (teamName, gameName, field) => fieldErr(updateTeamJamListingSchema, { ...updateBase, teamName, gameName }, field)

assert("create: squad name 2 refused", createErr("ab", "Global Game Jam", "teamName") === "Squad name must be at least 3 characters.")
assert("create: squad name 3 accepted", createErr("abc", "Global Game Jam", "teamName") === null)
assert("create: squad name 32 accepted", createErr(rep(32), "Global Game Jam", "teamName") === null)
assert("create: squad name 33 refused", createErr(rep(33), "Global Game Jam", "teamName") === "Squad name must be 32 characters or fewer.")
assert("create: squad name empty refused", createErr("", "Global Game Jam", "teamName") === "Squad name must be at least 3 characters.")
assert("create: squad name trimmed in output", (() => { const r = createTeamFormSchema.safeParse({ ...createBase, teamName: "  Crew  ", jamName: "  Global Game Jam " }); return r.success && r.data.teamName === "Crew" && r.data.jamName === "Global Game Jam" })())
assert("create: jam name 2 refused", createErr("Crew", "ab", "jamName") === "Jam name must be at least 3 characters.")
assert("create: jam name 3 accepted", createErr("Crew", "abc", "jamName") === null)
assert("create: jam name 60 accepted", createErr("Crew", rep(60), "jamName") === null)
assert("create: jam name 61 refused", createErr("Crew", rep(61), "jamName") === "Jam name must be 60 characters or fewer.")
assert("create: jam name empty refused (still required)", createErr("Crew", "   ", "jamName") !== null)
assert("create: jam dates still optional", createTeamFormSchema.safeParse({ ...createBase, teamName: "Crew", jamName: "Global Game Jam" }).success)

assert("update: squad name 2 refused", updateErr("ab", "My game", "teamName") === "Squad name must be at least 3 characters.")
assert("update: squad name 32 accepted", updateErr(rep(32), "My game", "teamName") === null)
assert("update: squad name 33 refused", updateErr(rep(33), "My game", "teamName") === "Squad name must be 32 characters or fewer.")
assert("update: game name 2 refused", updateErr("Crew", "ab", "gameName") === "Game name must be at least 3 characters.")
assert("update: game name 3 accepted", updateErr("Crew", "abc", "gameName") === null)
assert("update: game name 60 accepted", updateErr("Crew", rep(60), "gameName") === null)
assert("update: game name 61 refused", updateErr("Crew", rep(61), "gameName") === "Game name must be 60 characters or fewer.")
assert("update: game name empty refused (still required)", updateErr("Crew", "", "gameName") !== null)
assert("update: game name padded to 60 accepted", updateErr("Crew", ` ${rep(60)} `, "gameName") === null)

// ---------- 5. server entry points ----------
const onboarding = read("app/actions/onboarding-actions.ts")
assert("onboarding: uses resolveUsernameSubmission with the stored username", onboarding.includes("resolveUsernameSubmission(") && onboarding.includes("(existingProfile?.username as string | null | undefined) ?? null"))
assert("onboarding: stored username read server-side from the user's own row", onboarding.includes('"username, has_completed_onboarding') && onboarding.includes('.eq("id", user.id)'))
assert("onboarding: decision happens before any profile write", onboarding.indexOf("resolveUsernameSubmission(") < onboarding.indexOf('? await supabase.from("profiles").update(profilePatch)'))
assert("onboarding: username decision uses the value it returned", onboarding.includes("const chosenUsername = usernameDecision.value"))
assert("onboarding: old min-only check removed", !onboarding.includes("chosenUsername.length < 3"))
const settings = read("app/actions/profile-settings-actions.ts")
assert("settings action: parses saveProfileSettingsSchema before writing", settings.includes("saveProfileSettingsSchema.safeParse(input)") && settings.indexOf("saveProfileSettingsSchema.safeParse(input)") < settings.indexOf(".update("))
assert("settings action: reads the stored username server-side from the user's own row", settings.includes('.select("username")') && settings.includes("resolveUsernameSubmission(") && settings.indexOf('.select("username")') < settings.indexOf("resolveUsernameSubmission("))
assert("settings action: tolerance check before the profile write, writes the decided value", settings.indexOf("resolveUsernameSubmission(") < settings.indexOf(".update(") && settings.includes("username: usernameDecision.value,"))
assert("settings action: stored username comes from the session user, not the client", (() => { const i = settings.indexOf('.select("username")'); return settings.slice(i, i + 120).includes('.eq("id", user.id)') })())
const teams = read("app/actions/create-team-actions.ts")
assert("createTeam: parses createTeamFormSchema before insert", teams.includes("createTeamFormSchema.safeParse(input)") && teams.indexOf("createTeamFormSchema.safeParse(input)") < teams.indexOf(".insert("))
assert("updateTeamJamListing: parses updateTeamJamListingSchema before update", teams.includes("updateTeamJamListingSchema.safeParse(input)") && teams.indexOf("updateTeamJamListingSchema.safeParse(input)") < teams.indexOf(".update("))

// Every server write of username / team_name / game_name must be in a known, validated entry point.
const KNOWN = new Set([
  "app/actions/onboarding-actions.ts", // completeOnboarding: checkNameLength
  "app/actions/profile-settings-actions.ts", // saveProfileSettings: saveProfileSettingsSchema
  "app/actions/create-team-actions.ts", // createTeam / updateTeamJamListing: team schemas
])
function walk(dir, out = []) {
  for (const name of readdirSync(join(root, dir))) {
    const rel = `${dir}/${name}`
    if (statSync(join(root, rel)).isDirectory()) walk(rel, out)
    else if (/\.(ts|tsx)$/.test(name)) out.push(rel)
  }
  return out
}
const writers = []
for (const file of [...walk("app"), ...walk("lib")]) {
  const src = read(file)
  // a write call followed (within the statement) by a name column assignment
  const re = /\.(insert|update|upsert)\(([\s\S]{0,400}?)\)/g
  let m
  while ((m = re.exec(src))) {
    if (/\b(username|team_name|game_name)\s*:/.test(m[2]) && !/discord_username\s*:/.test(m[2].replace(/\busername\s*:/, ""))) writers.push(file)
    else if (/\busername\s*:/.test(m[2]) && !/discord_username/.test(m[2])) writers.push(file)
  }
  if (/profilePatch\s*=\s*\{[\s\S]{0,200}\busername\s*:/.test(src)) writers.push(file)
  // createTeam / updateTeamJamListing now build teamData first, then insert/update a spread.
  if (
    file.startsWith("app/actions/") &&
    /\.(insert|update|upsert)\(/.test(src) &&
    (/\bteam_name\s*:/.test(src) || /\bgame_name\s*:/.test(src))
  ) {
    writers.push(file)
  }
}
const unknown = [...new Set(writers)].filter((f) => !KNOWN.has(f))
assert(`server writes of names only in known entry points (found: ${[...new Set(writers)].join(", ") || "none"})`, unknown.length === 0 && [...new Set(writers)].length >= 3)

if (failed > 0) {
  console.error(`\n${failed} assertion(s) failed`)
  process.exit(1)
}
console.log("\nall nom-1 checks passed")