/**
 * WOFF2 encode/decode: Google's woff2 compiled to WebAssembly, as packaged by
 * fonteditor-core (MIT). Its loader looks for `window`, so font edges run on the main
 * thread. The wasm is served from the workspace origin (/vendor/woff2/, copied by
 * apps/workspace/scripts/copy-vendor-assets.mjs); in Node (tests) it finds its own copy.
 */
import { woff2 as loader } from 'fonteditor-core';

type Woff2 = { init(url?: string): Promise<unknown>; encode(b: ArrayBuffer | Uint8Array): Uint8Array; decode(b: ArrayBuffer | Uint8Array): Uint8Array; isInited(): boolean };
const woff2 = loader as unknown as Woff2;
export const WOFF2_WASM_URL = '/vendor/woff2/woff2.wasm';
let ready: Promise<unknown> | null = null;

async function load(): Promise<Woff2> {
  ready ??= woff2.init(typeof window !== 'undefined' ? WOFF2_WASM_URL : undefined);
  await ready;
  if (!woff2.isInited()) throw new Error('The WOFF2 module failed to start.');
  return woff2;
}

export async function woff2Compress(sfnt: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array((await load()).encode(sfnt));
}

export async function woff2Decompress(bytes: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array((await load()).decode(bytes));
}
