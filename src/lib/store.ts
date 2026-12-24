/**
 * The app's state: the open note's year, saving it, undo, and what arrives
 * from other devices.
 *
 * On a phone, Back removes the editor without telling it. So a change is
 * saved the moment it is made; only typing on the Desk's page waits, and
 * never longer than a third of a second. Nothing is saved on load or into a locked note, and each
 * save names its note.
 */
import { createEmptyYear } from './data';
import { adoptIdentity, mergeFields, mergeYears, sameContent, settleNumbers } from './identity';
import { isFromOldCopy, parseMarkdown, serializeMarkdown } from './markdown';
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
  /** Unfinished text of the Desk; kept in the note. */
  draft: Draft | null;
  otherText: string;
  locked: boolean;
  /** A change could not be handed to Standard Notes yet. */
  unsaved: boolean;
  /** What Undo and Redo would take back; null when there is nothing. */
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
  /** A message with an Undo button that takes back exactly this change. */
  toast?: string;
  /** Changes with the same key, one after the other, are one step: typing. */
  key?: string;
  /** The Desk's unfinished text after the change; Undo brings it back. */
  draft?: Draft | null;
  /** The note the change is meant for. When another one is open by now, nothing is changed. */
  note?: string | null;
}

interface Step {
  label: string;
  before: CommonplaceYear;
  after: CommonplaceYear;
  key?: string;
  draft?: { before: Draft | null; after: Draft | null };
}

const TYPING_DELAY = 300;
const MAX_STEPS = 100;

export class YearStore {
  private state: StoreState;
  private listeners = new Set<() => void>();
  private readonly bridge: StandardNotesBridge | null;
  private readonly standalone: Standalone | null;
  /** The note as last read or saved. */
  private saved: { text: string; year: CommonplaceYear; draft: Draft | null };
  private dirty = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private past: Step[] = [];
  private future: Step[] = [];
  private toasts = 0;
  private readonly stop: Array<() => void> = [];
  /** Windows that keep what is typed for a moment before they write it. */
  private readonly waiting = new Set<(last: boolean) => void>();
  private receiving = false;

