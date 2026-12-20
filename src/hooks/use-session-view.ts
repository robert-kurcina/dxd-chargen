'use client';

import { createContext, useContext, useLayoutEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';

export const ViewScope = createContext('local');
const key = 'dxd-view-v1';
type Snapshot = Record<string, unknown>;
const captures = new Map<string, () => unknown>();
let initial: Snapshot | undefined;

function readSnapshot(): Snapshot {
  if (initial) return initial;
  initial = {};
  try {
    const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
    if (navigation?.type === 'reload') {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? '{}');
      if (saved && typeof saved === 'object') initial = saved;
    }
    sessionStorage.removeItem(key);
  } catch { /* Storage is optional. */ }
  return initial!;
}

function saveView() {
  const snapshot: Snapshot = {};
  for (const [id, capture] of captures) {
    try { snapshot[id] = capture(); } catch { /* An iframe may already be unloading. */ }
  }
  try { sessionStorage.setItem(key, JSON.stringify(snapshot)); } catch { /* Storage unavailable. */ }
}

// Capture display state only. Never replay a command or submit a form on restore.
export function useSessionView<T>(name: string, capture: () => T, restore: (value: T) => void) {
  const id = JSON.stringify([usePathname(), useContext(ViewScope), name]);
  const handlers = useRef({ capture, restore });
  useLayoutEffect(() => { handlers.current = { capture, restore }; });
  useLayoutEffect(() => {
    const snapshot = readSnapshot();
    if (Object.hasOwn(snapshot, id)) {
      const value = snapshot[id] as T;
      delete snapshot[id];
      handlers.current.restore(value);
    }
    if (!captures.size) window.addEventListener('pagehide', saveView);
    captures.set(id, () => handlers.current.capture());
    return () => {
      captures.delete(id);
      if (!captures.size) window.removeEventListener('pagehide', saveView);
    };
  }, [id]);
}

export function useViewState<T>(name: string, value: T | (() => T)) {
  const state = useState(value);
  useSessionView(name, () => state[0], state[1]);
  return state;
}

type Position = { x: number; y: number };
function panels() {
  return Array.from(document.querySelectorAll<HTMLElement>('[data-view-scroll], dialog[open]'));
}

export function useViewScroll() {
  const openDetails = useRef<string[]>([]);
  useSessionView('details', () => Array.from(
    document.querySelectorAll<HTMLDetailsElement>('details[data-view-details][open]'),
    item => item.dataset.viewDetails!,
  ), names => { openDetails.current = names; });
  const [pending, setPending] = useState<Record<string, Position> | null>(null);
  useSessionView('scroll', () => {
    const offsets: Record<string, Position> = { window: { x: window.scrollX, y: window.scrollY } };
    for (const panel of panels()) {
      if (panel.getClientRects().length) offsets[panel.dataset.viewScroll ?? 'dialog'] = { x: panel.scrollLeft, y: panel.scrollTop };
    }
    return offsets;
  }, setPending);
  useLayoutEffect(() => {
    if (!pending) return;
    // Wait for the restored step, accordion animations and async library rows.
    const stop = () => setPending(null);
    const restore = () => {
      if (openDetails.current.length) {
        for (const item of document.querySelectorAll<HTMLDetailsElement>('details[data-view-details]')) {
          if (openDetails.current.includes(item.dataset.viewDetails!)) item.open = true;
        }
      }
      for (const panel of panels()) {
        const pos = pending[panel.dataset.viewScroll ?? 'dialog'];
        if (pos) panel.scrollTo(pos.x, pos.y);
      }
      if (pending.window) window.scrollTo(pending.window.x, pending.window.y);
    };
    const frame = requestAnimationFrame(restore);
    const observer = new ResizeObserver(restore);
    observer.observe(document.body);
    const changes = new MutationObserver(restore);
    changes.observe(document.body, { childList: true, subtree: true });
    const events = ['wheel', 'pointerdown', 'keydown', 'touchstart'];
    events.forEach(event => window.addEventListener(event, stop, true));
    const timer = window.setTimeout(stop, 3000);
    return () => {
      observer.disconnect();
      changes.disconnect();
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      events.forEach(event => window.removeEventListener(event, stop, true));
    };
  }, [pending]);
}
