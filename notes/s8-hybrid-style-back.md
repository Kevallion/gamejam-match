# S8-HYBRID-BACK: squad listing customization (backend)

Branch `feat/s8-hybrid-style-back` from `origin/master` `29f880f`. Local commit only: not pushed, no PR, worktree kept.

## Migration

- File: `supabase/migrations/20261223222345_s8_listing_customization.sql` (idempotent).
  - `card_style text NOT NULL DEFAULT 'banner'`, CHECK `teams_card_style_check` (`banner`, `minimal`).
  - `accent_color text NOT NULL DEFAULT 'teal'`, CHECK `teams_accent_color_check` (`teal`, `lavender`, `amber`, `rose`, `sky`, `neutral`).
  - `listing_tags text[] NOT NULL DEFAULT '{}'`, CHECK `teams_listing_tags_max_check` (`cardinality(listing_tags) <= 4`), CHECK `teams_listing_tags_allowlist_check` (10 slugs; also rejects NULL elements via `array_position(listing_tags, NULL) IS NULL`, which `<@` alone would let through).
  - `GRANT SELECT (card_style, accent_color, listing_tags) ON TABLE public.teams TO anon, authenticated` (S7 per-column grants).
- Applied on **staging `adtczdgkcaaiveanjlqm` only**, recorded version `20261223222345 s8_listing_customization` (23 Dec 2026, 23:23 Paris time, UTC+1).
- Verified on staging: 3 columns with the defaults above, the 4 CHECK constraints, SELECT = true for anon and authenticated on all 3 columns, 3/3 existing rows at `banner` / `teal` / `{}`.
- **Prod `loegnuaklxacxfkjcvdr` untouched** (read-only check: none of the 3 columns, no `s8_listing_customization` migration).

## Field names for Sentinelle

| Client input (camelCase, Zod) | DB column / `TeamRow` (snake_case) | Allowed values | Default |
|---|---|---|---|
| `cardStyle?` | `card_style` | `"banner"`, `"minimal"` | `"banner"` |
| `accentColor?` | `accent_color` | `"teal"`, `"lavender"`, `"amber"`, `"rose"`, `"sky"`, `"neutral"` | `"teal"` |
| `listingTags?` | `listing_tags` | array of slugs below, max 4 unique | `[]` |

- Tag slugs and labels (`LISTING_TAG_LABELS`): `2d` 2D, `3d` 3D, `pixel-art` Pixel Art, `cozy` Cozy, `horror` Horror, `narrative` Narrative, `puzzle` Puzzle, `beginner-friendly` Beginner-friendly, `voice-chat` Voice chat, `async-friendly` Async-friendly.
- `listingTags`: duplicates are removed keeping the first occurrence, then the limit is checked. `["cozy","2d","cozy","puzzle","horror"]` becomes `["cozy","2d","puzzle","horror"]` (accepted); 5 distinct tags are rejected with "Choose up to 4 listing tags."; any value outside the allowlist is rejected ("Unknown listing tag. Pick tags from the list."). No free text.
- `""` and `null` are treated as "not provided".

## Code

- `lib/team-style-schema.ts`: `CARD_STYLES`, `DEFAULT_CARD_STYLE`, `ACCENT_COLORS`, `DEFAULT_ACCENT_COLOR`, `LISTING_TAG_SLUGS`, `LISTING_TAG_LABELS`, `MAX_LISTING_TAGS`, `TEAM_STYLE_COLUMNS`, `teamStyleFields`, `normalizeTeamStyle` (create: all three columns, defaults when omitted), `buildTeamStylePatch` (update: only provided fields). `lib/team-cover-schema.ts` unchanged.
- `lib/team-listing-schema.ts`: `teamStyleFields` added to `createTeamFormSchema` and `updateTeamJamListingSchema`; `teamCoverFields` kept.
- `app/actions/create-team-actions.ts`:
  - `createTeam` always writes `card_style`, `accent_color`, `listing_tags` (defaults `banner` / `teal` / `[]`).
  - `updateTeamJamListing` writes only the style fields present in the input, so omitted fields keep their stored value.
  - Existing `cover_mode` / `game_genre` handling unchanged.
  - Fallback: if the DB does not have the style columns yet, the write is retried without them (then without the cover columns if needed).
- Reads: `card_style, accent_color, listing_tags` added to `TEAMS_READABLE_COLUMNS` (`lib/team-discord.ts`) and `TEAMS_PUBLIC_COLUMNS` (`lib/teams-public.ts`).
- Types: optional `card_style`, `accent_color`, `listing_tags` on `TeamRow` (`lib/db-types.ts`).
- Moderation: tags are a strict allowlist of slugs, no free text, so no extra text moderation is needed.

## Warning: migration order

`TEAMS_READABLE_COLUMNS` and `TEAMS_PUBLIC_COLUMNS` now select the new columns. **The prod migration `s8_listing_customization` must be applied BEFORE this branch is merged into `master` / deployed**, otherwise prod team reads fail with `42703` (column does not exist). Writes have a fallback; reads do not.

## Out of scope

- UI cards and forms (`components/**`): Sentinelle's front ticket.
- LFG availability posts: not touched; adding the same customization there would need a separate migration and schema.

## Verification

- `node scripts/test-s8-style-back.mjs`: 12/12 pass.
- `node scripts/test-batch-back-1.mjs`: 23/23 pass.
- `eslint` on touched files: 0 errors. `tsc --noEmit`: 0 errors. `next build --webpack` (placeholder env in process only): pass.
- No change to `components/**`, `public/art/**`, `lib/v4-art.ts`.
