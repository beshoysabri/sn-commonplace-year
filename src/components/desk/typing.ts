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
import { nextNumber } from '../../lib/numbering';
import { entityName, tidyNames } from '../../lib/ops';
import type { YearStore } from '../../lib/store';
import { cellText, COLUMNS, setCell, type CellResult, type ColumnId } from '../../lib/table';
import type { CommonplaceYear, Lesson, UUID } from '../../types/commonplace';
import { meantBy, newNames } from './kinds';

const SAVE_DELAY = 400;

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
  /** One step for Undo, however often it is saved. */
  private readonly key: string;
  private steps = 0;
  /** The year before this step, and as the step left it: the words are always written into the former. */
  private before: CommonplaceYear | null = null;
  private after: CommonplaceYear | null = null;
  /** The last year that had the lesson. */
  private known: CommonplaceYear;
  private last: CommonplaceYear;
  /** The cell before he typed, and as it was last seen in the year. */
  private readonly was: string | null;
  private cell: string | null;
  private saved: string | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private busy = false;
  /** Changed here and on another device. */
  private both = false;
  private readonly stop: Array<() => void> = [];

  constructor(store: YearStore, id: UUID, column: ColumnId, { fresh, onTaken }: TypingOptions = {}) {
    this.store = store;
    this.noteId = store.getSnapshot().noteId;
    this.id = id;
    this.column = column;
    this.fresh = fresh;
    this.onTaken = onTaken;
    count += 1;
    this.key = `typing-${count}`;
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
    this.timer = setTimeout(() => this.save(), SAVE_DELAY);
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
    this.timer = null;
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
    const lesson = data.lessons.find((l) => l.id === this.id);
    const back = !this.fresh && !from.lessons.some((l) => l.id === this.id);
    const label = this.fresh ? `Add ${lesson?.number}` : this.label();
    const toast = back
      ? `${lesson?.number} was deleted on another device while you wrote in it. It is kept.`
      : this.both
        ? `${label} was changed on another device too. What you typed here is kept.`
        : WAITS.has(this.column) && newNames(from, data);
    this.busy = true;
    const done = this.store.change(label, data, { key: this.key, ...(toast ? { toast } : {}) });
    this.busy = false;
    if (!done) return problem;
    if (!goesOn) {
      this.steps += 1;
      this.before = now;
    }
    this.last = this.after = this.known = this.store.getSnapshot().data;
    this.saved = this.text;
    this.cell = this.read(this.last);
    return problem;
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
    if (this.fresh) {
      if (!this.text.trim()) return { data: year };
      const at = new Date().toISOString();
      const added = { ...year, lessons: [...year.lessons, { ...this.fresh, number: nextNumber(year), createdAt: at, updatedAt: at }] };
      const result = setCell(added, this.id, this.column, this.text);
      // A value that is refused adds no lesson either.
      return result.problem && result.data === added ? { ...result, data: year } : result;
    }
    // Deleted on another device while he was writing in it: nothing he typed gets lost.
    const mine = setCell(this.known, this.id, this.column, this.text);
    if (mine.data === this.known) return { ...mine, data: year };
    return { ...mine, data: settleNumbers(mergeYears(this.known, mine.data, year), year) };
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
    const { saved } = this;
    this.cell = cell;
    if (saved !== null && cell === this.was) {
      // An older note than ours took the words away again, or the lesson that was begun here.
      this.saved = null;
      this.soon();
    } else if (cell !== null && saved !== null && saved === this.text) {
      this.end();
      this.onTaken?.();
    } else if (cell !== null) this.both = true;
  }
}
