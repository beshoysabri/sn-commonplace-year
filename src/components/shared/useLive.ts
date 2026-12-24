import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useEvent } from '../../lib/hooks';
import { mergeFields, sameContent } from '../../lib/identity';
import type { YearStore } from '../../lib/store';
import type { CommonplaceYear } from '../../types/commonplace';

const SAVE_DELAY = 250;

interface LiveOptions<T> {
  store: YearStore;
  data: CommonplaceYear;
  locked: boolean;
  /** What the window shows, as the year has it; undefined while it isn't there. */
  read: (y: CommonplaceYear) => T | undefined;
  /** What a new one starts as. */
  start: T;
  /** The year with what was changed here: the fields where `form` differs from `was`. */
  put: (y: CommonplaceYear, was: T, form: T) => CommonplaceYear;
  /** What Undo would take back: all that is done in this window. */
  label: (form: T) => string;
}

export interface Live<T> {
  form: T;
  /** Typing waits a moment; a tap (`now`) is written at once. */
  set: (next: T, now?: boolean) => void;
  /** Writes what is waiting. */
  flush: () => void;
  /** Forgets what is waiting: the thing itself is being deleted. */
  drop: () => void;
  /** Another change to the year that belongs to the same step. */
  change: (label: string, update: (y: CommonplaceYear) => CommonplaceYear) => void;
}

/**
 * A window that saves by itself. What he types is in the year a moment later,
 * all of it one step to undo: on a phone, Back closes the note without asking,
 * so there is no Save to forget. Only what was changed here is written, and
 * what arrives from another device meanwhile is taken over.
 */
export function useLive<T extends object>({ store, data, locked, read, start, put, label }: LiveOptions<T>): Live<T> {
  const saved = read(data);
  const [form, setForm] = useState<T>(saved ?? start);
  /** As this window last saw it in the year: only what differs from it is written. */
  const [base, setBase] = useState<T>(saved ?? start);
  const [session] = useState(() => `window-${Math.random()}`);
  const [note] = useState(() => store.getSnapshot().noteId);
  const live = useRef({ form, base, waits: false });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Changed elsewhere (another device, Undo) while it is open.
  if (saved && !sameContent(saved, base)) {
    setBase(saved);
    setForm(mergeFields(base, form, saved));
  }
  useLayoutEffect(() => {
    live.current.form = form;
    live.current.base = base;
  });

  const drop = useEvent(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    live.current.waits = false;
  });
  const change = useEvent((said: string, update: (y: CommonplaceYear) => CommonplaceYear) => {
    // Another note was opened in the meantime: this window's words don't belong there.
    if (store.getSnapshot().noteId === note) store.change(said, update, { key: session });
  });
  const write = useEvent(() => {
    drop();
    const { form: typed, base: was } = live.current;
    change(label(typed), (y) => put(y, was, typed));
    const now = read(store.getSnapshot().data);
    if (!now) return;
    live.current.base = now;
    setBase(now);
  });
  const flush = useEvent(() => {
    if (live.current.waits) write();
  });
  const set = useEvent((next: T, now = false) => {
    if (locked) return;
    live.current.form = next;
    live.current.waits = true;
    setForm(next);
    if (timer.current) clearTimeout(timer.current);
    if (now) write();
    else timer.current = setTimeout(write, SAVE_DELAY);
  });

  // The last letters too, when the app is left or the window goes.
  useEffect(() => {
    const hidden = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('blur', flush);
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('blur', flush);
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', hidden);
      flush();
    };
  }, [flush]);

  return { form, set, flush, drop, change };
}
