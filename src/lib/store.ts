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
import { adoptIdentity, mergeFields, mergeYears, NOTHING, sameContent, sameYear, settleNumbers, withAll, type Clash } from './identity';
import { isFromOldCopy, lostLines, parseMarkdown, serializeMarkdown } from './markdown';
import { mergePage } from './merge-text';
import { numberDispenser } from './numbering';
import { isClearing, isPageStep, ON_THE_PAGE } from './page';
import type { BridgeState, OpenNote, StandardNotesBridge } from './sn-bridge';
import type { CommonplaceYear, Draft } from '../types/commonplace';
import { baseOf, joinSigns, knows, newEditor, printOf, readSigns, sameSign, sign, withVersion, writeSigns, type Sign, type Version } from './versions';
import { completePage, followBook, mergeWhole, restingPage, samePage, withAllLessons, withoutRewritten, wordsOn } from './whole-page';
import { foldPage, unfoldPage, yearPage } from './year-page';

/** 'other' is a note whose text is not a commonplace year (yet). */
export type NoteKind = 'loading' | 'year' | 'other';

export interface Toast {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
  /** Stays while something else is changed: it offers what would be gone otherwise. */
  stays?: boolean;
  /** It offers to do something again. That ends with whatever he does next. */
  forward?: boolean;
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
  /** The same for who looks at the Write page: there his typing counts, and what he can't see there doesn't. */
  onPage: { undo: string | null; redo: string | null };
  /** How often a step was taken back or done again. */
  turns: number;
  /** Where he was on the page then, as far as that is known. */
  caret: number | null;
  /** What stands on the page, letter for letter, where he has typed or gone back to it. It may be more than is unfinished: lessons in another order, or a blank line. */
  field: string | null;
  /** He has emptied the page himself: it does not show the year again before he asks for it. */
  bare: boolean;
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
  /** Which lesson of that text became which of the book. */
  made?: ReadonlyMap<string, string>;
  /** Where he was on the page before, and where he is after it. */
  caret?: Carets;
  /** The note the change is meant for. When another one is open by now, nothing is changed. */
  note?: string | null;
}

interface Carets {
  before?: number;
  after?: number;
}

/** What stands on the page, before and after he has typed. */
interface Typed {
  before: string;
  after: string;
}

interface Step {
  label: string;
  before: CommonplaceYear;
  after: CommonplaceYear;
  key?: string;
  draft?: { before: Draft | null; after: Draft | null };
  /** He has typed on the Desk's page, or decided something: what stood there, letter for letter. The book is the same before and after. */
  field?: Typed;
  caret?: Carets;
  /** What stood on the page before any other step, where that is known. */
  stood?: string | null;
  /** Taken back while he looked at the page. */
  here?: boolean;
  /** Which lessons of the page went into the book with it. */
  made?: ReadonlyMap<string, string>;
}

const TYPING_DELAY = 300;
/** Who types without a pause is saved every so often all the same. */
const LONGEST_DELAY = 2000;
const MAX_STEPS = 100;
/** Those of his typing are counted by themselves: they never push out a lesson that was deleted. */
const MAX_TYPED = 300;
/** Undo that is pressed again within this time, or held down, is one going back. */
const IN_A_ROW = 1000;
/** For so long the note as it was before a save may still arrive. */
const ON_ITS_WAY = 3000;
/**
 * What another device has missed goes back into the note when that one is quiet:
 * while somebody writes there, Standard Notes takes every save from here for a
 * conflict, and makes one more copy of the note each time.
 */
const QUIET = 25_000;
/**
 * Open editors that answer each other, with nothing done here in between, must
 * come to rest: after some rounds everything that is in either version stays,
 * and in the end this one waits until something is done.
 */
const SOME_ANSWERS = 5;
const MOST_ANSWERS = 12;

