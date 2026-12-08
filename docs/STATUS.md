# Implementation status

Last updated: 2026-12-08. Legend: ✅ done and verified · 🟡 partial · ⛔ blocked · ⏳ planned (not started).
Test numbers are from real runs on the development machine (Windows 11, Node 22.23.5, Chromium via Playwright 1.65.2).

## Handoff (2026-12-08): where things stand

Latest full run: 299 unit tests and 203 e2e tests passing; both apps deployed from main (`b07a5f5` and earlier).

Shipped on 2026-12-08:
- **Workspace Home** (`/`, no sidebar) with drop-anywhere suggestions, favourites, recent, a Convert anything card and the ten categories. Category pages (`/tools?c=…&f=…`) split by format; the sidebar keeps cross-format tools only.
- **Document scanner** (`/scan`, `apps/workspace/src/lib/scan.ts`). OCR is not done yet.
- **Word to PDF on the device** (`packages/engines-browser/src/docx-pdf/`): own DOCX reader, Word-like layout engine and TrueType embedder; fonts Carlito/Caladea/Arimo/Tinos/Cousine fetched per script subset. About 270 KB on first use. Not reproduced: floating shapes (placed inline), charts, SmartArt, columns.
- **PDF to Markdown** (`packages/engines-browser/src/pdf-markdown.ts`), image and animated-GIF previews in Convert, GIF option for videos (hands off to GIF Studio).
- **Ads** (`docs/ADS.md`, one config: `ads.config.json`): Perch Ads live in the workspace sidebar (235x120) and as a sticky bar on Home (728x60); cookie-free, no consent message; CSP widened only for perchads.com by `scripts/ads.mjs`. Google AdSense is built but **off** until AdSense approves filelynx.app (meta tag and ads.txt are live) and the founder publishes the EU consent message.
- Warm off-white light theme; PNG/ICO favicons; README restyled.

Next up (founder-approved direction):
- **PPTX to PDF**, same lightweight approach as Word (render slides, e.g. pptx-svg, then PDF). No LibreOffice, no server.
- **OCR** for scanned PDFs and the scanner (Tesseract.js with self-hosted language data).
- Switch AdSense on after approval: the founder sends the two ad-unit ids, then follow `docs/ADS.md`.
- Founder tasks: Search Console reindex and sitemap, DNSSEC DS at Namecheap, Perch manual ad review (spaces auto-accept now).
- `marketing/medium/` (untracked) holds screenshots for a Medium post; the draft itself is a Claude doc, not in the repo.

