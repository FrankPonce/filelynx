# Backlog

The working list of agreed, concrete work, kept current as items land. `docs/ROADMAP.md`
holds the long-range plan and the reasoning; this file is what to do next. Tick an item only
when it is implemented, tested and deployed. Last updated: 2026-12-07.

Sources: the founder's requests in chat, and Astra's audits forwarded on 2026-12-07
(workspace reliability audit, crawler access, AdSense readiness, AI tools, membership tiers,
agent runtime).

## Done on 2026-12-07

- [x] CI green again: `docs/CONVERSION_MATRIX.md` regenerated; `scripts/conversion-matrix.test.ts`
      now fails locally when the matrix is stale (run `pnpm docs:matrix`).
- [x] Batch target: a file that cannot become the "Convert all to" format is flagged
      ("Can't become WebP: pick a format"), never silently converted to something else.
- [x] Deep links (`?to=`) from the public site always set the target, over older choices.
- [x] Changing settings after a conversion makes the file convertible again (runs are keyed by
      target + settings).
- [x] Media, vectorize and archive jobs count as heavy (one at a time).
- [x] Queue total limit raised above every per-format limit (a single 500 MB video is
      accepted); a unit test keeps it that way.
- [x] Background jobs: busy tools stay mounted when you switch tools; a dock (lower right)
      lists running and finished work; click to return.
- [x] Video → GIF warns before capture when a clip would exceed the frame or memory limit,
      with one-click fixes (lower fps, shorten, smaller).
- [x] Trim-bar playhead is a slim line again (no knob).
- [x] PDF: Rotate (many files), Add page numbers, Crop, with live previews and e2e tests.
- [x] Sidebar: a Video & audio group (video converter, compress video, video to MP3, audio
      converter).
- [x] axe-core accessibility checks on the main workspace screens (`e2e/a11y.spec.ts`); fixed
      the search button's accessible name and the drop zone's unlabelled file input.
- [x] Workspace opened to crawlers and agents (`Allow: /`, still `noindex`); AI crawlers listed
      explicitly in the public robots.txt.
- [x] Homepage performance (mobile Lighthouse ~71 → ~92) without visual changes; legal pages
      completed; About page; security.txt.
- [x] Audio/video in the convert queue: the selected file opens in FileLynx's player whose
      progress bar is its trim bar (per-file trim; exact-time fields); others stay compact.
- [x] Results of audio/video conversions open in their own player (loudness waveform for
      audio, click/drag to seek); the source preview closes once a file is queued.
- [x] filelynx.app moved from Cloudflare Pages to Workers Static Assets: Pages' own Browser
      Integrity Check (cannot be disabled) blocked default HTTP clients with error 1010; now 200.
      work.filelynx.app moved the same way (assets-only Worker).
- [x] DNS-AID: SVCB `_index._agents.filelynx.app` (→ filelynx.app, h2/h3, 443) and TXT
      `_catalog._agents.filelynx.app` (ai-catalog URL); DNSSEC signing enabled in Cloudflare,
      DS at the registrar pending (founder).
- [x] Workspace Home (launcher without sidebar: smart drop zone with handoff to tools, quick
      actions, ten categories, favourites and recent tools in localStorage); converter at /convert.
- [x] Document scanner (/scan): camera (camera=(self) only) or photos; automatic page-edge
      detection with draggable corners; perspective straightening; colour, greyscale or adaptive
      black-and-white; multi-page PDF or images. All on-device, own code (lib/scan.ts, unit-tested).
- [x] Drop zones: page-stack illustration that fans out on hover/drag; Home uses a compact strip
      and accepts drops anywhere on the page.
- [ ] OCR (Tesseract.js, self-hosted languages): text from scans and searchable PDFs.
- [x] Sponsorship slots in the workspace (sidebar card, Home card), first-party house promos only.
- [x] Favicons: transparent PNG/ICO (black mark), theme-aware SVG, Apple icon, web manifest;
      WebSite structured data with alternateName "File Lynx".
- [x] SEO titles/descriptions lead with "Free, no sign-up, private" (lib/seo.ts).
- [x] Agent readiness: Content Signals (ai-train/search/ai-input = yes), RFC 8288 Link
      headers, Markdown twin of every page (`index.md`) + `Accept: text/markdown` on key pages
      (Pages Function scoped by `_routes.json`), llms-full.txt, OpenAPI for the read-only
      endpoints, RFC 9727 api-catalog, ai-catalog.json (ARD), Agent Skill + skills index with
      SHA-256, WebMCP tools on the site (discovery) and workspace (user-added files, text
      conversion), declarative WebMCP on the format picker, Agents page and nav tab. The dist
      audit validates the discovery files.

## Next (no decision needed)

