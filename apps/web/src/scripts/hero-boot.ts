/**
 * Decides whether the hero scene runs, then loads it (and three.js) only after the
 * page is idle, so it never competes with the first paint or the LCP image.
 */
export function bootHeroScene(): void {
  const canvas = document.querySelector<HTMLCanvasElement>('[data-hero-scene]');
  if (!canvas) return;
  const nav = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
  if (nav.connection?.saveData) return;
  if (nav.deviceMemory !== undefined && nav.deviceMemory < 2) return;
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return;
  gl.getExtension('WEBGL_lose_context')?.loseContext();

  const start = () =>
    import('./hero-scene')
      .then((m) => m.startHeroScene(canvas))
      .catch(() => canvas.remove());
  const idle = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  if (document.readyState === 'complete') (idle ?? setTimeout)(start, { timeout: 1500 } as never);
  else window.addEventListener('load', () => (idle ?? setTimeout)(start, { timeout: 1500 } as never), { once: true });
}
