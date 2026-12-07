import {
  isAllowedProfileAvatarUrl,
  listProfileAvatarOptions,
  AVATAR_GALLERY,
} from "../lib/avatar-gallery.ts"
import {
  dedupeDiscordUpdatedFeed,
  filterRecipientsAlreadyNotified,
  shouldNotifyDiscordLinkChange,
} from "../lib/notification-discord-dedupe.ts"

let failed = 0
function assert(name, cond) {
  if (cond) {
    console.log(`ok  ${name}`)
  } else {
    failed += 1
    console.error(`fail  ${name}`)
  }
}

const gallery = listProfileAvatarOptions()
assert("gallery is non-empty", gallery.length === AVATAR_GALLERY.length && gallery.length > 0)
assert("curated url is allowed", isAllowedProfileAvatarUrl(gallery[0].url))
assert("trimmed curated url is allowed", isAllowedProfileAvatarUrl(`  ${gallery[0].url}  `))
assert("empty url is rejected", !isAllowedProfileAvatarUrl(""))
assert("http url is rejected", !isAllowedProfileAvatarUrl("http://api.dicebear.com/9.x/adventurer/svg?seed=1&backgroundColor=d1d4f9"))
assert("other style is rejected", !isAllowedProfileAvatarUrl("https://api.dicebear.com/9.x/bottts/svg?seed=1&backgroundColor=d1d4f9"))
assert("javascript url is rejected", !isAllowedProfileAvatarUrl("javascript:alert(1)"))
assert("foreign host is rejected", !isAllowedProfileAvatarUrl("https://evil.example/avatar.png"))
assert(
  "shuffle-style official dicebear url is allowed",
  isAllowedProfileAvatarUrl("https://api.dicebear.com/9.x/adventurer/svg?seed=ab12CD-89&backgroundColor=d1d4f9"),
)
assert(
  "overlong seed is rejected",
  !isAllowedProfileAvatarUrl(`https://api.dicebear.com/9.x/adventurer/svg?seed=${"a".repeat(81)}&backgroundColor=d1d4f9`),
)

assert("no notify when unchanged", !shouldNotifyDiscordLinkChange("https://discord.gg/a", "https://discord.gg/a"))
assert("no notify when only whitespace changes", !shouldNotifyDiscordLinkChange(" https://discord.gg/a ", "https://discord.gg/a"))
assert("no notify when link is cleared", !shouldNotifyDiscordLinkChange("https://discord.gg/a", ""))
assert("notify when link changes", shouldNotifyDiscordLinkChange("https://discord.gg/a", "https://discord.gg/b"))
assert("notify when first set", shouldNotifyDiscordLinkChange(null, "https://discord.gg/a"))

assert(
  "filter drops already notified members",
  JSON.stringify(filterRecipientsAlreadyNotified(["a", "b", "c"], ["b", null, "c"])) === JSON.stringify(["a"]),
)

const burst = [
  { id: "1", type: "discord_updated", team_id: "team-1", created_at: "2026-12-07T08:00:00.000Z" },
  { id: "2", type: "discord_updated", team_id: "team-1", created_at: "2026-12-07T08:00:05.000Z" },
  { id: "3", type: "discord_updated", team_id: "team-1", created_at: "2026-12-07T08:00:02.000Z" },
  { id: "4", type: "team_chat", team_id: "team-1", created_at: "2026-12-07T08:00:06.000Z" },
  { id: "5", type: "discord_updated", team_id: "team-2", created_at: "2026-12-07T07:59:00.000Z" },
]
const deduped = dedupeDiscordUpdatedFeed(burst)
assert("burst collapses to one per squad", deduped.filter((i) => i.type === "discord_updated").length === 2)
assert("keeps newest row for the squad", deduped.some((i) => i.id === "2"))
assert("keeps other squads", deduped.some((i) => i.id === "5"))
assert("does not drop other types", deduped.some((i) => i.id === "4"))
assert("newest first", deduped[0].id === "4")

if (failed > 0) {
  console.error(`\n${failed} test(s) failed`)
  process.exit(1)
}
console.log("\nAll REV-BACK unit tests passed")