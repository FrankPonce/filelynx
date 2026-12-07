/**
 * Decides whether the hero scene runs, then loads it (and three.js) only after the page
 * has loaded and the hero text has revealed, so it never competes with the first paint.
 */
export function bootHeroScene(): void {
  const canvas = document.querySelector<HTMLCanvasElement>('[data-hero-scene]');
  if (!canvas) return;
  const nav = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
  if (nav.connection?.saveData) return;
  if (nav.deviceMemory !== undefined && nav.deviceMemory < 2) return;
  if (nav.hardwareConcurrency !== undefined && nav.hardwareConcurrency <= 2) return;
  const start = () => {
    // Ask for a context that fails when WebGL would run in software (no usable GPU): then
    // three.js is never even downloaded on machines where the scene would hog the CPU.
    // Done here, after load, because creating a context is itself not free.
    const probe = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true, powerPreference: 'default' });
    if (!probe) return void canvas.remove();
    probe.getExtension('WEBGL_lose_context')?.loseContext();
    void import('./hero-scene')
      .then((m) => m.startHeroScene(canvas))
      .catch(() => canvas.remove());
  };
  const idle = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  // Wait for the hero text to finish revealing (about a second) so the two never compete,
  // then for an idle moment.
  const later = () => setTimeout(() => (idle ? idle(start, { timeout: 1500 }) : start()), 1100);
  if (document.readyState === 'complete') later();
  else window.addEventListener('load', later, { once: true });
}
