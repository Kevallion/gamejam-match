# Technical Scoping — itch.io OAuth 2.0 Integration (S7 / ITCH-BACK-1)

## 1. What Supabase Auth does NOT provide out of the box
- **itch.io is not a built-in OAuth provider in Supabase Auth** (unlike Discord, GitHub, or Google).
- Supabase cannot natively execute itch.io's OAuth handshake, map itch.io identities into `auth.identities`, or call `api.itch.io` on behalf of a user.
- Therefore, integrating itch.io OAuth requires custom Next.js Route Handlers backed by our existing Supabase session.

## 2. Official itch.io OAuth 2.0 Specs (verified against `itch.io/docs/api/oauth`)
- **Recommended flow:** Standard OAuth 2.0 **Authorization Code Flow with PKCE (`S256`)** (replaces the legacy implicit flow).
- **No Client Secret:** itch.io OAuth apps do **not** issue a client secret; PKCE (`code_verifier` + `code_challenge`) is mandatory for all clients, including server-side web apps.
- **Endpoints:**
  - Authorize: `https://itch.io/user/oauth` (`response_type=code`, `client_id`, `redirect_uri`, `scope`, `state`, `code_challenge`, `code_challenge_method=S256`)
  - Token exchange: `POST https://api.itch.io/oauth/token` (`application/x-www-form-urlencoded`, `grant_type=authorization_code`, `code`, `code_verifier`, `redirect_uri`, `client_id`)
  - Revoke: `POST https://api.itch.io/oauth/revoke` (`token`, `client_id`)
- **Token lifecycle:** Access tokens **do not expire** and there is **no refresh token** (they remain valid until revoked by the app or the user in itch.io settings).
- **Relevant scopes (least privilege):**
  - `profile:me` — reads public itch.io profile (`GET https://api.itch.io/profile`: `id`, `username`, `display_name`, `url`, `cover_url`)
  - `profile:games` — lists games developed by the user (`GET https://api.itch.io/profile/games`: `id`, `title`, `url`, `short_text`, `cover_url`, `published_at`, etc.)

## 3. Recommended Architecture: Linking to an Existing GameJamCrew Account
Keep Supabase Auth (Email OTP / Discord / Google) as the primary login system, and add a **link/import flow** for already-authenticated users:

1. **`GET /api/auth/itch/start`** (authenticated route handler):
   - Verifies active Supabase session (`supabase.auth.getUser()`).
   - Generates cryptographically random `state` (32 bytes) and PKCE `code_verifier` (64 bytes) + `code_challenge = base64url(sha256(code_verifier))`.
   - Stores `{ state, codeVerifier, userId }` in a short-lived (10 min) signed `HttpOnly; SameSite=Lax; Secure` cookie.
   - Redirects the browser to `https://itch.io/user/oauth` with scopes `profile:me profile:games`.
2. **`GET /api/auth/itch/callback`** (authenticated route handler):
   - Verifies Supabase session matches `userId` in cookie, validates `state` (CSRF protection), and clears the temporary cookie immediately.
   - Exchanges `code` + `code_verifier` at `POST https://api.itch.io/oauth/token`.
   - Calls `GET https://api.itch.io/profile` and `GET https://api.itch.io/profile/games` (strictly server-side).
   - Imports/upserts selected or published games into `public.profile_itch_games` with `source = 'oauth_sync'`.

### Token Storage Trade-off (Decision for Wisllor)
| Approach | How it works | Pros | Cons |
| --- | --- | --- | --- |
| **Option A — Ephemeral Import-Only Token (Recommended for MVP)** | Use `access_token` in memory during callback to import games + optionally save public `itch_user_id` / `itch_username` on `profiles`, then immediately call `POST https://api.itch.io/oauth/revoke` and **never store the token in DB**. | Zero secret storage, minimal GDPR footprint, zero risk of leaking non-expiring tokens. | Re-syncing new games later requires clicking "Re-import from itch.io" (one quick OAuth click). |
| **Option B — Persistent Linked Account** | Encrypt `access_token` with AES-256-GCM (env key) and store in a server-only `profile_itch_connections` table (RLS denied to client, service-role only). | Enables one-click or background auto-sync without re-authorizing. | Non-expiring token stored at rest; requires key rotation policy, disconnect/revoke UI, and extra GDPR disclosure. |

## 4. Exact Checklist for Wisllor (itch.io Developer Portal)
To enable itch.io OAuth, Wisllor needs to:
1. Create an OAuth application at **`https://itch.io/user/settings/oauth-apps`**:
   - **Application name:** `GameJamCrew`
   - **Authorization callback URL (Production):** `https://<prod-domain>/api/auth/itch/callback`
   - *(Optional separate OAuth app for local/staging dev, as itch.io recommends separate apps per environment)*: `http://localhost:3000/api/auth/itch/callback`
2. Copy the generated **Client ID** and add it to Vercel env vars as `ITCH_OAUTH_CLIENT_ID` *(no Client Secret exists for itch.io PKCE apps)*.
3. **Decide 3 product questions before we build the OAuth routes:**
   1. **Link-only vs. Login-with-itch.io:** Confirm we start with **link/import on an existing account** (recommended; avoids custom Supabase JWT minting / account-merge complexity).
   2. **Token policy:** Pick **Option A (ephemeral import-only + immediate revoke — recommended)** vs. **Option B (encrypted persistent token for auto-sync)**.
   3. **Import UX:** Auto-import all published itch.io games (up to the 12-game profile cap) or show a picker modal so the user selects which games to showcase?
