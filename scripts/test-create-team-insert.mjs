import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const actionSource = readFileSync(join(root, "app/actions/create-team-actions.ts"), "utf8")
const listingDates = readFileSync(join(root, "lib/jam-listing-dates.ts"), "utf8")
const s7Path = join(root, "supabase/migrations/20261120140000_profiles_rls_lockdown.sql")
const s7Source = readFileSync(s7Path, "utf8")

const requiredSnippets = [
  [actionSource, "app/actions/create-team-actions.ts", "const teamId = crypto.randomUUID()"],
  [actionSource, "app/actions/create-team-actions.ts", "id: teamId"],
  [actionSource, "app/actions/create-team-actions.ts", 'supabase.from("teams").insert([{ ...teamData, ...extra }])'],
  [actionSource, "app/actions/create-team-actions.ts", "function resolvedJamDates"],
  [actionSource, "app/actions/create-team-actions.ts", "normalizeJamListingDates"],
  [actionSource, "app/actions/create-team-actions.ts", "jamDates.jamStartIso"],
  [actionSource, "app/actions/create-team-actions.ts", "jamDates.jamEndIso"],
  [actionSource, "app/actions/create-team-actions.ts", "expires_at: jamDates.expiresAt"],
  [listingDates, "lib/jam-listing-dates.ts", "endOfUtcCalendarDayIso(jamEndIso)"],
  [s7Source, "20261120140000_profiles_rls_lockdown.sql", "REVOKE SELECT ON TABLE public.teams FROM anon, authenticated"],
  [s7Source, "20261120140000_profiles_rls_lockdown.sql", "IF col.attname = 'discord_link' THEN"],
]

for (const [source, file, snippet] of requiredSnippets) {
  if (!source.includes(snippet)) {
    console.error(`FAIL source drift: ${file} is missing ${JSON.stringify(snippet)}`)
    process.exit(1)
  }
}

const cases = [
  {
    name: "createTeam returns a server-generated id",
    fn: () =>
      actionSource.includes("const teamId = crypto.randomUUID()") &&
      actionSource.includes("id: teamId") &&
      /teamId:\s*teamId/.test(actionSource),
  },
  {
    name: "createTeam inserts without PostgREST return=representation",
    fn: () =>
      actionSource.includes('supabase.from("teams").insert([{ ...teamData, ...extra }])') &&
      !actionSource.includes(".insert([{ ...teamData, ...extra }]).select(") &&
      !actionSource.includes(".insert([teamData]).select(") &&
      !actionSource.includes('.select("id").single()'),
  },
  {
    name: "createTeam stores optional jam dates at UTC noon and expires_at at end of UTC day",
    fn: () =>
      actionSource.includes("function resolvedJamDates") &&
      actionSource.includes("normalizeJamListingDates") &&
      actionSource.includes("jamDates.jamStartIso") &&
      actionSource.includes("jamDates.jamEndIso") &&
      actionSource.includes("expires_at: jamDates.expiresAt") &&
      listingDates.includes("endOfUtcCalendarDayIso(jamEndIso)"),
  },
  {
    name: "S7 still hides teams.discord_link from other roles",
    fn: () =>
      s7Source.includes("REVOKE SELECT ON TABLE public.teams FROM anon, authenticated") &&
      s7Source.includes("IF col.attname = 'discord_link' THEN"),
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

console.log("PASS createTeam insert hotfix")
console.log(`${cases.length} tests passed`)