  constructor(bridge: StandardNotesBridge | null, standalone: Standalone | null = null) {
    this.bridge = bridge;
    this.standalone = standalone;
    const { draft = null, ...data } = standalone
      ? standalone.load()
      : createEmptyYear(new Date().getFullYear());
    this.saved = { text: '', year: data, draft };
    this.state = {
      kind: bridge ? 'loading' : 'year',
      noteId: null,
      data,
      draft,
      otherText: '',
      locked: false,
      unsaved: false,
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
      const flush = () => {
        this.callIn();
        this.flush();
      };
      const hidden = () => {
        if (document.visibilityState === 'hidden') flush();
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

  /**
   * For a window that keeps what is typed for a moment: `write` is called when
   * there is no later. The app is left, another note is opened (`last`), or a
   * version from another device comes in, which must be merged with those words too.
   */
  onLastCall(write: (last: boolean) => void): () => void {
    this.waiting.add(write);
    return () => this.waiting.delete(write);
  }

  private callIn(last = false) {
    this.waiting.forEach((write) => write(last));
  }

  private set(patch: Partial<StoreState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  /** The note's text as it stands, for showing it when nothing else works. */
  noteText(): string {
    return this.saved.text;
  }

  // ---------------------------------------------------------------
  // Standard Notes
  // ---------------------------------------------------------------

  /** The phone app can't save a file an editor hands it; desktop and web can. */
  get canDownload(): boolean {
    return this.bridge?.getSnapshot().host.environment !== 'native-mobile-web';
  }

  private onBridge(b: BridgeState) {
    if (b.registered && b.componentData !== this.state.prefs) this.set({ prefs: b.componentData });
    const note = b.note;
    if (!note) return;
    if (note.uuid !== this.state.noteId) {
      this.callIn(true);
      this.flush();
      const lost = this.dirty && this.state.kind === 'year';
      this.load(note.uuid, note.text, note.locked);
      if (lost) this.toast('The last change in the other note was not saved.');
      return;
    }
    if (note.locked !== this.state.locked) this.set({ locked: note.locked });
    if (note.text !== this.saved.text) this.receive(note.text);
  }

  private load(noteId: string, text: string, locked: boolean) {
    if (this.timer) clearTimeout(this.timer);
    this.dirty = false;
    this.past = [];
    this.future = [];
    const read = readNote(text);
    this.saved = { text, year: read.data, draft: read.draft };
    this.set({ ...read, noteId, locked, unsaved: false, undo: null, redo: null, toast: null });
  }

  /** The open note was changed on another device. */
  private receive(text: string) {
    const before = this.state.data;
    this.receiving = true;
    this.callIn();
    this.receiving = false;
    // Whatever comes of that version: what was typed is saved.
    if (this.state.data !== before) this.saveSoon();
    const read = readNote(text);
    if (read.kind !== 'year' || this.state.kind !== 'year') {
      this.load(this.state.noteId ?? '', text, this.state.locked);
      return;
    }
    const theirs = adoptIdentity(this.state.data, read.data);
    const data = this.dirty
      ? settleNumbers(mergeYears(this.saved.year, this.state.data, theirs), theirs)
      : theirs;
    // Version 0.1 on another device can't clear the page. If it is missing there, or older, that copy lost it.
    const page = isFromOldCopy(text) ? (this.saved.draft ?? read.draft) : read.draft;
    const draft = mergeDrafts(this.saved.draft, this.state.draft, page);
    this.saved = { text, year: theirs, draft: read.draft };
    // Undo stays: it is applied to what is there now (see `revert`).
    this.set({ data, draft });
    if (!sameContent({ draft }, { draft: read.draft })) this.dirty = true;
    if (this.dirty) this.saveSoon();
  }

  private saveSoon() {
    this.dirty = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), TYPING_DELAY);
  }

  /** Saves now if anything is waiting. */
  flush() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.dirty || this.receiving || this.state.kind !== 'year') return;
    const { data, draft, noteId } = this.state;
    const text = serializeMarkdown(draft ? { ...data, draft } : data);
    if (text === this.saved.text) {
      this.dirty = false;
      return;
    }
    // Recorded first: the bridge reports the save back at once, and that must
    // not look like a change from another device.
    const before = this.saved;
    this.saved = { text, year: data, draft };
    this.dirty = false;
    if (!this.bridge) this.standalone?.save(text);
    else if (!noteId || !this.bridge.save(noteId, text, previewOf(data))) {
      this.saved = before;
      this.dirty = true;
    }
    if (this.dirty !== this.state.unsaved) this.set({ unsaved: this.dirty });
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
    { toast, key, draft, note }: ChangeOptions = {},
  ): boolean {
    if (note !== undefined && note !== this.state.noteId) return false;
    if (this.state.kind !== 'year' || this.refuse()) return false;
    const before = this.state.data;
    const next = typeof update === 'function' ? update(before) : update;
    const drafts = draft === undefined ? undefined : { before: this.state.draft, after: draft };
    if (next === before && !drafts) return false;
    const after = next === before ? before : { ...next, updatedAt: new Date().toISOString() };
    const last = this.past[this.past.length - 1];
    let step: Step;
    if (key && last?.key === key && last.after === before) {
      step = { ...last, label, after };
      this.past[this.past.length - 1] = step;
    } else {
      step = { label, before, after, ...(key ? { key } : {}), ...(drafts ? { draft: drafts } : {}) };
      this.past.push(step);
      if (this.past.length > MAX_STEPS) this.past.shift();
    }
    this.future = [];
    // The message below speaks of the last change: this one takes its place.
    this.set({ data: after, ...(drafts ? { draft: drafts.after } : {}), undo: label, redo: null, toast: null });
    this.dirty = true;
    this.flush();
    if (toast) this.toast(toast, { label: 'Undo', run: () => this.undoStep(step) });
    return true;
  }

  undo() {
    this.undoStep(this.past[this.past.length - 1]);
  }

  redo() {
    if (this.future.length === 0 || this.refuse()) return;
    const step = this.future.pop()!;
    this.past.push(step);
    this.revert(step.before, step.after, step.draft && [step.draft.before, step.draft.after]);
    this.toast(`Done again: ${lowerFirst(step.label)}`, { label: 'Undo', run: () => this.undoStep(step) });
  }

  /** Takes back one change, also when others were made since: those stay. */
  private undoStep(step: Step | undefined) {
    const at = step ? this.past.indexOf(step) : -1;
    if (!step || at < 0 || this.refuse()) return;
    this.past.splice(at, 1);
    this.future.push(step);
    this.revert(step.after, step.before, step.draft && [step.draft.after, step.draft.before]);
    this.toast(sayUndone(step.label), { label: 'Redo', run: () => this.redo() });
  }

