# FileLynx

**Any file. Handled.** Private file conversion that runs in the browser. Files are read,
converted and checked on the user's own device; they are never uploaded.

A Gravital Technologies product.

- Public site: `apps/web` → **filelynx.app** (static, explains the tools, never touches files)
- Workspace: `apps/workspace` → **work.filelynx.app** (the app that opens and converts files)

> Status: live at https://filelynx.app (pre-launch: legal pages pending). See [docs/STATUS.md](docs/STATUS.md) for exactly what works today,
> [docs/ROADMAP.md](docs/ROADMAP.md) for what comes next, and
> [docs/CONVERSION_MATRIX.md](docs/CONVERSION_MATRIX.md) for every published conversion.

## What it does today

| Family | Highlights |
| --- | --- |
| Images | PNG, JPG, WebP, AVIF, GIF, BMP, TIFF, ICO (and HEIC where the browser can decode it); resize, compress to a target size, rotate, flip; SVG → raster; raster → SVG tracing (VTracer) |
| GIF Studio | Images → GIF, video → GIF, GIF editor (trim, crop, resize, caption, speed, reverse, boomerang, loop, colours), GIF → PNG frames, sprite sheet → GIF |
| PDF | Merge, split, organise (drag to reorder, rotate, delete, extract), pages → PNG/JPG, text extraction, images → PDF |
| Spreadsheets | XLSX, ODS, legacy XLS ⇄ CSV / TSV / JSON; XLS → XLSX; XLSX ⇄ ODS |
| Documents | DOCX → HTML, Markdown, plain text; Markdown ⇄ HTML; HTML → text |
| Data | CSV, TSV, JSON, YAML, XML, TOML conversions; JSON formatter |
| Archives | ZIP, TAR, TAR.GZ, 7Z, RAR → ZIP / TAR / TAR.GZ |
| Fonts | TTF / OTF ⇄ WOFF (lossless repackaging); WOFF2 pending an eval-free codec |
| Text | Word counter, character counter (limits, SMS segments, reading time), fancy text generator |
| QR codes | Generate (URL, text, Wi-Fi, contact, email, SMS, phone) with a scan check; read from images |

122 conversions and 20 tools are published. Each has automated tests: every single-file conversion and every interactive tool runs through the real UI in Playwright (122 e2e tests), with the result checked by an independent decoder (libvips, pdf-lib, fflate…). The plan for everything else is in [docs/ROADMAP.md](docs/ROADMAP.md).

## Principles

1. **Local first.** Conversions run in Web Workers (or the main thread where a library requires it) inside the user's tab. No file bytes or names leave the device.
2. **Two origins.** The public site may one day carry ads; the workspace never will. The workspace has a strict CSP (`connect-src 'self'`), no third-party scripts, fonts or analytics.
3. **Honest catalogue.** A conversion is offered only if an adapter implements it, a fixture exercises it and tests verify the output. Losses are stated on every page.
4. **Verify outputs.** Every result is validated (real signature, parsed header, UTF-8, JSON/XML parse…) before it can be downloaded.
5. **No surprise costs.** Nothing here requires paid infrastructure. Cloud features, ads and billing are behind explicit founder decisions (see [docs/DECISIONS.md](docs/DECISIONS.md)).

## Getting started

Requirements: Node ≥ 22.12 (22.23 used in development), pnpm 10 (`corepack enable` or `npm i -g pnpm`).

```bash
pnpm install
pnpm fixtures          # generate test fixtures (needed by tests)
pnpm dev               # public site on :4321 and workspace on :5173
```

| Command | What it does |
| --- | --- |
| `pnpm dev:web` / `pnpm dev:workspace` | Run one app |
| `pnpm test` | Unit tests (Vitest, Node) |
| `pnpm test:e2e` | Playwright: builds the workspace and runs every published single-file conversion in Chromium |
| `pnpm typecheck` | TypeScript across all packages (`astro check` for the site) |
| `pnpm build` | Build both apps |
| `pnpm --filter @filelynx/web check:dist` | Audit the built site: no inline scripts/styles, no third-party requests, CSP headers present |
| `pnpm --filter @filelynx/web check:release` | Same, and fails while founder placeholders remain (legal pages) |
| `pnpm licenses` | Regenerate third-party notices for both apps |
| `pnpm docs:matrix` | Regenerate `docs/CONVERSION_MATRIX.md` from the registry |
| `pnpm og` / `pnpm shots` / `pnpm brand` | Regenerate the share image, workspace screenshots, brand SVGs |

## Repository layout

```
apps/
  web/            Astro public site (static, strict CSP, no file handling)
  workspace/      Vite + React app: the converter (work.filelynx.app)
  api/            placeholder (future: agent/REST API, transfers)
  desktop/        placeholder (future: desktop app)
packages/
  core/           format registry, detection, conversion edges, routing, options, limits, validation
  engines-browser/ adapters that perform conversions (raster, PDF, sheets, docx, markup, data, fonts, archives, vectorize, QR) and the GIF Studio engine + session worker
  content/        hand-written SEO copy for tool and conversion pages
  ui/             design tokens, base CSS, theme, brand marks and loader
  test-fixtures/  generated fixtures + a few committed static ones (see static/ATTRIBUTION.md)
e2e/              Playwright suites
scripts/          licences, OG image, screenshots, brand tracing, matrix generator, dist audit
docs/             status, roadmap, decisions, security, licences, conversion matrix, architecture
```

Start with [AGENTS.md](AGENTS.md) if you are an AI agent or a new contributor.

## Licence

Source-available under the [PolyForm Noncommercial License 1.0.0](LICENSE.md) — © 2026 Gravital Technologies.
You may read, run, modify and share the code for any noncommercial purpose. Selling it, or using it
commercially, needs a separate licence from Gravital Technologies. The licence does not grant rights to
the FileLynx name or logo. Third-party components and their licences are listed in
[docs/LICENSES.md](docs/LICENSES.md) and in each app's `/third-party-notices.txt`.