export class YearStore {
  private state: StoreState;
  private listeners = new Set<() => void>();
  private readonly bridge: StandardNotesBridge | null;
  private readonly standalone: Standalone | null;
  /** The note as last read or saved. */
  private saved: { text: string; year: CommonplaceYear; draft: Draft | null };
  /** All it has said since it was opened, here and from elsewhere; and whose saves are in it by now. */
  private versions: Version[];
  private everything: ReturnType<typeof withAll>;
  private signs: Sign[];
  private readonly me = newEditor();
  private savedAt = 0;
  /** Times at which something was done, here or elsewhere. An answer has none of its own. */
  private readonly deeds = new Set<string>();
  /** Answers since something was last done. */
  private answers = 0;
  /** What waits to be saved is only for a device that has missed it. */
  private answering = false;
  private arrived: OpenNote | null = null;
  private dirty = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** When the first letter of the page was typed that is not saved yet. */
  private since: number | null = null;
  private past: Step[] = [];
  private future: Step[] = [];
  /** When something was last taken back on the page. */
  private turnedAt = 0;
  private toasts = 0;
  private readonly stop: Array<() => void> = [];
  /** Windows that keep what is typed for a moment before they write it. */
  private readonly waiting = new Set<(last: boolean) => void>();
  private receiving = false;

  constructor(bridge: StandardNotesBridge | null, standalone: Standalone | null = null) {
    this.bridge = bridge;
    this.standalone = standalone;
    const { draft: page, seen, homeless, ...data } = standalone
      ? standalone.load()
      : createEmptyYear(new Date().getFullYear());
    void homeless;
    const draft = page ? unfoldPage(page, data) : null;
    this.saved = { text: '', year: data, draft };
    this.signs = readSigns(seen);
    this.versions = [{ print: '', year: data, draft, signs: this.signs }];
    this.everything = data;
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
      onPage: { undo: null, redo: null },
      turns: 0,
      caret: null,
      field: null,
      bare: false,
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

  /** Every person, theme and book there was since the note was opened, also those that are gone. */
  get ever(): Pick<CommonplaceYear, 'sources' | 'themes' | 'references'> {
    return this.everything;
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
    if (note === this.arrived) return;
    this.arrived = note;
    if (note.text !== this.saved.text) this.receive(note.text);
  }

  private load(noteId: string, text: string, locked: boolean) {
    if (this.timer) clearTimeout(this.timer);
    this.dirty = false;
    this.past = [];
    this.future = [];
    const { signs, homeless, ...read } = readNote(text);
    this.saved = { text, year: read.data, draft: read.draft };
    this.deeds.clear();
    this.deeds.add(read.data.updatedAt);
    this.signs = signs;
    this.versions = [{ print: printOf(text), year: read.data, draft: read.draft, signs }];
    this.everything = read.data;
    this.savedAt = 0;
    this.answers = 0;
    this.answering = false;
    this.show({ ...read, noteId, locked, unsaved: false, toast: null, field: null, bare: false });
    if (homeless > 0) this.toast(`${homeless === 1 ? 'One line' : `${homeless} lines`} of this note had no place in the year. Look on the Write page of the Desk.`);
  }

  /** The note as it stands from now on. */
  private keep(text: string, v: Omit<Version, 'print'>) {
    this.saved = { text, year: v.year, draft: v.draft };
    this.deeds.add(v.year.updatedAt);
    this.signs = joinSigns(this.signs, v.signs);
    this.versions = withVersion(this.versions, { ...v, print: printOf(text) });
    this.everything = withAll(this.everything, v.year);
  }

  /**
   * The open note was changed on another device. What was done here and that
   * device had not seen goes on top of it, and is saved again.
   */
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
    if (this.isOlder(text, read)) {
      // Our own save has crossed it on the way.
      if (Date.now() - this.savedAt < ON_ITS_WAY) return;
      this.goBack(text, read);
      return;
    }
    // He goes on over there: that is not two editors answering each other.
    if (!this.deeds.has(read.data.updatedAt)) this.answers = 0;
    const { data: now, draft: page } = this.state;
    // Without a version that both had, what is missing in one of them may never have been there: all of it stays.
    const base = baseOf(this.versions, read.signs);
    const was = base && this.answers < SOME_ANSWERS ? base : { year: NOTHING, draft: null };
    const theirs = adoptIdentity(now, read.data, base?.year, this.everything);
    const clashes: Clash[] = [];
    const data = now === was.year ? theirs : settleNumbers(mergeYears(was.year, now, theirs, 'later', (c) => clashes.push(c)), theirs);
    // Version 0.1 on another device can't clear the page. If it is missing there, or older, that copy lost it.
    const there = isFromOldCopy(text) && was.draft ? followBook(was.draft, was.year, data) : followBook(read.draft, theirs, data);
    const draft = mergeDrafts(followBook(was.draft, was.year, data), followBook(page, now, data), there, data);
    const differs = (v: { year: CommonplaceYear; draft: Draft | null }) => !sameYear(data, v.year) || !samePage(draft, v.draft, data);
    // A save from here may have crossed this version on its way. Then the note holds that save, and nothing of this.
    const crossed = Date.now() - this.savedAt < ON_ITS_WAY;
    const ours = differs({ year: theirs, draft: read.draft }) || (crossed && differs(this.saved));
    this.keep(text, { year: theirs, draft: read.draft, signs: read.signs, unsigned: knows(this.signs, read.signs[0]) });
    // Something done here is not saved yet, or only that device has missed something.
    const waiting = this.dirty && !this.answering;
    this.dirty = ours;
    this.answering = ours && !waiting;
    // Undo stays: it is applied to what is there now (see `revert`).
    this.show({ data: ours ? data : theirs, draft, unsaved: ours && this.state.unsaved });
    if (ours && waiting) this.saveSoon();
    else if (ours && this.answers < MOST_ANSWERS) this.saveSoon(crossed ? TYPING_DELAY : QUIET + Math.random() * 10_000);
    else if (this.timer) clearTimeout(this.timer);
    if (was === base) this.tellClashes(clashes);
  }

