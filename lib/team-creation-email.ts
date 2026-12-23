import { escapeHtml } from "@/lib/mail-template"

export const TEAM_CREATION_FOLLOW_UP_SUBJECT = "Your squad is live: 3 quick steps to fill it"

export type TeamCreationFollowUpInput = {
  teamId: string
  teamName: string
  jamName?: string | null
  engine?: string | null
  language?: string | null
  openRoles?: readonly (string | null | undefined)[] | null
  teamUrl?: string | null
  siteUrl: string
}

export type TeamCreationFollowUpEmail = {
  subject: string
  layoutTitle: string
  contentHtml: string
  text: string
}

/** Long dashes are banned in this email (copy rule); swap them for a plain hyphen. */
function noLongDash(value: string): string {
  return value.replace(/[\u2013\u2014]/g, "-")
}

function clean(value: string | null | undefined): string {
  return noLongDash((value ?? "").replace(/\s+/g, " ").trim())
}

/** Returns the URL only when it is an absolute http(s) URL, else null. */
export function safeHttpUrl(raw: string | null | undefined): string | null {
  const value = (raw ?? "").trim()
  if (!value) return null
  try {
    const url = new URL(value)
    if (url.protocol !== "http:" && url.protocol !== "https:") return null
    if (url.username || url.password) return null
    return url.toString()
  } catch {
    return null
  }
}

function joinRoles(roles: string[]): string {
  if (roles.length <= 1) return roles[0] ?? ""
  return `${roles.slice(0, -1).join(", ")} and ${roles[roles.length - 1]}`
}

const LINK = "color:#0f766e;text-decoration:underline;overflow-wrap:anywhere;word-break:break-word;"
const STEP_LINK =
  "display:inline-block;padding:10px 0;font-size:15px;font-weight:600;line-height:24px;color:#0f766e;text-decoration:underline;text-underline-offset:3px;"
const SNIPPET =
  "background-color:#f9fafb;border-left:3px solid #14b8a6;padding:12px 14px;font-size:14px;line-height:1.55;color:#374151;overflow-wrap:anywhere;word-break:break-word;"
const STEP_TITLE = "margin:0 0 6px 0;font-size:16px;font-weight:700;line-height:1.4;color:#1f2937;"
const STEP_BODY = "margin:0 0 10px 0;font-size:15px;line-height:1.6;color:#4b5563;"
const TABLE = 'role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"'

/**
 * Builds the validated "team creation guide" email (mockup
 * team-creation-guide.html). Every user field is HTML-escaped; header, footer
 * and unsubscribe link come from `getEmailLayout`.
 */
