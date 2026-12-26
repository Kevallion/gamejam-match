import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const read = (rel) => readFileSync(join(root, rel), "utf8")

const onboarding = read("app/actions/onboarding-actions.ts")
const publicSelect = onboarding.slice(
  onboarding.indexOf("const ONBOARDING_PUBLIC_SELECT"),
  onboarding.indexOf("type OnboardingPrivateFields"),
)
assert.equal(publicSelect.includes("availability"), false, "user-session onboarding select must not request availability")
assert.equal(publicSelect.includes("onboarding_step"), false, "user-session onboarding select must not request onboarding_step")
assert.match(onboarding, /createAdminClient/)
assert.match(onboarding, /readOwnOnboardingPrivateFields/)
assert.match(onboarding, /\.eq\("id", userId\)/)
assert.match(onboarding, /select\("onboarding_step, availability"\)/)

const chat = read("components/team-chat.tsx")
assert.match(chat, /team-chat-\$\{teamId\}-\$\{instanceId\}/)
assert.doesNotMatch(chat, /channel\(`team-chat-\$\{teamId\}`\)/)
assert.match(chat, /\.select\("id, team_id, sender_id, content, created_at"\)/)
assert.match(chat, /prev\.some\(\(item\) => item\.id === msg\.id\)/)

const teamPage = read("app/(app)/teams/[id]/team-page-client.tsx")
assert.match(teamPage, /seenIncomingIdsRef/)

console.log("ok  onboarding public select omits ungranted columns")
console.log("ok  chat uses a unique realtime topic and dedupes by id")
