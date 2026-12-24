/**
 * The app's state: the open note's year, saving it, undo, and what arrives
 * from other devices.
 *
 * Saving rules: only after a change made by the user, 300 ms after the last
 * one, sent at once when the editor loses focus or the page hides (Standard
 * Notes may be about to open another note); never on load, never into a
 * locked note. Each save names its note.
 */
import { createEmptyYear } from './data';
import { adoptIdentity, mergeYears } from './identity';
import { parseMarkdown, serializeMarkdown } from './markdown';
import type { BridgeState, StandardNotesBridge } from './sn-bridge';
import type { CommonplaceYear, Draft } from '../types/commonplace';

/** 'other' is a note whose text is not a commonplace year (yet). */
export type NoteKind = 'loading' | 'year' | 'other';

export interface Toast {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
}

export interface StoreState {
  kind: NoteKind;
  noteId: string | null;
  data: CommonplaceYear;
  /** Unfinished text of the Desk; saved in the note, not part of undo. */
  draft: Draft | null;
  otherText: string;
  locked: boolean;
  /** What Undo and Redo would do, for their tooltips; null when they can't. */
  undo: string | null;
  redo: string | null;
  toast: Toast | null;
  /** Small synced settings of the Desk (columns, row height…). */
  prefs: Record<string, unknown>;
}

/** Where a year is kept when the editor runs outside Standard Notes. */
export interface Standalone {
  load(): CommonplaceYear;
  save(text: string): void;
}

export interface ChangeOptions {
  /** A message with an Undo button. */
  toast?: string;
}

interface Step {
  label: string;
  before: CommonplaceYear;
  after: CommonplaceYear;
}

const SAVE_DELAY = 300;
const MAX_STEPS = 100;

export class YearStore {
  private state: StoreState;
  private listeners = new Set<() => void>();
  private readonly bridge: StandardNotesBridge | null;
  private readonly standalone: Standalone | null;
  /** The note's text and year as last read or saved. */
  private savedText = '';
  private saved: CommonplaceYear;
  private dirty = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private past: Step[] = [];
  private future: Step[] = [];
  private toasts = 0;
  private readonly stop: Array<() => void> = [];

  constructor(bridge: StandardNotesBridge | null, standalone: Standalone | null = null) {
    this.bridge = bridge;
    this.standalone = standalone;
    const { draft, ...data } = standalone
      ? standalone.load()
      : createEmptyYear(new Date().getFullYear());
    this.saved = data;
    this.state = {
      kind: bridge ? 'loading' : 'year',
      noteId: null,
      data,
      draft: draft ?? null,
      otherText: '',
      locked: false,
      undo: null,
      redo: null,
      toast: null,
      prefs: {},
    };
    if (bridge) {
      this.stop.push(bridge.subscribe(() => this.onBridge(bridge.getSnapshot())));
      this.onBridge(bridge.getSnapshot());
    }
    if (typeof window !== 'undefined') {
      const flush = () => this.flush();
      const hidden = () => {
        if (document.visibilityState === 'hidden') this.flush();
      };
      window.addEventListener('pagehide', flush);
      window.addEventListener('blur', flush);
      document.addEventListener('visibilitychange', hidden);
      this.stop.push(() => {
        window.removeEventListener('pagehide', flush);
        window.removeEventListener('blur', flush);
        document.removeEventListener('visibilitychange', hidden);
      });
    }
  }

  dispose() {
    if (this.timer) clearTimeout(this.timer);
    this.stop.forEach((f) => f());
    this.listeners.clear();
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): StoreState => this.state;

