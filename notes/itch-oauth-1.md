# ITCH-OAUTH-1 — Full itch.io OAuth 2.0 & Selective Games Import Contract

## 1. Environment Variables Required
Add these to Vercel (Production & Preview) and local development (never commit secrets):

| Variable | Required | Description |
| --- | --- | --- |
| \`ITCH_OAUTH_CLIENT_ID\` | Yes | Client ID from your itch.io OAuth app (\`https://itch.io/user/settings/oauth-apps\`). **No Client Secret is used** — itch.io uses OAuth 2.0 Authorization Code + PKCE \`S256\`. |
| \`ITCH_TOKEN_ENCRYPTION_KEY\` | Yes | Dedicated 32-byte master key for AES-256-GCM encryption of stored itch.io OAuth tokens (base64 44-char or 64-char hex). Generate with: \`openssl rand -base64 32\` |
| \`NEXT_PUBLIC_SITE_URL\` | Yes (existing) | Canonical site origin used to derive the OAuth callback URL (\`https://gamejamcrew.com\` in prod, \`http://localhost:3000\` in dev). |
| \`SUPABASE_SERVICE_ROLE_KEY\` | Yes (existing) | Used strictly server-side to mint Supabase Auth sessions on itch.io sign-in and to read/write the server-only \`user_itch_oauth_tokens\` table. |

### Callback URLs to Register on \`https://itch.io/user/settings/oauth-apps\`
- **Production OAuth App:** \`https://gamejamcrew.com/api/auth/itch/callback\`
- **Local Dev OAuth App** *(recommended separate app)*: \`http://localhost:3000/api/auth/itch/callback\`
- **Scopes requested:** \`profile:me profile:games\`

## 2. Database Migration (NOT applied yet)
- **File:** \`supabase/migrations/20261222193000_user_itch_oauth.sql\` (idempotent; requires \`20261222191000_profile_itch_games.sql\` from \`ITCH-BACK-1\`).
- **Tables:**
  1. \`public.user_itch_connections\`: non-sensitive connection metadata (\`user_id PK\`, \`itch_user_id UNIQUE\`, \`itch_username\`, \`itch_display_name\`, \`itch_profile_url\`, \`itch_cover_url\`, \`scopes\`, \`connected_at\`, \`last_synced_at\`, \`updated_at\`). Owner-only \`SELECT\` RLS; client \`INSERT/UPDATE/DELETE\` revoked.
  2. \`public.user_itch_oauth_tokens\`: strictly server-only encrypted token store (\`user_id PK\`, \`encrypted_access_token\`, \`token_key_version\`). \`ENABLE + FORCE ROW LEVEL SECURITY\`, **zero policies**, \`REVOKE ALL FROM PUBLIC, anon, authenticated\` — impossible for any client JWT to read.
  3. Widens \`profile_itch_games.source\` check constraint to allow \`'oauth_import'\` alongside \`'url_import'\`, \`'manual'\`, \`'oauth_sync'\`.

## 3. API Endpoints Contract

### \`GET /api/auth/itch/start\`
Starts OAuth 2.0 Authorization Code + PKCE \`S256\` flow.
- **Query params:**
  - \`mode\`: \`"login"\` (default — full "Sign in with itch.io" / signup) or \`"link"\` (link itch.io to an already signed-in user).
  - \`next\`: optional relative path (default \`"/dashboard"\`, strictly validated against open redirects).
- **Behavior:** Generates random \`state\` + PKCE \`code_verifier\`/\`code_challenge\`, seals HMAC-SHA256 signed cookie \`gjc_itch_oauth_state\` (\`HttpOnly\`, \`SameSite=Lax\`, \`Secure\` in prod, \`Path=/api/auth/itch\`, 10 min TTL), redirects \`302\` to \`https://itch.io/user/oauth\`.

### \`GET /api/auth/itch/callback\`
Handles itch.io redirect, validates signed state cookie & CSRF \`state\` (constant-time), clears cookie immediately, exchanges \`code\` + \`code_verifier\` at \`POST https://api.itch.io/oauth/token\`, fetches \`GET https://api.itch.io/profile\`, and resolves identity:
- **Login (existing linked \`itch_user_id\`):** refreshes encrypted token, mints Supabase Auth session server-side, redirects to \`<next>?from_auth=1&itch_connected=1\`.
- **Login (new \`itch_user_id\`):** creates Supabase Auth user with synthetic non-routable email \`itch-<id>@itch.gamejamcrew.invalid\` (never auto-merges via unverified email), stores connection + encrypted token, mints session, redirects to \`<next>?from_auth=1&itch_connected=1\`.
- **Link (authenticated user):** binds \`itch_user_id\` to current user, stores encrypted token, redirects to \`<next>?itch_connected=1\`.
- **Error redirects (\`?itch_error=<code>\`):** \`ITCH_NOT_CONFIGURED\`, \`ITCH_ACCESS_DENIED\`, \`ITCH_INVALID_STATE\`, \`AUTH_REQUIRED\`, \`ITCH_ALREADY_LINKED\`, \`ACCOUNT_ALREADY_HAS_DIFFERENT_ITCH\`, \`ITCH_TOKEN_EXCHANGE_FAILED\`, \`ITCH_PROFILE_FETCH_FAILED\`, \`MIGRATION_PENDING\`.

### \`GET /api/auth/itch/status\`
Authenticated (\`401\` if signed out). Returns safe connection metadata (never any token):
\`\`\`json
{
  "connected": true,
  "canUnlink": true,
  "connection": {
    "userId": "uuid",
    "itchUserId": 12345,
    "itchUsername": "creator",
    "itchDisplayName": "Creator Name",
    "itchProfileUrl": "https://creator.itch.io",
    "itchCoverUrl": "https://img.itch.zone/...",
    "scopes": ["profile:me", "profile:games"],
    "connectedAt": "2026-12-22T18:00:00.000Z",
    "lastSyncedAt": null
  }
}
\`\`\`

### \`POST /api/auth/itch/unlink\`
Authenticated (\`401\` if signed out).
- Prevents lockout (\`409 LAST_LOGIN_METHOD\`) if itch.io is the user's only login method (synthetic itch email and no Discord/Google/GitHub identity).
- Revokes access token best-effort at \`POST https://api.itch.io/oauth/revoke\` and deletes rows from \`user_itch_oauth_tokens\` and \`user_itch_connections\`.
- Returns \`200 { "ok": true, "revokedUpstream": true }\`.

### \`GET /api/itch/games\`
Authenticated (\`401\` if signed out). Decrypts stored token server-side, calls \`GET https://api.itch.io/profile/games\`, validates URLs/thumbnails via \`ITCH-BACK-1\`, and cross-references \`profile_itch_games\`.
- **Success \`200\`:**
\`\`\`json
{
  "connected": true,
  "importedCount": 2,
  "maxGames": 12,
  "remainingSlots": 10,
  "games": [
    {
      "itchGameId": 999,
      "itchUrl": "https://creator.itch.io/my-game",
      "itchCreator": "creator",
      "itchSlug": "my-game",
      "title": "My Game",
      "summary": "Short tagline",
      "thumbnailUrl": "https://img.itch.zone/...",
      "publishedYear": 2026,
      "published": true,
      "alreadyImported": false,
      "importedGameId": null
    }
  ]
}
\`\`\`
- **Errors:** \`404 ITCH_NOT_CONNECTED\`, \`401 ITCH_TOKEN_REVOKED\`, \`502 ITCH_UPSTREAM_ERROR\`.

### \`POST /api/itch/games/import\`
Authenticated (\`401\` if signed out). Imports ONLY the user's chosen games from the selection modal.
- **Body:** \`{ "itchGameIds": [999, 1002] }\`
- **Anti-spoofing:** Server re-fetches user's own itch.io games list and rejects any ID not owned by the connected itch.io account (\`400 INVALID_SELECTION\`).
- **Cap enforcement:** Enforces \`MAX_ITCH_GAMES_PER_PROFILE = 12\` (\`409 LIMIT_REACHED\`).
- **Success \`201\`:** \`{ imported: ProfileItchGame[], skippedAlreadyImported: number[], totalImportedCount: number, maxGames: 12, remainingSlots: number }\`.

## 4. Security & RGPD Checklist (for Forge Review)
- **PKCE \`S256\` + HMAC-signed state cookie + constant-time \`state\` comparison + immediate cookie clear.**
- **Open-redirect protection:** \`sanitizeReturnTo()\` allows single-slash relative paths only.
- **AES-256-GCM token encryption at rest:** random 12-byte IV, 16-byte auth tag, versioned \`v1:<iv>:<tag>:<ct>\`, dedicated \`ITCH_TOKEN_ENCRYPTION_KEY\`; tokens are never logged, never returned to clients, and stored in a \`FORCE RLS\` + \`REVOKE ALL\` table.
- **Anti-account-takeover:** \`itch_user_id UNIQUE\`; synthetic \`.invalid\` email for itch-only users prevents unverified-email merge.
- **RGPD erasure:** Both tables use \`ON DELETE CASCADE\` on \`profiles(id)\`, and \`POST /api/auth/itch/unlink\` revokes upstream + deletes both token and connection rows immediately.

## ITCH-SEC-FIX-1 hardening (Forge QA-ITCH-SEC-1)
- **DB cap:** `trg_profile_itch_games_cap` (BEFORE INSERT, SECURITY DEFINER, `pg_advisory_xact_lock` per user) rejects a 13th game with `check_violation` (23514), even via direct PostgREST or concurrent requests. Routes map 23514 to `409 LIMIT_REACHED`.
- **Source spoofing:** client RLS `INSERT` only allows `source IN ('url_import', 'manual')`; `trg_profile_itch_games_protect_identity` makes `user_id`, `source`, `itch_game_id`, `itch_url`, `itch_creator`, `itch_slug` immutable on UPDATE. `'oauth_import'` rows are written only by `POST /api/itch/games/import` through the service-role client, after `auth.getUser()` and server-side validation of the selected IDs.
- **Thumbnails:** SQL CHECK and `validateItchThumbnailUrl` both allow only `https://img.itch.zone/...` and `https://cdn.itch.io/...` (creator subdomains are rejected).
- **No implicit linking:** a `mode=login` callback completed while a session is active is rejected with `?itch_error=USE_LINK_MODE`; linking requires `mode=link`.
- **Sign-up rollback:** if saving the connection/token fails after `createUser`, the new auth user is deleted (best-effort) and the itch.io token revoked.
- **Account deletion:** `deleteUserAccount` skips the Resend goodbye email for non-routable `.invalid` addresses (`isNonRoutableEmail`).
