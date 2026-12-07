/**
 * Audio and video with Mediabunny on top of the browser's WebCodecs: container
 * conversion (copying streams when the target supports them), re-encoding with a
 * quality level, resizing, trimming, extracting or removing audio. MP3 encoding uses
 * @mediabunny/mp3-encoder (LAME compiled to WebAssembly, in its own worker), loaded only
 * when an MP3 is written. Runs in the job worker.
 */
import { ConversionError, MediaOptionsSchema, outputName, sanitizeFilename, type ConversionEdge } from '@filelynx/core';
import type { AdapterFn, EngineOutput } from './types.js';

type MB = typeof import('mediabunny');

const MIME: Record<string, string> = {
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
};
const AUDIO_ONLY = new Set(['mp3', 'wav', 'ogg', 'm4a']);
/** The codec each audio container is written with. */
const AUDIO_CODEC: Record<string, 'mp3' | 'pcm-s16' | 'opus' | 'aac'> = { mp3: 'mp3', wav: 'pcm-s16', ogg: 'opus', m4a: 'aac' };

let mp3Registered = false;

function outputFormat(mb: MB, to: string) {
  switch (to) {
    case 'mp4':
    case 'm4a':
      return new mb.Mp4OutputFormat();
    case 'mov':
      return new mb.MovOutputFormat();
    case 'webm':
      return new mb.WebMOutputFormat();
    case 'mp3':
      return new mb.Mp3OutputFormat();
    case 'wav':
      return new mb.WavOutputFormat();
    case 'ogg':
      return new mb.OggOutputFormat();
    default:
      throw new ConversionError('unsupported_format', `Writing ${to} is not supported.`);
  }
}

/** Plain-language reasons for tracks Mediabunny had to drop. */
function discardReason(reason: string, kind: string): string {
  switch (reason) {
    case 'undecodable_source_codec':
      return `This browser cannot decode the ${kind} in this file (its codec is not supported here). Chrome, Edge and Safari decode the most formats.`;
    case 'no_encodable_target_codec':
      return `This browser has no encoder for the ${kind} format this file needs. Try another output format or another browser.`;
    case 'unknown_source_codec':
      return `The ${kind} in this file uses a codec FileLynx does not recognise.`;
    default:
      return `The ${kind} track could not be converted (${reason}).`;
  }
}

export const mediaAdapter: AdapterFn = async (edge: ConversionEdge, inputs, options, ctx) => {
  const first = inputs[0];
  if (!first) throw new ConversionError('invalid_options', 'No input file.');
  const o = MediaOptionsSchema.parse(options);
  const mb = await import('mediabunny');
  if (edge.to === 'mp3' && !mp3Registered) {
    const { registerMp3Encoder } = await import('@mediabunny/mp3-encoder');
    registerMp3Encoder();
    mp3Registered = true;
  }

  const input = new mb.Input({ source: new mb.BufferSource(first.bytes), formats: mb.ALL_FORMATS });
  let duration: number;
  try {
    duration = await input.computeDuration();
  } catch {
    throw new ConversionError('corrupt_input', `“${sanitizeFilename(first.name)}” could not be read as audio or video.`, 'The file may be damaged, or use a container this browser cannot open.');
  }
  if (o.trimStart >= duration) throw new ConversionError('invalid_options', `The start time is after the end of the file (${duration.toFixed(1)} s).`);

  const target = new mb.BufferTarget();
  const output = new mb.Output({ format: outputFormat(mb, edge.to), target });
  const quality = o.quality === 'high' ? mb.QUALITY_HIGH : o.quality === 'medium' ? mb.QUALITY_MEDIUM : mb.QUALITY_LOW;
  const audioOnly = AUDIO_ONLY.has(edge.to);
  const same = edge.from === edge.to;
  // Re-encode only when asked to change something; otherwise streams are copied where possible.
  const reencodeVideo = same && (o.quality !== 'high' || o.maxHeight > 0);

  const conversion = await mb.Conversion.init({
    input,
    output,
    showWarnings: false,
    video: audioOnly
      ? { discard: true }
      : async (track) => {
          const h = await track.getDisplayHeight();
          return {
            ...(o.maxHeight && h > o.maxHeight ? { height: o.maxHeight } : {}),
            ...(reencodeVideo ? { quality, forceTranscode: true } : { quality }),
          };
        },
    audio: o.removeAudio && !audioOnly ? { discard: true } : audioOnly ? { codec: AUDIO_CODEC[edge.to], quality } : { quality },
    ...(o.trimStart > 0 || o.trimEnd > 0 ? { trim: { start: o.trimStart, ...(o.trimEnd > 0 ? { end: Math.min(o.trimEnd, duration) } : {}) } } : {}),
  });

  if (!conversion.isValid) {
    const reasons = conversion.discardedTracks.map((d) => discardReason(d.reason, d.track.type === 'video' ? 'video' : 'audio'));
    const noAudio = audioOnly && !conversion.discardedTracks.some((d) => d.track.type === 'audio') && conversion.utilizedTracks.length === 0;
    throw new ConversionError(noAudio ? 'unsupported_format' : 'unsupported_codec', noAudio ? 'This file has no audio track to extract.' : (reasons[0] ?? 'This file cannot be converted to this format here.'), reasons.slice(1).join(' ') || undefined);
  }
  for (const d of conversion.discardedTracks) {
    if (d.reason !== 'discarded_by_user') ctx.warn(discardReason(d.reason, d.track.type === 'video' ? 'video' : 'audio'));
  }

  const onAbort = () => void conversion.cancel();
  ctx.signal.addEventListener('abort', onAbort, { once: true });
  conversion.onProgress = (p) => ctx.progress(p, audioOnly ? 'Converting audio' : 'Converting video');
  try {
    await conversion.execute();
  } catch (e) {
    if (ctx.signal.aborted) throw new DOMException('Cancelled', 'AbortError');
    throw new ConversionError('internal', e instanceof Error ? e.message : 'The media conversion failed.', 'Try another output format, a shorter clip, or Chrome/Edge, which support the most codecs.');
  } finally {
    ctx.signal.removeEventListener('abort', onAbort);
  }
  const bytes = new Uint8Array(target.buffer!);
  const suffix = same ? (o.removeAudio ? '-muted' : o.trimStart || o.trimEnd ? '-trimmed' : '-compressed') : '';
  const out: EngineOutput = { name: outputName(first.name, edge.to, suffix), formatId: edge.to, mime: MIME[edge.to]!, bytes };
  return [out];
};