  private set(patch: Partial<StoreState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  // ---------------------------------------------------------------
  // Standard Notes
  // ---------------------------------------------------------------

  /** The phone app can't save a file an editor hands it; desktop and web can. */
  get canDownload(): boolean {
    return this.bridge?.getSnapshot().host.environment !== 'native-mobile-web';
  }

  private onBridge(b: BridgeState) {
    if (b.componentData !== this.state.prefs) this.set({ prefs: b.componentData });
    const note = b.note;
    if (!note) return;
    if (note.uuid !== this.state.noteId) {
      this.flush();
      this.load(note.uuid, note.text, note.locked);
      return;
    }
    if (note.locked !== this.state.locked) this.set({ locked: note.locked });
    if (note.text !== this.savedText) this.receive(note.text);
  }

  private load(noteId: string, text: string, locked: boolean) {
    this.savedText = text;
    this.dirty = false;
    this.past = [];
    this.future = [];
    const read = readNote(text);
    this.saved = read.data;
    this.set({ ...read, noteId, locked, undo: null, redo: null, toast: null });
  }

  /** The open note was changed on another device. */
  private receive(text: string) {
    const read = readNote(text);
    if (read.kind !== 'year' || this.state.kind !== 'year') {
      this.load(this.state.noteId ?? '', text, this.state.locked);
      return;
    }
    const theirs = adoptIdentity(this.state.data, read.data);
    const data = this.dirty ? mergeYears(this.saved, this.state.data, theirs) : theirs;
    this.saved = theirs;
    this.savedText = text;
    // A step back would take their change away too.
    this.past = [];
    this.future = [];
    this.set({
      data,
      draft: this.dirty ? this.state.draft : (read.draft ?? this.state.draft),
      undo: null,
      redo: null,
    });
  }

  private scheduleSave() {
    this.dirty = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), this.bridge ? SAVE_DELAY : 0);
  }

  /** Saves now if anything is waiting. */
  flush() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.dirty || this.state.kind !== 'year') return;
    this.dirty = false;
    const { data, draft, noteId } = this.state;
    const text = serializeMarkdown(draft ? { ...data, draft } : data);
    if (text === this.savedText) return;
    if (!this.bridge) {
      this.savedText = text;
      this.standalone?.save(text);
      return;
    }
    // Recorded first: the bridge reports the save back at once, and that must
    // not look like a change from another device.
    const before = { text: this.savedText, year: this.saved };
    this.savedText = text;
    this.saved = data;
    if (!noteId || !this.bridge.save(noteId, text, previewOf(data))) {
      this.savedText = before.text;
      this.saved = before.year;
    }
  }

  // ---------------------------------------------------------------
  // Changes
  // ---------------------------------------------------------------

  /**
   * Every change to the year goes through here: it can be undone, and it is
   * saved. Returns false when nothing changed or the note is locked.
   */
  change(
    label: string,
    update: CommonplaceYear | ((data: CommonplaceYear) => CommonplaceYear),
    { toast }: ChangeOptions = {},
  ): boolean {
    if (this.state.kind !== 'year' || this.refuse()) return false;
    const before = this.state.data;
    const next = typeof update === 'function' ? update(before) : update;
    if (next === before) return false;
    const after = { ...next, updatedAt: new Date().toISOString() };
    this.past.push({ label, before, after });
    if (this.past.length > MAX_STEPS) this.past.shift();
    this.future = [];
    this.set({ data: after, undo: label, redo: null });
    this.scheduleSave();
    if (toast) this.toast(toast, { label: 'Undo', run: () => this.undo() });
    return true;
  }

  undo() {
    if (this.past.length === 0 || this.refuse()) return;
    const step = this.past.pop()!;
    this.future.push(step);
    this.step(step.before);
  }

  redo() {
    if (this.future.length === 0 || this.refuse()) return;
    const step = this.future.pop()!;
    this.past.push(step);
    this.step(step.after);
  }

  private step(data: CommonplaceYear) {
    const last = (steps: Step[]) => steps[steps.length - 1]?.label ?? null;
    this.set({ data, undo: last(this.past), redo: last(this.future), toast: null });
    this.scheduleSave();
  }

  /** Keeps the Desk's unfinished text in the note. */
  setDraft(draft: Draft | null) {
    if (this.state.locked) return;
    this.set({ draft });
    this.scheduleSave();
  }

  /** Makes a year out of a note that isn't one, keeping its text as a draft or in the summary. */
  start(data: CommonplaceYear, draft: Draft | null) {
    if (this.refuse()) return;
    this.saved = data;
    this.set({ kind: 'year', data, draft, otherText: '' });
  }

  private refuse(): boolean {
    if (!this.state.locked) return false;
    this.toast('This note is locked in Standard Notes. Unlock it to make changes.');
    return true;
  }

  // ---------------------------------------------------------------
  // Messages and settings
  // ---------------------------------------------------------------

  toast(text: string, action?: Toast['action']) {
    this.toasts += 1;
    this.set({ toast: { id: this.toasts, text, action } });
  }

  dismissToast(id: number) {
    if (this.state.toast?.id === id) this.set({ toast: null });
  }

  setPrefs(patch: Record<string, unknown>) {
    if (this.bridge) {
      if (!this.state.locked) this.bridge.setComponentData(patch);
    } else {
      this.set({ prefs: { ...this.state.prefs, ...patch } });
    }
  }
}

function readNote(text: string): Pick<StoreState, 'kind' | 'data' | 'draft' | 'otherText'> {
  if (!text.trim()) {
    return { kind: 'year', data: createEmptyYear(new Date().getFullYear()), draft: null, otherText: '' };
  }
  const { rawFallback, draft, ...data } = parseMarkdown(text);
  return {
    kind: rawFallback === undefined ? 'year' : 'other',
    data,
    draft: draft ?? null,
    otherText: rawFallback ?? '',
  };
}

/** The line Standard Notes shows under the note's title. */
export function previewOf(data: CommonplaceYear): string {
  const count = data.lessons.length;
  const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
  const last = data.lessons[count - 1];
  const words = flat(data.summary || (last ? last.title || last.body : ''));
  const lessons = count === 0 ? '' : `${count} lesson${count === 1 ? '' : 's'}`;
  const line = [lessons, words].filter(Boolean).join(' · ');
  return line.length > 90 ? `${line.slice(0, 89).trimEnd()}…` : line;
}
