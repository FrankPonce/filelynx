import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const FIXTURE_ROOT = join(dirname(fileURLToPath(import.meta.url)), 'generated');

export function fixturePath(rel) {
  return join(FIXTURE_ROOT, rel);
}

export function readFixture(rel) {
  return new Uint8Array(readFileSync(fixturePath(rel)));
}

export function manifest() {
  return JSON.parse(readFileSync(join(FIXTURE_ROOT, 'manifest.json'), 'utf8'));
}
