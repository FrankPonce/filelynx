# Roadmap

FileLynx is **everything you do with files, on your own device**. This file is the single plan: what
exists, what is next, what is researched but parked, and what is deliberately out. `docs/STATUS.md`
records what is shipped and verified; this file records intent.

## Principles (the filter every idea goes through)

1. **It belongs if it helps someone create, convert, edit, inspect, organise, protect or share digital
   content.** Calculators, speed tests, temp mail, astrology, typing tests: no, however much traffic they get.
2. **On-device first.** If a browser can do it, it runs in the browser, with no upload. Cloud processing
   is opt-in, labelled, and only for what genuinely cannot run locally.
3. **Tested before published.** A tool or conversion goes live only when an automated test proves it with
   real files and an independent checker.
4. **Honest about loss.** Every tool says what is kept and what is lost (STL has no textures; a mesh never
   becomes a parametric STEP model; PDF text editing is not magic).
5. **Lazy everything.** Nobody converting a JPG downloads the 3D engine, OCR or video codecs.
6. **Nothing that needs servers, money, credentials or a legal decision ships without founder approval.**

## Product surfaces (one engine, four front doors)

| Surface | Audience | Who pays for compute | State |
| --- | --- | --- | --- |
| **Web** (filelynx.app + work.filelynx.app) | People and browser agents (WebMCP tools, experimental) | The user's device | Live (Workers Static Assets) |
| **Desktop** | Power users: big files, folders, offline | The user's device | Planned |
| **Local CLI + MCP** (`@filelynx/mcp`, stdio) | Claude Code and other local agents, developers | The agent operator's machine | Planned |
| **Cloud API + remote MCP** | Remote/autonomous agents | FileLynx, metered (credits or x402) | Research |

To get there, processing logic keeps moving out of the UI into shared packages. This has already
started: text tools live in `@filelynx/core/text.ts`, and GIF Studio's engine is DOM-free and runs in
Node tests. Browser-only engines (canvas, WebCodecs) will need Node adapters for the CLI/MCP.

## Information architecture: ten categories

The homepage and tools directory group everything into ten categories, so hundreds of tools never feel
random. Each category below lists **Shipped**, **Next** (committed, buildable on-device), and **Later**.

### 1. Documents: PDF, Office, OCR, signatures

- **Shipped:** compress, sign (visual), watermark, metadata viewer/editor, merge, split, organise
  (**drag to reorder**, rotate, extract, delete), **rotate (many PDFs at once)**, **page numbers**,
  **crop**, **document scanner** (camera or photos: edges, straightening, scanner look → PDF),
  images → PDF, PDF → JPG/PNG/TXT, DOCX → HTML/Markdown/TXT.
- **Next:**
  - **Digital signatures** (PAdES, cryptographic) with the user's own certificate: feasible on-device
    with an MIT signing library; the visual signature already ships.
  - **Fill forms:** AcroForm fields via pdf-lib.
  - **Unlock:** remove a password **you know**, and remove owner/permission restrictions (print/copy
    locks) from documents you are entitled to modify, via qpdf compiled to WebAssembly (Apache-2.0). A
    consent checkbox is required. FileLynx never guesses or cracks unknown passwords.
  - **Protect:** add a password (qpdf, AES-256).
  - **OCR → searchable PDF:** Tesseract.js (Apache-2.0), lazily loaded per language.
  - Image watermarks (text watermarks ship).
- **Later (edit text in a PDF):**
  - **Digital PDFs:** PDF.js gives each text run's position, size and font name. Edits use
    cover-and-replace: the original run is covered and the new text is drawn with the embedded font
    if it contains the needed glyphs, or the closest open font by metrics otherwise. This looks seamless
    on plain backgrounds.
  - **Scans:** OCR first, then the same cover-and-replace. The background fill samples the surrounding
    paper, which looks clean on flat paper but not on textured or photographic backgrounds. True
    inpainting needs a ~100–200 MB model, which is a stretch goal, not a promise.
  - **Font matching for scans:** a small classifier, part of MicroAI research.
