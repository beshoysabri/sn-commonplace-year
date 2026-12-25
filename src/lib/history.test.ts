import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyYear, createNewLesson } from './data';
import { insertByNumber, nextNumber } from './numbering';
import { removeLessons, updateLessons } from './ops';
import { changePage, choicesOf, isPageStep, sayAdded } from './page';
import { applyPlan, makePlan, sayApplied, type Choices } from './plan';
import { lessonOf } from './reading';
import { serializeMarkdown } from './markdown';
import type { YearStore } from './store';
import { listOn, loadedOnWhole, planWhole, putList, restingPage, tidyWhole, typedOn, wholeAfterAdding, withNext } from './whole-page';
import { NewDevice, Server } from '../test/devices';
import { seeded } from '../test/random';
import type { CommonplaceYear } from '../types/commonplace';

// All that he does on the Write page is one history: Undo goes back through it step by step, and Redo forward again.

const EMPTY = createEmptyYear(2026);
const YEAR = applyPlan(EMPTY, makePlan('26#1 ★\nWho does not thank for little will not thank for much.\n— Estonian Proverb\n\n26#2\nSimplicity, simplicity, simplicity!\n— Henry David Thoreau\n\n26#3\nAnswer the message you have been avoiding.', EMPTY)).data;
const says = (y: CommonplaceYear) => y.lessons.map((l) => ({ ...lessonOf(y, l.id), lines: null }));

/** He at the Write page, without the page itself. */
class Writer {
  private runs = 0;
  readonly server: Server;
  readonly device: NewDevice;
  constructor(server = new Server(serializeMarkdown(YEAR))) {
    this.server = server;
    this.device = new NewDevice(server);
  }
  get store(): YearStore {
    return this.device.store;
  }
  get now() {
    return this.store.getSnapshot();
  }
  /** What stands in the field. */
  get page(): string {
    const { field, draft, bare, data } = this.now;
    return field ?? draft?.text ?? (bare ? '' : restingPage(data));
  }
  type(change: (text: string, y: CommonplaceYear) => string, run = `run ${(this.runs += 1)}`) {
    const { draft, data, bare } = this.now;
    const [before, after] = [this.page, change(this.page, data)];
    if (after !== before) this.store.type(typedOn(draft ?? (bare ? { text: '' } : null), before, after, data), { before, after }, run);
  }
  paste(at: number, list: string) {
    const { draft, data } = this.now;
    // On an empty page, and on one of some lessons, a list goes in as it stands.
    if (draft ? !draft.whole : !this.page.trim()) return this.type((t) => `${t.slice(0, at)}${list}${t.slice(at)}`);
    const put = putList(this.page, [at, at], list, data);
    const next = put && listOn(draft, put.text, data, put.news);
    if (next) changePage(this.store, 'list', next, 'A list.');
  }
  private plan() {
    const { draft, data } = this.now;
    return draft?.whole ? planWhole(draft.text, data, loadedOnWhole(draft, data), choicesOf(draft)) : null;
  }
  decide(pick: <T>(all: T[]) => T) {
    const { draft } = this.now;
    const item = pick((this.plan()?.items ?? []).filter((i) => i.kind !== 'same'));
    if (!draft || !item) return;
    const choices: Choices = { ...choicesOf(draft), as: { ...choicesOf(draft).as, [item.key]: 'skip' } };
    this.store.type({ ...draft, choices }, { before: this.page, after: this.page }, `run ${(this.runs += 1)}`, { label: 'Your choice' });
  }
  add() {
    const { draft, data } = this.now;
    const plan = this.plan();
    if (!draft || !plan) return;
    const applied = applyPlan(data, plan, choicesOf(draft));
    if (applied.data !== data) this.store.change(sayApplied(applied), applied.data, { toast: sayAdded(applied, plan, choicesOf(draft)), draft: wholeAfterAdding(draft, plan, choicesOf(draft), data, applied.data), made: applied.made });
  }
  tidy() {
    const { draft, data } = this.now;
    const neat = draft?.whole && tidyWhole(draft.text, data, loadedOnWhole(draft, data), choicesOf(draft));
    if (neat && neat.text !== draft!.text) changePage(this.store, 'tidy', { ...draft!, text: neat.text, choices: neat.choices }, 'Tidy.');
  }
  discard() {
    if (this.now.draft) changePage(this.store, 'discard', null, 'Discarded.');
  }
  /** All that he sees, letter for letter. */
  get seen(): string {
    const { data, draft } = this.now;
    return JSON.stringify([this.page, says(data), Object.values(choicesOf(draft).as)]);
  }
}

