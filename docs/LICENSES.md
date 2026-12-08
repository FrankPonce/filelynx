# Licences

FileLynx's own code is source-available under the PolyForm Noncommercial License 1.0.0 (`LICENSE.md`):
free for noncommercial use, commercial use needs a separate licence. It ships open-source components; this file
records the policy and the notable cases. The complete, generated list (99 packages at the last run) is
`apps/web/src/data/licenses.json`, rendered at `/licenses/`, with full texts in each app's
`/third-party-notices.txt`. Regenerate with `pnpm licenses` after any dependency change.

## Policy

- Allowed in shipped code: MIT, ISC, BSD-2/3, Apache-2.0, 0BSD, Zlib, MPL-2.0 (file-level copyleft; we do not modify those files), SIL OFL for fonts.
- LGPL only as a separate, replaceable module (e.g. a standalone WebAssembly file), with notice and a source link.
- Not allowed: GPL, AGPL, SSPL, non-commercial or "research only" licences, model weights with use restrictions.
- Dual-licensed packages: we take the permissive option and record it here.

## Notable components

| Component | Licence | Notes |
| --- | --- | --- |
| SheetJS CE 0.20.3 | Apache-2.0 | Vendored tarball from cdn.sheetjs.com (`vendor/`) |
| jszip 3.10.2 (via mammoth) | MIT OR GPL-3.0-or-later | **We use it under MIT.** |
| mammoth | BSD-2-Clause | |
| pdf.js / pdfjs-dist | Apache-2.0 | Runtime data served from the workspace origin |
| pdf-lib | MIT | |
| jSquash (WebP, AVIF codecs) | Apache-2.0 | Wraps libwebp (BSD-3), libavif (BSD-2), libaom (BSD-2 + AOM Patent License 1.0), dav1d (BSD-2). The codec licence texts are not included in the npm packages; they are added by `scripts/licenses.mjs`. |
| vtracer-wasm / VTracer (visioncortex) | MIT | |
| fonteditor-core (woff2 wasm) | MIT | `package.json` lacks a `license` field; the bundled LICENSE file is MIT. Contains Google woff2 (MIT) and Brotli (MIT). |
| libarchive-wasm | MIT | libarchive itself is BSD-2-Clause; not yet published (archives blocked) |
| fflate | MIT | |
| marked, turndown, @joplin/turndown-plugin-gfm | MIT | |
| fast-xml-parser | MIT | |
| smol-toml | BSD-3-Clause | |
| yaml | ISC | |
| PapaParse, jsQR, qrcode, gifenc, UTIF | MIT / Apache-2.0 / MIT / MIT / MIT | |
| React, lucide-react | MIT / ISC | Workspace only |
| Astro | MIT | Build-time only for the public site |
| Figtree, Geist Mono | SIL OFL 1.1 | Self-hosted |
| Carlito, Caladea, Arimo, Tinos, Cousine (via Fontsource) | SIL OFL 1.1 | Self-hosted; metric-compatible stand-ins for Calibri, Cambria, Arial, Times New Roman and Courier New in Word → PDF. Each script subset is fetched only when a document uses it. |
| zod | MIT | |

## Build and test only (not shipped)

sharp (Apache-2.0; prebuilt libvips binaries are LGPL-3.0 — used only in scripts and tests, never
distributed), Playwright (Apache-2.0), Vitest (MIT), TypeScript (Apache-2.0), docx (MIT), opentype.js (MIT),
wawoff2 (MIT), linkedom (ISC), tsx (MIT). Test fixtures include Geist Mono (OFL) and a libarchive test RAR
(BSD-2) — see `packages/test-fixtures/static/ATTRIBUTION.md`.

## Pending decisions

| Item | Licence question |
| --- | --- |
| HEIC decoder (libheif + libde265) | LGPL-3.0 and HEVC patent pool exposure — founder decision |
| MP3 encoding: LAME via `@mediabunny/mp3-encoder` (MPL-2.0 wrapper) | LAME is LGPL. Shipped as a separate, lazily loaded chunk that runs in its own worker and is only fetched when an MP3 is written; replaceable by swapping that module. Source: https://lame.sourceforge.io/ |
| Audio/video container and codec plumbing: Mediabunny | MPL-2.0 (file-level copyleft; unmodified) |
| FFmpeg.wasm (possible fallback) | Only an LGPL-only build without x264/x265 (GPL) is acceptable |
| Oktah Neue (preferred brand font) | Commercial web font licence required |
| ML models (background removal, upscaling) | Only weights with commercial-use licences (e.g. Apache-2.0, MIT, BSD); several popular ones (RMBG-1.4/2.0) are non-commercial |
