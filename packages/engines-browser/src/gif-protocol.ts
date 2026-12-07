import type { EditPlan, EncodeOptions } from './gif.js';

export interface GifInfo {
  width: number;
  height: number;
  frames: number;
  delays: number[];
  loop: number;
  duration: number;
  /** Preview copy: source scaled by this factor (≤ 1). */
  previewScale?: number;
}

/** EditPlan as sent over postMessage: the caption layer travels as a plain buffer. */
export type WirePlan = Omit<EditPlan, 'overlay'> & { overlay?: ArrayBuffer };
export type WireEncode = Pick<EncodeOptions, 'colors' | 'optimize' | 'tolerance'>;

export type GifRequest =
  | { type: 'init'; id: number; mobile: boolean }
  | { type: 'load-gif'; id: number; bytes: Uint8Array }
  | { type: 'load-frames'; id: number; width: number; height: number; frames: { rgba: ArrayBuffer; delay: number }[] }
  | { type: 'load-sprite'; id: number; rgba: ArrayBuffer; width: number; height: number; cols: number; rows: number; count?: number; delay?: number }
  | { type: 'frame'; id: number; index: number; maxSide: number }
  | { type: 'render'; id: number; plan: WirePlan; encode: WireEncode }
  | { type: 'frames-zip'; id: number; plan: WirePlan; baseName: string }
  /** Apply a plan (already scaled to the preview size) to the preview copy and return the frames. */
  | { type: 'preview'; id: number; plan: WirePlan }
  /** Small thumbnails of every source frame, for the frame editor. */
  | { type: 'thumbs'; id: number; maxSide: number }
  | { type: 'render-video'; id: number; plan: WirePlan; container: 'mp4' | 'webm'; quality: 'high' | 'medium' | 'low'; repeat: number }
  | { type: 'cancel'; id: number };

export type GifResponse =
  | { type: 'ok'; id: number }
  | { type: 'loaded'; id: number; info: GifInfo }
  | { type: 'frame'; id: number; width: number; height: number; rgba: ArrayBuffer }
  | { type: 'progress'; id: number; ratio: number }
  | { type: 'rendered'; id: number; bytes: ArrayBuffer; info: GifInfo; warnings: string[] }
  | { type: 'zipped'; id: number; bytes: ArrayBuffer; count: number }
  | { type: 'previewed'; id: number; width: number; height: number; frames: { rgba: ArrayBuffer; delay: number }[]; warnings: string[] }
  | { type: 'thumbs'; id: number; width: number; height: number; frames: ArrayBuffer[] }
  | { type: 'video'; id: number; bytes: ArrayBuffer; mime: string; codec: string; width: number; height: number }
  | { type: 'error'; id: number; message: string; cancelled: boolean; code?: string };
