/**
 * WebMCP (experimental): the workspace's agent tools, driven through the browser's real
 * document.modelContext API, exactly as a browser agent would. Skipped where the browser has
 * no WebMCP implementation.
 */
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '..', 'packages', 'test-fixtures', 'generated');

test.use({ launchOptions: { args: ['--enable-experimental-web-platform-features'] } });

type Result = { structuredContent?: Record<string, unknown>; isError?: boolean; content?: Array<{ text: string }> };

async function call(page: Page, name: string, args: Record<string, unknown>): Promise<Result> {
  return page.evaluate(
    async ([n, a]) => {
      const mc = (document as unknown as { modelContext: { getTools(): Promise<Array<{ name: string }>>; executeTool(t: unknown, a: unknown): Promise<unknown> } }).modelContext;
      const tool = (await mc.getTools()).find((t) => t.name === n);
      if (!tool) throw new Error(`tool ${n} not registered`);
      const r = await mc.executeTool(tool, a);
      return (typeof r === 'string' ? JSON.parse(r) : r) as Result;
    },
    [name, args] as const,
  );
}

test.beforeEach(async ({ page }) => {
  await page.goto('/convert');
  const supported = await page.evaluate(() => 'modelContext' in document);
  test.skip(!supported, 'This browser has no WebMCP implementation');
});

test('registers the workspace tools', async ({ page }) => {
  const names = await page.evaluate(async () => (await (document as unknown as { modelContext: { getTools(): Promise<Array<{ name: string }>> } }).modelContext.getTools()).map((t) => t.name).sort());
  expect(names).toEqual(['convert_file', 'convert_text', 'download_output', 'get_file_status', 'list_files', 'list_tools', 'open_tool']);
});

test('convert_text: JSON to YAML, locally', async ({ page }) => {
  const r = await call(page, 'convert_text', { input: '{"name":"FileLynx","tags":["a","b"]}', from: 'json', to: 'yaml' });
  expect(r.isError).toBeFalsy();
  expect(r.structuredContent?.output).toBe('name: FileLynx\ntags:\n  - a\n  - b\n');
});

test('agent converts a file the user added, then downloads it', async ({ page }) => {
  // The user adds the file; the agent cannot.
  await page.locator('input[type=file]').first().setInputFiles(join(FIXTURES, 'image/logo-flat.png'));
  await expect(page.getByTestId('queue-row')).toBeVisible();
  await expect.poll(async () => ((await call(page, 'list_files', {})).structuredContent?.files as Array<{ format: string | null }>)?.[0]?.format).toBe('png');

  const files = (await call(page, 'list_files', {})).structuredContent!.files as Array<{ file_id: string; can_become: Array<{ format: string }> }>;
  const file = files[0]!;
  expect(file.can_become.map((t) => t.format)).toContain('webp');

  // Out-of-range settings are refused with the reason, not silently clamped.
  const refused = await call(page, 'convert_file', { file_id: file.file_id, to: 'webp', options: { quality: 70 } });
  expect(refused.isError).toBe(true);
  expect(refused.content?.[0]?.text).toMatch(/Invalid options/);

  const started = await call(page, 'convert_file', { file_id: file.file_id, to: 'webp', options: { quality: 0.7 } });
  expect(started.isError).toBeFalsy();

  await expect.poll(async () => (await call(page, 'get_file_status', { file_id: file.file_id })).structuredContent?.state, { timeout: 30_000 }).toBe('completed');
  const status = (await call(page, 'get_file_status', { file_id: file.file_id })).structuredContent!;
  const out = (status.outputs as Array<{ output_id: string; name: string }>)[0]!;
  expect(out.name).toBe('logo-flat.webp');

  const [download] = await Promise.all([page.waitForEvent('download'), call(page, 'download_output', { output_id: out.output_id })]);
  const meta = await sharp(readFileSync(await download.path())).metadata();
  expect(meta.format).toBe('webp');
});

test('agents cannot reach files the user did not add', async ({ page }) => {
  const r = await call(page, 'get_file_status', { file_id: '../../etc/passwd' });
  expect(r.isError).toBe(true);
  const bad = await call(page, 'open_tool', { path: 'https://example.com/' });
  expect(bad.isError).toBe(true);
});
