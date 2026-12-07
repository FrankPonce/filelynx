// Generates docs/CONVERSION_MATRIX.md from the live registry, so the docs cannot drift
// from what the product actually offers.   pnpm docs:matrix
import { writeFileSync } from 'node:fs';
import { renderMatrix } from './conversion-matrix-lib.ts';

const m = renderMatrix();
writeFileSync('docs/CONVERSION_MATRIX.md', m.text);
console.log(`docs/CONVERSION_MATRIX.md: ${m.published} published, ${m.unpublished} unpublished`);
