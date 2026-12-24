# JAM-COVERS-SYNC-DIAG: why only 10/473 upcoming jams have a cover

Branch `fix/jam-covers-sync` from `origin/master` `6bd74e3`, worktree `E:\wislo\Documents\GitHub\gjm-jam-covers-sync`. Local commit only: not pushed, no PR, worktree kept.
No write to prod or staging (read-only SQL only). No `.env` read. `components/**` untouched.

## Root cause

The daily cron `/api/cron/refresh-upcoming-jams` (08:00 UTC) reads one page, `https://itch.io/jams`, and parses it in `lib/upcoming-jams.ts`:

- The calendar JSON (`R.Jam.FilteredJamCalendar({"jams":[...]})`, 682 entries) has **no image field**. Its keys are `end_date, featured, highlight, hue, id, joined, no_ai, short_text, start_date, title, url` (+ `voting_end_date`).
- Covers are read only from the **"Featured" strip** at the top of the same page (`extractFeaturedExtras`, `<img src>` inside `<div class="jam">`). The module comment says so: "imageUrl and host are null when the single listing page does not include them (most non-featured jams)".

Evidence (24 Dec 2026, ~16:35 Paris time):
- Live listing: 12 featured cards, all with an `img.itch.zone` thumbnail. 2 of them (`lsdjam-2026`, `public-domain-illustration-jam`) are not in the calendar JSON, so 10 featured jams get a cover. Prod has exactly **10** rows with `image_url`, all `img.itch.zone/.../110x87...` thumbnails, and they are exactly those 10 featured jams.
- Prod: 474 rows, 473 active (`end_at > now()`), 10 with `image_url`; `fetched_at` from 22 Dec 08:54 UTC to 24 Dec 08:54 UTC (09:54 Paris), so the cron runs daily and refreshes every row.
- This is a design limitation of the parser (covers only from the featured strip), not a lazy-load/selector bug, batch limit or timeout.

Side effect of the current upsert: `image_url` is rewritten from the listing on every run, so a jam that leaves the featured strip loses its stored cover.

## Sample: do the jam pages expose a cover?

| Featured carousel jam | `og:image` on the jam page | Host |
|---|---|---|
| 2nd Black XP Game Jam- | no (only submission thumbnails) | - |
| Make Moves Jam | yes | img.itch.zone |
| POWERPOINT- A Year Long Game Jam | yes | img.itch.zone |
| Interactive Fiction Showcase 2026 | yes (also header background) | img.itch.zone |
| Racing Jam #1 | yes | img.itch.zone |
| 52 weeks, 52 cards, 52 games | yes | img.itch.zone |

**5 of 6 (83%)** of the featured carousel jams have a recoverable cover on their own page. Only "2nd Black XP Game Jam-" has no jam cover. Other active jams were not sampled (request budget: 1 listing + 7 jam pages).

## Fix (local)

- New `lib/jam-cover-enrichment.ts`:
  - `normalizeItchCoverUrl`: https only, hosts `img.itch.zone` / `cdn.itch.io` only, no credentials, no IP literals, default port only.
  - `isSafeItchJamPageUrl`: only `https://itch.io/jam/...` pages are fetched; redirects ending outside itch.io are discarded.
  - `extractJamCoverFromHtml`: `og:image`, then `og:image:url`, then `twitter:image`, then the jam header background. Submission thumbnails are never used.
  - `preserveExistingCovers`: a stored valid cover is kept when the listing gives none.
  - `selectCoverEnrichmentBatch`: active jams without a cover, most joined first, then soonest start, max 25 per run.
  - `enrichJamCovers`: concurrency 3, 6 s timeout per page, 30 s total budget, stops on HTTP 429, same User-Agent as the listing fetch.
- `app/api/cron/refresh-upcoming-jams/route.ts`: after parsing, read stored covers, preserve them, enrich the batch, then persist. `CRON_SECRET` auth unchanged. If reading stored covers fails, the route returns 500 without writing, so enriched covers are not reset. The JSON response adds `covers` stats (`preserved`, `withCover`, `batch`, `attempted`, `found`, `missing`, `failed`, `stoppedEarly`).
- Checks: `node scripts/test-jam-covers-sync.mjs` 12/12; existing `scripts/test-upcoming-jams.mts` all passed; `scripts/test-upcoming-jams-api.mjs` 8/8; eslint 0 errors; `tsc --noEmit` 0 errors; `next build --webpack` pass.

## Proposed prod backfill (NOT executed)

No separate script is needed: the fixed cron is the backfill.
1. Merge and deploy the fix (preview first).
2. Trigger the cron on production with the secret kept out of the command line history, for example from the Vercel dashboard (Cron Jobs, Run), or:
   `curl -sS -H "Authorization: Bearer $CRON_SECRET" https://gamejamcrew.com/api/cron/refresh-upcoming-jams`
3. Each run fills up to 25 covers, most joined first. About 463 jams lack a cover, so about 19 runs (or 19 manual calls spaced a few minutes apart) fill them all; afterwards each daily run only handles new jams.
4. Check progress read-only:
   `SELECT COUNT(*) AS total, COUNT(image_url) AS with_image FROM public.upcoming_jams WHERE end_at > now();`
5. Rollback safety: the job only writes `image_url` values on `img.itch.zone` / `cdn.itch.io`, never replaces a stored cover with null, and writes nothing if itch.io or the stored-cover read fails. To undo, redeploy the previous version. Note that the old code rewrites `image_url` from the listing every day, so it would drop the enriched covers again.
