import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { applyTheme, readTheme, type ThemePreference } from '@filelynx/ui';

export function useTheme() {
  const [pref, setPref] = useState<ThemePreference>(() => readTheme());
  useEffect(() => applyTheme(pref), [pref]);
  return { pref, cycle: () => setPref((p) => (p === 'dark' ? 'light' : 'dark')), set: setPref };
}

export function ThemeToggle({ pref, onCycle }: { pref: ThemePreference; onCycle: () => void }) {
  const Icon = pref === 'light' ? Moon : Sun;
  const label = pref === 'light' ? 'Switch to white on black' : 'Switch to black on white';
  return (
    <button type="button" className="btn btn--ghost btn--icon" onClick={onCycle} aria-label={label} title={label}>
      <Icon aria-hidden />
    </button>
  );
}
