import {
  authorizeApplicantDeclinedNotification,
  authorizeApplicationReceivedNotification,
  authorizeInvitationDeclinedNotification,
  authorizeMarkNotificationsRead,
  authorizePlayerKickedNotification,
} from "../lib/join-request-notify-auth.ts"
import {
  authorizeDiscordUpdatedNotification,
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
const is = (r, code) => r.ok === false && r.code === code

const owner = "11111111-1111-4111-8111-111111111111"
const applicant = "22222222-2222-4222-8222-222222222222"
const invitee = "33333333-3333-4333-8333-333333333333"
const outsider = "44444444-4444-4444-8444-444444444444"
const kicked = "55555555-5555-4555-8555-555555555555"
const member = "66666666-6666-4666-8666-666666666666"

const app = (over = {}) => ({ team_id: "t1", sender_id: applicant, type: "application", status: "pending", ...over })
const inv = (over = {}) => ({ team_id: "t1", sender_id: invitee, type: "invitation", status: "rejected", ...over })

// ---------- notifyOwnerNewApplication ----------
assert("application: unauthenticated -> UNAUTHORIZED",
  is(authorizeApplicationReceivedNotification({ sessionUserId: null, request: app(), teamOwnerId: owner }), "UNAUTHORIZED"))
assert("application: unknown request -> FORBIDDEN",
  is(authorizeApplicationReceivedNotification({ sessionUserId: applicant, request: null, teamOwnerId: owner }), "FORBIDDEN"))
assert("application: other user (not the applicant) -> FORBIDDEN",
  is(authorizeApplicationReceivedNotification({ sessionUserId: outsider, request: app(), teamOwnerId: owner }), "FORBIDDEN"))
assert("application: owner cannot announce it for the applicant -> FORBIDDEN",
  is(authorizeApplicationReceivedNotification({ sessionUserId: owner, request: app(), teamOwnerId: owner }), "FORBIDDEN"))
assert("application: an invitation row is rejected -> FORBIDDEN",
  is(authorizeApplicationReceivedNotification({ sessionUserId: applicant, request: app({ type: "invitation" }), teamOwnerId: owner }), "FORBIDDEN"))
assert("application: not pending any more -> FORBIDDEN",
  is(authorizeApplicationReceivedNotification({ sessionUserId: applicant, request: app({ status: "accepted" }), teamOwnerId: owner }), "FORBIDDEN"))
{
  const r = authorizeApplicationReceivedNotification({
    sessionUserId: applicant, request: app(), teamOwnerId: owner,
    clientInput: { ownerUserId: outsider, candidateUserId: owner, teamName: "<b>fake</b>" },
  })
  assert("application: legitimate applicant accepted", r.ok === true)
  assert("application: owner comes from the database, candidate from the session, spoofed ids ignored",
    r.ok && r.ownerUserId === owner && r.candidateUserId === applicant)
}

// ---------- notifyApplicantDeclined ----------
assert("declined: unauthenticated -> UNAUTHORIZED",
  is(authorizeApplicantDeclinedNotification({ sessionUserId: undefined, request: app({ status: "rejected" }), teamOwnerId: owner }), "UNAUTHORIZED"))
assert("declined: applicant (not owner) -> FORBIDDEN",
  is(authorizeApplicantDeclinedNotification({ sessionUserId: applicant, request: app({ status: "rejected" }), teamOwnerId: owner }), "FORBIDDEN"))
assert("declined: outsider -> FORBIDDEN",
  is(authorizeApplicantDeclinedNotification({ sessionUserId: outsider, request: app({ status: "rejected" }), teamOwnerId: owner }), "FORBIDDEN"))
assert("declined: request still pending (nothing was declined) -> FORBIDDEN",
  is(authorizeApplicantDeclinedNotification({ sessionUserId: owner, request: app({ status: "pending" }), teamOwnerId: owner }), "FORBIDDEN"))
assert("declined: invitation row -> FORBIDDEN",
  is(authorizeApplicantDeclinedNotification({ sessionUserId: owner, request: app({ status: "rejected", type: "invitation" }), teamOwnerId: owner }), "FORBIDDEN"))
assert("declined: unknown request -> FORBIDDEN",
  is(authorizeApplicantDeclinedNotification({ sessionUserId: owner, request: null, teamOwnerId: owner }), "FORBIDDEN"))
{
  const r = authorizeApplicantDeclinedNotification({
    sessionUserId: owner, request: app({ status: "rejected" }), teamOwnerId: owner,
    clientInput: { candidateUserId: outsider, ownerUserId: outsider, teamName: "fake" },
  })
  assert("declined: legitimate owner accepted (status already rejected)", r.ok === true)
  assert("declined: recipient is the applicant on the row, spoofed candidate ignored",
    r.ok && r.candidateUserId === applicant && r.ownerUserId === owner)
}

// ---------- notifyOwnerInvitationDeclined ----------
assert("invitation declined: unauthenticated -> UNAUTHORIZED",
  is(authorizeInvitationDeclinedNotification({ sessionUserId: "", request: inv(), teamOwnerId: owner }), "UNAUTHORIZED"))
assert("invitation declined: owner cannot declare it for the invitee -> FORBIDDEN",
  is(authorizeInvitationDeclinedNotification({ sessionUserId: owner, request: inv(), teamOwnerId: owner }), "FORBIDDEN"))
assert("invitation declined: other player -> FORBIDDEN",
  is(authorizeInvitationDeclinedNotification({ sessionUserId: outsider, request: inv(), teamOwnerId: owner }), "FORBIDDEN"))
assert("invitation declined: still pending -> FORBIDDEN",
  is(authorizeInvitationDeclinedNotification({ sessionUserId: invitee, request: inv({ status: "pending" }), teamOwnerId: owner }), "FORBIDDEN"))
assert("invitation declined: application row -> FORBIDDEN",
  is(authorizeInvitationDeclinedNotification({ sessionUserId: invitee, request: inv({ type: "application" }), teamOwnerId: owner }), "FORBIDDEN"))
{
  const r = authorizeInvitationDeclinedNotification({
    sessionUserId: invitee, request: inv(), teamOwnerId: owner,
    clientInput: { declinerUserId: outsider, playerName: "<script>x</script>" },
  })
  assert("invitation declined: legitimate invitee accepted (status already rejected)", r.ok === true)
  assert("invitation declined: decliner is the session, owner is the database owner",
    r.ok && r.declinerUserId === invitee && r.ownerUserId === owner)
}

// ---------- notifyPlayerKicked ----------
const kickInput = (over = {}) => ({
  sessionUserId: owner,
  teamOwnerId: owner,
  recipientUserId: kicked,
  currentMemberUserIds: [member],
  hasMembershipHistory: true,
  ...over,
})
assert("kicked: unauthenticated -> UNAUTHORIZED", is(authorizePlayerKickedNotification(kickInput({ sessionUserId: null })), "UNAUTHORIZED"))
assert("kicked: member (not owner) -> FORBIDDEN", is(authorizePlayerKickedNotification(kickInput({ sessionUserId: member })), "FORBIDDEN"))
assert("kicked: outsider -> FORBIDDEN", is(authorizePlayerKickedNotification(kickInput({ sessionUserId: outsider })), "FORBIDDEN"))
assert("kicked: the target themself -> FORBIDDEN", is(authorizePlayerKickedNotification(kickInput({ sessionUserId: kicked })), "FORBIDDEN"))
assert("kicked: owner cannot target themself -> FORBIDDEN", is(authorizePlayerKickedNotification(kickInput({ recipientUserId: owner })), "FORBIDDEN"))
assert("kicked: player still a member (not removed) -> FORBIDDEN",
  is(authorizePlayerKickedNotification(kickInput({ recipientUserId: member })), "FORBIDDEN"))
assert("kicked: player never belonged to the squad -> FORBIDDEN",
  is(authorizePlayerKickedNotification(kickInput({ recipientUserId: outsider, hasMembershipHistory: false })), "FORBIDDEN"))
assert("kicked: empty target -> FORBIDDEN", is(authorizePlayerKickedNotification(kickInput({ recipientUserId: "" })), "FORBIDDEN"))
{
  const r = authorizePlayerKickedNotification(kickInput({ clientInput: { ownerUserId: outsider, teamName: "fake" } }))
  assert("kicked: legitimate owner accepted after the member row was deleted", r.ok === true)
  assert("kicked: actor is the session, spoofed owner ignored", r.ok && r.ownerUserId === owner && r.recipientUserId === kicked)
}

// ---------- markNotificationsReadForJoinRequest ----------
assert("mark read: unauthenticated -> UNAUTHORIZED",
  is(authorizeMarkNotificationsRead({ sessionUserId: null, request: app(), teamOwnerId: owner }), "UNAUTHORIZED"))
assert("mark read: unrelated user -> FORBIDDEN",
  is(authorizeMarkNotificationsRead({ sessionUserId: outsider, request: app(), teamOwnerId: owner }), "FORBIDDEN"))
assert("mark read: unknown request -> FORBIDDEN",
  is(authorizeMarkNotificationsRead({ sessionUserId: owner, request: null, teamOwnerId: owner }), "FORBIDDEN"))
{
  const o = authorizeMarkNotificationsRead({ sessionUserId: owner, request: app({ status: "accepted" }), teamOwnerId: owner })
  assert("mark read: owner accepted after the request was handled", o.ok === true && o.recipientUserId === owner)
  const a = authorizeMarkNotificationsRead({ sessionUserId: applicant, request: app({ status: "rejected" }), teamOwnerId: owner })
  assert("mark read: sender accepted after status change; only their own notifications targeted",
    a.ok === true && a.recipientUserId === applicant)
  const i = authorizeMarkNotificationsRead({ sessionUserId: invitee, request: inv({ status: "accepted" }), teamOwnerId: owner })
  assert("mark read: invitee accepted after accepting", i.ok === true && i.recipientUserId === invitee)
}

// ---------- notifyTeamDiscordUpdated (same flaw on master) ----------
assert("discord updated: unauthenticated -> UNAUTHORIZED",
  is(authorizeDiscordUpdatedNotification({ sessionUserId: null, teamOwnerId: owner, clientActorUserId: owner }), "UNAUTHORIZED"))
assert("discord updated: non-owner -> FORBIDDEN",
  is(authorizeDiscordUpdatedNotification({ sessionUserId: outsider, teamOwnerId: owner, clientActorUserId: owner }), "FORBIDDEN"))
{
  const r = authorizeDiscordUpdatedNotification({ sessionUserId: owner, teamOwnerId: owner, clientActorUserId: outsider })
  assert("discord updated: owner accepted, spoofed actor ignored", r.ok && r.actorUserId === owner)
  const c = discordUpdatedNotificationContent({ dbTeamName: "Real Squad", dbDiscordLink: "https://discord.gg/x", clientTeamName: "<b>Fake</b>" })
  assert("discord updated: squad name comes from the database", c.notify && c.message.includes("Real Squad") && !c.message.includes("Fake"))
  const n = discordUpdatedNotificationContent({ dbTeamName: "Real Squad", dbDiscordLink: null, clientNextLink: "https://evil.example" })
  assert("discord updated: no stored link -> nothing sent, client link ignored", n.notify === false)
  assert("discord updated: 30 s duplicate filter drops already notified users",
    JSON.stringify(filterRecipientsAlreadyNotified([owner, member], [member])) === JSON.stringify([owner]))
}

// ---------- notifyTeamChatNewMessage / notifyMemberDiscordLink (same flaw on master) ----------
assert("chat: unauthenticated -> UNAUTHORIZED",
  is(authorizeSquadChatNotification({ sessionUserId: null, teamOwnerId: owner, memberUserIds: [member], clientSenderId: owner }), "UNAUTHORIZED"))
assert("chat: outsider -> FORBIDDEN",
  is(authorizeSquadChatNotification({ sessionUserId: outsider, teamOwnerId: owner, memberUserIds: [member], clientSenderId: owner }), "FORBIDDEN"))
{
  const r = authorizeSquadChatNotification({ sessionUserId: member, teamOwnerId: owner, memberUserIds: [member], clientSenderId: owner })
  assert("chat: member accepted, sender is the session", r.ok && r.sessionUserId === member)
}
assert("member link: unauthenticated -> UNAUTHORIZED",
  is(authorizeMemberDiscordInvite({ sessionUserId: null, teamOwnerId: owner, memberUserIds: [member], recipientUserId: member }), "UNAUTHORIZED"))
assert("member link: member (not owner) -> FORBIDDEN",
  is(authorizeMemberDiscordInvite({ sessionUserId: member, teamOwnerId: owner, memberUserIds: [member], recipientUserId: member }), "FORBIDDEN"))
assert("member link: recipient outside the squad -> FORBIDDEN",
  is(authorizeMemberDiscordInvite({ sessionUserId: owner, teamOwnerId: owner, memberUserIds: [member], recipientUserId: outsider }), "FORBIDDEN"))
assert("member link: owner to a member accepted (client link/name ignored)",
  authorizeMemberDiscordInvite({ sessionUserId: owner, teamOwnerId: owner, memberUserIds: [member], recipientUserId: member, clientDiscordLink: "https://evil.example", clientTeamName: "x" }).ok === true)

if (failed > 0) {
  console.error(`\n${failed} check(s) failed`)
  process.exit(1)
}
console.log("\nall SEC-3 checks passed")