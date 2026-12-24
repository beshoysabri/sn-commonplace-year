import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import type { StoreState, YearStore } from './store';

export function useStore(store: YearStore): StoreState {
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
}

/** A function that never changes and always does what the latest one does. */
export function useEvent<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const latest = useRef(fn);
  useLayoutEffect(() => {
    latest.current = fn;
  });
  return useCallback((...args: A) => latest.current(...args), []);
}

/** Follows a media query; false where there are none (tests). */
export function useMedia(query: string): boolean {
  const [list] = useState(() => (typeof window.matchMedia === 'function' ? window.matchMedia(query) : null));
  return useSyncExternalStore(
    (notify) => {
      list?.addEventListener('change', notify);
      return () => list?.removeEventListener('change', notify);
    },
    () => list?.matches ?? false,
  );
}

/** Below this the Table is a list of cards. */
export const NARROW = '(max-width: 699px)';

/** A text area that is as tall as its text, also when the phone is turned or its font arrives. */
export function useGrow(ref: RefObject<HTMLTextAreaElement | null>, value: string) {
  const fit = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    if (el.scrollHeight > 0) el.style.height = `${el.scrollHeight + 2}px`;
  }, [ref]);
  useLayoutEffect(fit, [fit, value]);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let width = el.clientWidth;
    const seen = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      fit();
    });
    seen.observe(el);
    void document.fonts?.ready.then(fit);
    return () => seen.disconnect();
  }, [ref, fit]);
}

/** Calls back on Escape and on a press outside. */
export function useDismiss(ref: RefObject<HTMLElement | null>, onClose: () => void) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const press = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close.current();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      close.current();
    };
    document.addEventListener('pointerdown', press, true);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', press, true);
      document.removeEventListener('keydown', key, true);
    };
  }, [ref]);
}

/**
 * Holding a finger or the pen on something. iOS never sends `contextmenu` for
 * it, so the press is timed here; the tap that ends it is swallowed.
 */
export function useLongPress(onHold: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const held = useRef(false);
  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    start.current = null;
  };
  useEffect(() => cancel, []);
  return {
    onPointerDown: (e: React.PointerEvent) => {
      held.current = false;
      if (e.pointerType === 'mouse') return;
      cancel();
      start.current = { x: e.clientX, y: e.clientY };
      timer.current = setTimeout(() => {
        cancel();
        held.current = true;
        onHold();
      }, 450);
    },
    onPointerMove: (e: React.PointerEvent) => {
      const s = start.current;
      if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 10) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onContextMenu: (e: React.MouseEvent) => {
      if (held.current || start.current) e.preventDefault();
    },
    onClickCapture: (e: React.MouseEvent) => {
      if (!held.current) return;
      held.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}

/**
 * Copies on a tap. The editor's sandbox refuses the clipboard API, but a copy
 * command given inside a tap may fill the clipboard itself.
 */
export function copyText(text: string, html?: string): boolean {
  const fill = (e: ClipboardEvent) => {
    e.preventDefault();
    e.stopPropagation();
    e.clipboardData?.setData('text/plain', text);
    if (html) e.clipboardData?.setData('text/html', html);
  };
  const area = document.createElement('textarea');
  area.value = text;
  area.style.cssText = 'position:fixed;inset:0 auto auto 0;opacity:0;pointer-events:none';
  const before = document.activeElement as HTMLElement | null;
  document.body.appendChild(area);
  document.addEventListener('copy', fill, true);
  area.focus({ preventScroll: true });
  area.select();
  let done = false;
  try {
    done = document.execCommand('copy');
  } catch {
    done = false;
  }
  document.removeEventListener('copy', fill, true);
  area.remove();
  before?.focus?.({ preventScroll: true });
  return done;
}
