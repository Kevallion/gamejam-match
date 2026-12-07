import {
  authorizeMemberDiscordInvite,
  authorizeSquadChatNotification,
  discordUpdatedNotificationContent,
} from "../lib/discord-notify-auth.ts"
import { filterRecipientsAlreadyNotified } from "../lib/notification-discord-dedupe.ts"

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
const member = "22222222-2222-4222-8222-222222222222"
const outsider = "33333333-3333-4333-8333-333333333333"
const spoof = "44444444-4444-4444-8444-444444444444"
const members = [member]

const chatUnauth = authorizeSquadChatNotification({
  sessionUserId: null,
  teamOwnerId: owner,
  memberUserIds: members,
  clientSenderId: spoof,
})
assert("chat: unauthenticated is rejected", chatUnauth.ok === false && chatUnauth.code === "UNAUTHORIZED")

const chatOutsider = authorizeSquadChatNotification({
  sessionUserId: outsider,
  teamOwnerId: owner,
  memberUserIds: members,
  clientSenderId: owner,
})
assert("chat: non-member is rejected", chatOutsider.ok === false && chatOutsider.code === "FORBIDDEN")

const chatMember = authorizeSquadChatNotification({
  sessionUserId: member,
  teamOwnerId: owner,
  memberUserIds: members,
})
assert(
  "chat: member is accepted and is the sender",
  chatMember.ok === true && chatMember.sessionUserId === member,
)

const chatOwner = authorizeSquadChatNotification({
  sessionUserId: owner,
  teamOwnerId: owner,
  memberUserIds: members,
})
assert(
  "chat: owner is accepted even if not listed in team_members",
  chatOwner.ok === true && chatOwner.sessionUserId === owner,
)

const chatSpoof = authorizeSquadChatNotification({
  sessionUserId: member,
  teamOwnerId: owner,
  memberUserIds: members,
  clientSenderId: spoof,
})
assert(
  "chat: spoofed client senderId is ignored",
  chatSpoof.ok === true && chatSpoof.sessionUserId === member && chatSpoof.sessionUserId !== spoof,
)

const inviteUnauth = authorizeMemberDiscordInvite({
  sessionUserId: null,
  teamOwnerId: owner,
  memberUserIds: members,
  recipientUserId: member,
})
assert("invite: unauthenticated is rejected", inviteUnauth.ok === false && inviteUnauth.code === "UNAUTHORIZED")

const inviteMemberCaller = authorizeMemberDiscordInvite({
  sessionUserId: member,
  teamOwnerId: owner,
  memberUserIds: members,
  recipientUserId: member,
})
assert(
  "invite: a non-owner member cannot email the invite",
  inviteMemberCaller.ok === false && inviteMemberCaller.code === "FORBIDDEN",
)

const inviteOutsiderRecipient = authorizeMemberDiscordInvite({
  sessionUserId: owner,
  teamOwnerId: owner,
  memberUserIds: members,
  recipientUserId: outsider,
})
assert(
  "invite: owner cannot email a user who is not a squad member",
  inviteOutsiderRecipient.ok === false && inviteOutsiderRecipient.code === "FORBIDDEN",
)

const inviteOk = authorizeMemberDiscordInvite({
  sessionUserId: owner,
  teamOwnerId: owner,
  memberUserIds: members,
  recipientUserId: member,
})
assert("invite: owner emailing a squad member is accepted", inviteOk.ok === true && inviteOk.sessionUserId === owner)

const inviteSpoof = authorizeMemberDiscordInvite({
  sessionUserId: owner,
  teamOwnerId: owner,
  memberUserIds: members,
  recipientUserId: member,
  clientDiscordLink: "https://discord.gg/spoofed",
  clientTeamName: "Spoofed squad",
})
assert(
  "invite: spoofed client link and team name do not change authorization",
  inviteSpoof.ok === true && inviteSpoof.sessionUserId === owner,
)

const inviteSpoofOutsider = authorizeMemberDiscordInvite({
  sessionUserId: outsider,
  teamOwnerId: owner,
  memberUserIds: members,
  recipientUserId: member,
  clientDiscordLink: "https://discord.gg/spoofed",
})
assert(
  "invite: spoofed input does not let an outsider send",
  inviteSpoofOutsider.ok === false && inviteSpoofOutsider.code === "FORBIDDEN",
)


const dbName = "Pixel Squad"
const dbLink = "https://discord.gg/real-invite"
const honest = discordUpdatedNotificationContent({
  dbTeamName: dbName,
  dbDiscordLink: dbLink,
})
const spoofedContent = discordUpdatedNotificationContent({
  dbTeamName: dbName,
  dbDiscordLink: dbLink,
  clientTeamName: "Injected <b>name</b>",
  clientPreviousLink: "https://discord.gg/old-spoof",
  clientNextLink: "https://discord.gg/new-spoof",
})
assert("updated: uses database squad name", honest.teamName === dbName)
assert(
  "updated: spoofed client squad name is ignored",
  spoofedContent.teamName === dbName && spoofedContent.message === honest.message,
)
assert(
  "updated: message contains database name, not injected text",
  honest.message.includes(dbName) && !spoofedContent.message.includes("Injected"),
)
assert("updated: notifies when database link exists", honest.notify === true)

const cleared = discordUpdatedNotificationContent({
  dbTeamName: dbName,
  dbDiscordLink: null,
  clientNextLink: "https://discord.gg/fake",
})
assert("updated: no notification when database link is empty", cleared.notify === false)

const already = filterRecipientsAlreadyNotified(
  ["member-a", "member-b"],
  [ "member-a" ],
)
assert(
  "updated: 30s dedupe drops recipient already notified with the database message",
  JSON.stringify(already) === JSON.stringify(["member-b"]) && spoofedContent.message === honest.message,
)

if (failed > 0) {
  console.error(`\n${failed} test(s) failed`)
  process.exit(1)
}
console.log("\nAll SEC-2 unit tests passed")