export function buildTeamCreationFollowUpEmail(input: TeamCreationFollowUpInput): TeamCreationFollowUpEmail {
  const siteUrl = safeHttpUrl(input.siteUrl)?.replace(/\/+$/, "") ?? "https://gamejamcrew.com"
  const teamId = encodeURIComponent(clean(input.teamId))
  const fallbackTeamUrl = `${siteUrl}/teams/${teamId}`
  const teamUrl = safeHttpUrl(input.teamUrl) ?? fallbackTeamUrl
  const manageUrl = `${fallbackTeamUrl}/manage`
  const settingsUrl = `${manageUrl}?section=settings`
  const findMembersUrl = `${siteUrl}/find-members`

  const teamName = clean(input.teamName) || "Your squad"
  const jamName = clean(input.jamName)
  const engine = clean(input.engine)
  const language = clean(input.language)
  const roles = (input.openRoles ?? []).map((r) => clean(r)).filter(Boolean)
  const rolesList = roles.join(", ")

  const e = escapeHtml
  const hTeam = e(teamName)
  const hUrl = e(teamUrl)
  const urlLink = `<a href="${hUrl}" style="${LINK}">${hUrl}</a>`

  const intro = jamName
    ? `<strong style="color:#1f2937;">${hTeam}</strong> is now live for <strong style="color:#1f2937;">${e(jamName)}</strong>. Here is a quick guide to get your first applications faster.`
    : `<strong style="color:#1f2937;">${hTeam}</strong> is now live. Here is a quick guide to get your first applications faster.`

  const metaParts = [engine, language, rolesList ? `Looking for: ${rolesList}` : ""].filter(Boolean)
  const metaHtml = metaParts.length
    ? `<p style="margin:0 0 22px 0;font-size:13.5px;line-height:1.5;color:#6b7280;">${metaParts.map(e).join(" &nbsp;&middot;&nbsp; ")}</p>`
    : `<p style="margin:0 0 22px 0;"></p>`

  const step2Roles = rolesList
    ? ` (<strong style="color:#374151;font-weight:600;">${e(rolesList)}</strong>)`
    : ""

  const context = [engine, jamName].filter(Boolean).join(", ")
  const socialPlain = `${roles.length ? `Looking for a ${joinRoles(roles)}` : "Looking for teammates"} for "${teamName}"${context ? ` (${context})` : ""}! Check the squad and apply here:`

  const itchLines = [
    `<strong style="color:#1f2937;">${hTeam}</strong>${jamName ? ` (${e(jamName)})` : ""}`,
    engine || language
      ? [
          engine ? `<strong style="color:#1f2937;">Engine:</strong> ${e(engine)}` : "",
          language ? `<strong style="color:#1f2937;">Language:</strong> ${e(language)}` : "",
        ]
          .filter(Boolean)
          .join(" &nbsp;|&nbsp; ")
      : "",
    rolesList ? `<strong style="color:#1f2937;">Looking for:</strong> ${e(rolesList)}` : "",
    `<strong style="color:#1f2937;">Apply:</strong> ${urlLink}`,
  ].filter(Boolean)

  const contentHtml = `
      <table ${TABLE}><tr><td style="padding:0;">
        <p style="margin:0 0 10px 0;font-size:15px;line-height:1.6;color:#374151;">${intro}</p>
        ${metaHtml}
      </td></tr></table>
      <table ${TABLE}><tr><td style="padding:20px 0;border-top:1px solid #e5e7eb;">
        <p style="${STEP_TITLE}"><span style="color:#14b8a6;margin-right:6px;">1.</span>Complete your listing</p>
        <p style="${STEP_BODY}">Add a short pitch (game idea, scope, vibe), double-check your engine and open roles, and paste your Discord server link so new teammates can jump in right away.</p>
        <a href="${e(settingsUrl)}" style="${STEP_LINK}">Edit your squad settings &rarr;</a>
      </td></tr></table>
      <table ${TABLE}><tr><td style="padding:20px 0;border-top:1px solid #e5e7eb;">
        <p style="${STEP_TITLE}"><span style="color:#14b8a6;margin-right:6px;">2.</span>Invite jammers on GameJamCrew</p>
        <p style="${STEP_BODY}">Browse jammers looking for a team and send direct invites for the roles you still need${step2Roles}.</p>
        <a href="${e(findMembersUrl)}" style="${STEP_LINK}">Browse Members &rarr;</a>
      </td></tr></table>
      <table ${TABLE}><tr><td style="padding:20px 0 8px 0;border-top:1px solid #e5e7eb;">
        <p style="${STEP_TITLE}"><span style="color:#14b8a6;margin-right:6px;">3.</span>Share your listing outside GameJamCrew</p>
        <p style="margin:0 0 8px 0;font-size:15px;line-height:1.6;color:#4b5563;">Anyone can open your public squad page, <strong style="color:#1f2937;font-weight:600;">even without a GameJamCrew account</strong>:</p>
        <p style="margin:0 0 18px 0;font-size:14.5px;line-height:1.5;overflow-wrap:anywhere;word-break:break-word;"><a href="${hUrl}" style="display:inline-block;padding:8px 0;font-weight:600;${LINK}">${hUrl}</a></p>
        <p style="margin:0 0 6px 0;font-size:13.5px;font-weight:700;color:#1f2937;">Discord, X, Bluesky or Reddit (ready to paste)</p>
        <table ${TABLE} style="margin:0 0 18px 0;"><tr><td style="${SNIPPET}">${e(socialPlain)} ${urlLink}</td></tr></table>
        <p style="margin:0 0 6px 0;font-size:13.5px;font-weight:700;color:#1f2937;">itch.io (Community / "Looking for team")</p>
        <p style="margin:0 0 10px 0;font-size:14px;line-height:1.55;color:#4b5563;">Post in your jam's Community thread with your engine, language, open roles, and link so candidates apply in one place instead of getting lost in long replies:</p>
        <table ${TABLE} style="margin:0 0 6px 0;"><tr><td style="${SNIPPET}line-height:1.6;">${itchLines.join("<br>")}</td></tr></table>
      </td></tr></table>
      <table ${TABLE}><tr><td align="center" style="padding:24px 0 20px 0;">
        <a href="${hUrl}" style="display:inline-block;background-color:#14b8a6;color:#ffffff;font-size:15px;font-weight:700;line-height:20px;text-decoration:none;border-radius:8px;padding:13px 26px;">Open &amp; Share Your Squad</a>
      </td></tr></table>
      <table ${TABLE}><tr><td style="padding:0;text-align:center;">
        <p style="margin:0 0 10px 0;font-size:14px;line-height:1.55;color:#6b7280;">Manage applications anytime from your <a href="${e(manageUrl)}" style="color:#0f766e;text-decoration:underline;font-weight:500;">squad management page</a>.</p>
        <p style="margin:0;font-size:14px;line-height:1.5;color:#6b7280;">The GameJamCrew team</p>
      </td></tr></table>
    `

  const text = [
    TEAM_CREATION_FOLLOW_UP_SUBJECT,
    "",
    jamName ? `${teamName} is now live for ${jamName}.` : `${teamName} is now live.`,
    metaParts.join(" | "),
    "",
    "1. Complete your listing",
    `Edit your squad settings: ${settingsUrl}`,
    "",
    "2. Invite jammers on GameJamCrew",
    `Browse Members: ${findMembersUrl}`,
    "",
    "3. Share your listing outside GameJamCrew",
    `${socialPlain} ${teamUrl}`,
    "",
    `Manage applications: ${manageUrl}`,
    "The GameJamCrew team",
  ]
    .filter((line, i, all) => !(line === "" && all[i - 1] === ""))
    .join("\n")

  return {
    subject: TEAM_CREATION_FOLLOW_UP_SUBJECT,
    layoutTitle: TEAM_CREATION_FOLLOW_UP_SUBJECT,
    contentHtml: noLongDash(contentHtml),
    text: noLongDash(text),
  }
}