  /** Whether this is a version from before, and nobody has written on it since. */
  private isOlder(text: string, { data, signs }: Read): boolean {
    const [last] = signs;
    const print = printOf(text);
    if (this.versions.some((v) => v.print === print)) return true;
    if (!knows(this.signs, last)) return false;
    // Older than all that was seen here, perhaps by years. Then it may have no signs.
    if (data.updatedAt < this.versions[0].year.updatedAt) return true;
    // It came and went while this device was asleep: whoever saved it has saved again since. A copy
    // of version 0.1 leaves the signs as they were, and what it writes on such a text is new.
    return !!last && !isFromOldCopy(text) && !this.versions.some((v) => sameSign(v.signs[0], last));
  }

  /** An older version was brought back, from Standard Notes' own history of the note. */
  private goBack(text: string, { data, draft, signs }: Read) {
    const { data: before, draft: page } = this.state;
    const after = adoptIdentity(before, data, before, this.everything);
    const step: Step = { label: 'Go back to an older version', before, after, draft: { before: page, after: draft } };
    this.past.push(step);
    this.future = [];
    this.keep(text, { year: after, draft, signs });
    this.dirty = false;
    this.show({ data: after, draft, unsaved: false });
    this.toast('An older version of this note was brought back.', { label: 'Undo', run: () => this.undoStep(step) }, { stays: true });
  }

  /** Where both devices changed the same words the later ones stand. The others are still here for a moment. */
  private tellClashes(all: Clash[]) {
    const clashes = all.filter((c) => HIS_WORDS.has(c.field));
    if (clashes.length === 0) return;
    this.toast(
      `${nameClashes(clashes, this.state.data)} changed on two devices. The later words are here.`,
      {
        label: 'Take the others',
        run: () => this.change('Take the other words', (y) => takeOthers(y, clashes), { toast: 'The other words are here now.' }),
      },
      { stays: true },
    );
  }

