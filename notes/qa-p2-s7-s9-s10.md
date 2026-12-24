# QA P2-2 to P2-7 Hardening (S7 / S9 / S10)

Branch: `fix/qa-p2-s7-s9-s10` (based on `origin/master` `beb8757`).
Migration: `supabase/migrations/20261224190500_qa_p2_s7_s9_s10_hardening.sql`.

## Changes Summary

### P2-2: DB constraint on `team_tasks.assignee_id`
- Added `public.enforce_team_task_assignee()` (`SECURITY DEFINER`, `SET search_path = ''`, fully qualified `public.*`) with `BEFORE INSERT OR UPDATE OF team_id, assignee_id` trigger `trg_team_tasks_check_assignee` on `public.team_tasks`.
- Rejects any non-null `assignee_id` that is neither `public.teams.user_id` nor present in `public.team_members` for `NEW.team_id` (`ERRCODE = 'check_violation'`, message: `Assignee must belong to this squad.`).

### P2-3: Atomic `jam-reminders` cron + lock `reminded_*_at`
- `app/api/cron/jam-reminders/route.ts`: for both 1-day (`reminded_1d_at`) and 7-day (`reminded_7d_at`) reminders, the cron now reserves the row atomically FIRST via `UPDATE jam_bookmarks SET reminded_*_at = nowIso WHERE id = row.id AND reminded_*_at IS NULL` with `.select("id").maybeSingle()`.
- Notifications are inserted only when the reservation returns the row. Semantics are at-most-once across concurrent runs (if notification insert fails after reservation, the sanitized error `{ code, message }` is logged server-side and no duplicate burst is sent).
- DB trigger `trg_jam_bookmarks_protect_reminded_at` (`public.protect_jam_bookmark_reminder_timestamps()`) forces `reminded_7d_at` and `reminded_1d_at` to `NULL` on `INSERT` and preserves `OLD.reminded_*_at` on `UPDATE` whenever `current_user = 'authenticated'` or `request.jwt.claim.role = 'authenticated'`, while allowing `service_role` / `postgres` to write them freely.

### P2-4: Row caps / quotas
- Added `BEFORE INSERT` triggers using `pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(...))` so concurrent inserts cannot race past the cap:
  - `public.team_tasks`: **200** rows per `team_id` (`MAX_TEAM_TASKS = 200`)
  - `public.team_notes`: **50** rows per `team_id` (`MAX_TEAM_NOTES = 50`)
  - `public.team_links`: **50** rows per `team_id` (`MAX_TEAM_LINKS = 50`)
  - `public.jam_bookmarks`: **200** rows per `user_id` (`MAX_JAM_BOOKMARKS = 200`)
- Each trigger raises `ERRCODE = 'check_violation'` (`23514`) with a clear English message. Server actions map `23514` quota errors to the matching user-facing copy.

### P2-5: Security hardening
- `ALTER FUNCTION public.is_team_owner_or_member(uuid) SET search_path = public, pg_temp;`
- `REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.team_tasks, public.team_notes, public.team_links, public.jam_bookmarks FROM authenticated, anon, public;`
- `REVOKE UPDATE ON TABLE public.team_links FROM authenticated, anon, public;` (removes Supabase default `UPDATE` grant on `team_links`).
- Constant-time `CRON_SECRET` comparison via `node:crypto` `timingSafeEqual` (checking UTF-8 byte lengths first) in `lib/cron-auth.ts` (`isValidCronAuthHeader` + upgraded `isCronRequestAuthorized`), wired into `app/api/cron/jam-reminders/route.ts` and `app/api/cron/refresh-upcoming-jams/route.ts` (and used by existing `sync-itch-jams` and `import-jam` routes).
- `requireTeamMember` in `app/actions/team-workspace-actions.ts` returns a single neutral error (`"Squad not found or access denied."`) for both unknown squads and non-members.

### P2-6: GDPR `/privacy` update
- Updated `app/(site)/privacy/page.tsx` in natural English (zero em-dashes, zero en-dashes, zero `Sparkles`) to document:
  - **Private squad workspace** (tasks, notes, shared links visible only to squad owner/members; deleted automatically with the squad; author/assignee references cleared on account deletion).
  - **Saved jams and reminders** (title, link, dates, 7d/1d preferences, sent timestamps; deleted immediately on unbookmark or on account deletion).

### P2-7: Sanitized server action errors
- `app/actions/team-workspace-actions.ts` and `app/actions/jam-bookmark-actions.ts` no longer return raw Supabase `error.message` to clients. All DB errors are logged server-side with `{ code, message }` only and mapped to clean English messages.

## Verification

### Staging (`adtczdgkcaaiveanjlqm`)
- Applied `qa_p2_s7_s9_s10_hardening` migration on staging ONLY.
- Verified `is_team_owner_or_member(uuid)` `proconfig = ["search_path=public, pg_temp"]`.
- Verified grants: `authenticated` has `SELECT, INSERT, UPDATE, DELETE` on `team_tasks`, `team_notes`, `jam_bookmarks`, and `SELECT, INSERT, DELETE` (no `UPDATE`) on `team_links`; `TRUNCATE, REFERENCES, TRIGGER` revoked from `authenticated`, `anon`, `public`.
- Transactional rollback test (`RAISE EXCEPTION 'QA_P2_OK'`, 0 rows persisted, 0 XP changed):
  - P2-2: outsider `assignee_id` blocked with `23514` on both `INSERT` and `UPDATE`; owner `assignee_id` allowed.
  - P2-3: `authenticated` `INSERT` spoofing `reminded_*_at` forced to `NULL`; `service_role` `UPDATE` succeeded; `authenticated` `UPDATE` trying to reset `reminded_1d_at = NULL` preserved the timestamp while updating `reminder_1d = false`.
  - P2-4: `team_notes` allowed up to 50 rows and blocked the 51st with `23514`.

### Production (`loegnuaklxacxfkjcvdr`)
- Read-only check confirmed prod is untouched (latest migration remains `20261224063337_s10_squad_workspace`).
- **Deployment order note:** apply `20261224190500_qa_p2_s7_s9_s10_hardening.sql` to prod when explicitly approved; app code is backward-compatible before and after the migration.

### Local Checks
- `node scripts/test-qa-p2-s7-s9-s10.mjs`: 9/9 PASS
- `node scripts/test-s7-s9-s10-back.mjs`: 12/12 PASS
- `node scripts/test-s8-style-back.mjs`: 12/12 PASS
- `node scripts/test-jam-covers-sync.mjs`: 12/12 PASS
- `npx eslint` on all 10 touched/new files: 0 errors, 0 warnings
- `npx next build --webpack`: PASS (32/32 static pages)
- `npx tsc --noEmit`: 0 errors
