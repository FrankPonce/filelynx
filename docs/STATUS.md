# Implementation status

Last updated: 2026-12-06. Legend: ✅ done and verified · 🟡 partial · ⛔ blocked · ⏳ planned (not started).
Test numbers are from real runs on the development machine (Windows 11, Node 22.23.5, Chromium via Playwright 1.65.2).

## Verification snapshot

| Check | Result |
| --- | --- |
| Unit tests (`pnpm test`) | **185 passed** |
| End-to-end (`pnpm test:e2e`, production build) | **115 / 115 passed** — every published single-file conversion through the real UI, download checked by an independent decoder. Also run against the **live deployment** (work.filelynx.app, real CSP) — see Deployment |
| Type check (`pnpm -r typecheck`, `astro check`) | 0 errors |
| Public site build + dist audit (`check:dist`) | 101 pages (79 conversion guides), OK (no inline script/style, no third-party requests, CSP present) |
| Release audit (`check:release`) | ❌ fails by design: founder placeholders on privacy, terms, contact, accessibility pages |
| Lint (`pnpm lint`, typescript-eslint) | Clean |
| CI | `.github/workflows/ci.yml`: install, fixtures, typecheck, lint, unit, build, dist audit, matrix freshness, e2e (not yet run on GitHub — no remote configured) |

## Product surface

| Area | Status | Notes |
| --- | --- | --- |
| Public site (filelynx.app) | ✅ | Astro static site: home, tools, 79 conversion landing pages (hand-written, one per published route with a slug), 10 tool pages, formats, pricing, desktop, about, privacy/terms/contact/accessibility (drafts), licences, 404, sitemap, robots, llms.txt |
| Visual identity | ✅ | White on black, no accent, square, uppercase Figtree headings, traced logo, lynx loader, acrylic glass, scroll reveals |
| Workspace (work.filelynx.app) | ✅ | Drop/paste/pick files, real-format detection, target picker with multi-step routes, options panel, batch queue, ZIP download, "use as input" chaining |
| PDF tools | ✅ | Merge, split, organise (rotate/reorder/extract/delete), images → PDF |
| QR tools | ✅ | Generator (URL/text/Wi-Fi/vCard/email/SMS/phone, PNG/SVG, scan check) and reader |
| Command palette (Ctrl+K) | ✅ | Understands "png to webp", "word to markdown", "url to qr", "compress png", "scan qr"; aliases, one-typo tolerance, every registry conversion and multi-step route; no LLM |
| Light theme | ✅ | Opt-in via toggle; black on white |
| Accessibility | 🟡 | Keyboard, focus, reduced motion, labels; no automated axe run yet |

## Conversion engines

| Engine | Status | Formats | Library (licence) |
| --- | --- | --- | --- |
| Raster | ✅ | PNG, JPG, WebP, AVIF, GIF, BMP, TIFF, ICO in/out (HEIC in, Safari only) | Canvas/OffscreenCanvas, jSquash (Apache-2.0; libwebp BSD, libavif/aom/dav1d BSD), UTIF (MIT), gifenc (MIT), own BMP/ICO |
| SVG → raster | ✅ | SVG → PNG/JPG/WebP (sanitised first) | Browser renderer |
| Vectorize | ✅ | PNG/JPG/WebP/BMP/GIF → SVG | VTracer via vtracer-wasm (MIT) |
| PDF | ✅ | merge/split/organise; pages → PNG/JPG; text | pdf-lib (MIT), PDF.js (Apache-2.0) |
| Spreadsheets | ✅ | XLSX/ODS/XLS ⇄ CSV/TSV/JSON, XLS→XLSX, XLSX⇄ODS | SheetJS CE 0.20.3 (Apache-2.0, vendored tarball) |
| Word | ✅ | DOCX → HTML / Markdown / TXT | mammoth (BSD-2), turndown + GFM plugin (MIT) |
| Markup | ✅ | MD → HTML, HTML → MD / TXT | marked (MIT), turndown (MIT) |
| Data | ✅ | CSV/TSV/JSON/YAML/XML/TOML | PapaParse (MIT), yaml (ISC), fast-xml-parser (MIT), smol-toml (BSD-3) |
| Fonts | 🟡 | TTF/OTF ⇄ WOFF published; WOFF2 **unpublished** | Own WOFF 1.0 codec. WOFF2 works without a CSP but the only WASM builds use Emscripten embind (`new Function`), blocked by the workspace CSP — needs an eval-free codec |
| Archives | ✅ | ZIP/TAR/TAR.GZ/7Z/RAR → ZIP/TAR/TAR.GZ | Own ZIP (UTF-8 + CP437 names) and ustar/pax readers; libarchive-wasm (MIT, libarchive BSD-2) for 7Z/RAR (non-ASCII names there may be simplified, with a warning); fflate (MIT) |
| Audio / video | ⏳ | — | Planned: Mediabunny (MPL-2.0) + WebCodecs |
| QR decode | ✅ | image → text | jsQR (Apache-2.0) |

Full list: [CONVERSION_MATRIX.md](CONVERSION_MATRIX.md) (120 published, 17 unpublished).

## Partially done

- **Landing pages** ✅ — every published route with an SEO slug has hand-written copy (79 pages). Next: Search Console / Bing submission, structured data review, internal linking from the formats page.
- **Home "What it does"** 🟡 — shows Images, PDF, Data, QR; will grow into Convert / Edit / View / Scan / Record / Transfer / Protect / Create / Automate as those exist.
- **Workspace screenshots** 🟡 — regenerate with `pnpm shots` after visual changes (needs the workspace dev server).
- **Licences file** 🟡 — `pnpm licenses` must be re-run for the new dependencies (fonteditor-core has no `license` field in package.json; its LICENSE file is MIT).

## Blocked (needs a decision or a fix)

| Item | Blocker | Owner |
| --- | --- | --- |
| WOFF2 | Eval-free codec needed (Brotli via wasm-bindgen + glyf/loca transform) | Engineering |
| HEIC everywhere | Bundled decoder (libheif/libde265) is LGPL-3.0 with HEVC patent exposure | Founder (legal) |
| Legal pages | Company name, address, contact, DPO/controller details, governing law | Founder |
| Oktah Neue font | Commercial web licence; Figtree used until bought | Founder |
| Ads | Network choice, account review, consent banner, CSP change | Founder |

## Deployment

| Item | State |
| --- | --- |
| filelynx.app | Cloudflare Pages project `filelynx` (classic Pages, static), custom domain active, HTTPS |
| work.filelynx.app | Pages project `filelynx-work`, custom domain active, HTTPS |
| DNS | Zone `filelynx.app` on Cloudflare (Free plan); registrar Namecheap with nameservers cheryl/cory.ns.cloudflare.com |
| Redirects | `www` → apex (301, keeps path and query); HTTP → HTTPS |
| Deploy command | `pnpm --filter @filelynx/web build` then `wrangler pages deploy apps/web/dist --project-name filelynx --branch main` (same for `apps/workspace/dist` → `filelynx-work`). Run wrangler from the app folder. |
| Live verification | E2E suite run against https://work.filelynx.app with the production CSP: all routes passed except WOFF2 (now unpublished) |
| Email | MX/TXT records copied from Namecheap; Namecheap forwarding needs its own DNS, so use Cloudflare Email Routing if @filelynx.app mail is wanted |

## Not started

See [ROADMAP.md](ROADMAP.md).
