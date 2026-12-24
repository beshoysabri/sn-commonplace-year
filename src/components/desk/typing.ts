/**
 * One field of one lesson while he types in it: a cell of the Table, or the
 * field under a card.
 *
 * Back on a phone removes the editor without telling it, so what is typed is
 * saved a moment later, and all of it is one step to undo. The lesson is known
 * by its id: whatever arrives or moves meanwhile, the words go where they were
 * meant to go. There is no such object before the first letter, so a field that
 * was only looked at writes nothing.
 */
import { mergeYears, settleNumbers } from '../../lib/identity';
import { mergeText } from '../../lib/merge-text';
import { nextNumber } from '../../lib/numbering';
import { entityName, tidyNames } from '../../lib/ops';
import type { YearStore } from '../../lib/store';
import { cellText, COLUMNS, setCell, type CellResult, type ColumnId } from '../../lib/table';
import type { CommonplaceYear, Lesson, UUID } from '../../types/commonplace';
import { meantBy, newNames } from './kinds';

const SAVE_DELAY = 400;
/** Who types without a pause is saved every so often all the same. */
const LONGEST_DELAY = 2000;

/** Passages: typing over them adds to them, a stray key must not wipe the words. */
export const PROSE = new Set<ColumnId>(['text', 'reflection', 'original']);

/** Half a name would become a person, and half a number would move the lesson: these wait until the field is left. */
const WAITS = new Set<ColumnId>(['number', 'who', 'themes', 'from']);

let count = 0;

interface TypingOptions {
  /** The lesson that comes into being with the first words, in the empty last row. */
  fresh?: Lesson;
  /** Another device changed the field after all of his words were saved: it shows theirs. */
  onTaken?: () => void;
  /** Another device wrote in the same passage: the field holds both now, and he goes on. */
  onBoth?: (text: string) => void;
}

export class Typing {
  readonly id: UUID;
  readonly column: ColumnId;
  /** What stands in the field. */
  text: string;
  private readonly store: YearStore;
  private readonly noteId: string | null;
  private readonly fresh?: Lesson;
  private readonly onTaken?: () => void;
  private readonly onBoth?: (text: string) => void;
  /** What is saved under one key is one step for Undo, however often. A change from elsewhere begins a new one. */
  private key = '';
  private steps = 0;
  /** The year before this step, and as the step left it: the words are always written into the former. */
  private before: CommonplaceYear | null = null;
  private after: CommonplaceYear | null = null;
  /** When the new lesson came into being: with its first words, however often it is written until he leaves it. */
  private born: string | null = null;
  /** The last year that had the lesson. */
  private known: CommonplaceYear;
  private last: CommonplaceYear;
  /** The cell before he typed, and as it was last seen in the year. */
  private readonly was: string | null;
  private cell: string | null;
  private saved: string | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** When the first letter was typed that is not saved yet. */
  private since: number | null = null;
  private busy = false;
  /** Changed here and on another device. */
  private both = false;
  /** Deleted there and kept here: said once more at the end, if another message has taken its place. */
  private kept = '';
  private readonly stop: Array<() => void> = [];

  constructor(store: YearStore, id: UUID, column: ColumnId, { fresh, onTaken, onBoth }: TypingOptions = {}) {
    this.store = store;
    this.noteId = store.getSnapshot().noteId;
    this.id = id;
    this.column = column;
    this.fresh = fresh;
    this.onTaken = onTaken;
    this.onBoth = onBoth;
    this.last = this.known = store.getSnapshot().data;
    this.was = this.cell = this.read(this.last);
    this.text = this.was ?? '';
    this.stop.push(store.subscribe(() => this.look()));
    const listen = (target: Window | Document, event: string, run: () => void) => {
      target.addEventListener(event, run);
      this.stop.push(() => target.removeEventListener(event, run));
    };
    // To another window and back, perhaps to copy a line: the words are safe, the field stays open.
    listen(window, 'blur', () => this.pause());
    listen(document, 'visibilitychange', () => document.visibilityState === 'hidden' && this.pause());
    listen(window, 'pagehide', () => void this.leave());
  }

  type(text: string) {
    this.text = text;
    this.soon();
  }

  /** Writes what is typed and ends. Says why, when it could not be written or only in part. */
  leave(): string | undefined {
    if (this.stop.length === 0) return undefined;
    const problem = this.save();
    this.end();
    if (this.kept && this.store.getSnapshot().toast?.text !== this.kept) this.store.toast(this.kept);
    return problem;
  }

  /** Escape: the field is as it was before he typed. */
  putBack() {
    this.takeBack();
    this.end();
  }

  /** As if nothing had been typed, without a word about it. */
  forget() {
    this.takeBack();
    this.store.dismissToast(this.store.getSnapshot().toast?.id ?? 0);
    this.end();
  }

