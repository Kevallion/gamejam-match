import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, "..")

const migrationSql = fs.readFileSync(
  path.join(root, "supabase/migrations/20261229210000_handle_new_user_unique_username.sql"),
  "utf8",
)
const errorPageSrc = fs.readFileSync(
  path.join(root, "app/(site)/auth/auth-code-error/page.tsx"),
  "utf8",
)

let passed = 0
function test(name, fn) {
  try {
    fn()
    console.log(`PASS: ${name}`)
    passed++
  } catch (err) {
    console.error(`FAIL: ${name}`)
    throw err
  }
}

test("migration preserves SECURITY DEFINER, search_path, avatar sync, ON CONFLICT (id), and grants", () => {
  assert.ok(migrationSql.includes("CREATE OR REPLACE FUNCTION public.handle_new_user()"))
  assert.ok(migrationSql.includes("SECURITY DEFINER"))
  assert.ok(migrationSql.includes("SET search_path TO 'public', 'pg_temp'"))
  assert.ok(migrationSql.includes("ON CONFLICT (id) DO UPDATE SET"))
  assert.ok(migrationSql.includes("avatar_url = COALESCE(NULLIF(btrim(profiles.avatar_url), ''), EXCLUDED.avatar_url)"))
  assert.ok(migrationSql.includes("REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;"))
  assert.ok(migrationSql.includes("GRANT EXECUTE ON FUNCTION public.handle_new_user() TO postgres, service_role;"))
})

test("migration catches unique_violation on profiles_username_key only and re-raises other errors", () => {
  assert.ok(migrationSql.includes("WHEN unique_violation THEN"))
  assert.ok(migrationSql.includes("GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;"))
  assert.ok(migrationSql.includes("IF v_constraint IS DISTINCT FROM 'profiles_username_key' THEN"))
  assert.ok(migrationSql.includes("RAISE;"))
})

test("migration clamps base name and suffixed candidate to 3..20 chars", () => {
  assert.ok(migrationSql.includes("btrim(left(base_name, 20))"))
  assert.ok(migrationSql.includes("char_length(base_name) < 3"))
  assert.ok(migrationSql.includes("rtrim(left(base_name, 20 - char_length(v_suffix)))"))
  assert.ok(migrationSql.includes("v_attempt > 20"))
})

test("auth-code-error reserves expired-link hint for expired/used link errors and uses generic message otherwise", () => {
  assert.ok(errorPageSrc.includes("Sign-in links work once and expire. Request a new one to try again."))
  assert.ok(
    errorPageSrc.includes(
      "We couldn't complete your sign-in. Please try again or use another sign-in method.",
    ),
  )
  assert.ok(errorPageSrc.includes("isExpiredOrUsedLinkError("))
  assert.ok(errorPageSrc.includes("otp_expired"))
  assert.ok(errorPageSrc.includes("invalid grant"))
  assert.ok(errorPageSrc.includes("link is invalid or has expired"))
})

test("auth-code-error has zero em-dash, zero en-dash, and zero Sparkles", () => {
  assert.ok(!errorPageSrc.includes("\u2014"), "em-dash found in auth-code-error/page.tsx")
  assert.ok(!errorPageSrc.includes("\u2013"), "en-dash found in auth-code-error/page.tsx")
  assert.ok(!errorPageSrc.includes("Sparkles"), "Sparkles found in auth-code-error/page.tsx")
})

console.log(`ALL ${passed} TESTS PASSED`)