Gotchas: run pnpm from PowerShell with `$env:APPDATA\npm` on PATH (Git Bash's pnpm shim is broken); Git Bash heredocs eat backslashes and run backticks, so write code and Markdown through the file tools or Node; `wrangler dev` loses its assets when `vite build` empties `dist`, so restart it on a new port after a rebuild.

## Verification snapshot

| Check | Result |
| --- | --- |
| Unit tests (`pnpm test`) | **281 passed** (2026-12-07), including the conversion-matrix freshness check, queue-limit invariants, the video→GIF clip planner, PDF page numbers and crop on rotated pages,, including GIF rotate/flip/effects/frame-list operations, picture QR codes and barcodes verified by two independent decoders (jsQR, ZXing), GIF engine output checked with libvips, PDF compression with a real libvips recoder, and signature placement on rotated pages |
| End-to-end (`pnpm test:e2e`, production build) | **186 / 186 passed** (2026-12-07; plus 4 WebMCP tests added since, all passing), including PDF rotate (multi-file), page numbers and crop checked with pdf-lib, and axe-core accessibility checks on 11 workspace screens — every published single-file conversion (Chromium) and all 40 audio/video edges plus trim and mute (Google Chrome, outputs checked with ffprobe), plus GIF Studio, text tools, PDF drag-reorder, compress, watermark, metadata, sign, picture QR, barcode generator and barcode reading, downloads checked independently (sharp/libvips, pdf-lib, fflate). Also **170 / 170 against the live deployment** (work.filelynx.app, real CSP) |
| Type check (`pnpm -r typecheck`, `astro check`) | 0 errors |
| Public site build + dist audit (`check:dist`) | 110 pages (79 conversion guides, 21 tool pages incl. landing pages under /tools/), OK (no inline script/style, no third-party requests, CSP present, unprefixed `backdrop-filter` survives minification) |
| Release audit (`check:release`) | ❌ fails by design: founder placeholders on privacy, terms, contact, accessibility pages |
| Lint (`pnpm lint`, typescript-eslint) | Clean |
| Agent readiness | isitagentready.com: level 1 → **4 (Agent-Integrated)**, 11 checks pass (2026-12-07). Passing: robots, sitemap, Link headers, Markdown negotiation, Search for Agents, AI rules, Content Signals, API catalog, Agent Skills, WebMCP (7 tools, verified executing in Chrome 158), ARD. Deliberately not done: DNS-AID, MCP Server Card, OAuth/auth.md, A2A, Personal Agent Protocol (no real service to describe yet) |
| CI | `.github/workflows/ci.yml`: install, fixtures, typecheck, lint, unit, build, dist audit, matrix freshness, e2e — repository: github.com/FrankPonce/filelynx (public, PolyForm Noncommercial 1.0.0) |

## Product surface

| Area | Status | Notes |
| --- | --- | --- |
| Public site (filelynx.app) | ✅ | Astro static site: home (ten-pillar expandable index built on `<details name>` with animated panels; registry-driven stat strip; three.js hero: a tunnel of monochrome file cards with depth of field, bloom and scroll/pointer parallax; lazy, paused off-screen, still frame for reduced motion, skipped on Save-Data/no WebGL), tools (grouped by engine family), 79 conversion landing pages (hand-written, one per published route with a slug), 20 tool pages, formats, pricing (proposed Guest/Free/Pro/Founding tiers, nothing on sale), developers (AI agents: `/capabilities.json` generated from the registry, planned MCP/CLI/API), desktop, about, privacy/terms/contact/accessibility (drafts), licences, 404, sitemap, robots, llms.txt |
| Visual identity | ✅ | White on black, no accent, square, uppercase Figtree headings, traced logo, lynx loader, acrylic glass, scroll reveals |
| Workspace (work.filelynx.app) | ✅ | Static boot skeleton until the app loads, skeletons for lazy tool views, a restrained motion layer (view sections rise in with a stagger, rows slide in, thumbnails wait on size-stable shimmer placeholders and fade in; all off with reduced motion; the lynx loader only for running jobs); drop/paste/pick files, real-format detection, target picker with multi-step routes, options panel, batch queue, ZIP download, "use as input" chaining |
| PDF tools | ✅ | Compress (re-encodes embedded photos at 150/110/72 dpi, keeps the original when not smaller), sign (draw/type/upload, click to place, rotation-aware), watermark (centred/tiled), metadata viewer/editor (Info + XMP), merge, split, organise (drag to reorder or Earlier/Later buttons, rotate, extract, delete; reorder is the tested `pdf.extract` edge with a permutation), images → PDF |
| QR & barcodes | ✅ | QR generator (URL/text/Wi-Fi/vCard/email/SMS/phone; classic with colours/logo as PNG/SVG/PDF, or **picture QR**: the picture shows through, data modules become dots, dots grow until jsQR and ZXing both decode it); **barcode generator** (Code 128 with set B/C switching, EAN-13, UPC-A, EAN-8 with check digits; SVG/PNG/PDF; ZXing scan check); reader for QR plus EAN/UPC/Code 128/Code 39/ITF/Data Matrix/PDF417/Aztec via a ZXing fallback (@zxing/library, MIT) |
| GIF Studio | ✅ | **v2 editor:** a player that plays the edited result live (play/pause, frame stepping, scrubber), tabs for Timing, Size (crop presets, rotate, flip, width), Effects (brightness, contrast, saturation, hue, greyscale, sepia, invert), Text (caption size, colour, outline, frame range), Frames (delete, duplicate, reorder, per-frame time) and Export (GIF, MP4, WebM). Also: images → GIF, video → GIF (browser decoder, exact-timestamp seeking, clips ≤ 60 s), GIF editor (trim, crop presets/custom, resize, caption, speed 0.25–4× or fixed delay, reverse, boomerang, loop count, colours, frame skip, frame differencing), GIF → PNG frames ZIP, sprite sheet → GIF. Session worker holds frames; cancellable; tab-title progress; leave-page warning. gifuct-js (MIT) decode, gifenc (MIT) encode |
| Text tools | ✅ | Word counter, character counter (graphemes, UTF-8 bytes, sentences, paragraphs, reading/speaking time, SMS segments GSM-7/UCS-2, platform limits, top words; draft kept in sessionStorage), fancy text generator (20 Unicode styles incl. the out-of-block letters) |
| Command palette (Ctrl+K) | ✅ | Understands "png to webp", "word to markdown", "url to qr", "compress png", "scan qr", "mp4 to gif", "reverse a gif", "word count", "instagram font"; aliases, one-typo tolerance, every registry conversion and multi-step route; no LLM |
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
| Audio / video | ✅ | MP4, MOV, WebM ⇄ each other; video → MP3/WAV/M4A/OGG; MP3/WAV/OGG/M4A ⇄ each other; same-format trim, compress (quality, max height) and remove audio | Mediabunny (MPL-2.0) on WebCodecs, streams copied when possible; MP3 via @mediabunny/mp3-encoder (LAME, LGPL, separate lazily loaded worker). Needs a browser with WebCodecs; FLAC output unpublished (no browser FLAC encoder) |
| QR decode | ✅ | image → text | jsQR (Apache-2.0) |

Full list: [CONVERSION_MATRIX.md](CONVERSION_MATRIX.md) (122 published, 15 unpublished).

## Partially done

- **Landing pages** ✅ — every published route with an SEO slug has hand-written copy (79 pages). Next: Search Console / Bing submission, structured data review, internal linking from the formats page.
- **Home "What it does"** 🟡 — shows Images, GIF Studio, PDF, Documents, Spreadsheets, Data, Fonts, Archives, Text, QR; the target structure is the ten categories in ROADMAP.md.
- **Workspace screenshots** 🟡 — regenerate with `pnpm shots` after visual changes (needs the workspace dev server).
- **Licences file** ✅ — regenerated with `pnpm run licenses` (note: plain `pnpm licenses` runs pnpm's built-in command). Five packages ship no licence file; their package.json declares MIT/BSD.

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
| Deploy command | **Public site (Workers Static Assets since 2026-12-07):** `pnpm --filter @filelynx/web build`, then `npx wrangler@4 deploy` from `apps/web` (config in `apps/web/wrangler.jsonc`). **Workspace (Workers Static Assets since 2026-12-07):** `pnpm --filter @filelynx/workspace build`, then `npx wrangler@4 deploy` from `apps/workspace` (assets only, `apps/workspace/wrangler.jsonc`). |
| Live verification | E2E suite run against https://work.filelynx.app with the production CSP: all routes passed except WOFF2 (now unpublished) |
| Email | MX/TXT records copied from Namecheap; Namecheap forwarding needs its own DNS, so use Cloudflare Email Routing if @filelynx.app mail is wanted |

## Not started

See [ROADMAP.md](ROADMAP.md).