describe('one history for the page', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  /** A moment later: what he presses then is not one going back with what he pressed before. */
  const pause = () => vi.advanceTimersByTime(5000);
  const last = 'Answer the message you have been avoiding.';

  it('letters that belong together go back together, and what he types after that ends the way forward', () => {
    const w = new Writer();
    const { store } = w;
    w.type((t, y) => `${withNext(t, y)}Bread`, 'a');
    w.type((t) => `${t} is slow.`, 'a');
    w.type((t) => `${t} Salt is not.`, 'b');
    store.undo(true);
    expect(w.page).toBe(`${restingPage(YEAR)}Bread is slow.`);
    store.undo(true);
    expect(w.page).toBe(restingPage(YEAR));
    expect(w.now).toMatchObject({ draft: null, onPage: { undo: null, redo: 'Typing' } });
    store.redo(true);
    expect(w.page).toBe(`${restingPage(YEAR)}Bread is slow.`);
    w.type((t) => `${t} Or not.`);
    expect(w.now.onPage.redo).toBeNull();
  });

  it('elsewhere his typing is passed over, and stays', () => {
    const w = new Writer();
    w.store.change('Star', (y) => updateLessons(y, [y.lessons[1].id], (l) => ({ ...l, important: true })));
    w.type((t) => t.replace('little', 'less'));
    expect(w.now).toMatchObject({ undo: 'Star', onPage: { undo: 'Typing' } });
    w.store.undo();
    expect(w.now.data.lessons[1].important).toBe(false);
    expect(w.page).toContain('thank for less');
    // The page shows the book as it is now: what he typed when it was another one is not taken back letter by letter.
    expect(w.now.onPage.undo).toBeNull();
  });

  it('a page he has emptied is empty again, or full again', () => {
    const w = new Writer();
    w.type((t) => t.replace(last, `${last} Today.`));
    w.type(() => '');
    expect(w.now).toMatchObject({ bare: true, draft: null });
    w.type(() => 'Bread is slow.');
    w.store.undo(true);
    expect([w.page, w.now.bare]).toEqual(['', true]);
    w.store.undo(true);
    expect([w.page, w.now.bare]).toEqual([restingPage(YEAR).replace(last, `${last} Today.`), false]);
    w.store.redo(true);
    w.store.redo(true);
    expect(w.page).toBe('Bread is slow.');
  });

  it('a lesson that comes back out of the book stands beside another one that is like it', () => {
    for (const [short, long] of [['Be kind.', 'Be as brave as you can, and when you cannot be brave be kind to those who are.'], ['Read slowly.', 'What you read in a hurry is forgotten slowly at first, and then all at once.']]) {
      const w = new Writer();
      w.type((t, y) => withNext(t, y) + short);
      w.add();
      const { action } = w.now.toast!;
      w.type((t, y) => withNext(t, y) + long);
      action!.run();
      expect(w.page).toContain(`26#4\n${short}`);
      expect(w.page).toContain(`26#5\n${long}`);
      expect(w.now.data.lessons).toHaveLength(3);
      // The same after Discard.
      const d = new Writer();
      d.type((t, y) => withNext(t, y) + short);
      d.discard();
      const back = d.now.toast!.action!;
      d.type((t, y) => withNext(t, y) + long);
      back.run();
      expect(d.page).toContain(short);
      expect(d.page).toContain(long);
    }
  });

  it('and one that he has changed on the page since is there once, as he has changed it, also beside its old words', () => {
    const w = new Writer();
    w.type((t) => t.replace('\n\n26#3', '\n\n#\nRead slowly.\n\n26#3'));
    w.add();
    const { action } = w.now.toast!;
    w.type((t) => t.replace('Read slowly.', 'Moss is patient.'));
    w.type((t, y) => `${withNext(t, y)}Read slowly.`);
    action!.run();
    expect(w.page.match(/Moss is patient\./g)).toHaveLength(1);
    expect(w.page.match(/Read slowly\./g)).toHaveLength(1);
    const once = new Writer();
    once.type((t) => t.replace('\n\n26#3', '\n\n#\nRead slowly.\n\n26#3'));
    once.add();
    once.type((t) => t.replace('Read slowly.', 'Read slowly, and twice.'));
    once.store.undo();
    expect(once.page.match(/Read slowly/g)).toHaveLength(1);
    expect(once.page).toContain('Read slowly, and twice.');
  });

  it('however he had typed it, and also when it was only a word more in a lesson of the book', () => {
    for (const [typed, now] of [['Bread is slow. -Seneca', 'Bread is slow.\n— Seneca'], ['Bread is slow.\n#patience #time', 'Bread is slow.\nThemes: patience, time']]) {
      const w = new Writer();
      w.type((t, y) => withNext(t, y) + typed);
      w.add();
      const { action } = w.now.toast!;
      expect(w.page).toContain(now);
      w.type((t) => t.replace('Bread is slow.', 'Bread is very slow.'));
      action!.run();
      expect(w.page.match(/Bread is/g)).toHaveLength(1);
      expect(w.page).toContain('Bread is very slow.');
    }
    const w = new Writer();
    w.type((t) => t.replace(last, `${last}\nReflection: Harder than it sounds.`));
    w.add();
    const { action } = w.now.toast!;
    w.type((t) => t.replace('Harder than it sounds.', 'Harder than it sounds, still.'));
    action!.run();
    expect(w.page.match(/Reflection:/g)).toHaveLength(1);
    w.add();
    expect(w.now.data.lessons[2].reflection).toBe('Harder than it sounds, still.');
  });

  it('what had only waited on the page for his tick comes back with the rest', () => {
    const w = new Writer();
    w.type((t) => t.replace('— Henry David Thoreau', '— Henry David Thoreau#1\nAny bread is slow.'));
    w.add();
    expect(w.now.data.lessons[1].reflection).toBe('Any bread is slow.');
    expect(w.page).toContain('Thoreau#1');
    w.now.toast!.action!.run();
    expect(w.now.data.lessons[1].reflection).toBeUndefined();
    expect(w.page).toContain('— Henry David Thoreau#1\nAny bread is slow.');
  });

  it('a message offers no Redo that could not do anything', () => {
    const w = new Writer();
    w.type((t, y) => `${withNext(t, y)}Bread is slow.`);
    w.discard();
    w.type((t, y) => `${withNext(t, y)}Salt is quick.`);
    w.now.toast!.action!.run();
    expect(w.page).toContain('Bread is slow.');
    expect(w.page).toContain('Salt is quick.');
    expect(w.now.toast!.action).toBeUndefined();
    w.add();
    w.store.undo(true);
    expect(w.now.toast!.action!.label).toBe('Redo');
    w.type((t) => `${t} And more.`);
    expect(w.now.toast).toBeNull();
  });

  it('what another device writes in between stays, whatever he takes back', () => {
    const w = new Writer();
    const other = new Writer(w.server);
    const meet = () => {
      for (let i = 0; i < 6; i++) {
        vi.advanceTimersByTime(40_000);
        w.device.sync();
        other.device.sync();
      }
    };
    w.type((t) => t.replace('little', 'less'));
    w.type((t, y) => `${withNext(t, y)}Bread is slow.`);
    meet();
    other.type((t, y) => `${withNext(t, y)}Salt is quick.`);
    meet();
    expect(w.page).toContain('Salt is quick.');
    for (let i = 0; i < 4; i++) w.store.undo(true);
    expect(w.page).toContain('Salt is quick.');
    w.store.undo();
    meet();
    expect(w.page).toContain('Salt is quick.');
    expect(other.page).toContain('Salt is quick.');
  });

  /** More of them by hand: DAYS=2000 npx vitest run src/lib/history.test.ts */
  const DAYS = Number(process.env.DAYS ?? 60);
  const elsewhere = new Set(['Star', 'Write in the Table', 'Delete']);
  it('every step back leads to a page and a book that were there, and as many forward to where he was', () => {
    for (let seed = 1; seed <= DAYS; seed++) {
      const r = seeded(seed);
      const w = new Writer();
      const { store } = w;
      const seen = new Set([w.seen]);
      const words = () => `Of ${r.pick(['bread', 'salt', 'rain', 'stairs', 'letters', 'moss'])} and ${r.int(100_000)}.`;
      const line = () => {
        const all = w.page.split('\n');
        const at = r.int(all.length);
        return all.slice(0, at).join('\n').length;
      };
      const acts: Array<() => void> = [
        () => w.type((t, y) => withNext(t, y) + words()),
        () => w.type((t, y) => withNext(t, y) + words()),
        () => w.type((t) => t.replace(r.pick(['less', 'little', 'message', 'simplicity!']), (s) => `${s} ${words()}`)),
        () => w.type((t) => t.slice(0, line()) + t.slice(line())),
        () => w.type((t) => `${t}\n`),
        () => w.type((t) => t.split('\n\n').filter((_, i, all) => i !== r.int(all.length)).join('\n\n')),
        () => r.chance(0.2) && w.type(() => ''),
        () => w.paste(r.chance(0.5) ? w.page.length : Math.max(0, w.page.indexOf(r.pick(['26#2', '26#3', '26#4']))), `1. ${words()}\n2. ${words()}`),
        () => w.paste(w.page.length, `26#1\n${words()}\n\n26#2\n${words()}`),
        () => w.decide(r.pick),
        () => w.add(),
        () => w.add(),
        () => w.tidy(),
        () => w.discard(),
        () => store.change('Star', (y) => updateLessons(y, [r.pick(y.lessons).id], (l) => ({ ...l, important: !l.important }))),
        () => elsewhere.has(w.now.onPage.undo ?? '') && store.undo(true),
        () => r.chance(0.3) && store.change('Write in the Table', (y) => insertByNumber(y, [createNewLesson(nextNumber(y), { body: words() })])),
        () => r.chance(0.2) && w.now.data.lessons.length > 1 && store.change('Delete', (y) => removeLessons(y, [r.pick(y.lessons).id])),
      ];
      for (let n = 0; n < 30; n++) {
        if (r.chance(0.7)) {
          r.pick(acts)();
          seen.add(w.seen);
          continue;
        }
        const way = [w.seen];
        const back = 1 + r.int(8);
        for (let k = 0; k < back; k++) {
          const label = w.now.onPage.undo;
          // What was done to the book elsewhere goes through the page on its way back: that is not one of these steps.
          if (elsewhere.has(label ?? '')) break;
          store.undo(true);
          pause();
          expect(seen.has(w.seen), `seed ${seed}, step ${n}: ${label} leads to ${w.seen}`).toBe(true);
          // Something visible, or a step that leaves no trace of its own: a choice, or a deletion of what was not there.
          if (label) way.push(w.seen);
          else expect(w.seen, `seed ${seed}, step ${n}`).toBe(way.at(-1));
        }
        for (const goal of way.reverse().slice(1)) {
          store.redo(true);
          pause();
          expect(w.seen, `seed ${seed}, step ${n}: forward`).toBe(goal);
        }
      }
      store.dispose();
    }
  }, 20_000 + DAYS * 200);

  it('no letter that he types ever pushes a real step out', () => {
    const w = new Writer();
    w.store.change('Delete 26#2', (y) => removeLessons(y, [y.lessons[1].id]));
    for (let n = 0; n < 700; n++) w.type((t) => `${t}x`);
    w.store.undo();
    expect(w.now.data.lessons).toHaveLength(3);
    expect(isPageStep(w.now.undo)).toBe(false);
  });
});