### Workspace navigation
- [ ] Collapsible sidebar groups (remember open/closed per group in localStorage).
- [ ] Split **Video** and **Audio** into separate groups (Astra's proposal).
- [ ] Keep the command palette prominent; consider showing its shortcut in the empty state.

### Deployment
- [ ] Automatic deploys: a CI job that deploys both sites after every green push to `main`.
      Needs a Cloudflare API token (Pages: Edit) stored as a GitHub secret by the founder.

### Workspace ↔ public site
- [ ] "Learn more" link on every tool and conversion route, generated from the registry,
      opening the matching filelynx.app guide in a new tab (files and state stay put).
- [ ] Short in-tool help: formats, limits, privacy note, key warnings (no long-form text in
      the workspace).

### Reliability
- [ ] Decide and label **Clear** behaviour: clearing files vs resetting settings (two
      distinct actions, or one with clear wording).
- [ ] Regression tests: mixed batch with an incompatible file, cancellation mid-job,
      malformed files, repeated conversion after a settings change, large-file acceptance.
- [ ] Background jobs: GIF editor exports and the convert queue's per-file progress in the dock.
- [ ] Measure the workspace: initial bundle size, lazy engine sizes, peak memory and latency
      for representative conversions; record in `docs/STATUS.md`.

### Cross-browser
- [ ] Playwright projects for Firefox and WebKit, plus a mobile viewport project.
- [ ] Clear, actionable messages where a browser lacks a codec (e.g. no AAC encoder, no
      WebCodecs), instead of generic failures.

### Content (AdSense readiness, public site only)
- [ ] Guides section: 10–15 original articles with results measured using the real engines
      (JPG vs WebP vs AVIF, PDF compression by document type, QR scan reliability, GIF vs
      MP4 vs WebM, removing GPS data, how FileLynx verifies outputs…). Truthful author and
      dates; human review before publishing. No fabricated numbers.
- [ ] Audit every indexable page for thin or duplicate content; enrich where genuinely useful.
- [ ] Exclude unfinished pages (e.g. the desktop page until there is a download) from the
      sitemap/indexing.

### PDF and media parity (from ROADMAP)
- [ ] Protect / unlock PDF (qpdf WASM under the strict CSP), redact, OCR (Tesseract.js,
      self-hosted languages), PDF to Markdown, forms, compare, annotate.
- [ ] GIF to MOV, animated WebP, APNG; video reverse, speed, merge; images to video; audio
      volume and fades; target-size compression pages.
- [ ] Landing copy for the 12 media SEO slugs (they have `seoSlug` but no `CONVERT_COPY`).

### Agent readiness (deferred, by design)
- [ ] MCP Server Card: only once a real remote MCP server exists (none yet; WebMCP is not one).
- [ ] OAuth discovery / auth.md / A2A card / x402: only with real accounts or paid APIs.
- [ ] Measure x-markdown-tokens properly (currently ~chars/4 estimate).

## Needs a founder decision (parked)

- [ ] **Licence for agents and commercial use**: PolyForm Noncommercial forbids the
      commercial agent use the CLI/Skill targets. Options: permissive runtime + proprietary
      premium features, or keep as is. Then: Node runtime + CLI reusing `packages/core`,
      Agent Skill, local MCP server, benchmark harness.
- [ ] **AI tools** (background removal, OCR, transcription, grammar, vocal separation,
      upscaling): local-first; confirm each model's licence allows commercial use.
- [ ] **Cloud processing** (Workers AI / Images free tiers): consent before any upload,
      quotas, Turnstile. Never default in the workspace.
- [ ] **Accounts and tiers** (guest / free / Pro, daily HD exports): needs backend + payments.
- [ ] **Ad network**: AdSense (+ Perch for direct sponsors); Adsterra rejected. Needs the
      publisher ID, consent management, ads.txt and a CSP change on the public site only.

## For the founder to do (outside the code)

- [ ] **Search Console → URL Inspection → filelynx.app → Request indexing**, so Google picks up
      the new title ("Free File Converter, No Sign-up, Private"), description and favicon sooner.

- [ ] **DNSSEC at Namecheap** (finishes DNS-AID): Domain List → filelynx.app → Manage →
      Advanced DNS → DNSSEC → add DS: Key Tag `2371`, Algorithm `13`, Digest Type `2`, Digest
      `FB2EC50FDF8D4778C0CDB1DB86A177523E6DD1AF406213DC845BC8BCF0A00E1A`. Cloudflare signing is
      already on (pending); the SVCB `_index._agents` and TXT `_catalog._agents` records are live.


- [ ] Cloudflare → filelynx.app → **AI Crawl Control**: set ChatGPT-User, OAI-SearchBot,
      GPTBot and others to Allow. **Security → Settings → Bot traffic**: Bot Fight Mode off,
      "Block AI bots" off. Check **Security → Events** for blocked OpenAI requests.
- [ ] **Bing Webmaster Tools**: add filelynx.app and submit the sitemap (feeds ChatGPT search).
- [ ] **Google Search Console**: verify, submit the sitemap, run Live URL tests.
- [ ] **Email**: Cloudflare Email Routing so support@filelynx.app actually receives mail.
- [ ] Confirm whether **Gravital Technologies** is a registered trade name of business ID
      3671652-9 (the site calls FileLynx "a Gravital Technologies product").
