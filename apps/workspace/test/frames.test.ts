import { describe, expect, it } from 'vitest';
import { captureTimes, planClip } from '../src/lib/frames';

const DESKTOP = { maxFrames: 600, maxTotalPixels: 80_000_000 };

describe('planClip', () => {
  it('counts frames exactly as capture does', () => {
    expect(captureTimes(0, 5, 12)).toHaveLength(60);
    expect(planClip({ width: 1920, height: 1080 }, { start: 0, end: 5, fps: 12, maxSide: 480 }, DESKTOP).frames).toBe(60);
  });

  it('flags a clip that would exceed the frame limit, before capture', () => {
    const p = planClip({ width: 1920, height: 1080 }, { start: 0, end: 60, fps: 12, maxSide: 480 }, DESKTOP);
    expect(p.frames).toBe(720);
    expect(p.over).toBe(true);
    expect(p.maxFps).toBe(10);
    expect(p.maxLength).toBe(50);
    expect(captureTimes(0, p.maxLength, 12).length).toBeLessThanOrEqual(600);
  });

  it('also respects the memory (total pixel) limit', () => {
    const p = planClip({ width: 1920, height: 1080 }, { start: 0, end: 30, fps: 15, maxSide: 800 }, DESKTOP);
    // 800×450 per frame → at most 222 frames fit in 80 M pixels.
    expect(p.over).toBe(true);
    expect(p.frames * p.width * p.height).toBeGreaterThan(DESKTOP.maxTotalPixels);
    expect(captureTimes(0, 30, p.maxFps).length * p.width * p.height).toBeLessThanOrEqual(DESKTOP.maxTotalPixels);
  });

  it('passes a clip that fits', () => {
    expect(planClip({ width: 640, height: 360 }, { start: 2, end: 7, fps: 15, maxSide: 480 }, DESKTOP).over).toBe(false);
  });
});
