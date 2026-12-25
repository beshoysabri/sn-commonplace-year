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

/**
 * Whether the whole window has lost the focus: another program, another tab,
 * or another part of Standard Notes, where this editor is a frame.
 */
let away = false;
/** Something in here is being pressed at this moment. */
let pressing = false;
if (typeof window !== 'undefined') {
  window.addEventListener('blur', () => (away = true));
  window.addEventListener('focus', () => (away = false));
  const press = () => {
    pressing = true;
    setTimeout(() => (pressing = false));
  };
  window.addEventListener('mousedown', press, true);
}

/**
 * For `onBlur`: calls back when the focus has gone somewhere else in here. When
 * the window has lost it he may only have gone to copy a line, and the field
 * waits for him. (A frame says so a moment after the field has lost it.)
 *
 * After a press it is certain, and must not wait: Safari gives a button no focus
 * and says nothing about it, and what he pressed, perhaps Undo, acts right away.
 */
export function whenLeft(e: React.FocusEvent<HTMLElement>, left: () => void) {
  const field = e.currentTarget;
  if (e.relatedTarget || pressing) left();
  // By then the field may be gone, and another one open in its place.
  else setTimeout(() => !away && field.isConnected && document.activeElement !== field && left());
}

/**
 * When the keyboard comes up, Standard Notes makes the editor that much lower:
 * what he types in, and what belongs to it, stays above the edge.
 */
export function useInSight(what: string) {
  useEffect(() => {
    const show = () => document.activeElement?.closest(what)?.scrollIntoView({ block: 'nearest' });
    window.addEventListener('resize', show);
    return () => window.removeEventListener('resize', show);
  }, [what]);
}

/** What he writes in. The unseen field of a marked cell and a tick need no keyboard. */
const WRITTEN_IN = '.cp-desk input:not([type="checkbox"]), .cp-desk textarea:not(.cp-table-catcher)';

/**
 * Marks the app while he writes in a field of the Desk: a low pane then keeps
 * only the words (see desk.css). The mark stays for a moment after he has left
 * the field. If the header came back while his finger is down, the cell he taps
 * would move away from under it, and the tap would be for nothing.
 */
export function useWriting() {
  useEffect(() => {
    const app = document.querySelector<HTMLElement>('.app');
    if (!app) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const field = () => (document.activeElement?.matches(WRITTEN_IN) ? document.activeElement : null);
    const look = () => {
      const now = field();
      if (now) app.dataset.writing = now.closest('.cp-desk-body') ? 'cell' : 'page';
      else delete app.dataset.writing;
    };
    const hear = () => {
      if (field()) look();
      clearTimeout(timer);
      timer = setTimeout(look, 350);
    };
    const events = ['focusin', 'focusout', 'keydown', 'pointerup'];
    events.forEach((x) => document.addEventListener(x, hear, true));
    hear();
    return () => {
      clearTimeout(timer);
      events.forEach((x) => document.removeEventListener(x, hear, true));
      delete app.dataset.writing;
    };
  }, []);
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

/** Tells the stylesheet how high something is, for what has to keep clear of it. */
export function useHeight(ref: RefObject<HTMLElement | null>, name: `--${string}`) {
  useLayoutEffect(() => {
    const el = ref.current;
    const app = el?.closest<HTMLElement>('.app');
    if (!el || !app || typeof ResizeObserver === 'undefined') return;
    const seen = new ResizeObserver(() => app.style.setProperty(name, `${el.offsetHeight}px`));
    seen.observe(el);
    return () => {
      seen.disconnect();
      app.style.removeProperty(name);
    };
  }, [ref, name]);
}

/** Scrolling glides, except for who asked his device for less motion. */
export const glide = (): ScrollBehavior => (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

/** Where a place in a text is after the text has changed round it. */
export function placeIn(was: string, now: string, at: number): number {
  if (now.startsWith(was.slice(0, at))) return at;
  if (now.endsWith(was.slice(at))) return now.length - (was.length - at);
  const near = was.slice(Math.max(0, at - 16), at);
  const found = now.indexOf(near);
  return found >= 0 ? found + near.length : Math.min(at, now.length);
}

/**
 * What a text area shows, in place of React's `value`: it holds its text itself
 * and is only corrected where it differs. Under `value` each letter also
 * rewrites the element's content, and a theme that styles by `:has()`, as
 * Levanta does, then goes through every lesson on the page again. And when a
 * version from another device changes the text he is writing in (`open`), the
 * cursor stays where it is instead of going to the end.
 */
export function useText(ref: RefObject<HTMLTextAreaElement | null>, text: string, open = true) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || el.value === text) return;
    const { value: was, selectionStart: from, selectionEnd: to } = el;
    el.value = text;
    if (open && was && el === document.activeElement) el.setSelectionRange(placeIn(was, text, from), placeIn(was, text, to));
  });
}

