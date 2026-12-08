import {
  authorizeCandidateAcceptedNotification,
  authorizeInvitationSentNotification,
  authorizeJamListingArchivedNotification,
  authorizeMemberLeftNotification,
  authorizePlayerJoinedNotification,
  authorizeRosterCompleteNotification,
} from "../lib/internal-notify-auth.ts"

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
const invitee = "22222222-2222-4222-8222-222222222222"
const applicant = "33333333-3333-4333-8333-333333333333"
const member = "44444444-4444-4444-8444-444444444444"
const outsider = "55555555-5555-4555-8555-555555555555"
const spoof = "66666666-6666-4666-8666-666666666666"

const inv = (over = {}) => ({ team_id: "t1", sender_id: invitee, type: "invitation", status: "pending", ...over })
const app = (over = {}) => ({ team_id: "t1", sender_id: applicant, type: "application", status: "accepted", ...over })

// ---------- notifyInviteeInvitation ----------
assert("invitation: no session actor -> UNAUTHORIZED",
  is(authorizeInvitationSentNotification({ actorUserId: null, request: inv(), teamOwnerId: owner }), "UNAUTHORIZED"))
assert("invitation: non-owner actor -> FORBIDDEN",
  is(authorizeInvitationSentNotification({ actorUserId: outsider, request: inv(), teamOwnerId: owner }), "FORBIDDEN"))
assert("invitation: the invitee cannot send it themself -> FORBIDDEN",
  is(authorizeInvitationSentNotification({ actorUserId: invitee, request: inv(), teamOwnerId: owner }), "FORBIDDEN"))
assert("invitation: unknown request -> FORBIDDEN",
  is(authorizeInvitationSentNotification({ actorUserId: owner, request: null, teamOwnerId: owner }), "FORBIDDEN"))
assert("invitation: application row -> FORBIDDEN",
  is(authorizeInvitationSentNotification({ actorUserId: owner, request: inv({ type: "application" }), teamOwnerId: owner }), "FORBIDDEN"))
assert("invitation: no longer pending -> FORBIDDEN",
  is(authorizeInvitationSentNotification({ actorUserId: owner, request: inv({ status: "rejected" }), teamOwnerId: owner }), "FORBIDDEN"))
assert("invitation: owner inviting themself -> FORBIDDEN",
  is(authorizeInvitationSentNotification({ actorUserId: owner, request: inv({ sender_id: owner }), teamOwnerId: owner }), "FORBIDDEN"))
{
  const r = authorizeInvitationSentNotification({
    actorUserId: owner, request: inv(), teamOwnerId: owner,
    clientInput: { inviteeUserId: spoof, teamName: "<b>x</b>", personalMessage: "evil" },
  })
  assert("invitation: legitimate owner accepted (pending row just inserted)", r.ok === true)
  assert("invitation: invitee comes from the row, inviter from the session, spoofed values ignored",
    r.ok && r.inviteeUserId === invitee && r.inviterUserId === owner)
}

// ---------- notifyCandidateAccepted ----------
const acc = (over = {}) => ({ actorUserId: owner, request: app(), teamOwnerId: owner, candidateIsMember: true, ...over })
assert("accepted: no session actor -> UNAUTHORIZED", is(authorizeCandidateAcceptedNotification(acc({ actorUserId: "" })), "UNAUTHORIZED"))
assert("accepted: applicant cannot notify themself -> FORBIDDEN", is(authorizeCandidateAcceptedNotification(acc({ actorUserId: applicant })), "FORBIDDEN"))
assert("accepted: member (not owner) -> FORBIDDEN", is(authorizeCandidateAcceptedNotification(acc({ actorUserId: member })), "FORBIDDEN"))
assert("accepted: outsider -> FORBIDDEN", is(authorizeCandidateAcceptedNotification(acc({ actorUserId: outsider })), "FORBIDDEN"))
assert("accepted: application still pending -> FORBIDDEN", is(authorizeCandidateAcceptedNotification(acc({ request: app({ status: "pending" }) })), "FORBIDDEN"))
assert("accepted: application rejected -> FORBIDDEN", is(authorizeCandidateAcceptedNotification(acc({ request: app({ status: "rejected" }) })), "FORBIDDEN"))
assert("accepted: candidate not a member -> FORBIDDEN", is(authorizeCandidateAcceptedNotification(acc({ candidateIsMember: false })), "FORBIDDEN"))
assert("accepted: invitation row -> FORBIDDEN", is(authorizeCandidateAcceptedNotification(acc({ request: app({ type: "invitation" }) })), "FORBIDDEN"))
{
  const r = authorizeCandidateAcceptedNotification(acc({ clientInput: { candidateUserId: spoof, teamName: "fake" } }))
  assert("accepted: legitimate owner accepted after status and member row were written", r.ok === true)
  assert("accepted: recipient is the applicant on the row, spoofed candidate ignored",
    r.ok && r.candidateUserId === applicant && r.ownerUserId === owner)
}

// ---------- notifyOwnerPlayerJoined ----------
const joined = (over = {}) => ({ actorUserId: invitee, request: inv({ status: "accepted" }), teamOwnerId: owner, joinerIsMember: true, ...over })
assert("joined: no session actor -> UNAUTHORIZED", is(authorizePlayerJoinedNotification(joined({ actorUserId: undefined })), "UNAUTHORIZED"))
assert("joined: outsider -> FORBIDDEN", is(authorizePlayerJoinedNotification(joined({ actorUserId: outsider })), "FORBIDDEN"))
assert("joined: owner cannot announce an invitation acceptance -> FORBIDDEN", is(authorizePlayerJoinedNotification(joined({ actorUserId: owner })), "FORBIDDEN"))
assert("joined: applicant cannot announce their own application acceptance -> FORBIDDEN",
  is(authorizePlayerJoinedNotification(joined({ actorUserId: applicant, request: app() })), "FORBIDDEN"))
