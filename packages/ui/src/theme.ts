/**
 * Theme: white on black is the FileLynx default, whatever the OS setting.
 * 'light' (black on white) is an explicit opt-in, persisted locally only
 * (localStorage key below) — no cookie, nothing sent anywhere.
 */
export type ThemePreference = 'dark' | 'light';
export const THEME_KEY = 'filelynx.theme';

export function readTheme(): ThemePreference {
  try {
    return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function applyTheme(pref: ThemePreference): void {
  const root = document.documentElement;
  if (pref === 'light') root.setAttribute('data-theme', 'light');
  else root.removeAttribute('data-theme');
  try {
    if (pref === 'light') localStorage.setItem(THEME_KEY, 'light');
    else localStorage.removeItem(THEME_KEY);
  } catch {
    /* storage unavailable (private mode) — theme still applies for this page */
  }
}

export function effectiveTheme(pref: ThemePreference): 'light' | 'dark' {
  return pref;
}

/**
 * Pre-paint script (no flash of the wrong theme). Served as a same-origin file
 * (`/theme-init.js`) so the CSP never needs 'unsafe-inline'.
 */
export const THEME_INIT_SCRIPT = `document.documentElement.classList.add('js');try{if(localStorage.getItem('${THEME_KEY}')==='light')document.documentElement.setAttribute('data-theme','light')}catch(e){}`;
