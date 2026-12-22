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
register(
  "data:text/javascript;base64," + Buffer.from(loaderSource).toString("base64"),
  pathToFileURL(join(root, "scripts/test-onboarding-progressive.mjs")),
)

const {
  ONBOARDING_STEP_NUMBER,
  computeNextOnboardingStep,
  normalizeOnboardingRolesPayload,
  saveOnboardingStepSchema,
  shouldAwardOnboardingCompletionXp,
  toOnboardingFieldErrorMap,
} = await import("../lib/onboarding-steps-schema.ts")
const { resolveUsernameSubmission } = await import("../lib/name-limits.ts")
const { shouldBlockXpAward } = await import("../lib/onboarding-guard.ts")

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

test("step 1 (role): accepts 1-2 unique roles with exactly one primary and normalizes payload", () => {
  const valid = saveOnboardingStepSchema.safeParse({
    step: "role",
    username: "PixelDev",
    roles: [
      { role: "developer", experienceLevel: "regular", isPrimary: true },
      { role: "audio", experienceLevel: "beginner", isPrimary: false },
    ],
  })
  assert.equal(valid.success, true)
  if (!valid.success || valid.data.step !== "role") return
  const payload = normalizeOnboardingRolesPayload(valid.data.roles)
  assert.deepEqual(payload, [
    { role: "developer", experience_level: "regular", is_primary: true },
    { role: "audio", experience_level: "beginner", is_primary: false },
  ])
})

test("step 1 (role): rejects empty roles, >2 roles, duplicate roles, 0 or 2 primaries, and invalid role enum", () => {
  assert.equal(saveOnboardingStepSchema.safeParse({ step: "role", roles: [] }).success, false)
  assert.equal(
    saveOnboardingStepSchema.safeParse({
      step: "role",
      roles: [
        { role: "developer", experienceLevel: "beginner", isPrimary: true },
        { role: "developer", experienceLevel: "regular", isPrimary: false },
      ],
    }).success,
    false,
  )
  assert.equal(
    saveOnboardingStepSchema.safeParse({
      step: "role",
      roles: [
        { role: "developer", experienceLevel: "beginner", isPrimary: true },
        { role: "audio", experienceLevel: "beginner", isPrimary: true },
      ],
    }).success,
    false,
  )
  assert.equal(
    saveOnboardingStepSchema.safeParse({
      step: "role",
      roles: [{ role: "developer", experienceLevel: "beginner", isPrimary: false }],
    }).success,
    false,
  )
  assert.equal(
    saveOnboardingStepSchema.safeParse({
      step: "role",
      roles: [{ role: "hacker_role", experienceLevel: "beginner", isPrimary: true }],
    }).success,
    false,
  )
})

test("step 2 (skills): accepts valid engine, programming languages, experience, jamStyle; rejects invalid values", () => {
  const ok = saveOnboardingStepSchema.safeParse({
    step: "skills",
    defaultEngine: "godot",
    programmingLanguages: ["gdscript", "javascript"],
    experienceLevel: "regular",
    jamStyle: "chill",
  })
  assert.equal(ok.success, true)

  const badEngine = saveOnboardingStepSchema.safeParse({
    step: "skills",
    defaultEngine: "unknown_engine_xyz",
  })
  assert.equal(badEngine.success, false)

  const badLang = saveOnboardingStepSchema.safeParse({
    step: "skills",
    programmingLanguages: ["not_a_language"],
  })
  assert.equal(badLang.success, false)
})

test("step 3 (availability): accepts safe http(s) portfolioUrl and rejects javascript:/data:/vbscript: (SEC-BACK-1)", () => {
  const ok = saveOnboardingStepSchema.safeParse({
    step: "availability",
    defaultLanguage: "english",
    availability: "Weekends & evenings CET",
    bio: "Indie dev excited for game jams",
    discordUsername: "pixeldev#0001",
    portfolioUrl: "https://itch.io/profile/pixeldev",
  })
  assert.equal(ok.success, true)

  for (const evil of [
    "javascript:alert(1)",
    "JAVASCRIPT:alert(document.cookie)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
  ]) {
    const res = saveOnboardingStepSchema.safeParse({
      step: "availability",
      portfolioUrl: evil,
    })
    assert.equal(res.success, false, `Expected ${evil} to be rejected`)
  }

  const tooLongAvail = saveOnboardingStepSchema.safeParse({
    step: "availability",
    availability: "a".repeat(241),
  })
  assert.equal(tooLongAvail.success, false)
  if (!tooLongAvail.success) {
    const map = toOnboardingFieldErrorMap(tooLongAvail.error.issues)
    assert.ok(map.availability)
  }
})