assert("joined: request not accepted -> FORBIDDEN", is(authorizePlayerJoinedNotification(joined({ request: inv({ status: "pending" }) })), "FORBIDDEN"))
assert("joined: joiner is not a member -> FORBIDDEN", is(authorizePlayerJoinedNotification(joined({ joinerIsMember: false })), "FORBIDDEN"))
assert("joined: unknown request -> FORBIDDEN", is(authorizePlayerJoinedNotification(joined({ request: null })), "FORBIDDEN"))
{
  const r = authorizePlayerJoinedNotification(joined({ clientInput: { teamId: "other", playerName: "<script>", playerUserId: spoof } }))
  assert("joined: invitee who accepted is accepted", r.ok === true)
  assert("joined: owner and joiner come from the database, spoofed values ignored",
    r.ok && r.ownerUserId === owner && r.joinerUserId === invitee)
  const o = authorizePlayerJoinedNotification(joined({ actorUserId: owner, request: app() }))
  assert("joined: owner who accepted the application is accepted", o.ok === true && o.joinerUserId === applicant)
}

// ---------- notifyOwnerMemberLeft ----------
const left = (over = {}) => ({ actorUserId: member, teamOwnerId: owner, currentMemberUserIds: [], ...over })
assert("left: no session actor -> UNAUTHORIZED", is(authorizeMemberLeftNotification(left({ actorUserId: null })), "UNAUTHORIZED"))
assert("left: owner cannot leave -> FORBIDDEN", is(authorizeMemberLeftNotification(left({ actorUserId: owner })), "FORBIDDEN"))
assert("left: still a member (did not leave) -> FORBIDDEN",
  is(authorizeMemberLeftNotification(left({ currentMemberUserIds: [member] })), "FORBIDDEN"))
assert("left: unknown squad -> FORBIDDEN", is(authorizeMemberLeftNotification(left({ teamOwnerId: null })), "FORBIDDEN"))
{
  const r = authorizeMemberLeftNotification(left({ currentMemberUserIds: [invitee], clientInput: { memberUserId: spoof } }))
  assert("left: member who just left is accepted (row already deleted)", r.ok === true)
  assert("left: the leaver is the session actor, spoofed member ignored", r.ok && r.memberUserId === member && r.ownerUserId === owner)
}

// ---------- notifyOwnerSquadRosterComplete ----------
const roster = (over = {}) => ({ actorUserId: owner, teamOwnerId: owner, currentMemberUserIds: [member], rosterComplete: true, ...over })
assert("roster: no session actor -> UNAUTHORIZED", is(authorizeRosterCompleteNotification(roster({ actorUserId: "" })), "UNAUTHORIZED"))
assert("roster: outsider -> FORBIDDEN", is(authorizeRosterCompleteNotification(roster({ actorUserId: outsider })), "FORBIDDEN"))
assert("roster: roster not complete -> FORBIDDEN", is(authorizeRosterCompleteNotification(roster({ rosterComplete: false })), "FORBIDDEN"))
assert("roster: unknown squad -> FORBIDDEN", is(authorizeRosterCompleteNotification(roster({ teamOwnerId: null })), "FORBIDDEN"))
{
  const o = authorizeRosterCompleteNotification(roster())
  assert("roster: owner whose acceptance filled the roster is accepted", o.ok === true && o.ownerUserId === owner)
  const m = authorizeRosterCompleteNotification(roster({ actorUserId: member, clientInput: { ownerUserId: spoof } }))
  assert("roster: member who filled the last slot is accepted; recipient is the database owner",
    m.ok === true && m.ownerUserId === owner)
}

// ---------- notifyOwnerJamListingArchived (cron) ----------
const now = Date.parse("2026-12-08T12:00:00Z")
const ended = { user_id: owner, jam_end_date: "2026-12-01T00:00:00Z" }
assert("archived: unknown squad -> FORBIDDEN", is(authorizeJamListingArchivedNotification({ team: null, nowMs: now }), "FORBIDDEN"))
assert("archived: jam still running -> FORBIDDEN",
  is(authorizeJamListingArchivedNotification({ team: { ...ended, jam_end_date: "2027-01-01T00:00:00Z" }, nowMs: now }), "FORBIDDEN"))
assert("archived: no end date -> FORBIDDEN",
  is(authorizeJamListingArchivedNotification({ team: { ...ended, jam_end_date: null }, nowMs: now }), "FORBIDDEN"))
assert("archived: squad without owner -> FORBIDDEN",
  is(authorizeJamListingArchivedNotification({ team: { jam_end_date: ended.jam_end_date }, nowMs: now }), "FORBIDDEN"))
{
  const r = authorizeJamListingArchivedNotification({ team: ended, nowMs: now, clientInput: { ownerUserId: spoof, teamName: "<b>x</b>" } })
  assert("archived: ended jam accepted, owner comes from the database, spoofed owner ignored", r.ok && r.ownerUserId === owner)
}

if (failed > 0) {
  console.error(`\n${failed} check(s) failed`)
  process.exit(1)
}
console.log("\nall SEC-4 checks passed")