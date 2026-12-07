/** Polite screen-reader announcements through a single live region. */
let region: HTMLElement | null = null;

export function mountAnnouncer(el: HTMLElement | null) {
  region = el;
}

export function announce(message: string) {
  if (!region) return;
  region.textContent = '';
  // Next frame so repeated identical messages are still announced.
  requestAnimationFrame(() => {
    if (region) region.textContent = message;
  });
}