test("step 4 (complete): validates optional username & publishImmediately", () => {
  assert.equal(
    saveOnboardingStepSchema.safeParse({
      step: "complete",
      username: "PixelDev",
      publishImmediately: true,
    }).success,
    true,
  )
  assert.equal(
    saveOnboardingStepSchema.safeParse({
      step: "complete",
      publishImmediately: "yes",
    }).success,
    false,
  )
})

test("NOM-1: username 3-20 chars when changed, unchanged legacy out-of-limit username tolerated", () => {
  assert.equal(resolveUsernameSubmission("ab", "OldName").ok, false)
  assert.equal(resolveUsernameSubmission("a".repeat(21), "OldName").ok, false)
  assert.equal(resolveUsernameSubmission("ValidUser", "OldName").ok, true)
  // Legacy out-of-limit username kept unchanged -> tolerated
  const unchangedShort = resolveUsernameSubmission("ab", "ab")
  assert.equal(unchangedShort.ok, true)
  const unchangedLong = resolveUsernameSubmission("a".repeat(25), "a".repeat(25))
  assert.equal(unchangedLong.ok, true)
})

test("ONB-3: XP lock blocks XP on intermediate steps and on double-submit of complete", () => {
  assert.equal(shouldBlockXpAward(false), true)
  assert.equal(shouldBlockXpAward(null), true)
  assert.equal(shouldBlockXpAward(true), false)

  assert.equal(shouldAwardOnboardingCompletionXp("role", false), false)
  assert.equal(shouldAwardOnboardingCompletionXp("skills", false), false)
  assert.equal(shouldAwardOnboardingCompletionXp("availability", false), false)
  assert.equal(shouldAwardOnboardingCompletionXp("complete", false), true)
  assert.equal(shouldAwardOnboardingCompletionXp("complete", null), true)
  assert.equal(shouldAwardOnboardingCompletionXp("complete", true), false)
})

test("computeNextOnboardingStep is monotonic and clamped 0..4", () => {
  assert.equal(ONBOARDING_STEP_NUMBER.role, 1)
  assert.equal(ONBOARDING_STEP_NUMBER.skills, 2)
  assert.equal(ONBOARDING_STEP_NUMBER.availability, 3)
  assert.equal(ONBOARDING_STEP_NUMBER.complete, 4)

  assert.equal(computeNextOnboardingStep(0, "role"), 1)
  assert.equal(computeNextOnboardingStep(3, "role"), 3)
  assert.equal(computeNextOnboardingStep(2, "availability"), 3)
  assert.equal(computeNextOnboardingStep(3, "complete"), 4)
  assert.equal(computeNextOnboardingStep(99, "skills"), 4)
})

test("static wiring: onboarding-actions.ts enforces ONB-3, atomic roles RPC, backward-compat completeOnboarding, and SQL migration is idempotent", () => {
  const src = readFileSync(join(root, "app/actions/onboarding-actions.ts"), "utf8")
  const sql = readFileSync(
    join(root, "supabase/migrations/20261222190000_onboarding_progressive_step.sql"),
    "utf8",
  )

  assert.match(src, /export async function saveOnboardingStep/)
  assert.match(src, /export async function saveOnboardingRoleStep/)
  assert.match(src, /export async function saveOnboardingSkillsStep/)
  assert.match(src, /export async function saveOnboardingAvailabilityStep/)
  assert.match(src, /export async function finalizeProgressiveOnboarding/)
  assert.match(src, /export async function getOnboardingProgress/)
  assert.match(src, /export async function completeOnboarding/)
  assert.match(src, /replace_own_profile_roles/)
  assert.match(src, /shouldAwardOnboardingCompletionXp/)
  assert.match(src, /resolveUsernameSubmission/)
  assert.match(src, /validatePortfolioUrl/)

  // Verify intermediate step blocks inside saveOnboardingStep never set has_completed_onboarding: true or call awardXP
  const roleIdx = src.indexOf('if (input.step === "role")')
  const completeIdx = src.indexOf("// --- Step 4: Explicit Onboarding Completion")
  assert.ok(roleIdx > 0 && completeIdx > roleIdx)
  const intermediateSection = src.slice(roleIdx, completeIdx)
  assert.doesNotMatch(intermediateSection, /has_completed_onboarding:\s*true/)
  assert.doesNotMatch(intermediateSection, /awardXP\(/)

  assert.match(sql, /ADD COLUMN IF NOT EXISTS onboarding_step smallint NOT NULL DEFAULT 0/)
  assert.match(sql, /CHECK \(onboarding_step >= 0 AND onboarding_step <= 4\)/)
  assert.match(sql, /WHERE has_completed_onboarding = true/)
})

console.log(`\n${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
