# Moving filelynx.app from Cloudflare Pages to Workers Static Assets

> **Done 2026-12-07.** filelynx.app is served by the Worker `filelynx-site`; Python's default
> client went from 403 (error 1010) to 200 on every path, about 5 s of downtime, scanner still
> level 4. The Pages project `filelynx` is kept (no custom domain) for rollback; `functions/`
> and `public/_routes.json` are Pages-only and unused by the Worker. Deploy with
> `npx wrangler@4 deploy` from `apps/web`.

## Why

Cloudflare Pages runs its own Browser Integrity Check (BIC) on every request, including
custom domains, and it cannot be turned off ("You cannot turn off this check for a Pages
project", Pages known issues). It answers default HTTP clients with **403, error 1010**.
Verified 2026-12-07 with Python's `urllib`: 403 on filelynx.app, filelynx.pages.dev,
work.filelynx.app and filelynx-work.pages.dev. Many AI agents and tools use such clients.

On Workers Static Assets served from **a custom domain in our zone**, the zone's own BIC
setting applies, so it can be turned off. (`*.workers.dev` is Cloudflare's zone and still
blocks: verified, 403 on the test deployment.)

## What is ready

- `apps/web/wrangler.jsonc` + `apps/web/worker/index.ts`: the same `dist/` served as static
  assets (free, unlimited); `_headers` and `_redirects` work unchanged. Only the 8 paths in
  `run_worker_first` invoke the Worker (Markdown negotiation), as the Pages Function did.
- Test deployment `filelynx-site` on workers.dev: headers, Link headers, Markdown
  negotiation, API catalog content type, redirects, 404 and sitemap all match production.
- The Pages project `filelynx` and `functions/` stay untouched for rollback.

## Steps (founder approval needed at 1, 2 and 4)

1. **Zone setting** (dashboard, founder): Security → Settings → Browser Integrity Check →
   Off for filelynx.app. (Or a Configuration Rule that disables BIC for `filelynx.app` only.)
   Bot Fight Mode can stay as decided; it is separate.
2. **Test subdomain**: attach `next.filelynx.app` to the Worker as a Custom Domain
   (`npx wrangler@4 deploy` with a `routes: [{ pattern: "next.filelynx.app", custom_domain: true }]`
   entry). This adds one new DNS record; existing records are not touched.
3. **Verify on next.filelynx.app**: Python `urllib` and `requests`, curl, ChatGPT/Claude user
   agents and a browser all get 200; headers, Markdown, discovery files, 404 and redirects as
   on production; rerun isitagentready.com.
4. **Cutover** (minute-scale interruption possible):
   1. Record the current DNS record for `filelynx.app` and the Pages custom-domain settings.
   2. Remove `filelynx.app` from the Pages project's custom domains.
   3. Add `filelynx.app` (and `www` if used) as Custom Domains on the `filelynx-site` Worker
      (Wrangler replaces the CNAME; the dashboard cannot while one exists).
   4. Verify as in step 3 against filelynx.app; remove `next.filelynx.app`.
5. **Deploys afterwards**: `cd apps/web && npx wrangler@4 deploy` instead of
   `wrangler pages deploy`.

## Rollback

Remove the Worker's custom domain for `filelynx.app`, re-add `filelynx.app` to the Pages
project's custom domains (Cloudflare recreates the CNAME), and confirm with curl. The Pages
project keeps serving its last deployment throughout, so rollback is a domain switch only.

## The workspace

**Moved 2026-12-07** to the assets-only Worker `filelynx-workspace` (`apps/workspace/wrangler.jsonc`):
`not_found_handling: single-page-application` replaces the Pages `_redirects` rewrite (removed;
Pages also falls back to index.html by default, so rollback is unaffected). All 190 e2e tests
passed against the test copy before the switch; about 5 s of downtime; Python's default client
now gets 200. The Pages project `filelynx-work` is kept without a domain for rollback.
