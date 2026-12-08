/**
 * Audio/video conversions through the real workspace UI, in Google Chrome (the media
 * fixtures use H.264/AAC, which Playwright's bundled Chromium cannot decode). Every
 * download is checked independently with ffprobe: container, streams, codecs, duration.
 * The edge list comes from the registry, so a media edge cannot be published untested.
 */
import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EDGES, isPublished, type ConversionEdge } from '../packages/core/src/index.ts';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '..', 'packages', 'test-fixtures', 'generated');
const AUDIO_ONLY = new Set(['mp3', 'wav', 'ogg', 'm4a']);
const FFPROBE_FORMAT: Record<string, RegExp> = { mp4: /mp4|mov/, mov: /mov/, m4a: /mp4|m4a|mov/, webm: /webm|matroska/, mp3: /^mp3$/, wav: /^wav$/, ogg: /^ogg$/ };
const AUDIO_CODEC: Record<string, RegExp> = { mp3: /^mp3$/, wav: /^pcm_s16le$/, ogg: /^opus$/, m4a: /^aac$/ };

interface Probe {
  format: { format_name: string; duration: string };
  streams: Array<{ codec_type: string; codec_name: string; width?: number; height?: number }>;
}

function probe(bytes: Buffer, ext: string): Probe {
  const dir = mkdtempSync(join(tmpdir(), 'flx-media-'));
  const file = join(dir, `out.${ext}`);
  writeFileSync(file, bytes);
  try {
    return JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', file], { encoding: 'utf8' })) as Probe;
  } catch (e) {
    throw new Error(`ffprobe failed (is FFmpeg installed and on PATH?): ${(e as Error).message}`, { cause: e });
  }
}

async function convert(page: Page, edge: ConversionEdge, setup?: (page: Page) => Promise<void>): Promise<{ name: string; bytes: Buffer }> {
  await page.goto('/convert');
  await page.getByTestId('file-input').setInputFiles(join(FIXTURES, edge.fixtureIds[0]!));
  const row = page.getByTestId('queue-row').first();
  await expect(row.getByTestId('target-select')).toBeVisible();
  await row.getByTestId('target-select').selectOption(edge.id);
  if (setup) await setup(page);
  await page.getByTestId('convert-all').click();
  await expect(row).toHaveAttribute('data-state', /completed|failed/, { timeout: 60_000 });
  if ((await row.getAttribute('data-state')) === 'failed') throw new Error(`Conversion failed in the UI: ${await row.innerText()}`);
  const [download] = await Promise.all([page.waitForEvent('download'), row.getByTestId('download').first().click()]);
  return { name: download.suggestedFilename(), bytes: readFileSync(await download.path()) };
}

const cases = EDGES.filter((e) => e.adapter === 'media' && isPublished(e));

test('every media edge is covered', () => expect(cases.length).toBeGreaterThan(30));

for (const edge of cases) {
  test(`${edge.from} → ${edge.to} (${edge.id})`, async ({ page }) => {
    if (edge.capabilities.includes('encode:aac')) {
      await page.goto('/convert');
      const aac = await page.evaluate(async () => (await AudioEncoder.isConfigSupported({ codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 128_000 })).supported);
      // The workspace hides M4A where the browser cannot encode AAC (Linux Chrome, Firefox); nothing to test there.
      test.skip(!aac, 'This browser has no AAC encoder, so M4A output is not offered here.');
    }
    const out = await convert(page, edge);
    expect(out.name.endsWith(`.${edge.to}`)).toBe(true);
    const p = probe(out.bytes, edge.to);
    expect(p.format.format_name).toMatch(FFPROBE_FORMAT[edge.to]!);
    // The fixtures are 2 s long; containers may round a few tens of milliseconds.
    expect(Math.abs(Number(p.format.duration) - 2)).toBeLessThan(0.15);
    const video = p.streams.filter((s) => s.codec_type === 'video');
    const audio = p.streams.filter((s) => s.codec_type === 'audio');
    expect(audio).toHaveLength(1);
    if (AUDIO_ONLY.has(edge.to)) {
      expect(video).toHaveLength(0);
      expect(audio[0]!.codec_name).toMatch(AUDIO_CODEC[edge.to]!);
    } else {
      expect(video).toHaveLength(1);
      expect([video[0]!.width, video[0]!.height]).toEqual([640, 360]);
    }
  });
}

test('trim an MP3 to one second', async ({ page }) => {
  const edge = cases.find((e) => e.id === 'media.transform.mp3')!;
  const out = await convert(page, edge, async (p) => {
    // Per-file trim: the selected file opens in the player; use its exact-time fields.
    const media = p.getByTestId('queue-media');
    await expect(media.getByTestId('clip-player')).toBeAttached({ timeout: 20_000 });
    await media.getByText('Exact times').click();
    await media.getByLabel('Start (s)').fill('0.5');
    await media.getByLabel('Start (s)').press('Enter');
    await media.getByLabel('End (s)').fill('1.5');
    await media.getByLabel('End (s)').press('Enter');
  });
  const p = probe(out.bytes, 'mp3');
  expect(Math.abs(Number(p.format.duration) - 1)).toBeLessThan(0.1);
  expect(out.name).toMatch(/-trimmed\.mp3$/);
});

test('remove the audio from an MP4 and re-encode at lower quality', async ({ page }) => {
  const edge = cases.find((e) => e.id === 'media.transform.mp4')!;
  const srcBytes = readFileSync(join(FIXTURES, edge.fixtureIds[0]!));
  const out = await convert(page, edge, async (p) => {
    await p.getByTestId('media-quality').selectOption('low');
    await p.getByText('Remove the audio').click();
  });
  const p = probe(out.bytes, 'mp4');
  expect(p.streams.filter((s) => s.codec_type === 'audio')).toHaveLength(0);
  expect(p.streams.filter((s) => s.codec_type === 'video')).toHaveLength(1);
  // No audio and lower video quality: smaller than the source.
  expect(out.bytes.length).toBeLessThan(srcBytes.length);
});
