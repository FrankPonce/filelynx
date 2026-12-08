declare module '*?url' {
  const url: string;
  export default url;
}

declare module 'utif' {
  const UTIF: unknown;
  export default UTIF;
}

declare module '@joplin/turndown-plugin-gfm' {
  import type TurndownService from 'turndown';
  export function gfm(service: TurndownService): void;
  export function tables(service: TurndownService): void;
  export function strikethrough(service: TurndownService): void;
}

declare module 'gifenc' {
  export function GIFEncoder(): {
    writeFrame(
      index: Uint8Array,
      width: number,
      height: number,
      opts?: { palette?: number[][]; transparent?: boolean; transparentIndex?: number; delay?: number; repeat?: number; dispose?: number; first?: boolean },
    ): void;
    finish(): void;
    bytes(): Uint8Array;
  };
  export function quantize(rgba: Uint8Array | Uint8ClampedArray, maxColors: number, opts?: { format?: 'rgb565' | 'rgb444' | 'rgba4444'; oneBitAlpha?: boolean | number }): number[][];
  export function applyPalette(rgba: Uint8Array | Uint8ClampedArray, palette: number[][], format?: 'rgb565' | 'rgb444' | 'rgba4444'): Uint8Array;
}

declare module 'vtracer-wasm/vtracer.wasm?url' {
  const url: string;
  export default url;
}

declare module 'libarchive-wasm/dist/libarchive.wasm?url' {
  const url: string;
  export default url;
}

declare module 'wawoff2' {
  export function compress(buffer: Uint8Array): Promise<Uint8Array>;
  export function decompress(buffer: Uint8Array): Promise<Uint8Array>;
}

// opentype.js ships no types; tests only use parse() and a few fields.
declare module 'opentype.js' {
  interface Glyph {
    advanceWidth: number;
  }
  interface Font {
    numGlyphs: number;
    names: Record<string, unknown>;
    charToGlyph(ch: string): Glyph;
    getPath(text: string, x: number, y: number, size: number): { toPathData(decimals?: number): string };
  }
  const opentype: { parse(buffer: ArrayBuffer): Font };
  export default opentype;
}

declare module 'fonteditor-core' {
  export const woff2: unknown;
}

/** Vite's import.meta.glob (used for self-hosted font files, resolved at build time). */
interface ImportMeta {
  glob(pattern: string | string[], options?: { query?: string; import?: string; eager?: boolean }): Record<string, unknown>;
}
