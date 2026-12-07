import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { renderMatrix } from './conversion-matrix-lib.ts';

// CI fails when docs/CONVERSION_MATRIX.md is stale; catch it locally first.
describe('conversion matrix doc', () => {
  it('is up to date with the registry (run `pnpm docs:matrix` if this fails)', () => {
    const file = readFileSync(fileURLToPath(new URL('../docs/CONVERSION_MATRIX.md', import.meta.url)), 'utf8');
    expect(file.replace(/\r\n/g, '\n')).toBe(renderMatrix().text);
  });
});