- **Later (Office):**
  - DOCX viewer (docx-preview, Apache-2.0).
  - Markdown/HTML → DOCX (`docx`, MIT).
  - Images or PDF pages → PPTX (PptxGenJS, MIT).
  - PPTX → images/PDF: **text and images can be extracted locally, but faithful slide rendering needs
    LibreOffice**. That means either LibreOffice WASM (a 100 MB+ download, MPL-2.0) or a cloud
    container, so it is a decision for later. The same applies to pixel-faithful DOCX → PDF.
  - Bank statement → CSV/XLSX: table extraction from text PDFs, with per-bank templates and
    balance-check validation (the opening balance plus transactions must equal the closing balance).
  - PDF table → Excel.
  - Document comparison: text diff, and a visual PDF diff with pixelmatch (ISC).
  - ATS résumé checker: rule-based (machine-readable text, headings, contact details, keywords from a
    pasted job description), and it never claims to predict real ATS outcomes.

### 2. Images: edit, compress, enhance, design

- **Shipped:**
  - Convert between PNG, JPG, WebP, AVIF, GIF, BMP, TIFF and ICO.
  - Compress to a quality or target size, resize, rotate and flip.
  - SVG → raster, raster → SVG (VTracer).
  - **GIF Studio:**
    - make a GIF from images;
    - video → GIF;
    - edit a GIF: trim, crop, resize, caption, speed, reverse, boomerang, loop, colours, frame skip,
      frame differencing;
    - GIF → PNG frames (ZIP);
    - sprite sheet → GIF.