  /**
   * Goes from one state of a step to the other. When the year has moved on
   * since (another device, other changes), only what the step did is taken back.
   */
  private revert(from: CommonplaceYear, to: CommonplaceYear, draft?: [Draft | null, Draft | null]) {
    const now = this.state.data;
    const data = now === from ? to : mergeYears(from, to, now);
    const label = (steps: Step[]) => steps[steps.length - 1]?.label ?? null;
    this.set({
      data,
      ...(draft ? { draft: mergeDrafts(draft[0], draft[1], this.state.draft) } : {}),
      undo: label(this.past),
      redo: label(this.future),
    });
    this.dirty = true;
    this.flush();
  }

  /** Keeps the Desk's unfinished text in the note. */
  setDraft(draft: Draft | null) {
    if (this.state.kind !== 'year' || this.refuse()) return;
    this.set({ draft: draft?.text.trim() ? draft : null });
    this.saveSoon();
  }

  /** Makes a year out of a note that isn't one. Nothing is saved before the first change. */
  start(data: CommonplaceYear, draft: Draft | null) {
    if (this.refuse()) return;
    this.saved = { ...this.saved, year: data, draft };
    this.set({ kind: 'year', data, draft });
  }

  private refuse(): boolean {
    if (!this.state.locked) return false;
    this.toast('This note is locked. You can read it, not change it.');
    return true;
  }

  // ---------------------------------------------------------------
  // Messages and settings
  // ---------------------------------------------------------------

  toast(text: string, action?: Toast['action']) {
    this.toasts += 1;
    this.set({ toast: { id: this.toasts, text, ...(action ? { action } : {}) } });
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

const lowerFirst = (s: string) => (/^\p{Lu}\p{Ll}/u.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

/** What was deleted is back; anything else is named. */
function sayUndone(label: string): string {
  const [, gone] = /^Delete (.+)$/.exec(label) ?? [];
  if (!gone) return `Undone: ${lowerFirst(label)}`;
  return `${gone} ${/^\d+ lessons$/.test(gone) ? 'are' : 'is'} back.`;
}

/**
 * Cleared on one side means cleared; text typed on both sides is kept, one
 * after the other. What else belongs to the page goes field by field.
 */
function mergeDrafts(was: Draft | null, mine: Draft | null, theirs: Draft | null): Draft | null {
  const text = (d: Draft | null) => d?.text ?? '';
  if (!mine || !theirs) {
    if (text(mine) === text(was)) return theirs;
    if (text(theirs) === text(was)) return mine;
    return mine ?? theirs;
  }
  const page = mergeFields(was ?? { text: '' }, mine, theirs);
  if (text(mine) === text(was) || text(mine) === text(theirs) || theirs.text.includes(mine.text)) return { ...page, text: theirs.text };
  if (text(theirs) === text(was) || mine.text.includes(theirs.text)) return { ...page, text: mine.text };
  const loaded = [...new Set([...(mine.loaded ?? []), ...(theirs.loaded ?? [])])];
  const since = mine.since ?? theirs.since;
  return { ...page, text: `${mine.text.trimEnd()}\n\n${theirs.text}`, ...(loaded.length > 0 ? { loaded } : {}), ...(since ? { since } : {}) };
}

function readNote(text: string): Pick<StoreState, 'kind' | 'data' | 'draft' | 'otherText'> {
  if (!text.trim()) {
    return { kind: 'year', data: createEmptyYear(new Date().getFullYear()), draft: null, otherText: '' };
  }
  const { rawFallback, draft = null, ...data } = parseMarkdown(text);
  return {
    kind: rawFallback === undefined ? 'year' : 'other',
    data,
    draft,
    otherText: rawFallback ?? '',
  };
}

/** The line Standard Notes shows under the note's title. */
export function previewOf(data: CommonplaceYear): string {
  const count = data.lessons.length;
  const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
  const last = data.lessons[count - 1];
  const said = flat(data.summary || (last ? last.title || last.body : ''));
  const lessons = count === 0 ? '' : `${count} lesson${count === 1 ? '' : 's'}`;
  const line = [lessons, said].filter(Boolean).join(' · ');
  return line.length > 90 ? `${line.slice(0, 89).trimEnd()}…` : line;
}
