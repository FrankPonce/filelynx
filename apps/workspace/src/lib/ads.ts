/**
 * Ads in the workspace: the sidebar slot only. A Perch Ads space (cookie-free) when one is set in
 * ads.config.json, otherwise Google AdSense once switched on; the build widens the CSP for
 * exactly that service. Ads never see file contents: files are read and converted in this tab
 * and nothing uploads them.
 */
declare const __ADS__: { on: boolean; client: string; sidebarSlot: string; perchSidebar: string; perchHome: string };

export const ADS = __ADS__;

type AdsWindow = Window & {
  adsbygoogle?: unknown[];
  googlefc?: { callbackQueue?: Array<() => void>; showRevocationMessage?: () => void };
};

/** Ask AdSense to fill one <ins class="adsbygoogle"> that is on screen. */
export function fillAd(el: HTMLElement | null): void {
  if (!ADS.on || !el || el.dataset.adsbygoogleStatus || el.offsetWidth === 0) return;
  const w = window as AdsWindow;
  try {
    (w.adsbygoogle = w.adsbygoogle ?? []).push({});
  } catch {
    // An ad that cannot load leaves the slot empty; the app carries on.
  }
}

/** Reopen Google's consent message ("Privacy and cookie settings"). */
export function openPrivacySettings(): void {
  const w = window as AdsWindow;
  const fc = (w.googlefc = w.googlefc ?? {});
  fc.callbackQueue = fc.callbackQueue ?? [];
  fc.callbackQueue.push(() => w.googlefc?.showRevocationMessage?.());
}
