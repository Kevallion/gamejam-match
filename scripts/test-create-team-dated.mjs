import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import {
  dateInputToUtcEnd,
  dateInputToUtcStart,
  endOfUtcCalendarDayIso,
} from "../lib/jam-date-utc.ts"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")

const actionSource = readFileSync(join(root, "app/actions/create-team-actions.ts"), "utf8")
const formSource = readFileSync(join(root, "components/create-team-form.tsx"), "utf8")
const schemaSource = readFileSync(join(root, "lib/team-listing-schema.ts"), "utf8")
const listingDates = readFileSync(join(root, "lib/jam-listing-dates.ts"), "utf8")
const announcement = readFileSync(join(root, "components/team-announcement-public.tsx"), "utf8")
const jammer = readFileSync(join(root, "app/(app)/jammer/[userId]/page.tsx"), "utf8")
const manage = readFileSync(join(root, "app/(app)/teams/[id]/manage/manage-client.tsx"), "utf8")

const requiredSnippets = [
  [actionSource, "create-team-actions.ts", "function resolvedJamDates"],
  [actionSource, "create-team-actions.ts", "normalizeJamListingDates"],
  [actionSource, "create-team-actions.ts", "expiresAt: defaultTeamExpiresAtIso(result.end)"],
  [actionSource, "create-team-actions.ts", "expires_at: jamDates.expiresAt"],
  [actionSource, "create-team-actions.ts", "const teamId = crypto.randomUUID()"],
  [actionSource, "create-team-actions.ts", 'supabase.from("teams").insert([{ ...teamData, ...extra }])'],
  [listingDates, "jam-listing-dates.ts", "endOfUtcCalendarDayIso(jamEndIso)"],
  [listingDates, "jam-listing-dates.ts", "dateInputToUtcStart(startYmd)"],
  [formSource, "create-team-form.tsx", "jamStartDate: jamYmd ? dateInputToUtcStart(jamYmd.start) : undefined"],
  [formSource, "create-team-form.tsx", "jamEndDate: jamYmd ? dateInputToUtcEnd(jamYmd.end) : undefined"],
  [formSource, "create-team-form.tsx", "navigateAfterServerAction(hrefAfterSuccessfulTeamCreate"],
  [formSource, "create-team-form.tsx", "validateOptionalJamRange"],
  [schemaSource, "team-listing-schema.ts", "jamStartDate: optionalIsoTimestamp"],
  [schemaSource, "team-listing-schema.ts", "jamEndDate: optionalIsoTimestamp"],
  [schemaSource, "team-listing-schema.ts", "refineJamListingDates(data, ctx)"],
  [announcement, "team-announcement-public.tsx", "jamStartDate={team.jamStartDate ?? null}"],
  [announcement, "team-announcement-public.tsx", "jamEndDate={team.jamEndDate ?? null}"],
  [jammer, "jammer/[userId]/page.tsx", "formatListingDatesLabel(team.jam_start_date, team.jam_end_date, team.created_at)"],
  [jammer, "jammer/[userId]/page.tsx", "formatJamCalendarDate(team.jam_end_date)"],
  [jammer, "jammer/[userId]/page.tsx", "fetchPublicProfileDisplays"],
  [manage, "teams/[id]/manage/manage-client.tsx", "computeRenewedJamEndIso"],
  [manage, "teams/[id]/manage/manage-client.tsx", "endOfUtcCalendarDayIso(newEnd)"],
  [manage, "teams/[id]/manage/manage-client.tsx", "expires_at: newExpiresAt"],
  [manage, "teams/[id]/manage/manage-client.tsx", "validateOptionalJamYmd"],
]

for (const [source, file, snippet] of requiredSnippets) {
  if (!source.includes(snippet)) {
    console.error(`FAIL source drift: ${file} is missing ${JSON.stringify(snippet)}`)
    process.exit(1)
  }
}

const start = dateInputToUtcStart("2026-12-01")
const end = dateInputToUtcEnd("2026-12-08")

const cases = [
  {
    name: "dated publish payload stores start and end at 12:00 UTC",
    fn: () => start === "2026-12-01T12:00:00.000Z" && end === "2026-12-08T12:00:00.000Z",
  },
  {
    name: "schema keeps optional jam dates and refineJamListingDates",
    fn: () =>
      schemaSource.includes("optionalIsoTimestamp") &&
      schemaSource.includes("refineJamListingDates") &&
      actionSource.includes("normalizeJamListingDates"),
  },
  {
    name: "createTeam sets expires_at to the end of the UTC calendar day, not noon",
    fn: () =>
      endOfUtcCalendarDayIso(end) === "2026-12-08T23:59:59.999Z" &&
      listingDates.includes("endOfUtcCalendarDayIso(jamEndIso)") &&
      actionSource.includes("expires_at: jamDates.expiresAt") &&
      !actionSource.includes("expires_at: jamEndIso"),
  },
  {
    name: "createTeam still inserts without PostgREST return=representation",
    fn: () =>
      actionSource.includes('supabase.from("teams").insert([{ ...teamData, ...extra }])') &&
      !actionSource.includes(".insert([{ ...teamData, ...extra }]).select(") &&
      !actionSource.includes(".insert([teamData]).select(") &&
      actionSource.includes("const teamId = crypto.randomUUID()"),
  },
  {
    name: "dated and undated publishes share the HOTFIX-2 success navigation helper",
    fn: () => formSource.includes("navigateAfterServerAction(hrefAfterSuccessfulTeamCreate"),
  },
]

let failed = 0
for (const c of cases) {
  if (!c.fn()) {
    console.error(`FAIL ${c.name}`)
    failed += 1
  } else {
    console.log(`PASS ${c.name}`)
  }
}

if (failed > 0) {
  console.error(`${failed} test(s) failed`)
  process.exit(1)
}

console.log(`${cases.length} tests passed`)
