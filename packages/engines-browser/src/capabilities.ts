/**
 * Runtime capability probes. Hints only — `navigator.deviceMemory` and
 * `hardwareConcurrency` are not guarantees.
 */
import type { CapabilityId, DeviceClass } from '@filelynx/core';

export interface RuntimeCapabilities {
  caps: Set<CapabilityId>;
  device: DeviceClass;
  nativeWebpEncode: boolean;
  workers: boolean;
  memoryHintGb: number | null;
  cores: number | null;
}

async function canEncode(type: string): Promise<boolean> {
  try {
    const c = new OffscreenCanvas(2, 2);
    c.getContext('2d')?.fillRect(0, 0, 1, 1);
    const blob = await c.convertToBlob({ type });
    return blob.type === type;
  } catch {
    return false;
  }
}

export async function probeCapabilities(): Promise<RuntimeCapabilities> {
  const caps = new Set<CapabilityId>(['decode:webp', 'decode:avif']);
  const offscreen = typeof OffscreenCanvas !== 'undefined' && 'convertToBlob' in OffscreenCanvas.prototype;
  if (offscreen) caps.add('offscreen-canvas');
  // WebP/AVIF encoding always works (native or bundled WASM encoder).
  caps.add('encode:webp');
  caps.add('encode:avif');
  const nativeWebpEncode = offscreen ? await canEncode('image/webp') : false;
  // Audio/video conversion needs WebCodecs encoders and decoders.
  if (typeof VideoEncoder !== 'undefined' && typeof VideoDecoder !== 'undefined' && typeof AudioEncoder !== 'undefined' && typeof AudioDecoder !== 'undefined') {
    caps.add('webcodecs');
    // AAC (M4A) encoding is platform-dependent: ask the browser rather than assume.
    try {
      const aac = await AudioEncoder.isConfigSupported({ codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 128_000 });
      if (aac.supported) caps.add('encode:aac');
    } catch {
      // not supported
    }
  }
  const nav = navigator as Navigator & { deviceMemory?: number };
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const small = typeof matchMedia === 'function' && matchMedia('(max-width: 768px)').matches;
  const lowMemory = typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 4;
  return {
    caps,
    device: (coarse && small) || lowMemory ? 'mobile' : 'desktop',
    nativeWebpEncode,
    workers: typeof Worker !== 'undefined',
    memoryHintGb: nav.deviceMemory ?? null,
    cores: nav.hardwareConcurrency ?? null,
  };
}
