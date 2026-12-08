/**
 * Files dropped on Home, handed to the tool the user picks so they do not drop them twice.
 * One-shot and in memory only: the tool takes them on mount.
 */
import { useEffect } from 'react';

let pending: File[] | null = null;

export function handOff(files: File[]) {
  pending = files.length ? files : null;
}

/** Call in a tool's intake: if files were handed over, add them once. */
export function useHandoff(add: (files: File[]) => unknown) {
  useEffect(() => {
    const files = pending;
    pending = null;
    if (files) void add(files);
    // Run once per mount: the handed-over files belong to this visit only.
  }, []);
}
