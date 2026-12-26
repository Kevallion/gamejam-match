# Deferred technical fixes (26 Dec 2026)

Branch: `cursor/deferred-tech-fixes-623b` from current `master`.
Preview only. Do not merge without explicit approval.
No production or live database migration was applied.
No `.env*` files or secrets were read.

## 1. Atomic kick

Manage no longer deletes `team_members` in the browser. `kickTeamMember` checks the session and squad owner, then calls `kick_team_member`. That SQL function locks the squad row, deletes the membership, and marks that jammer applications `rejected` in one transaction. The kick notice is sent only after the transaction succeeds.

If the RPC is not in the schema cache yet, the action falls back to a server-side delete then update so preview keeps working before the owner applies the migration.

## 2. Invite capacity race on accept

`acceptJoinApplication` still checks the session and owner, then calls `accept_join_application`. The SQL function locks the join request and the squad row (`FOR UPDATE`), recounts filled seats, inserts the member, and marks the request accepted in one transaction. Concurrent accepts for the same squad wait on that lock.

The same missing-RPC fallback keeps the previous count-then-insert path until the migration is applied.

## 3. Collision-safe jam identity

URL imports no longer upsert on a 32-bit slug hash. `external_jams.slug` is the unique natural key. Lookups use slug, then canonical URL, then the legacy hash only when the stored URL belongs to the same jam. Existing `itch_id` and UUID values stay unchanged, so current jam links keep working.

`itch_id` is widened to `bigint`. When the legacy hash is free it is reused. When it belongs to another jam, a 52-bit SHA-256 digest is stored. JSON sync still prefers the real itch.io id, and will not overwrite a different jam that happens to share that number.

## 4. RESEND_API_KEY in Vercel Preview

This is an environment setting. `RESEND_API_KEY` is present for Production and Development, and absent for Preview. The app already skips mail when the key is missing: `deliverEmail` returns `false`, logs `[mail] RESEND_API_KEY not configured, email not sent.`, and does not construct the Resend client. No key was added, copied, or revealed.

Owner action: add `RESEND_API_KEY` to the Vercel Preview environment if preview deployments should send mail.

## Migration

File: `supabase/migrations/20261226160000_atomic_kick_accept_jam_slug.sql`

Not applied to production `loegnuaklxacxfkjcvdr`. The full SQL was executed on staging `adtczdgkcaaiveanjlqm` inside a transaction and rolled back. After rollback, staging still has `itch_id integer`, no `slug` column, and neither new RPC.

## Compatibility

- Existing squad `jam_id` UUID links are unchanged.
- Existing stored `itch_id` values are unchanged.
- Kick and accept keep the same user-facing success path after the migration.
- Until the owner applies the SQL, preview uses the fallbacks above.
