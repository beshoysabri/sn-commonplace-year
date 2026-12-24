import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useEvent } from '../../lib/hooks';

/** The windows that are open, the last one on top: only that one answers to the keyboard. */
const windows: HTMLElement[] = [];

const CONTROLS = 'a[href], button, input, select, textarea, [tabindex]';

/** Where and when he last pressed, and how many things he has done so far. See `isEcho`. */
const hand = { x: 0, y: 0, at: 0, done: 0 };
if (typeof window !== 'undefined') {
  for (const type of ['keydown', 'input']) window.addEventListener(type, () => void (hand.done += 1), true);
  window.addEventListener('pointerdown', (e) => Object.assign(hand, { x: e.clientX, y: e.clientY, at: Date.now(), done: hand.done + 1 }), true);
}

function controls(box: HTMLElement): HTMLElement[] {
  return [...box.querySelectorAll<HTMLElement>(CONTROLS)].filter(
    (el) => el.tabIndex >= 0 && !el.matches(':disabled') && (typeof el.checkVisibility !== 'function' || el.checkVisibility()),
  );
}

function giveBack(el: Element | null) {
  if (!(el instanceof HTMLElement) || !el.isConnected || el === document.body) return;
  // On a touch screen, a field that gets the focus brings the keyboard up.
  const touch = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  if (touch && el.matches('input, textarea')) return;
  el.focus({ preventScroll: true });
}

interface WindowOptions {
  onClose: () => void;
  /** It takes the place of the one before, and may be left again as fast as he presses. */
  paged?: boolean;
  /** What gets the focus when it opens; the window itself when there is nothing. */
  first?: () => HTMLElement | null | undefined;
}

/**
 * What every window does: it takes the focus, keeps it inside, and gives it
 * back to where it was; Escape and a press beside it close it. Whatever is
 * still being typed in a field is written before it goes.
 */
export function useWindow(box: RefObject<HTMLElement | null>, { onClose, paged = false, first }: WindowOptions) {
  const [before] = useState(() => document.activeElement);
  const [opening] = useState(() => ({ ...hand }));
  const pressed = useRef(false);

  /**
   * The second half of a double tap: at once, at the same place, with nothing
   * done in between. It was meant for what stood there before, and would press
   * whatever has come up under the finger: the cross of a name, a colour,
   * Delete. All of that is saved at once.
   */
  const isEcho = (e: React.MouseEvent) =>
    !paged && hand.done === opening.done + 1 && (opening.x > 0 || opening.y > 0) && Date.now() - opening.at < 500 && Math.hypot(e.clientX - opening.x, e.clientY - opening.y) < 30;

  /** Leaves the field first: names, dates and numbers are written then. */
  const leave = useEvent((then: () => void) => {
    const el = document.activeElement;
    if (el instanceof HTMLElement && box.current?.contains(el)) el.blur();
    then();
  });
  const close = useEvent(() => leave(onClose));
  const start = useEvent(() => first?.());

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    // The window before this one, when it goes from lesson to lesson, has just given the focus back.
    const now = document.activeElement;
    const opener = now && now !== document.body && !el.contains(now) ? now : before;
    windows.push(el);
    if (!el.contains(now)) (start() ?? el).focus({ preventScroll: true });

    const keys = (e: KeyboardEvent) => {
      if (windows[windows.length - 1] !== el || e.isComposing || e.defaultPrevented) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      } else if (e.key === 'Tab') {
        const list = controls(el);
        if (list.length === 0) return;
        const at = document.activeElement;
        const inside = at instanceof HTMLElement && el.contains(at) && at !== el;
        const edge = e.shiftKey ? list[0] : list[list.length - 1];
        if (inside && at !== edge) return;
        if (!inside && at === el && !e.shiftKey) return;
        e.preventDefault();
        (e.shiftKey ? list[list.length - 1] : list[0]).focus();
      }
    };
    // The key that opened it may still be down: its repeats would write into the field that has the focus now.
    let held = true;
    const holding = (e: KeyboardEvent) => {
      held = held && e.type === 'keydown' && e.repeat;
      if (!held) return;
      e.preventDefault();
      e.stopPropagation();
    };
    for (const type of ['keydown', 'keyup'] as const) window.addEventListener(type, holding, true);
    window.addEventListener('keydown', keys);
    return () => {
      for (const type of ['keydown', 'keyup'] as const) window.removeEventListener(type, holding, true);
      window.removeEventListener('keydown', keys);
      windows.splice(windows.indexOf(el), 1);
      giveBack(opener);
    };
    // Once, when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    leave,
    close,
    /** For the shade around the window. A press counts there only when it begins and ends on it. */
    shade: {
      onClickCapture: (e: React.MouseEvent) => {
        if (!isEcho(e)) return;
        e.preventDefault();
        e.stopPropagation();
      },
      onPointerDown: (e: React.PointerEvent) => {
        pressed.current = e.target === e.currentTarget;
      },
      onPointerUp: (e: React.PointerEvent) => {
        if (e.target !== e.currentTarget) pressed.current = false;
      },
      onClick: (e: React.MouseEvent) => {
        if (pressed.current && e.target === e.currentTarget) close();
        pressed.current = false;
      },
    },
  };
}