/** A text area that is as tall as its text, also when the phone is turned or its font arrives. */
export function useGrow(ref: RefObject<HTMLTextAreaElement | null>, value: string, on = true) {
  const fit = useCallback(() => {
    const el = ref.current;
    if (!el || !on) return;
    // What holds it keeps its height while it is measured: a list scrolled to its end would jump.
    const holder = el.parentElement;
    if (holder) holder.style.minHeight = `${holder.offsetHeight}px`;
    el.style.height = 'auto';
    if (el.scrollHeight > 0) el.style.height = `${el.scrollHeight + 2}px`;
    if (holder) holder.style.minHeight = '';
  }, [ref, on]);
  useLayoutEffect(fit, [fit, value]);
  useEffect(() => {
    const el = ref.current;
    if (!el || !on || typeof ResizeObserver === 'undefined') return;
    let width = el.clientWidth;
    const seen = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      fit();
    });
    seen.observe(el);
    void document.fonts?.ready.then(fit);
    return () => seen.disconnect();
  }, [ref, on, fit]);
}

/**
 * Calls back on Escape and on a press outside. A press on the button that
 * opened it is that button's own: it closes what it has opened. A finger that
 * presses outside only closes; what lies under it was not meant, unless it is
 * one of `goesOn`, where he goes on with the same work.
 */
export function useDismiss(ref: RefObject<HTMLElement | null>, onClose: (by: 'key' | 'press') => void, goesOn?: string) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const press = (e: PointerEvent) => {
      const el = e.target as Element;
      if (!ref.current || ref.current.contains(el) || el.closest?.('[aria-haspopup][aria-expanded="true"]')) return;
      if (e.pointerType !== 'mouse' && e.pointerType && !el.closest?.(goesOn ? `[aria-haspopup], ${goesOn}` : '[aria-haspopup]')) swallowTap(e);
      close.current('press');
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      close.current('key');
    };
    document.addEventListener('pointerdown', press, true);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', press, true);
      document.removeEventListener('keydown', key, true);
    };
  }, [ref, goesOn]);
}

/** Nothing under the finger hears of this tap: no lesson is ticked or opened by it, no field takes the focus. */
function swallowTap(press: PointerEvent) {
  press.stopPropagation();
  const rest = ['pointerup', 'mousedown', 'mouseup', 'click', 'contextmenu'];
  const stop = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'click') end();
  };
  const end = () => {
    rest.forEach((x) => window.removeEventListener(x, stop, true));
    window.removeEventListener('pointerdown', end, true);
    window.removeEventListener('pointercancel', end, true);
  };
  rest.forEach((x) => window.addEventListener(x, stop, true));
  // The next tap, or a finger that went on to scroll, ends it.
  window.addEventListener('pointerdown', end, true);
  window.addEventListener('pointercancel', end, true);
}

/**
 * A menu: the arrow keys go through it, Escape and a press outside close it.
 * Then the keys go where `back` puts them, or else to the button that opened it.
 */
export function useMenu(ref: RefObject<HTMLElement | null>, onClose: () => void, back?: () => boolean) {
  useDismiss(ref, () => onClose());
  const giveBack = useEvent(() => back?.() ?? false);
  useEffect(() => {
    const menu = ref.current;
    if (!menu) return;
    const opener = document.activeElement as HTMLElement | null;
    const items = () => [...menu.querySelectorAll<HTMLElement>('[role^="menuitem"]')];
    items()[0]?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      const all = items();
      const at = all.indexOf(document.activeElement as HTMLElement);
      const typing = (e.target as Element).closest('input');
      const to = e.key === 'ArrowDown' ? at + 1 : e.key === 'ArrowUp' ? at - 1 : typing ? null : e.key === 'Home' ? 0 : e.key === 'End' ? -1 : null;
      if (to === null) return;
      e.preventDefault();
      all.at(to % all.length)?.focus();
    };
    menu.addEventListener('keydown', key);
    return () => {
      menu.removeEventListener('keydown', key);
      const lost = !document.activeElement || document.activeElement === document.body || menu.contains(document.activeElement);
      if (lost && !giveBack()) opener?.focus({ preventScroll: true });
    };
  }, [ref, giveBack]);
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
      // A finger held in an open field looks for a word there.
      if (e.pointerType === 'mouse' || (e.target as Element).closest('input, textarea')) return;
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

/** Puts text where the caret is as if it were typed, so that Ctrl+Z in the field takes it back too. False where the browser can't do that. */
export function insertText(el: HTMLTextAreaElement, text: string): boolean {
  el.focus({ preventScroll: true });
  if (document.execCommand?.('insertText', false, text)) return true;
  el.setRangeText(text, el.selectionStart, el.selectionEnd, 'end');
  el.dispatchEvent(new Event('input', { bubbles: true }));
  return false;
}
