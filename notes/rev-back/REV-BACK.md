# REV-BACK — Discord link delay, notification burst, avatar choice backend

Date: 7 December 2026 (Europe/Paris)
Branch: `rev-back` (worktree `E:\wislo\Documents\GitHub\gamejam-match-revback`)
Base: `origin/ds20-preview` at the worktree creation point (later merged into the latest `ds20-preview`).
Ticket: Wisllor review, relayed by Capitaine (7/12 9:48). No migration applied, no staging/prod writes, nothing on master/prod.

## 1. Discord link delay

### Cause (with evidence)

After a save, the manage page wrote the invite with a **client-side** `upsertTeamDiscordLink` (`lib/team-discord.ts` 71–94) from `handleDiscordSubmit` in `app/(app)/teams/[id]/manage/page.tsx` (previously ~658–676). That path:

- did **not** call `revalidatePath` or `router.refresh()` (repo-wide, the only `revalidatePath` was in profile settings; the Discord save had none);
- only updated local React state on the manage page.

The dashboard loads squads (including `team_discord_links(discord_link)`) **once on mount** (`components/dashboard-client.tsx` 830–844 and 1054–1057). The squad page loads the invite in a `useEffect` that depends only on `teamId` (`app/(app)/teams/[id]/team-page-client.tsx`, load effect ~327). Navigating back to `/dashboard` or `/teams/[id]` can reuse a cached App Router payload / client tree, so the previous `discord_link` stays on screen until a later remount or full reload — which matches “the new link took a long time to appear.”

`get_team_discord_link` is `STABLE` (`supabase/migrations/20261120140000_profiles_rls_lockdown.sql` 220–223) but the app calls it with `supabase.rpc` (POST), so HTTP caching of the RPC is unlikely to be the main cause. The missing revalidation after a client upsert is the evidenced one.

### Fix

- New server action `updateTeamDiscordLink` in `app/actions/team-discord-actions.ts`: session auth, owner check, compare the current link, upsert, then `revalidatePath("/dashboard")`, `revalidatePath("/teams/[id]")`, and `revalidatePath("/teams/[id]/manage")`.
- Manage page calls that action, then `router.refresh()`, and updates local state from the result.
- Squad page also refetches the invite on `focus` / `pageshow` / `visibilitychange` so a tab that stayed open picks up the new link immediately.

No navigation UI files were edited. Sentinelle’s ds20 worktree was not touched.

## 2. “discord updated” notification burst

### Cause

There is **no** database trigger on `team_discord_links` or `notifications` (checked in the repo and via a read-only catalog query on staging). The burst comes from the app:

- `notifyTeamDiscordUpdated` (`app/actions/team-actions.ts`) inserted one row per owner+member, **including the editor**, with **no `sender_id`**.
- The feed does not treat `discord_updated` as a system event (`lib/notifications-enriched.ts`). With `sender_id` missing, `deriveNotificationActorUserId` returns null, `avatar_url` is null, and `UserAvatar` falls back to DiceBear seeded by a **display name**. The name is parsed from the message (squad name) or falls back to `"Jammer"`, so a burst can show **different avatars**.
- There was no insert-level dedupe, so a double submit / retry could insert the same event several times for the same member.

### Fix (no migration applied)

- Notify **only when the invite actually changed** (`shouldNotifyDiscordLinkChange`); do not notify when the link is cleared.
- Recipients are the owner and members, **except the editor** (they already get the “Discord link updated” toast).
- Each inserted row sets `sender_id` to the editor.
- Skip recipients who already received the same `discord_updated` message for that squad in the last 30 seconds (double-submit guard).
- Feed-level `dedupeDiscordUpdatedFeed` keeps a single `discord_updated` per squad (newest wins).

**Avatar rule (documented for Sentinelle):** always use the **author’s** (editor’s) avatar, via `sender_id`. This matches other member-initiated events such as team chat, and stays consistent for every recipient of one edit. Squads have no dedicated image field, so a “squad avatar” would only be a generated fallback from the team name.

No unique index / trigger migration was required for this app-level fix. None was written, and none was applied.

## 3. Profile avatar choice (backend) — contract for Sentinelle

Today, if `profiles.avatar_url` is empty (no Discord/Google photo), `UserAvatar` generates a DiceBear image from the display name (`components/user-avatar.tsx`). A curated list already exists in `lib/avatar-gallery.ts` (`AVATAR_GALLERY` + `getRandomAvatarGallery`).

### API (no schema change; uses existing `profiles.avatar_url`)

1. **List (client-safe):** `listProfileAvatarOptions()` from `@/lib/avatar-gallery`  
   Returns `{ id, url }[]` — the curated DiceBear gallery (adventurer, lorelei, avataaars, background `d1d4f9`).

2. **List (session):** `getProfileAvatarOptions()` in `app/actions/profile-avatar-actions.ts`  
   - Auth: `supabase.auth.getUser()` only.  
   - Success: `{ success: true, options: { id, url }[] }`  
   - Failure: `{ success: false, error, code: "UNAUTHORIZED" }`

3. **Save:** `saveProfileAvatarChoice(avatarUrl: string)` in the same file  
   - Auth: session only (`getUser()`). Updates `profiles.avatar_url` for `user.id`.  
   - Validation: `isAllowedProfileAvatarUrl(avatarUrl)` — URL must be in `AVATAR_GALLERY` **or** match `https://api.dicebear.com/9.x/(adventurer|lorelei|avataaars)/svg?seed={1..80 chars A-Za-z0-9_-}&backgroundColor=d1d4f9` (so a later Shuffle result can be saved). Other hosts, `http:`, `javascript:`, and other DiceBear styles are rejected.  
   - Success: `{ success: true, avatarUrl }` and `revalidatePath("/dashboard")`, `revalidatePath("/find-members")`.  
   - Failure: `UNAUTHORIZED` | `INVALID_INPUT` | `UNKNOWN`.

Sentinelle can build the picker with `listProfileAvatarOptions()` (or the server action) and call `saveProfileAvatarChoice(url)` on confirm. No migration.

## Tests

- Unit: `node scripts/test-rev-back.mjs` (dedupe + avatar validation).
- Also `npx tsc --noEmit`, `npm run lint`, `npm run build`.

## Migrations

None written, none applied.