  private end() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.stop.splice(0).forEach((f) => f());
  }

  private pause() {
    if (!WAITS.has(this.column)) this.save();
  }

  private soon() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    // A cleared field is mostly about to be written anew: the old words go when he leaves it empty.
    if (WAITS.has(this.column) || !this.text.trim()) return;
    this.since ??= Date.now();
    this.timer = setTimeout(() => this.save(), Math.min(SAVE_DELAY, this.since + LONGEST_DELAY - Date.now()));
  }

  private read(year: CommonplaceYear): string | null {
    const lesson = year.lessons.find((l) => l.id === this.id);
    return lesson ? cellText(year, lesson, this.column) : null;
  }

  private label(): string {
    const lesson = this.known.lessons.find((l) => l.id === this.id);
    return `${COLUMNS.find((c) => c.id === this.column)!.label} of ${lesson?.number ?? 'the new lesson'}`;
  }

  private save(): string | undefined {
    if (this.timer) clearTimeout(this.timer);
    this.timer = this.since = null;
    if (this.text === this.saved) return undefined;
    const now = this.store.getSnapshot().data;
    // Nothing else has changed since the last time: all of it is written as if in one go, so
    // that names stay with quotes that were cut out for a moment to stand somewhere else.
    const goesOn = now === this.after && !!this.before;
    const from = goesOn ? this.before! : now;
    const { data, problem } = this.write(from);
    if (data === from) {
      if (goesOn) {
        this.takeBack();
        this.store.dismissToast(this.store.getSnapshot().toast?.id ?? 0);
      }
      return problem;
    }
    const label = this.fresh ? `Add ${data.lessons.find((l) => l.id === this.id)?.number}` : this.label();
    const toast = this.both ? `${label} was changed on another device too. What you typed here is kept.` : WAITS.has(this.column) ? newNames(from, data) : '';
    if (this.change(label, data, toast, goesOn)) this.saved = this.text;
    return problem;
  }

  private change(label: string, next: CommonplaceYear, toast: string, goesOn = false): boolean {
    const now = this.store.getSnapshot().data;
    if (!goesOn) {
      count += 1;
      this.key = `typing-${count}`;
    }
    this.busy = true;
    const done = this.store.change(label, next, { key: this.key, ...(toast ? { toast } : {}) });
    this.busy = false;
    if (!done) return false;
    if (!goesOn) {
      this.steps += 1;
      this.before = now;
    }
    this.last = this.after = this.known = this.store.getSnapshot().data;
    this.cell = this.read(this.last);
    return true;
  }

  /**
   * The lesson was deleted on another device while he was writing in it. It
   * comes back before the table has noticed, so the cell stays open under his
   * hands. Escape lets it go after all.
   */
  private bringBack(year: CommonplaceYear) {
    const number = this.known.lessons.find((l) => l.id === this.id)?.number;
    const mine = WAITS.has(this.column) ? this.known : setCell(this.known, this.id, this.column, this.text).data;
    const without = { ...this.known, lessons: this.known.lessons.filter((l) => l.id !== this.id) };
    const back = settleNumbers(mergeYears(without, mine, year), year);
    this.kept = `${number} was deleted on another device while you wrote in it. It is kept.`;
    this.change(`Keep ${number}`, back, this.kept);
    // The next words are a step of their own: taking them back must not take the lesson.
    this.after = null;
    if (!WAITS.has(this.column)) this.saved = this.text;
  }

  /** Nothing was written of what he typed, because it can't be. */
  get refused(): boolean {
    return this.saved === null;
  }

  /** The words in their place; the very same year when there is nothing to write, or it can't be. */
  private write(year: CommonplaceYear): CellResult {
    const meant = (name: string) => {
      const entity = meantBy(year.sources, 'sources', name);
      return entity ? entityName(entity) : name;
    };
    if (year.lessons.some((l) => l.id === this.id)) {
      const result = setCell(year, this.id, this.column, this.text, meant);
      return { ...result, data: result.data === year ? year : tidyNames(year, result.data) };
    }
    if (!this.fresh || !this.text.trim()) return { data: year };
    const at = new Date().toISOString();
    this.born ??= at;
    const added = { ...year, lessons: [...year.lessons, { ...this.fresh, number: nextNumber(year), createdAt: this.born, updatedAt: at }] };
    const result = setCell(added, this.id, this.column, this.text);
    // A value that is refused adds no lesson either.
    return result.problem && result.data === added ? { ...result, data: year } : result;
  }

  private takeBack() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.busy = true;
    for (; this.steps > 0; this.steps -= 1) this.store.undo();
    this.busy = false;
    this.before = this.after = null;
    this.saved = null;
    this.last = this.store.getSnapshot().data;
    this.cell = this.read(this.last);
  }

  /** The year has changed, and not through this field. */
  private look() {
    const { data, noteId } = this.store.getSnapshot();
    if (this.busy || data === this.last) return;
    if (noteId !== this.noteId) {
      // Another note is open now: these words are not for it.
      const lost = this.text !== (this.saved ?? this.was ?? '');
      this.end();
      if (lost) this.store.toast('The last words typed in the other note were not saved.');
      return;
    }
    this.last = data;
    const cell = this.read(data);
    if (cell !== null) this.known = data;
    if (cell === this.cell) return;
    const { saved, cell: before } = this;
    this.cell = cell;
    if (cell === null && !this.fresh) this.bringBack(data);
    else if (saved !== null && cell === this.was) {
      // An older note than ours took the words away again, or the lesson that was begun here.
      this.saved = null;
      this.soon();
    } else if (cell !== null && saved !== null && saved === this.text) {
      this.end();
      this.onTaken?.();
    } else if (cell !== null) {
      const text = PROSE.has(this.column) && before !== null && this.onBoth ? mergeText(before, this.text, cell, 'mine') : null;
      if (text === null) this.both = true;
      else if (text !== this.text) {
        this.text = text;
        this.onBoth!(text);
        this.soon();
      }
    }
  }
}
