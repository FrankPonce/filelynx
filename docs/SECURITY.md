# Security and privacy model

## Threat model in one paragraph

Users open untrusted files (from email, the web, strangers). FileLynx must not leak them, must not let
them execute code, and must not let a crafted file exhaust the device. The public site may later carry
third-party ads, so it must never see files.

## Origins

| Origin | Role | Policy |
| --- | --- | --- |
| `filelynx.app` | Static explanations, SEO pages | `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; form-action 'self' https://work.filelynx.app; frame-ancestors 'none'; base-uri 'none'` (`apps/web/public/_headers`). No file inputs (audited by `check:dist`). |
| `work.filelynx.app` | Opens and converts files | `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; form-action 'none'`, COOP same-origin, `X-Robots-Tag: noindex` (`apps/workspace/public/_headers`). No analytics, ads, trackers, remote fonts or third-party scripts. |

WebAssembly and runtime data (PDF.js fonts/CMaps, WOFF2 wasm) are served from the workspace origin
itself (`public/vendor`, copied by `scripts/copy-vendor-assets.mjs`), never from a CDN.

## File handling

- **Detection by content**, not extension (`core/detect.ts`); mismatches are shown to the user.
- **Limits** per family (`core/limits.ts`): bytes, megapixels, pages, rows, entries, expanded size. Desktop and mobile differ.
- **Zip bombs**: declared uncompressed sizes are summed before any ZIP-based format is parsed (`zipExpandedSize`); libarchive reads are capped by expanded bytes and entry count.
- **Path traversal**: archive entry names are normalised; `..`, absolute paths and links are never repacked (`archive.ts#safePath`).
- **SVG**: scripts, event handlers, `foreignObject`, external references and `@import` are removed before rendering.
- **XML**: DOCTYPE entity declarations are refused; the parser does not resolve external entities.
- **YAML**: core schema only, custom tags rejected, alias expansion capped.
- **CSV/XLSX export**: spreadsheet-safe mode neutralises cells starting with `= + - @` (formula injection); strings are never written as formulas.
- **HTML/Markdown**: parsed with the inert `DOMParser` (no script execution, no loading); scripts and styles are stripped from Markdown output.
- **Encrypted inputs** (PDF, DOCX, XLSX, archives) are detected and refused with an explanation — no password guessing.
- **Isolation per job**: each worker job runs in a fresh Web Worker that is terminated on completion or cancel, freeing its memory.
- **Output validation** before download: real signature, parsed headers, UTF-8 and parse checks.

## Data the product keeps

None server-side. The theme preference is stored in `localStorage`. Files live in memory (and, when
background-job recovery ships, in the browser's private OPFS storage, cleared on completion).

## Future cloud features

Transfer links and AI text tools will send data off-device and therefore: require an explicit user action
for each upload, run on a separate origin from the workspace, enforce expiry server-side, use unguessable
tokens, quotas, Turnstile and a global kill switch, and be described as cloud processing in the UI and
privacy notice.

## Reporting

Security contact: to be supplied by the founder (see legal pages). Until then, report privately to the
repository owner.
