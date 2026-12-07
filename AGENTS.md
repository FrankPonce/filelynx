# AGENTS.md

Instructions for AI coding agents (and humans) working in this repository. Read this before
changing anything. The product context is in [README.md](README.md); current state in
[docs/STATUS.md](docs/STATUS.md); the agreed to-do list in [docs/BACKLOG.md](docs/BACKLOG.md) (keep it
current: tick items only when implemented, tested and deployed).

## Hard rules

1. **Never send user files anywhere.** Workspace code must not add network requests that carry file bytes, names or metadata. The workspace CSP is `connect-src 'self'`; do not widen it.
2. **Never advertise what isn't tested.** A conversion edge is `verified` only when: an adapter implements it, a fixture exists in `packages/test-fixtures`, unit tests check the output, and (for single-file edges) `e2e/conversions.spec.ts` passes for it. Otherwise use `status: 'experimental'` with a `blocker` explaining why.
3. **Validate outputs.** Every adapter output goes through `validateOutput` (core). Add format checks there for new output formats.
4. **No inline scripts or styles on the public site.** `script-src 'self'; style-src 'self'`. Put JS in `apps/web/public/js/`, CSS in stylesheets. `pnpm --filter @filelynx/web check:dist` must pass.
5. **No paid infrastructure, live billing, live ad networks or new credentials** without explicit founder approval. Record such needs in docs/DECISIONS.md instead.
6. **Licences.** Check every new dependency's licence. GPL and AGPL are not acceptable in shipped code. LGPL only as a separate, replaceable module, noted in docs/LICENSES.md. Run `pnpm licenses` after dependency changes.
7. **Don't invent facts:** no fake reviews, user counts, benchmarks, legal entity details or prices. Founder-only details use `<Todo>` placeholders (`data-founder-todo`).
8. **Don't commit or push** unless the user asks.

## How a conversion works

```
file → detectFormat (core/detect.ts: magic bytes + structure; extension only as a hint)
     → targetsFor (workspace/lib/runtime.ts: direct edges + routes from core/routing.ts)
     → runJob (engines-browser/runner.ts: one Web Worker per job, or main thread if edge.thread === 'main')
     → adapter (engines-browser/<engine>.ts, lazy-loaded via adapters.ts)
     → validateOutput (core/validate.ts) → download
```

### Adding a conversion

1. Format: add to `packages/core/src/formats.ts` (and detection in `detect.ts` if new).
2. Edge: add to `packages/core/src/edges.ts` with honest `preserves` / `discards`, `loss`, `limitsId`, `optionsSchemaId`, a fixture id, and `seoSlug` only if there will be a landing page.
3. Options: add a zod schema in `core/src/options.ts` and register it in `OPTION_SCHEMAS`; add controls in `apps/workspace/src/components/OptionsPanel.tsx`.
4. Adapter: implement in `packages/engines-browser/src/`, register in `adapters.ts`. Respect `getLimits`, check zip expansion (`zipExpandedSize`) for container formats, throw `ConversionError` with a helpful hint.
5. Fixture: generate it in `packages/test-fixtures/scripts/generate.mjs` (prefer independent tools to produce inputs). Static, non-generable files go in `static/` with attribution.
6. Tests: unit test in `packages/engines-browser/test/` that checks output with an independent decoder; add output checks to `e2e/conversions.spec.ts` if the format is new.
7. Content: if `seoSlug` is set, write copy in `packages/content/src/convert.ts`; tests fail if copy references unpublished edges.
8. Regenerate docs: `pnpm docs:matrix`.

## Gotchas learned the hard way

- **Python/heredoc edits and `\n`**: scripted edits through shell heredocs have turned `\n` in source into real newlines more than once. Prefer the editor tool for code containing escapes.
- **Vite dev server re-optimises deps** when new dependencies appear and reloads pages mid-test. Run e2e against the production build (the Playwright config does this).
- **Emscripten modules in module workers**: `importScripts` doesn't exist there, so some glue code (wawoff2) never initialises. fonteditor-core's woff2 needs `window`; font edges run on the main thread.
- **vtracer-wasm** takes VTracer's *converter* units: angles in radians, colour precision as bits lost (8 − n), speckle as area (n²). See `vectorize.ts`.
- **SheetJS**: write dates as serials (no `cellDates` on write), `bookSST: true`; ODS output is repackaged so `mimetype` is first and stored (`conformOdf`).
- **mammoth** wants `{ buffer }` in Node and `{ arrayBuffer }` in browsers.
- **libarchive-wasm** loses non-ASCII file names (C locale), so ZIP/TAR use FileLynx's own readers and libarchive is only used for 7Z/RAR (with a warning). It can trap on non-archive input — signatures are checked first.
- **CSS minifier keeps only the last of a prefixed/unprefixed pair**: write `-webkit-backdrop-filter` first and `backdrop-filter` last, or Chrome loses the glass in production only. `check-web-dist.mjs` fails the build if it happens again.
- **`pnpm licenses` is a built-in pnpm command**; the notices generator is `pnpm run licenses`.
- **Base reset caps `canvas` at `max-width: 100%`**: full-bleed canvases need `max-width: none`.
- **The built-in browser pane, when hidden, renders WebGL in software** and throttles frames: judge the hero scene in a real browser, not from pane screenshots.
- **Tools without conversion edges** (GIF Studio, text tools) have `edgeIds: []`; they are published only with e2e coverage in `e2e/tools.spec.ts`.
- **Timezones**: the dev machine is UTC+2; generate spreadsheet dates with local constructors (SheetJS uses local time).
- **Windows**: use PowerShell for pnpm (`$env:Path = "$env:APPDATA\npm;$env:Path"`). Git Bash's `tar` is GNU; use `C:\Windows\System32\tar.exe` (bsdtar) for 7z/RAR.

## Verification before you say "done"

```bash
pnpm typecheck
pnpm test
pnpm test:e2e
pnpm --filter @filelynx/web build && pnpm --filter @filelynx/web check:dist
```

Report real results, including failures. Update docs/STATUS.md when capabilities change.

## Design rules (public site and workspace)

- **Whenever the UI can be more intuitive, make it so.** This is a standing instruction from the founder, not a nice-to-have. Prefer controls that show the choices over controls that hide them: segmented buttons (`components/Segmented.tsx`) instead of dropdowns for small option sets, with icons where they add meaning; a live preview instead of "make, then look"; one panel at a time instead of every setting on screen; sensible defaults so the first click already works.

White on black by default (light theme is opt-in), no accent colour, square corners, no card walls,
uppercase heavy headings (Figtree, OFL), hairline rules for structure, acrylic glass for surfaces content
passes beneath, one orchestrated motion moment plus scroll reveals, `prefers-reduced-motion` respected.
Every button is acrylic (`.btn` in `packages/ui/src/base.css`): dark frosted glass by default, the inverse
frosted light glass for `.btn--primary` so the main action keeps its contrast; light theme mirrors it.
Links that leave for the workspace say "Launch …" and carry the drawn `LaunchArrow` icon.
Copy is plain and specific; no "A · B · C" meta strings or typed arrows in link text (icons are fine).
