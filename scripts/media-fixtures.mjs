/**
 * Generates the audio/video test fixtures in real Google Chrome (H.264/AAC need its
 * proprietary codecs) with Mediabunny, and writes them to packages/test-fixtures/static/media.
 * Run once and commit the output: `node scripts/media-fixtures.mjs`.
 *
 * Content is synthetic and deterministic: a moving square with a frame counter, and a
 * 440 Hz tone with a 2 s envelope, so tests can check duration and that frames differ.
 */
import { chromium } from '@playwright/test';
import { existsSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const req = createRequire(join(root, 'packages/engines-browser/package.json'));
/** Walk up from a package's entry file to its root (the folder with package.json). */
const pkgRoot = (id) => {
  let d = dirname(req.resolve(id));
  while (!existsSync(join(d, 'package.json'))) d = dirname(d);
  return d;
};
const mbDir = pkgRoot('mediabunny');
const mp3Dir = pkgRoot('@mediabunny/mp3-encoder');
const files = {
  '/mediabunny.mjs': join(mbDir, 'dist/bundles/mediabunny.mjs'),
  '/mp3.mjs': join(mp3Dir, 'dist/bundles/mediabunny-mp3-encoder.mjs'),
};
const out = join(root, 'packages/test-fixtures/static/media');
mkdirSync(out, { recursive: true });

const html = `<!doctype html><meta charset="utf-8">
<script type="importmap">{"imports":{"mediabunny":"/mediabunny.mjs"}}</script>
<script type="module">
import * as MB from 'mediabunny';
import { registerMp3Encoder } from '/mp3.mjs';
registerMp3Encoder();
window.MB = MB;
window.ready = true;
</script>`;

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
await page.route('http://localhost:9/**', (route) => {
  const path = new URL(route.request().url()).pathname;
  if (path === '/') return route.fulfill({ contentType: 'text/html', body: html });
  const file = files[path];
  return file ? route.fulfill({ contentType: 'text/javascript', body: readFileSync(file) }) : route.fulfill({ status: 404 });
});
await page.goto('http://localhost:9/');
await page.waitForFunction(() => window.ready === true);

const make = (spec) =>
  page.evaluate(async (spec) => {
    const MB = window.MB;
    const fmt = {
      mp4: () => new MB.Mp4OutputFormat(),
      mov: () => new MB.MovOutputFormat(),
      webm: () => new MB.WebMOutputFormat(),
      mp3: () => new MB.Mp3OutputFormat(),
      ogg: () => new MB.OggOutputFormat(),
      wav: () => new MB.WavOutputFormat(),
      flac: () => new MB.FlacOutputFormat(),
      m4a: () => new MB.Mp4OutputFormat(),
    }[spec.container]();
    const output = new MB.Output({ format: fmt, target: new MB.BufferTarget() });
    const seconds = spec.seconds;
    let canvas, ctx, video;
    if (spec.video) {
      canvas = new OffscreenCanvas(spec.width, spec.height);
      ctx = canvas.getContext('2d');
      video = new MB.CanvasSource(canvas, { codec: spec.video, bitrate: MB.QUALITY_HIGH });
      output.addVideoTrack(video, { frameRate: spec.fps });
    }
    let audio;
    if (spec.audio) {
      audio = new MB.AudioBufferSource({ codec: spec.audio, bitrate: MB.QUALITY_HIGH });
      output.addAudioTrack(audio);
    }
    await output.start();
    if (spec.audio) {
      const rate = 48000;
      const ab = new AudioBuffer({ length: rate * seconds, sampleRate: rate, numberOfChannels: 2 });
      for (let c = 0; c < 2; c++) {
        const d = ab.getChannelData(c);
        for (let i = 0; i < d.length; i++) {
          const t = i / rate;
          d[i] = 0.4 * Math.sin(2 * Math.PI * (440 + c * 110) * t) * Math.min(1, t * 8, (seconds - t) * 8);
        }
      }
      await audio.add(ab);
      audio.close();
    }
    if (spec.video) {
      const frames = seconds * spec.fps;
      for (let f = 0; f < frames; f++) {
        ctx.fillStyle = '#1b2a3a';
        ctx.fillRect(0, 0, spec.width, spec.height);
        ctx.fillStyle = '#ffffff';
        const s = spec.height / 4;
        ctx.fillRect(((f / frames) * (spec.width - s)) | 0, (spec.height - s) / 2, s, s);
        ctx.font = `bold ${spec.height / 8}px sans-serif`;
        ctx.fillText(String(f), 10, spec.height / 8 + 6);
        await video.add(f / spec.fps, 1 / spec.fps);
      }
      video.close();
    }
    await output.finalize();
    return Array.from(new Uint8Array(output.target.buffer));
  }, spec);

const specs = [
  { name: 'clip-h264.mp4', container: 'mp4', video: 'avc', audio: 'aac', width: 640, height: 360, fps: 30, seconds: 2 },
  { name: 'clip-h264.mov', container: 'mov', video: 'avc', audio: 'aac', width: 640, height: 360, fps: 30, seconds: 2 },
  { name: 'clip-vp9.webm', container: 'webm', video: 'vp9', audio: 'opus', width: 640, height: 360, fps: 30, seconds: 2 },
  { name: 'tone.mp3', container: 'mp3', audio: 'mp3', seconds: 2 },
  { name: 'tone.ogg', container: 'ogg', audio: 'opus', seconds: 2 },
  { name: 'tone.m4a', container: 'm4a', audio: 'aac', seconds: 2 },
  { name: 'tone.wav', container: 'wav', audio: 'pcm-s16', seconds: 2 },
  { name: 'tone.flac', container: 'flac', audio: 'flac', seconds: 2 },
];
for (const s of specs) {
  try {
    const bytes = Buffer.from(await make(s));
    writeFileSync(join(out, s.name), bytes);
    console.log(`${s.name}: ${bytes.length} bytes`);
  } catch (e) {
    console.log(`${s.name}: FAILED ${e.message.split('\n')[0]}`);
  }
}
await browser.close();
