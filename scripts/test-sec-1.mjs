import { authorizeDiscordUpdatedNotification } from "../lib/discord-notify-auth.ts"

let failed = 0
function assert(name, cond) {
  if (cond) {
    console.log(`ok  ${name}`)
  } else {
    failed += 1
    console.error(`fail  ${name}`)
  }
}

const owner = "11111111-1111-4111-8111-111111111111"
const other = "22222222-2222-4222-8222-222222222222"
const spoof = "33333333-3333-4333-8333-333333333333"

const unauth = authorizeDiscordUpdatedNotification({
  sessionUserId: null,
  teamOwnerId: owner,
})
assert("unauthenticated is rejected", unauth.ok === false && unauth.code === "UNAUTHORIZED")

const unauthEmpty = authorizeDiscordUpdatedNotification({
  sessionUserId: "   ",
  teamOwnerId: owner,
  clientActorUserId: spoof,
})
assert(
  "blank session is rejected even with a spoofed actor",
  unauthEmpty.ok === false && unauthEmpty.code === "UNAUTHORIZED",
)

const nonOwner = authorizeDiscordUpdatedNotification({
  sessionUserId: other,
  teamOwnerId: owner,
})
assert("non-owner is rejected", nonOwner.ok === false && nonOwner.code === "FORBIDDEN")

const missingTeam = authorizeDiscordUpdatedNotification({
  sessionUserId: owner,
  teamOwnerId: null,
})
assert("missing squad is rejected", missingTeam.ok === false && missingTeam.code === "FORBIDDEN")

const ownerOk = authorizeDiscordUpdatedNotification({
  sessionUserId: owner,
  teamOwnerId: owner,
})
assert(
  "owner is accepted and is the author",
  ownerOk.ok === true && ownerOk.actorUserId === owner,
)

const spoofed = authorizeDiscordUpdatedNotification({
  sessionUserId: owner,
  teamOwnerId: owner,
  clientActorUserId: spoof,
})
assert(
  "spoofed client actorUserId is ignored for the owner",
  spoofed.ok === true && spoofed.actorUserId === owner && spoofed.actorUserId !== spoof,
)

const spoofedNonOwner = authorizeDiscordUpdatedNotification({
  sessionUserId: other,
  teamOwnerId: owner,
  clientActorUserId: owner,
})
assert(
  "spoofed owner id from a non-owner does not grant access",
  spoofedNonOwner.ok === false && spoofedNonOwner.code === "FORBIDDEN",
)

if (failed > 0) {
  console.error(`\n${failed} test(s) failed`)
  process.exit(1)
}
console.log("\nAll SEC-1 unit tests passed")