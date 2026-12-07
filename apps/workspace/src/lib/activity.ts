/**
 * Background work across tools. A tool reports what it is doing with `useActivity`; while
 * anything is running (or finished but not yet looked at) the app keeps that tool mounted
 * but hidden when the user switches to another tool, and the dock lists it. Everything
 * stays in this tab: nothing here is persisted or sent anywhere.
 */
import { createContext, useContext, useEffect, useRef, useSyncExternalStore } from 'react';
import { announce } from './announce';
import type { ViewId } from './router';

/** The mounted instance of a tool: its route and the address that brings it back. */
export interface Slot {
  key: string;
  href: string;
  view: ViewId;
}

export const SlotContext = createContext<Slot | null>(null);

export type ActivityState = 'running' | 'done' | 'failed';

export interface Activity {
  id: string;
  slot: Slot;
  state: ActivityState;
  ratio: number | null;
  label?: string;
}

let list: Activity[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useActivities(): Activity[] {
  return useSyncExternalStore(subscribe, () => list);
}

export function dismissActivity(id: string) {
  list = list.filter((a) => a.id !== id);
  emit();
}

/** The user is looking at this tool again: finished work there no longer needs the dock. */
export function clearFinished(slotKey: string) {
  const next = list.filter((a) => a.slot.key !== slotKey || a.state === 'running');
  if (next.length !== list.length) {
    list = next;
    emit();
  }
}

/**
 * Report a tool's work. `state` 'idle' removes the entry (the tool was reset); 'running',
 * 'done' and 'failed' keep it, so the result survives switching tools until it is seen.
 */
export function useActivity(state: 'idle' | ActivityState, ratio?: number | null, label?: string) {
  const slot = useContext(SlotContext);
  const id = useRef<string | null>(null);
  useEffect(() => {
    if (!slot) return;
    if (state === 'idle') {
      if (id.current) dismissActivity(id.current);
      id.current = null;
      return;
    }
    if (!id.current) {
      if (state !== 'running') return;
      id.current = crypto.randomUUID();
      list = [...list, { id: id.current, slot, state, ratio: ratio ?? null, ...(label ? { label } : {}) }];
      emit();
      return;
    }
    const current = id.current;
    const prev = list.find((a) => a.id === current);
    if (!prev) {
      // Dismissed from the dock while still mounted: start a fresh entry on the next run.
      if (state === 'running') {
        list = [...list, { id: current, slot, state, ratio: ratio ?? null, ...(label ? { label } : {}) }];
        emit();
      }
      return;
    }
    const nextLabel = label ?? undefined;
    if (prev.state === state && prev.ratio === (ratio ?? null) && prev.label === nextLabel) return;
    if (prev.state === 'running' && state !== 'running' && location.pathname + location.search !== slot.href) {
      announce(state === 'done' ? 'A background job finished.' : 'A background job failed.');
    }
    list = list.map((a) => (a.id === current ? { ...a, state, ratio: ratio ?? null, label: nextLabel } : a));
    emit();
  }, [slot?.key, state, ratio, label]);
  useEffect(
    () => () => {
      if (id.current) dismissActivity(id.current);
    },
    [],
  );
}