- **Next:**
  - Target-size landing pages ("compress image to 100 KB / 200 KB / 50 KB", "resize to 1920×1080 /
    512×512"). Each is a real preset of the existing engine, not thin duplicate content.
  - **Before/after comparison** slider with synchronised zoom.
  - EXIF/GPS viewer and stripper.
  - Colour picker and palette extractor.
  - Image → pixel art; image → ASCII.
  - Contact sheet; image DPI checker/setter.
  - Coloring-page maker: edge detection and thresholding on the canvas, no AI.
  - Favicon/app-icon pack.
  - Passport photo maker with country size presets.
  - Screenshot beautifier.
- **Later:**
  - Background removal and upscaling: ONNX Runtime Web + WebGPU with commercially licensed weights
    (IS-Net/U²-Net Apache-2.0, Real-ESRGAN BSD-3). The weights need hosting, which is a decision.
  - Watermark removal **only for content the user owns or may modify**, with that stated in the UI.
  - GIF Studio: text with fonts and colours, stickers, filters, per-frame delay editing, drag-to-crop
    on the preview.
  - HEIC decoding: blocked on the HEVC licensing decision.

### 3. Video and audio: convert, record, trim, extract

- **Shipped:**
  - Video: MP4 ⇄ MOV ⇄ WebM, compress, resize, trim, remove audio; video → GIF.
  - Audio: MP3, WAV, OGG, M4A (AAC where the browser can encode it); extract audio from video; trim.
  - FileLynx's own player: the selected file's progress bar is its trim bar; results open in a
    player with a loudness waveform.
- **Next (Mediabunny + WebCodecs):**
  - Remux / stream copy first: MKV/MOV → MP4, extract audio, remove audio, trim.
  - Then re-encode to MP4, WebM and MOV; audio to MP3 (LAME as a separate LGPL module), WAV, FLAC,
    AAC/M4A and Opus/OGG.
  - Compress, resize, frame extraction.
  - Audio suite: trim, merge, split, volume, normalise, fades, channels, sample rate, metadata,
    waveform preview.
  - Subtitle editor and converter: SRT, VTT, ASS.
  - FFmpeg.wasm only as an LGPL-only build, if ever needed.
- **Background jobs** (shared by all long tasks). **Shipped:** busy tools keep running when you switch
  tools, with a dock listing running and finished work. Still to do:
  - progress in the tab title (GIF Studio already does this);
  - a warning before closing during a job (GIF Studio already does this);
  - optional completion notifications;
  - freeze/resume handling;
  - inputs kept in OPFS so a job survives a reload.
- **Later:**
  - Record: screen, camera or microphone (getDisplayMedia + MediaRecorder), then trim.
  - Local transcription: Whisper-class models via WebGPU, if the weights are licensable and small enough.

### 4. 3D and CAD: convert, view, optimise

All of these run in the browser and are lazy-loaded only on 3D pages.

- **Next:**
  - **Viewer:** STL, OBJ, PLY, GLTF/GLB, FBX, DAE, 3MF via three.js loaders (MIT), with orbit,
    wireframe, dimensions, triangle count, volume and surface area.
  - **Conversions:** any loadable format → STL, OBJ, PLY, GLB/GLTF and USDZ via three.js exporters.
    Each page states what is lost: STL drops textures and animation; OBJ drops animation.
  - Render a model to PNG, a rotating GIF (GIF Studio's encoder) and a turntable video (once the video
    engine lands).
  - **Optimise:** glTF Transform + meshoptimizer (MIT), with simplification, quantisation and
    Draco/Meshopt compression; resize/scale; texture extraction.
  - SVG → 3D extrusion (three.js `ExtrudeGeometry`), which gives "SVG to STL".
- **Later:**
  - STEP/IGES import via occt-import-js. OpenCASCADE is LGPL-2.1, shipped as a separate WASM module
    under our policy.
  - Broader import via assimpjs: check its licence before adding.
  - Mesh → STEP is **not offered**: it cannot reconstruct a parametric model, only wrap triangles.

### 5. Text: write, rewrite, analyse

- **Shipped:** word counter and character counter (graphemes, reading/speaking time, SMS segments,
  platform limits, top words); fancy text generator (20 Unicode styles, with an accessibility warning).
- **Next:**
  - Case converter, sort/dedupe lines, find and replace (with regex), text diff, Markdown editor with
    live preview.
  - Lorem ipsum generator and random test-data generator (CSV/JSON).
  - Spell and grammar checking via Harper (Apache-2.0, WASM, on-device).
- **Later:** AI rewrite/summarise via Cloudflare Workers AI on the free daily allowance, opt-in and
  labelled as cloud processing, with per-visitor (5/day, 2,000 characters) and global quotas plus
  Turnstile. It needs approval to provision.

### 6. Data and code: format, validate, compare

- **Shipped:** CSV, TSV, JSON, YAML, XML and TOML conversions; JSON formatter and validator;
  XLSX/XLS/ODS ⇄ CSV/JSON/XLSX/ODS.
- **Next:**
  - JSON/XML viewer (tree, search, JSONPath); CSV/Excel viewer (virtualised grid).
  - Spreadsheet cleaner: duplicates, whitespace, normalise dates.
  - JSON diff, CSV diff.
  - Base64, URL encoding, hashes.

### 7. File management: rename, archive, inspect

- **Shipped:** ZIP, TAR, TAR.GZ, 7Z and RAR → ZIP/TAR (own readers, safe paths); true file-type
  detection on every upload.
- **Next:**
  - **File inspector:** real type, size, hashes (SHA-256/1, MD5), magic bytes, structure warnings.
    This also serves as the integrity tester and duplicate finder (hash many files, group identical ones).
  - Bulk renamer: patterns, numbering, dates, case, preview before applying; downloads a ZIP, or uses
    the File System Access API where available.
  - Archive viewer (tree, extract single files); file splitter and joiner.
  - EML viewer (MSG later: OLE parsing).
  - **Viewers as a category:** every engine doubles as a viewer and landing page: STL/OBJ/FBX viewer,
    DOCX viewer, HEIC viewer (blocked), PSD viewer (ag-psd, MIT), RAW viewer (LibRaw WASM: check the
    licence), font tester, ZIP/RAR opener, CSV/Excel viewer, JSON/XML viewer.
  - Unsupported files still get an information preview.

### 8. Create: QR codes, barcodes, logos, résumés

- **Shipped:** QR generator (links, text, Wi-Fi, contact, email, phone, SMS; colours, error
  correction, logo; PNG/SVG/PDF; independent scan check before download) and QR reader.
- **Next:**
  - ✅ Picture QR codes and the barcode generator (Code 128, EAN-13, UPC-A, EAN-8) and barcode reading
    shipped. Next: camera scanning, ITF/Code 39 generation, data-matrix codes.
  - Signature maker (draw/type → transparent PNG/SVG, reused by PDF Sign).
  - Invoice and receipt generator → PDF (templates saved locally; synced with an account later).
  - Résumé builder → PDF/DOCX.
- **Later:** local logo studio (a procedural SVG engine first, a tiny model later).

### 9. Privacy: encrypt, redact, sanitise

- **Next:**
  - Metadata stripper for images, PDF and Office files.
  - **Content Credentials (C2PA) inspector:** reads and verifies provenance manifests locally with
    c2pa-js, including those OpenAI attaches to generated images. See "AI provenance" below.
  - File encryption: AES-GCM with a password-derived key, in a documented container format, and a
    decrypt tool that needs no account.
  - PDF redaction that really removes content: rasterise the redacted page regions. Covering text with
    a black box is not redaction, and the tool will say so.
  - Face and licence-plate blur (on-device detection).

### 10. Transfer: share files and temporary links

- **Later (needs approval and infrastructure):**
  - **Temporary links:** an R2 private bucket with Worker auth and D1 metadata; unguessable tokens;
    expiry enforced by the server (1–24 h); revocation, quotas, Turnstile and a global kill switch; an
    isolated download origin; optional client-side AES-GCM with the key in the URL fragment; QR for the
    link. 25 MB / 24 h for guests; larger with an account. It is never a permanent file host.
  - **Peer-to-peer:** WebRTC with QR pairing; signalling Worker; TURN bandwidth is the only cost.

## Parity targets: iLovePDF and Ezgif

The bar is "everything they do that is relevant, on-device, in a calmer UI". ✅ shipped ·
⏭ next (on-device, planned) · ☁ needs a server or a very large download (decision required) · ✖ not offered.

### iLovePDF

| Tool | Status | How (or why not) |
| --- | --- | --- |
| Merge, Split, Organize (reorder/delete/rotate), Compress, Sign, Watermark (text), JPG→PDF, PDF→JPG/PNG | ✅ | pdf-lib, PDF.js |
| Rotate PDF (dedicated page, many PDFs at once) | ✅ | Batch tool with turning thumbnails |
| Page numbers | ✅ | Six positions, four styles, skip cover, live preview |
| Crop PDF | ✅ | CropBox, draggable edges on the preview, rotation-aware |
| Protect PDF / Unlock PDF | ⏭ | qpdf compiled to WebAssembly (Apache-2.0), if it runs under the strict CSP; unlock needs the password you know |
| Redact PDF | ⏭ | True redaction: rasterise the chosen regions (text underneath is gone), then re-save |
| OCR PDF, Scan to PDF | ⏭ | Tesseract.js (Apache-2.0) with self-hosted language files; camera capture with edge detection |
| PDF to Markdown / text with structure | ⏭ | PDF.js text positions → headings, lists, paragraphs |
| PDF Forms (fill, flatten) | ⏭ | pdf-lib AcroForm; creating forms later |
| Compare PDF | ⏭ | Text diff plus a visual page diff (pixelmatch, ISC) |
| Edit PDF (add text, images, shapes, freehand) | ⏭ | Annotation layer drawn with pdf-lib; editing existing text later (see Documents) |
| PDF to PowerPoint | ⏭ | Each page as a slide image (PptxGenJS, MIT); editable text is a later step |
| PDF to Excel | ⏭ | Table detection from text positions; good for simple tables, honest about complex ones |
| PDF to Word | ⏭/☁ | Text-and-images DOCX locally; a near-identical layout needs a layout engine |
| Word, PowerPoint, Excel → PDF | ☁ | Faithful rendering needs LibreOffice (100 MB+ WASM or a container) |
| HTML to PDF | ⏭/✖ | An HTML *file* can be printed to PDF locally; fetching a URL breaks the no-network workspace |
| PDF to PDF/A, Repair PDF | ⏭ | qpdf/pdf-lib re-save with repairs; PDF/A conformance needs verification tooling |
| AI Summarizer, Translate PDF | ☁ | Workers AI, opt-in and labelled as cloud |

### Ezgif

| Tool | Status | How |
| --- | --- | --- |
| GIF maker (images), video to GIF, sprite sheet to GIF | ✅ | GIF Studio |
| Play/preview, resize, crop, rotate/flip, reverse, speed, loop count, cut, frame delete/duplicate/reorder/retime | ✅ | GIF Studio v2 player and tabs |
| Effects (brightness, contrast, saturation, hue, greyscale, sepia, invert), add text (size, colour, outline, frame range) | ✅ | GIF Studio v2 |
| Optimize (colours, frame skip, frame differencing), split to frames | ✅ | GIF Studio |
| GIF to MP4 / WebM | ✅ | GIF Studio export (Mediabunny + WebCodecs) |
| GIF to MOV, WhatsApp sticker (animated WebP) | ⏭ | MOV via Mediabunny; animated WebP needs an animated libwebp encoder |
| APNG maker, AVIF/JXL animation | ⏭ | APNG via UPNG.js (MIT); AVIF/JXL animation when encoders allow |
| Extend duration, enlarge, doorbell/overlay | ⏭ | Pure frame operations; overlay = image layer like captions |
| Repair GIF, GIF analyzer | ⏭ | Lenient decode + re-encode; per-frame table (size, delay, disposal, palette) |
| Video: resize, crop, rotate, cut, mute, convert, compress | ✅ / ⏭ | Convert, trim, compress, resize and mute ship; crop and rotate are Mediabunny options to expose |
| Video: reverse, loop, speed, merge, freeze, watermark, aspect ratio, frames to JPG/PNG, images to video | ⏭ | Decode with Mediabunny, process frames, re-encode |
| Video: stabilize, interpolate frames | ✖ for now | Heavy motion analysis; revisit with WebGPU |
| Audio: video to MP3, cut, convert, compress | ✅ | Media engine |
| Audio: add sound to video, volume, merge, fades, speed, waveform | ⏭ | Mediabunny audio sample processing |
| Audio: denoise | ⏭ | Small on-device model (RNNoise is BSD) |
| PNG/JPG/WebP/AVIF optimizers, target size compressor | ✅ | Image converter's quality and target-size options; dedicated landing pages ⏭ |
| SVG optimizer | ⏭ | SVGO-style cleanup (we already sanitise SVG) |
| Screen recorder | ⏭ | getDisplayMedia + MediaRecorder, then the media tools |

## Cross-cutting features

- **Command palette (shipped):** understands "png to webp", "mp4 to gif", "reverse a gif", "word count".
  Next: pipelines and saved recipes (chain steps, warn on lossy steps, batch apply, store locally).
- **Previews everywhere:**
  - Every format gets at least an information preview.
  - Rich previews are lazy-loaded, never a prerequisite for converting, and sanitised or isolated for
    active content (SVG, HTML, Office).
  - Before/after comparison for compression, resizing and enhancement.
- **Accounts (optional):** "No account required. More possibilities if you have one."
  - Free: synced presets, recipes, pinned tools, QR library, brand kit, transfer dashboard.
  - Pro: bigger transfers, more AI requests, no ads.
  - Built on Better Auth + D1 + passkeys. Users' files and document contents are never stored.
  - **Founding member offer:** a badge, monochrome themes, early access and a Pro discount for the
    first 1,000 members.
- **Internationalisation:** PDF and image searches are huge outside English (for example India). Localise
  landing pages after the English set is complete, with hreflang. Translations must be human-reviewed.

## Workspace Home (shipped 2026-12-08)

`work.filelynx.app/` opens a launcher (no sidebar): a universal drop zone that detects real formats
and offers only actions that exist (files are handed to the chosen tool), favourites and recent
tools (stored in the browser only), quick actions, and the ten categories built from the sidebar's
tool list (categories with nothing shipped show as Coming). The converter moved to `/convert`; all
deep links (`/?from=…&to=…`, `/?preset=…`, tool paths) still open their tool directly.

## Agents and developers

- **Local MCP + CLI (first):**
  - `claude mcp add --transport stdio filelynx -- npx -y @filelynx/mcp`.
  - Tools derived from the registry: `convert_file`, `compress_image`, `merge_pdfs`, `extract_archive`,
    `remove_metadata`, `generate_qr_code`, `inspect_file`, `batch_convert`.
  - It runs on the operator's machine at zero cost to us. It is free, and it is how developers find us.
- **Shipped for agents (2026-12-07, isitagentready.com level 4):** `/agents` and `/developers` pages;
  `/capabilities.json`; Markdown twin of every page and `Accept: text/markdown`; `llms.txt` and
  `llms-full.txt`; Content Signals; Link headers; OpenAPI, api-catalog, ai-catalog; an Agent Skill;
  Cloudflare Search for Agents; **WebMCP** tools on both sites. Hosting moved to Workers so default
  HTTP clients are no longer blocked (error 1010). The MCP server, CLI and API are listed as planned
  and are **not advertised as available until published.**
- **Paid "Context API" for agents (proposed, not started).** Strategy: dual-market (humans and
  agents), agent-first engineering. Evidence so far: a real but small market for paid agent calls,
  much of it marketplace testing; the opportunity is in turning files into reliable, source-grounded
  context. First experiment, if approved: five operations on `api.filelynx.app` (document →
  Markdown, image OCR, PDF tables → JSON/CSV, structured extraction with page citations,
  transcription), prepaid credits (Creem) first and x402 in test mode, Workers AI free allowance
  plus eligible Verda credits, run for 30–60 days measuring independent repeat buyers.
  **Blocked on founder decisions:** Stripe machine-payment eligibility for a Finnish account,
  Creem account and API keys, which Verda credits may be used commercially, and approval to stand
  up the API subdomain and its storage.
- **Cloud API + remote MCP (research):**
  - Free discovery tools (`list_formats`, `find_conversion_path`).
  - Paid execution on Cloudflare Workers (gateway) + scale-to-zero Containers (FFmpeg/LibreOffice) +
    private R2 (temporary I/O) + D1 (receipts).
  - Payment by prepaid credits, and/or x402 via the Cloudflare Agents SDK (`withX402`, `paidTool`) with
    a **swappable facilitator**. RelAI is **not** a dependency: its facilitator was reported
    unresponsive in October 2026. Evaluate Coinbase CDP and PayAI first. Develop on testnet USDC.
  - Required before any live pricing:
    - benchmarked per-operation costs;
    - payment verified server-side before execution;
    - idempotency and replay protection;
    - a refund policy;
    - automatic deletion of inputs and outputs;
    - sandboxing, SSRF and malicious-file protection;
    - global budgets and a kill switch;
    - accounting exports.
  - No ads in the MCP or processing environments.

## AI provenance (SynthID, C2PA): what is and is not possible

- **SynthID (Google) image and audio detection** is not open source; Google offers it through its own
  detector portal. **SynthID Text** has an open-source implementation (Hugging Face Transformers), but
  detecting Gemini's watermarks needs Google's private keys, so nobody outside Google can check Gemini
  text with it. FileLynx cannot offer a SynthID checker.
- **OpenAI ("ChatGPT") images** carry **C2PA Content Credentials**: signed metadata, not an invisible
  watermark. These can be read and verified on-device (c2pa-js), which is the planned *Content
  Credentials inspector*.
- **Removal:** FileLynx will not build or market a tool for stripping AI watermarks or provenance. It
  exists to deceive people about where an image came from. General metadata removal stays a
  privacy feature, described as such.

## Stretch goals (research)

- **Gravital MicroAI:** tiny browser-native models (≤ 5 MB per feature): MicroWrite, MicroCorrect,
  MicroLogo, MicroExtract, MicroSummarize, MicroClassify, MicroIntent, and a font classifier for PDF
  editing.
  - Built with distillation, pruning, low-bit quantisation and reproducible experiments, tracking the
    quality-versus-size trade-off.
  - Each is measured against a deterministic baseline, and the baseline ships if it wins.
  - Training may use Verda credits; inference stays on-device.
- **Inpainting** for seamless scanned-PDF edits and watermark removal on owned content: only if a model
  under ~50 MB reaches acceptable quality.
- **Desktop app:** the same design, native FFmpeg/LibreOffice, large files, folder batches, tray,
  offline.

## Proposals under review (received 2026-12-07)

Forwarded audits and research. Recorded here so they are not lost; nothing below is built
unless it passes the principles above and, where noted, a founder decision.

- **Local AI tools (highest demand):** background removal (IS-Net / BiRefNet, ONNX Runtime
  Web), OCR and searchable PDFs (Tesseract.js), transcription and subtitles (Whisper via
  Transformers.js), grammar checking (Harper), vocal separation (Demucs ONNX), upscaling
  (Real-ESRGAN). Shared model manager: WebGPU or WASM, download on first use with the size
  shown first, cached locally. **Each model's licence must allow commercial use before it
  ships**; several popular weights are non-commercial.
- **Cloud fallbacks** (Cloudflare Workers AI / Images free tiers): only with explicit consent
  before any upload, server-side quotas and Turnstile. Never in the local workspace by default.
  *Founder decision: any cloud processing.*
- **Accounts and tiers** (guest / free account / Pro, daily HD-export allowances): needs a
  backend and payments. *Founder decision; paid infrastructure.*
- **FileLynx for agents:** a portable Node runtime and CLI reusing `packages/core`, an Agent
  Skill, then a local MCP server. Large project; blocked on the licence question (PolyForm
  Noncommercial forbids the commercial agent use it targets). *Founder decision: licence.*
- **AdSense readiness:** a Guides section of original, measured articles; a provider-neutral
  ad slot on the public site only (never the workspace); consent management; ads.txt.
  Adsterra rejected (intrusive formats, trust risk). *Founder decision: network, publisher ID.*
- **Workspace → guide links:** a "Learn more" link on every tool, generated from the registry.
- **Cross-browser testing:** Firefox and WebKit Playwright projects and mobile viewports, with
  graceful messages where a codec is missing.

## Monetisation (decisions pending)

- **Ads (revised 2026-12-08).** Most time is spent in the workspace, so it gets **two sponsorship
  slots**, built and live with FileLynx's own promotions only: a small card pinned to the bottom of
  the desktop sidebar (hidden on short or narrow screens) and a horizontal card on Workspace Home.
  Each slot can be turned off at build time (`VITE_SPONSOR_SIDEBAR`, `VITE_SPONSOR_HOME`).
  **No advertiser JavaScript ever runs in the workspace** (its CSP forbids it): third-party
  sponsors appear as vetted first-party text cards. Preferred: direct sponsors and EthicalAds or
  Carbon (text ads, dark-friendly); AdSense only on the public site, where its script may run.
  Adsterra rejected. Ads never refresh on tool switches, and paid customers (once accounts exist)
  see none. Privacy disclosures are updated before any third-party sponsor goes live.
  The earlier iframe plan, kept for reference:
  - a sandboxed, cross-origin iframe on its own subdomain;
  - workspace CSP `frame-src` for that origin only, with `connect-src 'self'` unchanged;
  - house ads first;
  - a network that permits iframes (Carbon or EthicalAds-style; AdSense restricts this);
  - a consent banner if ads are personalised;
  - update the copy that promises an ad-free workspace.
  
  **Waiting on:** the network choice and legal details.
- **FileLynx Pro:** cloud tools, larger transfers, no ads.
- **Supporter Pass** via Creem: a real product, not a donation (Finnish fundraising rules).
- **Desktop licences;** agent execution credits.

## Explicitly out

- Uploading files for anything a browser can do.
- Permanent or anonymous file hosting.
- URL shorteners (abuse handling, hosting obligations).
- Social media downloaders (platform terms, maintenance).
- Tools unrelated to files: speed tests, calculators, timers, temp mail, chat, astrology, typing tests.
- Cracking passwords; stripping AI provenance; removing watermarks from content the user does not own.
- Offering a conversion before it is tested.
- Shipping GPL/AGPL code in the apps (LGPL only as separate, replaceable modules).