  private saveSoon(delay = TYPING_DELAY) {
    this.dirty = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), delay);
  }

  /** Saves now if anything is waiting. */
  flush() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = this.since = null;
    if (!this.dirty || this.receiving || this.state.kind !== 'year') return;
    const { data, draft, noteId } = this.state;
    this.dirty = false;
    if (data !== this.saved.year || !samePage(draft, this.saved.draft, data)) {
      const signs = sign(this.me, this.signs);
      const text = serializeMarkdown({ ...data, seen: writeSigns(signs), ...(draft ? { draft: foldPage(draft, data) } : {}) });
      // Recorded first: the bridge reports the save back at once, and that must
      // not look like a change from another device.
      const { saved, versions, signs: before } = this;
      this.keep(text, { year: data, draft, signs });
      if (!this.bridge) this.standalone?.save(text);
      else if (noteId && this.bridge.save(noteId, text, previewOf(data))) {
        this.savedAt = Date.now();
        if (this.answering) this.answers += 1;
      }
      else {
        Object.assign(this, { saved, versions, signs: before });
        this.dirty = true;
      }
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
    { toast, key, draft, made, caret, note }: ChangeOptions = {},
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
      step = { label, before, after, ...(key ? { key } : {}), ...(drafts ? { draft: drafts, stood: this.state.bare ? '' : this.state.field, made, caret } : {}) };
      this.record(step);
    }
    this.future = [];
    // The message below speaks of the last change: this one takes its place.
    const message = this.state.toast?.stays ? this.state.toast : null;
    this.show({ data: after, draft: drafts ? drafts.after : followBook(this.state.draft, before, after), toast: message });
    this.dirty = true;
    this.answers = 0;
    this.answering = false;
    this.flush();
    if (toast) this.toast(toast, { label: 'Undo', run: () => this.undoStep(step) });
    return true;
  }

  private record(step: Step) {
    this.past.push(step);
    const typed = this.past.filter((s) => s.field).length;
    const isOver = typed > MAX_TYPED ? (s: Step) => !!s.field : this.past.length - typed > MAX_STEPS ? (s: Step) => !s.field : null;
    if (isOver) this.past.splice(this.past.findIndex(isOver), 1);
  }

  /**
   * The step that Undo takes back, or that Redo does again. One that changed
   * the Desk's page is passed over as long as something else stands there than
   * it has left: what he has written since is in the middle of it. (What was
   * cleared comes back beside that.) His typing is only taken back on the page.
   */
  private next(steps: Step[], left: Side, now: StoreState = this.state): Step | undefined {
    return lastOf(steps, (s) => !s.field && (!isPageStep(s.label) || (left === 'after' && isClearing(s.label)) || asLeft(s, left, now)));
  }

  /**
   * The same while he looks at the page: one thing after the other, as he did
   * it there, his typing among it. With words on it nothing else is touched.
   * On the page as the book has it a change from elsewhere is taken back too,
   * and done again when it was taken back there.
   */
  private nextOnPage(steps: Step[], left: Side, now: StoreState = this.state): Step | undefined {
    const step = lastOf(steps, (s) => !isOnPage(s) || isThere(s, left, now));
    if (!step || isThere(step, left, now)) return step;
    return now.draft || (left === 'before' && !step.here) ? undefined : step;
  }

  /** The book and the page as they are now, and which steps come next. */
  private show(more: PageAndBook & Partial<StoreState>) {
    const { state } = this;
    const now = { ...state, field: state.draft === more.draft ? asItStood(state.field, more, state.data) : null, ...more };
    const label = (step: Step | undefined) => step?.label ?? null;
    this.set({
      ...now,
      undo: label(this.next(this.past, 'after', now)),
      redo: label(this.next(this.future, 'before', now)),
      onPage: { undo: label(this.nextOnPage(this.past, 'after', now)), redo: label(this.nextOnPage(this.future, 'before', now)) },
    });
  }

  undo(onPage = false) {
    if (!onPage) return this.undoStep(this.next(this.past, 'after'));
    const step = this.nextOnPage(this.past, 'after');
    const isInARow = Date.now() - this.turnedAt < IN_A_ROW;
    this.turnedAt = Date.now();
    // Who takes his typing back in one go stops where it began. What had gone into the book before that takes a press of its own.
    if (isInARow && step && !isOnPage(step) && isOnPage(this.future.at(-1))) {
      const said = `Wait a moment, then press Undo again to take this back: ${lowerFirst(step.label)}`;
      if (this.state.toast?.text !== said) this.toast(said);
      return;
    }
    this.undoStep(step, true);
  }

  redo(onPage = false) {
    const step = onPage ? this.nextOnPage(this.future, 'before') : this.next(this.future, 'before');
    if (!step || this.refuse()) return;
    this.future.splice(this.future.indexOf(step), 1);
    this.past.push(step);
    if (step.field) return this.retype(step, 'before', 'after');
    this.revert(step.before, step.after, step.draft && [step.draft.before, step.draft.after], { at: step.caret?.after });
    this.toast(`Done again: ${lowerFirst(step.label)}`, { label: 'Undo', run: () => this.undoStep(step) });
  }

  /** Takes back one change, also when others were made since: those stay. */
  private undoStep(step: Step | undefined, onPage = false) {
    const at = step ? this.past.indexOf(step) : -1;
    if (!step || at < 0 || this.refuse()) return;
    this.past.splice(at, 1);
    this.future.push(step);
    step.here = onPage;
    if (step.field) return this.retype(step, 'after', 'before');
    const now = this.state.data;
    this.revert(step.after, step.before, step.draft && [step.draft.after, step.draft.before], { ...step, at: step.caret?.before });
    // Beside what he has written since, a cleared page can't be cleared once more.
    const again = this.next(this.future, 'before') === step ? { label: 'Redo', run: () => this.redo() } : undefined;
    this.toast(sayUndone(step, now, this.state.data), again, { forward: true });
  }

  /**
   * Goes from one state of a step to the other. When the year has moved on
   * since (another device, other changes), only what the step did is taken back.
   */
  private revert(from: CommonplaceYear, to: CommonplaceYear, draft?: [Draft | null, Draft | null], { stood = null, made, at = null }: Pick<Step, 'stood' | 'made'> & { at?: number | null } = {}) {
    const now = this.state.data;
    const data = now === from ? to : settleNumbers(mergeYears(from, to, now, 'now'), now);
    const page = followBook(this.state.draft, now, data);
    const next = { data, draft: page };
    if (draft) {
      const left = followBook(draft[0], from, data);
      const { goal, after } = withoutRewritten({ goal: followBook(draft[1], to, data), left, page: this.state.draft, after: page }, now, data, made);
      next.draft = mergeDrafts(left, goal, after, data);
    }
    this.show({ ...next, ...(draft ? standing(asItStood(stood, next, to), next) : {}), turns: this.state.turns + 1, caret: at });
    this.dirty = true;
    this.answers = 0;
    this.answering = false;
    this.flush();
  }

  /** The page as it was before he typed this, or after it. What he has decided on the cards since then stays. */
  private retype({ draft, field, caret, ...book }: Step, from: Side, to: Side) {
    const { data, draft: now, turns } = this.state;
    const [was, goal] = [from, to].map((side) => followBook(draft![side], book[side], data));
    const page = mergeDrafts(was, goal, now, data);
    const next = { data, draft: page };
    this.keepPage(page, { ...standing(asItStood(field![to], next, book[to]), next), turns: turns + 1, caret: caret?.[to] ?? null });
  }

  /**
   * What he has typed on the Desk's page (`field`), or decided there, and the
   * unfinished page it makes. Letters that belong together (`group`) are taken
   * back together.
   */
  type(draft: Draft | null, field: Typed, group: string, { label = ON_THE_PAGE.typing, caret }: { label?: string; caret?: Carets } = {}) {
    if (this.state.kind !== 'year' || this.refuse()) return;
    const { data, draft: before } = this.state;
    const after = draft?.text.trim() ? draft : null;
    const last = this.past.at(-1);
    const goesOn = last?.field && last.key === group && last.field.after === field.before && last.after === data;
    const step: Step = goesOn
      ? { ...last, draft: { before: last.draft!.before, after }, field: { before: last.field!.before, after: field.after }, caret: { before: last.caret?.before, after: caret?.after } }
      : { label, before: data, after: data, key: group, draft: { before, after }, field, caret };
    if (goesOn) this.past.pop();
    this.record(step);
    this.future = [];
    // "Undone: 3 lessons added. Redo": what he does now takes the place of that.
    const { toast } = this.state;
    this.keepPage(after, { ...standing(field.after, { data, draft: after }), ...(toast?.forward ? { toast: null } : {}) });
  }

  /** Keeps the Desk's unfinished text in the note. */
  setDraft(draft: Draft | null) {
    if (this.state.kind !== 'year' || this.refuse()) return;
    this.keepPage(draft?.text.trim() ? draft : null);
  }

  private keepPage(draft: Draft | null, more: Partial<StoreState> = {}) {
    this.show({ data: this.state.data, draft, ...more });
    this.answers = 0;
    this.answering = false;
    this.since ??= Date.now();
    this.saveSoon(Math.min(TYPING_DELAY, this.since + LONGEST_DELAY - Date.now()));
  }

  /** The page stays empty as he has left it, or it shows the year again. */
  setBare(bare: boolean) {
    if (bare !== this.state.bare) this.show({ data: this.state.data, draft: this.state.draft, bare, field: null });
  }

  /** He goes to another view. When he comes back, the page shows what is unfinished, or the year as the book has it. */
  leavePage() {
    if (this.state.bare || this.state.field !== null) this.show({ data: this.state.data, draft: this.state.draft, bare: false, field: null });
  }

  /** Makes a year out of a note that isn't one. Nothing is saved before the first change. */
  start(data: CommonplaceYear, draft: Draft | null) {
    if (this.refuse()) return;
    this.saved = { ...this.saved, year: data, draft };
    this.versions = [{ ...this.versions[0], year: data, draft }];
    this.everything = data;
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

  toast(text: string, action?: Toast['action'], how: Pick<Toast, 'stays' | 'forward'> = {}) {
    this.toasts += 1;
    this.set({ toast: { id: this.toasts, text, ...(action ? { action } : {}), ...how } });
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

function lastOf<T>(list: T[], is: (x: T) => boolean): T | undefined {
  for (let i = list.length - 1; i >= 0; i--) if (is(list[i])) return list[i];
  return undefined;
}

type Side = 'before' | 'after';
type PageAndBook = Pick<StoreState, 'draft' | 'data'>;

/** Whether the step took the page along, and the page says what it said then. */
const asLeft = (step: Step, side: Side, { draft, data }: PageAndBook): boolean =>
  !!step.draft && wordsOn(step.draft[side], data) === wordsOn(draft, data);

/** Whether the page is the one that the step has made, or began with. Where nothing on it is unfinished, his typing asks for every letter. */
function isThere({ draft, field, ...book }: Step, side: Side, { draft: page, data, bare, locked, field: stands }: StoreState): boolean {
  if (!draft) return false;
  const then = draft[side];
  if (!then || !page) return then === page && (!field || field[side] === (stands ?? (bare ? '' : restingPage(data, locked))));
  // In another book the same words mean something else: what he typed then can't be taken out of them letter by letter.
  return then === page || (!then.whole === !page.whole && then.text === page.text && (!field || yearPage(book[side]).text === yearPage(data).text));
}

/**
 * What stood on the page, as long as that is what the unfinished page says, or
 * the book (`then`) where nothing is unfinished. One that he has emptied is
 * empty, whatever the book says.
 */
function asItStood(field: string | null, { draft, data }: PageAndBook, then: CommonplaceYear): string | null {
  if (field === null) return null;
  return (draft ? draft.text === field : isBare(field, then) || yearPage(then).text === yearPage(data).text) ? field : null;
}

const standing = (field: string | null, { draft, data }: PageAndBook): Pick<StoreState, 'field' | 'bare'> => ({ field, bare: !draft && field !== null && isBare(field, data) });

/** What he did on the page, and not in the book. */
const isOnPage = (step: Step | undefined): boolean => !!step && (!!step.field || isPageStep(step.label));

/** An empty page in a year that has lessons: he has emptied it. */
const isBare = (page: string, data: CommonplaceYear) => !page.trim() && data.lessons.length > 0;

const lowerFirst = (s: string) => (/^\p{Lu}\p{Ll}/u.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

/** What was deleted is back; anything else is named. What did not go back as it was is said. */
function sayUndone({ label, before, after }: Step, now: CommonplaceYear, then: CommonplaceYear): string {
  const [, gone] = /^Delete (.+)$/.exec(label) ?? [];
  const old = new Map(before.lessons.map((l) => [l.id, l.number]));
  const made = new Set(after.lessons.map((l) => l.id));
  const here = new Set(now.lessons.map((l) => l.id));
  const moved = then.lessons.filter((l) => old.has(l.id) && !here.has(l.id) && old.get(l.id) !== l.number);
  const stay = then.lessons.filter((l) => made.has(l.id) && !old.has(l.id));
  if (gone && moved.length === 1 && old.get(moved[0].id) === gone) return `${gone} is back as ${moved[0].number}.`;
  const more = [
    ...(moved.length > 2 ? [`${moved.length} of them have new numbers.`] : moved.map((l) => `${old.get(l.id)} is ${l.number} now.`)),
    ...(stay.length > 1 ? [`${stay.length} of them were changed since, and stay.`] : stay.map((l) => `${l.number} was changed since, and stays.`)),
  ];
  const said = gone ? `${gone} ${/^\d+ lessons$/.test(gone) ? 'are' : 'is'} back` : `Undone: ${lowerFirst(label)}`;
  return more.length > 0 ? [`${said}.`, ...more].join(' ') : gone ? `${said}.` : said;
}

/** What he wrote himself. A colour or a setting is not worth a question. */
const HIS_WORDS = new Set(['title', 'body', 'reflection', 'originalText', 'date', 'number', 'name', 'notes', 'description', 'role', 'lifeYears', 'author', 'summary', 'theme']);

function nameClashes(clashes: Clash[], data: CommonplaceYear): string {
  const things = new Set(clashes.map((c) => c.id));
  if (things.size > 1) return clashes.every((c) => c.kind === 'lessons') ? `${things.size} lessons were` : `${things.size} things were`;
  const [{ kind, id, field }] = clashes;
  if (kind === 'year') return field === 'summary' ? 'The letter of the year was' : 'The theme of the year was';
  const it = data[kind].find((x) => x.id === id);
  return `${!it ? 'Something' : 'number' in it ? it.number : 'title' in it ? it.title : it.name} was`;
}

/** The words of the other device, wherever ours have not been changed again. */
function takeOthers(data: CommonplaceYear, clashes: Clash[]): CommonplaceYear {
  const at = new Date().toISOString();
  const take = <T extends object>(x: T, mine: Clash[]): T => {
    const out = { ...x } as Record<string, unknown>;
    for (const c of mine) {
      if (JSON.stringify(out[c.field]) !== JSON.stringify(c.kept)) continue;
      if (c.other === undefined || c.other === '') delete out[c.field];
      else out[c.field] = c.other;
    }
    return sameContent(out, x) ? x : ({ ...out, updatedAt: at } as unknown as T);
  };
  const list = <T extends { id: string }>(kind: Clash['kind'], xs: T[]): T[] =>
    xs.map((x) => take(x, clashes.filter((c) => c.kind === kind && c.id === x.id)));
  return {
    ...take(data, clashes.filter((c) => c.kind === 'year')),
    lessons: list('lessons', data.lessons),
    sources: list('sources', data.sources),
    themes: list('themes', data.themes),
    references: list('references', data.references),
  };
}

/**
 * Cleared on one side means cleared; text typed on both sides is kept. What
 * else belongs to the page goes field by field. All three go by the same book.
 */
function mergeDrafts(was: Draft | null, mine: Draft | null, theirs: Draft | null, data: CommonplaceYear): Draft | null {
  if (!mine || !theirs) {
    // A page of the year from which he has taken everything has no words either, and is not one on which nothing is unfinished.
    const isAsItWas = (page: Draft | null) => (page && was ? wordsOn(page, data) === wordsOn(was, data) : page === was);
    if (isAsItWas(mine)) return theirs;
    if (isAsItWas(theirs)) return mine;
    return mine ?? theirs;
  }
  // Where only one of them has done something, that is the page, with all that is known about it.
  if (!mine.whole || !theirs.whole) {
    if (samePage(theirs, was, data)) return mine;
    if (samePage(mine, was, data)) return theirs;
  }
  // One of them shows the whole year, the other only some lessons: then both do.
  if (!mine.whole !== !theirs.whole) {
    const [w, m, t] = [was, mine, theirs].map((d) => (d && !d.whole ? withAllLessons(d, data).draft : d));
    return m && t ? mergeDrafts(w, m, t, data) : (m ?? t);
  }
  const both = mergeFields(was ?? { text: '' }, mine, theirs);
  // Where the words are the same on one side, only something was decided there: the page is the other one, letter for letter.
  const other = !was || !was.whole !== !mine.whole ? null : was.text === theirs.text ? mine : was.text === mine.text ? theirs : null;
  if (other) return { ...other, ...(both.choices ? { choices: both.choices } : {}) };
  if (mine.whole) return mergeWhole(was, mine, theirs, both, data);
  // How the lessons on it looked when they were brought is only known of either page, not of both together.
  return { ...both, ...(both.loaded ? { loaded: [...both.loaded] } : {}), text: mergePage(was?.text ?? '', mine.text, theirs.text) };
}

type Read = Pick<StoreState, 'kind' | 'data' | 'draft' | 'otherText'> & { signs: Sign[]; homeless: number };

function readNote(text: string): Read {
  if (!text.trim()) {
    return { kind: 'year', data: createEmptyYear(new Date().getFullYear()), draft: null, otherText: '', signs: [], homeless: 0 };
  }
  const read = parseMarkdown(text);
  const { rawFallback, draft: folded = null, seen, homeless = [], ...year } = read;
  const data = withNumbers(year);
  const page = folded && completePage(unfoldPage(folded, data), data);
  // Whatever would be gone with the first save goes onto the page. There should be nothing.
  const lost = rawFallback === undefined ? lostLines(text, read) : [];
  const draft = lost.length > 0 ? { ...page, text: [page?.text, ...lost.map((l) => l.trim())].filter(Boolean).join('\n') } : page;
  return {
    signs: readSigns(seen),
    kind: rawFallback === undefined ? 'year' : 'other',
    data,
    draft,
    otherText: rawFallback ?? '',
    homeless: homeless.length + lost.length,
  };
}

/** A lesson whose number was damaged gets the next free one. */
function withNumbers(data: CommonplaceYear): CommonplaceYear {
  if (data.lessons.every((l) => l.number)) return data;
  const numbers = numberDispenser(data);
  return { ...data, lessons: data.lessons.map((l) => (l.number ? l : { ...l, number: numbers.next() })) };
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
