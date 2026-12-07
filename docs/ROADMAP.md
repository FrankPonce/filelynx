# Roadmap

Ordered by what moves FileLynx toward launch. "Launch" = the public site and workspace live on
filelynx.app with the current catalogue, legal pages complete, and ads/consent decided.
Anything that needs servers, money or credentials waits for explicit founder approval.

## Now (launch blockers)

1. ✅ Archives published (own ZIP/TAR readers). Next: **eval-free WOFF2 codec** to re-enable WOFF2 under the strict CSP.
2. **Landing pages** for every published conversion with an SEO slug (copy in `packages/content`).
3. **Legal pages**: founder supplies entity details; `check:release` must pass.
4. ✅ Deployed to Cloudflare Pages (filelynx.app, work.filelynx.app). Next: SEO/GEO pass — landing pages for every route, structured data, internal links, Search Console + Bing Webmaster submission.
5. **CI**: typecheck, unit tests, e2e against the production build, dist audit, licence check.
6. **Lint** config and a clean run.

## Next (core product)

- **Audio and video** (local, Mediabunny + WebCodecs; FFmpeg.wasm only as an LGPL-only build if ever needed):
  remux/stream-copy first (MKV/MOV → MP4, extract audio, remove audio, trim), then re-encode
  (MP4/WebM/MOV, MP3 via LAME module, WAV, FLAC, AAC/M4A, Opus/OGG), compress, resize, video → GIF,
  frame extraction. Audio suite: trim, merge, split, volume, normalise, fades, mono/stereo, sample rate,
  bitrate, metadata, waveform preview. Advanced settings stay collapsed.
- **Background jobs**: progress in the tab title, warning before closing with unfinished jobs, optional
  completion notifications, lifecycle handling (freeze/resume, reclaimed encoders), inputs kept in OPFS so
  long jobs can restart after a reload. No audio-playback hacks.
- **Command palette** that understands "png to webp", "pdf to jpg", "compress pdf", "url to qr"; aliases,
  fuzzy matching, derived from the registry, no LLM.
- **QR**: colours, error correction, margin, logo, sizes; **picture QR codes** (halftone: image + module
  dots, verified by an independent decoder, dots enlarged until it scans).
- **Pipelines and recipes**: chain operations, show stages compactly, warn on lossy steps, save recipes
  locally, batch-apply.
- **Merge/split/images-to-PDF/QR read in the Playwright loop**, axe accessibility run.

## Later (expanding what FileLynx is)

The home index grows from formats into verbs: **Convert · Edit · View · Scan · Record · Transfer · Protect · Create · Automate**.

| Feature | Notes | Server cost |
| --- | --- | --- |
| Transfer (temporary links) | Upload only on explicit choice; R2 private bucket, Worker auth, D1 metadata, unguessable tokens, server-enforced expiry (1–24 h), revocation, quotas, Turnstile, global kill switch, isolated download origin, optional client-side AES-GCM with key in the URL fragment, QR for the link | R2 free tier at launch scale; needs founder approval to provision |
| Peer-to-peer transfer | WebRTC with QR pairing; signalling Worker; TURN may cost bandwidth | Minimal |
| Text Studio | Word/character counter, readability, case converter, diff, sorting, find & replace, Markdown editor; grammar/spelling via Harper (Apache-2.0, WASM) or nspell; retext-simplify | None |
| AI writing tools | Rewrite, formal/casual, summarise via Cloudflare Workers AI (Llama 3.x) on the free 10k-neuron daily allowance, per-visitor and global quotas, Turnstile. Clearly labelled as cloud processing, opt-in, separate from the local-only workspace | Free tier, hard-capped |
| Viewer | Preview PSD, HEIC, EPUB, fonts, archives, CSV, Office, 3D models | None |
| Scan | Phone camera → perspective correction → enhance → OCR (Tesseract.js) → PDF | None |
| Record | Screen / camera / microphone recorder (getDisplayMedia + MediaRecorder), trim, share | None (storage only if shared) |
| Protect | Metadata/EXIF/GPS removal, PDF redaction, face/plate blur, file encryption | None |
| Create | Favicon/app-icon generator, barcode generator, screenshot beautifier, passport photo maker, meme/GIF maker, sprite sheets | None |
| PDF/image editing | Annotate, sign, fill forms, compress PDF, crop/rotate/adjust images | None |
| Background removal / upscaling | ONNX Runtime Web + WebGPU with commercially licensed models (e.g. IS-Net/U²-Net Apache-2.0, Real-ESRGAN BSD-3); weights need hosting (R2) — decision required | Hosting only |
| Optional accounts | "No account required. More possibilities if you have one." Free account: synced presets, recipes, pinned tools, QR library, brand kit, transfer dashboard; Pro: larger transfers, more AI requests, no ads. Better Auth + D1 + passkeys/Google; never store users' files or document contents | D1 free tier; needs approval |
| Founding member offer | Badge, monochrome themes, early access, Pro discount for the first 1,000 members | None |
| Desktop app | Same design; native FFmpeg; large files; folder batches; tray; offline | None |

## Stretch goals (research)

- **Gravital MicroAI**: tiny (≤ 5 MB per feature) browser-native models — MicroWrite, MicroCorrect, MicroLogo,
  MicroExtract, MicroSummarize, MicroClassify, MicroIntent. Pipeline: distillation, pruning, low-bit
  quantisation, vocabulary reduction, reproducible experiments, Pareto frontier of quality vs size. Always
  compared against a deterministic baseline; ship the baseline if it wins. Training may use Verda credits;
  inference stays on the user's device.
- **Local logo studio**: procedural SVG engine first, tiny model second.
- **Agent-facing API**: OpenAPI spec and MCP tools derived from the registry; free discovery
  (`list_supported_formats`, `find_conversion_path`), metered execution via API keys / prepaid credits;
  x402 micropayments only after provider eligibility, accounting and security are verified.
- **Monetisation**: ads on the public site only, FileLynx Pro (cloud tools, larger transfers, no ads),
  Supporter Pass via Creem (a real product, not a donation — Finnish fundraising rules), desktop licences.

## Explicit non-goals

- Uploading files for conversions a browser can do.
- Unlimited anonymous file hosting.
- Offering a conversion before it is tested.
- Shipping GPL/AGPL code in the apps.
