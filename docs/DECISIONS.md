# Decisions

Meaningful choices and deviations from the original implementation spec, with reasons.
Newest first within each section.

## Product and design

| Decision | Why |
| --- | --- |
| White on black by default, light theme opt-in, no accent colour, square corners, no cards | Founder direction after two rejected styles (generic dark SaaS; quiet light app). |
| Uppercase heavy headings in **Figtree** (OFL) | Closest free geometric match to the requested Oktah Neue Black, which needs a commercial web licence. Swap point: `--font-sans` in `packages/ui/src/tokens.css`. |
| Logo and loader traced from founder artwork with VTracer (`scripts/trace-brand.mjs`) | Same engine as the product's PNG → SVG; reproducible; mark is 1.3 KB of path data. Polygon mode, because spline mode rounded the document corners. |
| Headline "CONVERT. ANYTHING." | Founder choice. The claim is scoped by the tested catalogue shown directly below it. |
| Public-site hero is a route picker + real workspace screenshot, not a drop zone | Files must never be handled on the public origin (it may carry ads). The picker deep-links into the workspace. |
| Scroll reveals + acrylic glass | Founder request (modelled on frankponce.dev). Pure CSS + a small same-origin script; disabled under reduced motion; no content hidden without JS. |

## Architecture

| Decision | Why |
| --- | --- |
| Two apps on two origins (Astro site, Vite/React workspace) | Isolation: the workspace can have a strict CSP and zero third-party code regardless of what the marketing site needs. |
| Registry-driven edges (`core/edges.ts`) with fixtures and status | One source of truth for UI, routing, SEO pages, docs and tests. Nothing is offered that is not implemented and tested. |
| Multi-step routes computed (max 3 hops, cost by loss) | More useful targets without more adapters; every step is validated. |
| E2E against a production build | The Vite dev server reloads pages when it re-optimises dependencies, which made e2e flaky. |
| TypeScript 6, Vite 8, Astro 7, React 19, Vitest 4, zod 4 | Current stable versions at build time; verified compatible. |
| CSS custom properties, not Tailwind | Small, explicit design system shared by both apps; no build-time CSS framework. |
| No framework islands on the public site | Static HTML + one small script keeps the CSP strict and pages fast. |

## Engines and libraries

| Decision | Why |
| --- | --- |
| SheetJS CE from the official CDN tarball, committed in `vendor/` | The npm `xlsx` package is stuck at 0.18.5 with known vulnerabilities; pnpm 10 requires integrity for URL tarballs. |
| ODS output repackaged (`conformOdf`) | SheetJS does not put `mimetype` first/uncompressed as the ODF spec requires. |
| XLSX dates written as serials, shared string table on | ISO-text date cells (`t="d"`) are not read by every spreadsheet app. |
| XML with DOCTYPE entity declarations is refused | Billion-laughs and external-entity attacks; real-world data files rarely need internal subsets. |
| mammoth for DOCX (content conversion, not layout) | DOCX → PDF with layout fidelity needs LibreOffice-class software (large WASM or server). Stated clearly on every page; deferred. |
| VTracer via vtracer-wasm | CPU tracing, no ML, MIT, 137 KB wasm. Units differ from the CLI (radians, bits lost, area) — encoded and tested. |
| WOFF2 unpublished; WOFF 1.0 via our own codec | Both available WOFF2 WASM builds use Emscripten embind, which calls `new Function()`; the workspace CSP has no `'unsafe-eval'` and won't get one. Next step: an eval-free codec. |
| Own WOFF 1.0 codec, own BMP/ICO/TAR writers | Small, spec-simple formats; fewer dependencies; fully tested. |
| Archives: own ZIP/TAR readers, libarchive only for 7Z/RAR | libarchive-wasm has no iconv, so ZIP/TAR non-ASCII names were mangled. Our readers decode UTF-8 (and CP437 for old Windows zips) exactly. |
| Audio/video plan: Mediabunny + WebCodecs first | Hardware acceleration, streaming, MPL-2.0. Stock FFmpeg.wasm builds include GPL x264/x265 — not acceptable; only an LGPL-only build could be a fallback. |
| MP3 encoding (planned) via LAME as a separate wasm module | LAME is LGPL: shipped as a replaceable module with notice and source link. MP3 patents have expired. |

## Deployment

| Decision | Why |
| --- | --- |
| Cloudflare Pages, classic static projects (`--force` at creation) | New wrangler versions try to convert Pages projects into Workers with framework auto-configuration, which failed on pnpm `workspace:` dependencies. Static output + `_headers` is all we need. |
| Apex domain canonical, `www` 301 → apex | One host for SEO; Cloudflare redirect rule with a proxied placeholder `www` record. |

## Business and legal (pending founder)

| Topic | Current default |
| --- | --- |
| Ads | **Decided (founder, 2026-12-08): Google AdSense on the public site (inline slot on guide pages) and in the workspace sidebar.** Built but off: one switch in `ads.config.json` turns on, together, the AdSense script, Google's certified consent message (EEA/UK/CH), the “Privacy and cookie settings” links, the privacy notice's advertising section and the CSP widening for Google's domains (`scripts/ads.mjs`). Stays off until AdSense approves the site and the consent message is published. **Workspace sidebar: Perch Ads (live, 2026-12-08)**, cookie-free so no consent message; CSP allows only perchads.com. Files are still never uploaded; the workspace has no upload code. Checklist: `docs/ADS.md`. |
| AI crawlers and agents | **Decided (founder, 2026-12-06, widened 2026-12-07): full access.** The public robots.txt allows `*` and lists the main AI crawlers explicitly; Cloudflare "Bot Preference Sync" is off so robots.txt stays as written in `robots.txt.ts`. The workspace allows crawling too but sends `noindex` (it is an app shell, not content). |
| HEIC | Native decode only (Safari). Bundled libheif needs a legal decision (LGPL-3.0 + HEVC patents). |
| Pricing | Free now; Pro and Desktop "not on sale". No prices invented. |
| Donations | Not a donation button: Finnish law restricts public money collection for businesses. A "Supporter Pass" sold through Creem is the proposed alternative. |
| Cloud features (transfer links, AI text, background removal hosting) | Not provisioned. Require approval; designed with hard quotas and a kill switch. |
