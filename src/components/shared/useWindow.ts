import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useEvent } from '../../lib/hooks';
import { commandOf } from '../../lib/keys';
import { allowEcho, dropEcho } from './echo';
import type { Undo } from './useLive';

/** The windows that are open, the last one on top: only that one answers to the keyboard. */
const windows: HTMLElement[] = [];

const CONTROLS = 'a[href], button, input, select, textarea, [tabindex]';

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
  /** What Ctrl+Z does while it is open. */
  undo?: Undo;
}

const isTextField = (el: Element | null) => el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.selectionStart !== null);

/**
 * What every window does: it takes the focus, keeps it inside, and gives it
 * back to where it was; Escape and a press beside it close it. Whatever is
 * still being typed in a field is written before it goes.
 */
export function useWindow(box: RefObject<HTMLElement | null>, { onClose, paged = false, first, undo }: WindowOptions) {
  const [before] = useState(() => document.activeElement);
  const pressed = useRef(false);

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
    (paged ? allowEcho : dropEcho)();
    if (!el.contains(now)) (start() ?? el).focus({ preventScroll: true });

    const keys = (e: KeyboardEvent) => {
      if (windows[windows.length - 1] !== el || e.isComposing || e.defaultPrevented) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && commandOf(e).toLowerCase() === 'z') {
        // A browser takes back typing wherever it was, also in a field he has long left.
        if (undo?.back() || !isTextField(document.activeElement)) e.preventDefault();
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
    // What had the focus may go with a press, as the cross of a name does. The keys stay in the window.
    const stay = () => setTimeout(() => {
      if (windows[windows.length - 1] === el && document.activeElement === document.body) el.focus({ preventScroll: true });
    });
    for (const type of ['click', 'keyup'] as const) el.addEventListener(type, stay);
    const typed = () => undo?.typed();
    el.addEventListener('input', typed);
    return () => {
      for (const type of ['click', 'keyup'] as const) el.removeEventListener(type, stay);
      el.removeEventListener('input', typed);
      for (const type of ['keydown', 'keyup'] as const) window.removeEventListener(type, holding, true);
      window.removeEventListener('keydown', keys);
      windows.splice(windows.indexOf(el), 1);
      dropEcho();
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
