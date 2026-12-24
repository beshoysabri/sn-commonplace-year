import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { placeIn, useEvent } from '../../lib/hooks';
import { mergeFields, sameContent } from '../../lib/identity';
import type { YearStore } from '../../lib/store';
import type { CommonplaceYear } from '../../types/commonplace';

const SAVE_DELAY = 250;
/** Who types without a pause is saved every so often all the same. */
const LONGEST_DELAY = 2000;

type TextField = HTMLInputElement | HTMLTextAreaElement;

/** Where he is typing, and what stands there. */
function cursorNow(): { field: TextField; text: string; at: number } | null {
  const el = document.activeElement;
  const isText = el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.selectionStart !== null);
  return isText ? { field: el, text: el.value, at: el.selectionStart ?? 0 } : null;
}

/**
 * `now` with the white space he has just typed at the end of a text. The note
 * keeps none there, so a version from another device comes without it, and his
 * next word would hang on the last one.
 */
function withEnds<T extends object>(now: T, typed: T): T {
  const out = { ...now } as Record<string, unknown>;
  for (const [key, text] of Object.entries(typed)) {
    const kept = out[key] ?? '';
    if (typeof text === 'string' && typeof kept === 'string' && text.startsWith(kept) && !text.slice(kept.length).trim()) out[key] = text;
  }
  return out as T;
}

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

/** What he did in a window can be taken back there, one after the other: his taps here, his typing by the browser. */
export interface Undo {
  /** He has typed, in whatever field. */
  typed: () => void;
  /** Takes back his last tap. False when he has typed since, or there is none. */
  back: () => boolean;
}

export interface Live<T> {
  form: T;
  /** Typing waits a moment; a tap (`now`) is written at once. */
  set: (next: T, now?: boolean) => void;
  /** Writes what is waiting. */
  flush: () => void;
  /** Forgets what is waiting: the thing itself is being deleted. */
  drop: () => void;
  /** Ctrl+Z in the window. */
  undo: Undo;
  /** Another change to the year: part of the same step, or, with a message, one of its own. */
  change: (label: string, update: (y: CommonplaceYear) => CommonplaceYear, toast?: string) => void;
  /** The note this window was opened in. */
  note: string | null;
}

/**
 * A window that saves by itself. What he types is in the year a moment later,
 * all of it one step to undo: on a phone, Back closes the note without asking,
 * so there is no Save to forget. Only what was changed here is written, and
 * what arrives from another device meanwhile is taken over.
 */
export function useLive<T extends object>({ store, data, locked, read, start, put: putInto, label }: LiveOptions<T>): Live<T> {
  const saved = read(data);
  const [form, setForm] = useState<T>(saved ?? start);
  /** As this window last saw it in the year: only what differs from it is written. */
  const [base, setBase] = useState<T>(saved ?? start);
  const [session] = useState(() => `window-${Math.random()}`);
  const [note] = useState(() => store.getSnapshot().noteId);
  const live = useRef({ form, base, waits: false });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** When the first letter was typed that is not saved yet. */
  const since = useRef(0);
  const cursor = useRef<ReturnType<typeof cursorNow>>(null);
  /** What he did here, the last at the end: a tap with what it changed, or null for typing. */
  const acts = useRef<Array<{ was: T; form: T } | null>>([]);

  // Changed elsewhere (another device, Undo) while it is open.
  if (saved && !sameContent(saved, base)) {
    setBase(saved);
    setForm(withEnds(mergeFields(base, form, saved), form));
  }
  useLayoutEffect(() => {
    live.current.form = form;
    live.current.base = base;
    // The text in which he is typing came anew from another device: a browser puts the cursor behind it.
    const { field, text, at } = cursor.current ?? {};
    cursor.current = null;
    if (!field || field !== document.activeElement || field.value === text) return;
    const place = placeIn(text!, field.value, at!);
    field.setSelectionRange(place, place);
  });

  const drop = useEvent(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    live.current.waits = false;
  });
  const change = useEvent((said: string, update: (y: CommonplaceYear) => CommonplaceYear, toast?: string) => {
    store.change(said, update, toast ? { toast, note } : { key: session, note });
  });
  const write = useEvent(() => {
    drop();
    const { form: typed, base: was } = live.current;
    // Locked on another device while he was typing: the words wait here until it is open again.
    if (store.getSnapshot().locked) {
      live.current.waits = true;
      return;
    }
    change(label(typed), (y) => putInto(y, was, typed));
    const now = read(store.getSnapshot().data);
    if (!now) return;
    live.current.base = now;
    setBase(now);
  });
  const flush = useEvent(() => {
    if (live.current.waits) write();
  });
  const put = useEvent((next: T, now: boolean) => {
    if (!live.current.waits) since.current = Date.now();
    live.current.form = next;
    live.current.waits = true;
    setForm(next);
    if (timer.current) clearTimeout(timer.current);
    if (now) write();
    else timer.current = setTimeout(write, Math.min(SAVE_DELAY, since.current + LONGEST_DELAY - Date.now()));
  });
  const typed = useEvent(() => {
    if (acts.current.at(-1) !== null) acts.current.push(null);
  });
  const set = useEvent((next: T, now?: boolean) => {
    if (locked) return;
    if (now) acts.current.push({ was: live.current.form, form: next });
    else typed();
    put(next, !!now);
  });
  const back = useEvent((): boolean => {
    const act = acts.current.at(-1);
    if (!act || locked) return false;
    acts.current.pop();
    // Only what the tap changed: other fields may have moved on since.
    put(mergeFields(act.form, act.was, live.current.form), true);
    return true;
  });
  const [undo] = useState<Undo>(() => ({ typed, back }));

  // The last letters too, when the app is left, another note is opened, or the window goes.
  useEffect(() => {
    const done = store.onLastCall((last) => {
      // A date, a number or a name is written when its field is left.
      const at = document.activeElement;
      if (last && at instanceof HTMLElement && at.closest('[aria-modal="true"]')) at.blur();
      flush();
      cursor.current = cursorNow();
      // For the version that comes in now, not for what he types when he is back.
      setTimeout(() => {
        cursor.current = null;
      });
    });
    return () => {
      done();
      flush();
    };
  }, [store, flush]);

  return { form, set, flush, drop, undo, change, note };
}
