<div align="center">

<a href="https://filelynx.app">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset=".github/assets/banner-light.svg">
    <img src=".github/assets/banner-dark.svg" alt="FileLynx. Any file. Handled. Private file conversion that runs in your browser. Files are never uploaded." width="100%">
  </picture>
</a>

<br>

[![Site](https://img.shields.io/badge/site-filelynx.app-ffffff?style=for-the-badge&labelColor=000000)](https://filelynx.app)
[![Workspace](https://img.shields.io/badge/workspace-work.filelynx.app-ffffff?style=for-the-badge&labelColor=000000)](https://work.filelynx.app)
[![Privacy](https://img.shields.io/badge/files-never%20uploaded-ffffff?style=for-the-badge&labelColor=000000)](#-how-the-privacy-works)
[![CI](https://img.shields.io/github/actions/workflow/status/FrankPonce/filelynx/ci.yml?branch=main&style=for-the-badge&label=CI&labelColor=000000&color=ffffff)](https://github.com/FrankPonce/filelynx/actions/workflows/ci.yml)
<br>
![Astro](https://img.shields.io/badge/astro-public%20site-ffffff?style=for-the-badge&logo=astro&logoColor=white&labelColor=000000)
![React](https://img.shields.io/badge/react%20%2B%20vite-workspace-ffffff?style=for-the-badge&logo=react&logoColor=white&labelColor=000000)
![TypeScript](https://img.shields.io/badge/typescript-everywhere-ffffff?style=for-the-badge&logo=typescript&logoColor=white&labelColor=000000)
![Cloudflare](https://img.shields.io/badge/cloudflare-workers%20static%20assets-ffffff?style=for-the-badge&logo=cloudflare&logoColor=white&labelColor=000000)
[![Licence](https://img.shields.io/badge/licence-PolyForm%20Noncommercial-ffffff?style=for-the-badge&labelColor=000000)](LICENSE.md)

[**▶ Open the workspace**](https://work.filelynx.app) · [**Site**](https://filelynx.app) · [**Features**](#-what-it-does) · [**Privacy**](#-how-the-privacy-works) · [**Architecture**](#%EF%B8%8F-architecture) · [**Quickstart**](#-quickstart) · [**Repo map**](#%EF%B8%8F-repository-map) · [**Licence**](#-licence)

</div>

---

## 🎯 Overview

FileLynx is a free file toolkit that runs in your browser. Convert, compress, edit, sign and scan images, video, audio, PDFs, Word documents, spreadsheets, data, archives and fonts. Every file is read, converted and checked on your own device, in your own tab. **Nothing is uploaded, and there is no account.**

> *Any file. Handled.*

| | |
|---|---|
| **Problem** | Most online converters work by uploading your file to someone else's server: contracts, scans of IDs, family photos, payroll sheets. You can't see what happens to it after that. |
| **Approach** | Do the work where the file already is. The conversion engines are WebAssembly and JavaScript running in Web Workers in the user's tab, so the file never needs to leave the device. |
| **Honest catalogue** | A conversion is offered only when an adapter implements it, a fixture exercises it and an automated test checks the output with a different decoder than the one that made it. What a conversion loses is stated on its page. |
| **Live** | [filelynx.app](https://filelynx.app) (the site that explains the tools) · [work.filelynx.app](https://work.filelynx.app) (the workspace that opens and converts files) |
| **Status** | Live. [docs/STATUS.md](docs/STATUS.md) says exactly what works today, [docs/ROADMAP.md](docs/ROADMAP.md) what comes next, and [docs/CONVERSION_MATRIX.md](docs/CONVERSION_MATRIX.md) lists every published conversion. |
| **Built by** | [Gravital Technologies](https://filelynx.app/about/) · [Frank Ponce](https://github.com/FrankPonce) |
| **Stack** | TypeScript · Astro · React 19 · Vite · Web Workers · WebAssembly · WebCodecs · pdf-lib · PDF.js · Mediabunny · three.js · Vitest · Playwright · pnpm · Cloudflare Workers Static Assets |

| Public site | Workspace home |
|---|---|
| [![The FileLynx public site: Any file. Handled.](.github/assets/screenshots/site-home.webp)](https://filelynx.app) | [![The workspace home: drop any file, quick actions and every tool category](.github/assets/screenshots/workspace-home.webp)](https://work.filelynx.app) |
| **GIF Studio** | **Document scanner** |
| [![GIF Studio: images, video, edit a GIF, sprite sheet](.github/assets/screenshots/workspace-gif.webp)](https://work.filelynx.app/gif) | [![Scan a document: camera or photos of pages, straightened into a PDF](.github/assets/screenshots/workspace-scan.webp)](https://work.filelynx.app/scan) |

---

## ✨ What it does

| Area | What you can do |
|---|---|
| 📄 **PDF** | Merge, split, organise (drag to reorder, rotate, extract, delete), rotate, crop, compress, sign (draw, type or upload, click to place), watermark, add page numbers, edit metadata · PDF → images, text or Markdown · images → PDF |
| 📝 **Word to PDF** | DOCX → PDF laid out on the device, with real, selectable text and metric-compatible fonts fetched only when the document uses them. No LibreOffice, no server |
| 📑 **Documents** | DOCX → HTML, Markdown or plain text · Markdown ⇄ HTML · HTML → text |
| 📷 **Document scanner** | Photograph a page or use the camera: FileLynx finds the four corners, straightens the page and makes it look scanned (auto levels, greyscale or black and white). Several pages make one PDF |
| 🖼️ **Images** | PNG, JPG, WebP, AVIF, GIF, BMP, TIFF and ICO in and out (HEIC where the browser can decode it) · compress to a target size · resize, rotate, flip · SVG → raster · raster → SVG tracing |
| 🎞️ **GIF Studio** | Images → GIF · video → GIF · an editor with a live player (timing, crop, rotate, flip, effects, captions, per-frame edits) exporting GIF, MP4 or WebM · reverse, boomerang, speed · GIF → PNG frames · sprite sheet → GIF |
| 🎬 **Video and audio** | MP4, MOV and WebM between each other · video → MP3, WAV, M4A or OGG · audio formats between each other · trim, compress and remove audio. Streams are copied when possible (needs a browser with WebCodecs) |
| 📊 **Spreadsheets and data** | XLSX, ODS and legacy XLS ⇄ CSV, TSV and JSON · XLSX ⇄ ODS · CSV, TSV, JSON, YAML, XML and TOML conversions · JSON formatter |
| 🗜️ **Archives** | ZIP, TAR, TAR.GZ, 7Z and RAR → ZIP, TAR or TAR.GZ |
| 🔤 **Fonts** | TTF and OTF ⇄ WOFF, lossless repackaging |
| 🔳 **QR codes and barcodes** | QR generator (URL, text, Wi-Fi, contact, email, SMS, phone) as a classic code or a **picture QR** that two independent decoders must read · barcode generator (Code 128, EAN-13, UPC-A, EAN-8) · reader for QR and common barcodes |
| ✍️ **Text** | Word counter · character counter (platform limits, SMS segments, reading time) · fancy text generator |
| ⌨️ **Everywhere** | Real-format detection · batch queue with ZIP download · "use as input" to chain steps · <kbd>Ctrl</kbd> <kbd>K</kbd> command palette that understands "png to webp" or "mp4 to gif" · light and dark themes |
| 🤖 **AI agents** | Agents can find and use the tools through WebMCP, an Agent Skill, `llms.txt` and Markdown versions of the pages |

---

## 🔒 How the privacy works

| | |
|---|---|
| **Local first** | Conversions run in Web Workers (or on the main thread where a library needs it) inside your tab. No file bytes or file names leave the device. |
| **Two origins** | The public site and the workspace are separate origins. The workspace has a strict Content Security Policy (`connect-src 'self'`) and loads no third-party scripts, fonts or analytics. |
| **Verified outputs** | Every result is validated (real signature, parsed header, UTF-8, JSON or XML parse…) before it can be downloaded. |
| **Nothing to sign up for** | Files stay in the tab and are cleared when you close it. No account, no upload, no queue on a server. |

Security notes are in [docs/SECURITY.md](docs/SECURITY.md), and product decisions in [docs/DECISIONS.md](docs/DECISIONS.md).

---

## 🏗️ Architecture

Two static apps on Cloudflare's edge. Neither has a backend that receives files: the server only ever sends the app, and the work happens in the browser.

```mermaid
%%{init: {'theme':'base','themeVariables':{'background':'#000000','primaryColor':'#0a0a0a','primaryTextColor':'#ffffff','primaryBorderColor':'#ffffff','lineColor':'#a3a3a3','textColor':'#ffffff','clusterBkg':'#000000','clusterBorder':'#3a3a3a','edgeLabelBackground':'#000000','fontFamily':'Figtree, Segoe UI, sans-serif'}}}%%
flowchart LR
    U([🧍 You]) --> S["🌐 filelynx.app<br/>Astro static site<br/>explains the tools"]
    S -->|Launch FileLynx| W
    U -->|drop, paste or pick files| W
    subgraph tab ["Your browser tab (work.filelynx.app)"]
        W["⚛️ Workspace<br/>Vite + React"] --> C["🧭 @filelynx/core<br/>detect · route · options · limits"]
        C --> E["⚙️ @filelynx/engines-browser<br/>Web Workers · WebAssembly · WebCodecs"]
        E --> V{"✅ validate output"}
        V --> D["⬇️ download or ZIP"]
    end
    CF[("☁️ Cloudflare<br/>Workers Static Assets")] -.->|serves the app only| S
    CF -.->|serves the app only| W
```

| Package | Job |
|---|---|
| `packages/core` | Format registry, real-format detection, conversion edges and multi-step routing, options, limits, output validation |
| `packages/engines-browser` | The adapters that do the work: raster, PDF, Word to PDF, sheets, DOCX, markup, data, fonts, archives, vector tracing, audio and video, QR and barcodes, plus the GIF Studio engine and session worker |
| `packages/content` | Hand-written copy for the tool and conversion pages |
| `packages/ui` | Design tokens, base CSS, theme, brand marks and the lynx loader |
| `packages/test-fixtures` | Generated test fixtures and a few committed static ones |

---

## 🎨 Design

| | |
|---|---|
| **Palette** | White on black, no accent colour. Hierarchy comes from weight, size and greys. Red and amber only signal errors and warnings. Opt-in light theme (black on warm white). |
| **Type** | Figtree for everything, with heavy uppercase display headings. Geist Mono for code. Self-hosted. |
| **Surfaces** | Square corners, hairline rules, no shadows. Every button is acrylic: frosted glass with a faint grain, a top-left sheen and a hairline light edge. |
| **Mark** | The lynx in a folded file card, traced to SVG (`pnpm brand`). |
| **Motion** | Restrained: sections rise in, rows slide in, the three.js hero is a tunnel of monochrome file cards. All of it is off with reduced motion. |

---

## 🚀 Quickstart

Needs Node ≥ 22.12 and pnpm 10 (`corepack enable`).

```bash
pnpm install
pnpm fixtures      # generate the test fixtures
pnpm dev           # public site on :4321, workspace on :5173
pnpm verify        # lint, typecheck, unit tests, build, end-to-end
```

| Command | What it does |
|---|---|
| `pnpm dev:web` · `pnpm dev:workspace` | Run one app |
| `pnpm test` | Unit tests (Vitest) |
| `pnpm test:e2e` | Playwright: builds the workspace and runs every published single-file conversion through the real UI, checking each download with an independent decoder. Needs `pnpm exec playwright install chromium chrome`, and FFmpeg for the media checks |
| `pnpm typecheck` · `pnpm lint` | TypeScript across all packages (`astro check` for the site) · ESLint |
| `pnpm build` | Build both apps |
| `pnpm --filter @filelynx/web check:dist` | Audit the built site: no inline scripts or styles, no third-party requests, CSP headers present |
| `pnpm docs:matrix` | Regenerate [docs/CONVERSION_MATRIX.md](docs/CONVERSION_MATRIX.md) from the registry |
| `pnpm run licenses` | Regenerate the third-party notices for both apps |
| `pnpm og` · `pnpm shots` · `pnpm brand` | Regenerate the share image, workspace screenshots and brand SVGs |

CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs the same checks on every push to `main`: typecheck, lint, unit tests, build, the site audit, a conversion-matrix freshness check and the end-to-end suite.

---

## 🗂️ Repository map

```
apps/
  web/              Astro public site, filelynx.app (static, strict CSP, never handles files)
  workspace/        Vite + React app, work.filelynx.app (the converter)
  api/              placeholder (future agent/REST API)
  desktop/          placeholder (future desktop app)
packages/
  core/             registry, detection, edges, routing, options, limits, validation
  engines-browser/  conversion adapters, GIF Studio engine, workers
  content/          copy for tool and conversion pages
  ui/               tokens, base CSS, theme, brand marks, loader
  test-fixtures/    generated and static fixtures
e2e/                Playwright suites
scripts/            licences, OG image, screenshots, brand tracing, matrix generator, dist audit
docs/               status, roadmap, decisions, security, licences, conversion matrix
```

New here, or an AI coding agent? Start with [AGENTS.md](AGENTS.md).

---

## 📄 Licence

Source-available under the [PolyForm Noncommercial License 1.0.0](LICENSE.md), © 2026 Gravital Technologies. You may read, run, modify and share the code for any noncommercial purpose. Selling it, or using it commercially, needs a separate licence from Gravital Technologies. The licence grants no rights to the FileLynx name or logo.

Third-party components keep their own licences: see [docs/LICENSES.md](docs/LICENSES.md) and each app's `/third-party-notices.txt`.

<br>

<div align="center">
  <a href="https://filelynx.app">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="packages/ui/brand/filelynx-lockup-white.svg">
      <source media="(prefers-color-scheme: light)" srcset="packages/ui/brand/filelynx-lockup.svg">
      <img src="packages/ui/brand/filelynx-lockup-white.svg" alt="FileLynx" height="44">
    </picture>
  </a>
  <br><br>
  <sub>A <b>Gravital Technologies</b> product · <a href="https://filelynx.app">filelynx.app</a> · <a href="https://work.filelynx.app">work.filelynx.app</a></sub>
</div>
