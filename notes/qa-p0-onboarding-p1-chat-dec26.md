# QA P0 onboarding + P1 chat live updates (26 Dec 2026)

Branch: `cursor/fix-onboarding-chat-live-a8ba` from `master` (`2283a47`).
Preview only. Do not merge without explicit approval.
No production or staging database migration was applied.
No `.env*` files or secrets were read.

## 1. P0: new accounts cannot finish onboarding

Cause, verified on production catalog `loegnuaklxacxfkjcvdr` (read-only):

- `authenticated` has no SELECT on `profiles.onboarding_step` or `profiles.availability`.
- `readExistingProfileForOnboarding` selected both columns with the user session.
- Postgres returns `42501`. The fallback select still requested `availability`, so it failed too.
- `saveOnboardingStep` then returned `Could not load your profile. Please try again.` (`UNKNOWN`).
- Signed-in routes keep redirecting unfinished accounts to `/create-profile`.

QA hypothesis confirmed. Staging `adtczdgkcaaiveanjlqm` has the same missing grants.

Fix (least privilege, no GRANT change):

- User-session select now asks only for columns `authenticated` can read.
- The caller's own `onboarding_step` and `availability` are read with the service role, filtered by `userId`, same pattern as gamification private stats.
- Other people's `availability` stays hidden. No broad SELECT was added on `profiles`.

Migration: none. Preview can be tested as soon as the deployment is up, provided Preview has `SUPABASE_SERVICE_ROLE_KEY` (already required for XP and mail helpers).

## Other signed-in reads of ungranted profile columns

Production columns without `authenticated` SELECT: `availability`, `created_at`, `daily_login_streak`, `discord_username`, `email_matching_announcements`, `email_team_activity`, `invitations_sent_count`, `last_chat_email_sent`, `last_daily_xp_at`, `launch_jam_announcement_sent_at`, `level`, `onboarding_step`, `role_stats`.

These signed-in paths already avoid a failing user-session select, or only fall back if a dedicated path is missing:

- Gamification private stats: service role, own row (`lib/gamification-snapshot.ts`, `lib/gamification.ts`).
- Email preferences: owner RPC `get_my_email_preferences()`. Fallback select of the email columns would fail with `42501` only if that RPC disappeared.
- Discord handle: `profile_discord_usernames` then `get_visible_discord_usernames()`. Fallback select of `profiles.discord_username` would fail with `42501` only if the side table and RPC were both missing.
- Chat email throttle (`last_chat_email_sent`): service role.

No other signed-in flow currently selects `onboarding_step` or `availability` from `profiles` with the user session. Those fallbacks were left unchanged.

## 2. P1: squad chat does not show new messages until reload

Cause:

- The squad page mounts two `TeamChat` trees at once (desktop column and mobile tab). CSS hides one, both stay mounted.
- Both subscribed to the same Realtime topic `team-chat-<teamId>`.
- The browser client is a singleton, so the second instance reused the same channel and added a second `postgres_changes` binding.
- On join ack, client binding count no longer matched the server, the channel unsubscribed (`mismatch between server and client bindings for postgres changes`).
- Inserts still succeeded. History appeared after reload. The recipient could still see a Realtime frame, but the UI handler was gone.
- The sender also waited only on Realtime, so their own message stayed invisible too.

Fix:

- Each `TeamChat` instance uses a unique topic (`team-chat-<teamId>-<instanceId>`).
- After a successful insert, the sender appends the returned row immediately.
- Incoming rows are appended immediately, then profile fields are hydrated.
- Messages are deduped by id, including when Realtime and the local insert both arrive.
- Initial history load merges with messages that arrived during the fetch.
- Unread increments are deduped by message id because both chat instances can receive the same insert.

Migration: none.

## How to verify on the preview

Onboarding:

1. Create a new account on the preview.
2. Open `/create-profile`. Step 1, Save and continue, must advance with no `Could not load your profile` error.
3. Finish Role, Skills, Availability, and Review.
4. Confirm the account reaches the signed-in app and is no longer forced back to `/create-profile`.
5. Optional: reload mid-onboarding and confirm the saved step is restored.

Chat:

1. Sign in as two squad members in two browsers.
2. Send a message with the button, then another with Enter.
3. Both sides must show each new message without reload, once only.
4. Reload and confirm history is unchanged, with no duplicates.

## Checks

Run from the repo root:

- `node scripts/test-qa-p0-onboarding-p1-chat.mjs`
- `node scripts/test-onboarding-progressive.mjs`
- existing `scripts/test-*.mjs` suite
- `npx tsc --noEmit`
- `npm run lint`
- `npm run lint:icons`
