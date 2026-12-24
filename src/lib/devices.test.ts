import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyYear, createNewLesson, createNewReference, createSampleYear } from './data';
import { parseMarkdown, serializeMarkdown } from './markdown';
import { insertByNumber, nextNumber } from './numbering';
import { ensureNamed, removeLessons, renumber, updateLessons } from './ops';
import { choicesOf } from './page';
import { applyPlan, makePlan } from './plan';
import { asRead, loadedOnWhole, restingPage, wholeAfterAdding, withNext, wordsOn, writtenOn } from './whole-page';
import { NewDevice, OldDevice, Server, type Device } from '../test/devices';
import * as old from '../test/markdown-0.1.11';
import { seeded, type Random } from '../test/random';
import type { CommonplaceYear, Lesson } from '../types/commonplace';

// The same note on several devices, with changes that cross each other.

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-03-01T10:00:00.000Z'));
});
afterEach(() => {
  devices.forEach((d) => d instanceof NewDevice && d.store.dispose());
  devices = [];
  vi.useRealTimers();
});

let devices: Device[] = [];
const wait = (ms: number) => vi.advanceTimersByTime(ms);

function share(year: CommonplaceYear, count = 2): { server: Server; d: NewDevice[] } {
  const server = new Server(serializeMarkdown(year));
  const d = Array.from({ length: count }, () => new NewDevice(server));
  devices.push(...d);
  return { server, d };
}

/** Everyone sends and receives until nothing moves any more. */
function settle(all: Device[]) {
  for (let round = 0; round < 40; round++) {
    wait(40_000);
    if (!all.map((d) => d.sync()).some(Boolean)) return round;
  }
  throw new Error('They never come to rest.');
}

const lesson = (y: CommonplaceYear, number: string) => y.lessons.find((l) => l.number === number)!;
const edit = (number: string, patch: Partial<Lesson>) => (y: CommonplaceYear) => updateLessons(y, [lesson(y, number).id], (l) => ({ ...l, ...patch }));
const add = (number: string, body: string) => (y: CommonplaceYear) => ({ ...y, lessons: [...y.lessons, createNewLesson(number, { body })] });
const remove = (number: string) => (y: CommonplaceYear) => removeLessons(y, [lesson(y, number).id]);
const numbers = (y: CommonplaceYear) => y.lessons.map((l) => l.number);

describe('one note on two devices', () => {
  it('a reflection here and a star there, from the same starting point: both stay, whoever comes first', () => {
    for (const first of [0, 1]) {
      const { d } = share(createSampleYear(2023));
      const [here, there] = d;
      here.change(edit('23#1', { reflection: 'Written here.' }));
      there.change(edit('23#5', { important: true }));
      d[first].sync();
      d[1 - first].sync();
      settle(d);
      for (const x of d) {
        expect(lesson(x.year, '23#1').reflection).toBe('Written here.');
        expect(lesson(x.year, '23#5').important).toBe(true);
      }
    }
  });

  it('what is typed on the page is not set back by a star from two seconds ago', () => {
    const { d } = share(createSampleYear(2023));
    const [here, there] = d;
    here.store.setDraft({ text: 'One two three.' });
    wait(400);
    here.sync();
    there.sync();
    expect(there.store.getSnapshot().draft?.text).toBe('One two three.');
    here.store.setDraft({ text: 'One two three. Four five six.' });
    wait(400);
    there.change(edit('23#1', { important: true }));
    there.sync();
    here.sync(false);
    expect(here.store.getSnapshot().draft?.text).toBe('One two three. Four five six.');
    expect(lesson(here.year, '23#1').important).toBe(true);
    settle(d);
    expect(there.store.getSnapshot().draft?.text).toBe('One two three. Four five six.');
  });

  it('a lesson added here and deleted there stays deleted; one that was not there yet stays', () => {
    const { d } = share(createSampleYear(2023));
    const [here, there] = d;
    here.change(add('23#6', 'Six.'));
    settle(d);
    there.change(remove('23#6'));
    there.sync();
    here.sync();
    expect(numbers(here.year)).toEqual(['23#1', '23#2', '23#3', '23#4', '23#5']);
    // This time the other device has not seen it when it saves.
    here.change(add('23#6', 'Six again.'));
    here.sync();
    there.change(edit('23#1', { important: true }));
    there.sync(true);
    here.sync();
    settle(d);
    expect(d.map((x) => numbers(x.year))).toEqual(Array(2).fill(['23#1', '23#2', '23#3', '23#4', '23#5', '23#6']));
  });

  it('a star put on here and taken off there is off, also when the content is what it was before', () => {
    const { d } = share(createSampleYear(2023));
    const [here, there] = d;
    here.change(edit('23#1', { important: true }));
    settle(d);
    there.change(edit('23#1', { important: false }));
    settle(d);
    expect(d.map((x) => lesson(x.year, '23#1').important)).toEqual([false, false]);
  });

  it('two lessons with one number: the later arrival moves on', () => {
    const { d } = share(createSampleYear(2023));
    d[0].change(add('23#6', 'From here.'));
    wait(10);
    d[1].change(add('23#6', 'From there.'));
    d[0].sync();
    d[1].sync(false);
    settle(d);
    for (const x of d) {
      expect(numbers(x.year)).toEqual(['23#1', '23#2', '23#3', '23#4', '23#5', '23#6', '23#7']);
      expect(lesson(x.year, '23#6').body).toBe('From here.');
    }
  });

  it('lessons added on both at once stand in the order of their numbers', () => {
    const { d } = share(createSampleYear(2023));
    for (const [i, body] of ['One.', 'Two.', 'Three.'].entries()) d[0].change(add(`23#${6 + i}`, body));
    wait(10);
    d[1].change(add('23#6', 'From there.'));
    d[0].sync();
    d[1].sync(false);
    settle(d);
    for (const x of d) {
      expect(numbers(x.year)).toEqual(['23#1', '23#2', '23#3', '23#4', '23#5', '23#6', '23#7', '23#8', '23#9']);
      expect(lesson(x.year, '23#9').body).toBe('From there.');
    }
  });

  it('the same words changed on both: the later ones stand, and the others are one press away', () => {
    const { d } = share(createSampleYear(2023));
    const [here, there] = d;
    here.change(edit('23#1', { title: 'Written here' }));
    wait(1000);
    there.change(edit('23#1', { title: 'Written there', reflection: 'A thought.' }));
    there.sync();
    here.sync(false);
    const { toast } = here.store.getSnapshot();
    expect(lesson(here.year, '23#1')).toMatchObject({ title: 'Written there', reflection: 'A thought.' });
    expect(toast).toMatchObject({ text: '23#1 was changed on two devices. The later words are here.', action: { label: 'Take the others' } });
    // Something else is done in the meantime.
    here.change(edit('23#5', { important: true }));
    expect(here.store.getSnapshot().toast).toBe(toast);
    toast!.action!.run();
    expect(lesson(here.year, '23#1')).toMatchObject({ title: 'Written here', reflection: 'A thought.' });
    settle(d);
    expect(lesson(there.year, '23#1').title).toBe('Written here');
    here.store.undo();
    expect(lesson(here.year, '23#1').title).toBe('Written there');
  });

  it('something new written on both, in one field: both of it stays, whichever comes first', () => {
    for (const first of [0, 1]) {
      const { d } = share(createSampleYear(2023));
      const body = lesson(d[0].year, '23#5').body;
      d[0].change(edit('23#1', { reflection: 'Written on the train.' }));
      d[0].change(edit('23#5', { body: `${body}\nAnd sleep.` }));
      d[1].change(edit('23#1', { reflection: 'Thought at home.' }));
      d[1].change(edit('23#5', { body: `${body} Or walk.` }));
      d[first].sync();
      d[1 - first].sync(first === 0);
      settle(d);
      for (const x of d) {
        expect(lesson(x.year, '23#1').reflection).toBe('Thought at home.\n\nWritten on the train.');
        expect(lesson(x.year, '23#5').body).toBe(`${body} Or walk.\nAnd sleep.`);
        expect(x.store.getSnapshot().toast).toBeNull();
      }
    }
  });

  it('who goes on writing here gets no answer for it there: what was deleted there stays deleted, and is said when he rests', () => {
    const { d } = share(createSampleYear(2023));
    const [here, there] = d;
    there.change(remove('23#2'));
    // Fifteen saves here, each of which comes over there before that one has had its turn.
    for (let i = 1; i <= 15; i++) {
      here.change(edit('23#5', { reflection: `A thought${' and more'.repeat(i)}.` }));
      here.sync(true);
      there.sync(false);
      wait(2000);
    }
    expect(numbers(there.year)).not.toContain('23#2');
    settle(d);
    for (const x of d) {
      expect(numbers(x.year)).toEqual(['23#1', '23#3', '23#4', '23#5']);
      expect(lesson(x.year, '23#5').reflection).toMatch(/^A thought( and more){15}\.$/);
    }
  });

  it('a lesson deleted here stays so when the book it stands in got another name there', () => {
    const { d } = share(createSampleYear(2023));
    const [here, there] = d;
    const book = there.year.references[0];
    const cited = there.year.lessons.find((l) => l.referenceIds.includes(book.id))!.number;
    here.change(remove(cited));
    there.change((y) => ({ ...y, references: [...y.references.map((r) => (r.id === book.id ? { ...r, title: `${r.title}, new edition` } : r)), createNewReference('Another one')] }));
    there.sync();
    here.sync(false);
    settle(d);
    for (const x of d) {
      expect(numbers(x.year)).not.toContain(cited);
      expect(x.year.references.map((r) => r.title)).toContain(`${book.title}, new edition`);
      expect(x.year.references.map((r) => r.title)).not.toContain(book.title);
    }
  });

  it('a person renamed here keeps the new name when a version with the old one arrives', () => {
    const { d } = share(createSampleYear(2023));
    const [here, there] = d;
    here.change((y) => ({ ...y, sources: y.sources.map((s) => (s.name === 'Carl Jung' ? { ...s, name: 'C. G. Jung' } : s)) }));
    there.change(edit('23#3', { important: false }));
    there.sync();
    here.sync();
    settle(d);
    for (const x of d) {
      expect(x.year.sources.map((s) => s.name)).toContain('C. G. Jung');
      expect(x.year.sources).toHaveLength(9);
      expect(lesson(x.year, '23#3').important).toBe(false);
    }
  });

  it('a copy of version 0.1 that slept since long before takes nothing away when it wakes', () => {
    const { server, d } = share(createSampleYear(2023), 1);
    const asleep = new OldDevice(server);
    d[0].change(add('23#6', 'Written meanwhile.'));
    d[0].change(edit('23#1', { reflection: 'Thought meanwhile.' }));
    d[0].sync();
    // The note is closed, and opened again days later.
    const again = new NewDevice(server);
    devices.push(again);
    wait(86_400_000);
    asleep.change((y) => ({ ...y, lessons: y.lessons.map((l) => (l.number === '23#5' ? { ...l, important: true, updatedAt: new Date().toISOString() } : l)) }));
    asleep.sync(true);
    again.sync();
    expect(numbers(again.year)).toEqual(['23#1', '23#2', '23#3', '23#4', '23#5', '23#6']);
    expect(lesson(again.year, '23#1').reflection).toBe('Thought meanwhile.');
    expect(lesson(again.year, '23#5').important).toBe(true);
    expect(again.store.getSnapshot().toast).toBeNull();
    settle([again, asleep]);
    expect(numbers(asleep.year)).toEqual(numbers(again.year));
  });

  it('two editors that keep changing the same words come to rest', () => {
    const { d } = share(createSampleYear(2023));
    d.forEach((x, i) => x.change(edit('23#1', { reflection: `Version ${i}.` })));
    // Their versions cross each other again and again: neither sees the server's.
    for (let i = 0; i < 6; i++) {
      wait(400);
      d.forEach((x) => x.sync(i % 2 === 0));
    }
    settle(d);
    const saves = d.map((x) => x.saves);
    wait(60_000);
    expect(d.map((x) => x.saves)).toEqual(saves);
    expect(lesson(d[0].year, '23#1').reflection).toBe(lesson(d[1].year, '23#1').reflection);
  });
});

describe('what the other device has missed', () => {
  it('goes back into the note only when nobody writes there any more', () => {
    const { server, d } = share(createSampleYear(2023));
    const [here, there] = d;
    here.change(edit('23#1', { reflection: 'Written here.' }));
    here.sync();
    const saves = here.saves;
    // He goes on writing on the phone, which keeps its own text at every sync.
    for (let i = 1; i <= 10; i++) {
      there.change(edit('23#5', { reflection: `Word${' word'.repeat(i)}` }));
      there.sync(true);
      wait(4000);
      here.sync();
      expect(lesson(here.year, '23#1').reflection).toBe('Written here.');
      expect(lesson(here.year, '23#5').reflection).toBe(`Word${' word'.repeat(i)}`);
    }
    expect(here.saves).toBe(saves);
    expect(server.copies).toBe(1);
    wait(40_000);
    expect(here.saves).toBe(saves + 1);
    settle(d);
    expect(lesson(there.year, '23#1').reflection).toBe('Written here.');
    expect(server.copies).toBe(1);
  });
});

describe('an older version that comes back', () => {
  it('moments after a save it is only late, and nothing happens', () => {
    const { server, d } = share(createSampleYear(2023), 1);
    const before = server.text;
    d[0].change(edit('23#1', { important: true }));
    wait(500);
    (d[0] as unknown as { show(text: string): void }).show(before);
    expect(lesson(d[0].year, '23#1').important).toBe(true);
    // The settings of the plugin change: the note as it was is not looked at again.
    wait(60_000);
    (d[0] as unknown as { tell(): void }).tell();
    expect(lesson(d[0].year, '23#1').important).toBe(true);
  });

  it('later he has brought it back from the history: that is what he sees, and Undo has the rest', () => {
    const { server, d } = share(createSampleYear(2023), 1);
    const [here] = d;
    const before = server.text;
    here.change(add('23#6', 'Six.'));
    here.store.setDraft({ text: 'Half a thought' });
    wait(60_000);
    here.sync();
    server.text = before;
    server.rev += 1;
    here.sync();
    expect(numbers(here.year)).toHaveLength(5);
    expect(here.store.getSnapshot()).toMatchObject({ draft: null, undo: 'Go back to an older version', toast: { text: 'An older version of this note was brought back.' } });
    wait(5000);
    expect(server.text).toBe(before);
    here.store.getSnapshot().toast!.action!.run();
    expect(numbers(here.year)).toHaveLength(6);
    expect(here.store.getSnapshot().draft?.text).toBe('Half a thought');
    wait(5000);
    here.sync();
    expect(parseMarkdown(server.text).lessons).toHaveLength(6);
  });

  it('also one that came and went while this device was asleep', () => {
    const { server, d } = share(createSampleYear(2023));
    const [here, there] = d;
    there.change(remove('23#2'));
    there.sync();
    const between = server.text;
    wait(5000);
    there.change(remove('23#3'));
    there.sync();
    here.sync();
    expect(numbers(here.year)).toEqual(['23#1', '23#4', '23#5']);
    wait(60_000);
    server.text = between;
    server.rev += 1;
    here.sync();
    expect(here.store.getSnapshot().toast?.text).toBe('An older version of this note was brought back.');
    settle(d);
    expect(d.map((x) => numbers(x.year))).toEqual(Array(2).fill(['23#1', '23#3', '23#4', '23#5']));
  });

  it('and one from last week, which version 0.1 wrote', () => {
    const { server, d } = share(createSampleYear(2023), 1);
    const was = old.parseMarkdown(server.text);
    const lastWeek = old.serializeMarkdown({ ...was, lessons: was.lessons.slice(0, 4), updatedAt: '2026-02-22T10:00:00.000Z' });
    d[0].change(remove('23#1'));
    d[0].sync();
    wait(60_000);
    server.text = lastWeek;
    server.rev += 1;
    settle(d);
    expect(numbers(d[0].year)).toEqual(['23#1', '23#2', '23#3', '23#4']);
    expect(server.text).toBe(lastWeek);
  });

  it('one from before the note was opened, too', () => {
    const early = createSampleYear(2023);
    const { server, d } = share(early, 1);
    const [first] = d;
    const old = server.text;
    wait(1000);
    first.change(add('23#6', 'Six.'));
    first.sync();
    const later = new NewDevice(server);
    devices.push(later);
    wait(60_000);
    later.change(add('23#7', 'Seven.'));
    later.sync();
    wait(60_000);
    server.text = old;
    server.rev += 1;
    later.sync();
    expect(numbers(later.year)).toEqual(['23#1', '23#2', '23#3', '23#4', '23#5']);
  });
});

/** What the devices do in a random run, and what must be true in the end. */
interface Run {
  all: Device[];
  year: (d: Device) => CommonplaceYear;
  step: (d: Device, who: number) => void;
}

function run(r: Random, { all, step }: Run, steps: number) {
  for (let i = 0; i < steps; i++) {
    const who = r.int(all.length);
    if (r.chance(0.6)) step(all[who], who);
    wait(r.pick([1, 40, 400, 4000]));
    if (r.chance(0.5)) r.pick(all).sync(r.chance(0.5));
  }
  settle(all);
}

const says = (y: CommonplaceYear) => {
  const name = new Map([...y.sources, ...y.themes].map((x) => [x.id, x.name]));
  return y.lessons.map((l) => ({ number: l.number, body: l.body, title: l.title, reflection: l.reflection, important: l.important, themes: l.themeIds.map((id) => name.get(id)).sort() }));
};

describe('random days with two or three devices', () => {
  const small = () => {
    const y = createEmptyYear(2026);
    y.lessons = ['Alpha stone', 'Bright river', 'Calm harbour', 'Dry season'].map((body, i) => createNewLesson(`26#${i + 1}`, { body }));
    return y;
  };

  it('every device ends with the same book, and nothing anyone wrote is missing', () => {
    for (let seed = 1; seed <= 120; seed++) {
      const r = seeded(seed);
      const { d } = share(small(), 2 + r.int(2));
      const added = new Set<string>();
      const gone = new Set<string>();
      // Each device has a field of its own, so there is only one last word.
      const field = ['title', 'reflection', 'originalText'] as const;
      const last = new Map<string, string[]>();
      const word = () => r.pick(['lantern', 'meadow', 'copper', 'winter', 'violet', 'harbour', 'signal', 'marble']);
      let n = 0;
      run(r, {
        all: d,
        year: (x) => (x as NewDevice).year,
        step: (x, who) => {
          const here = x as NewDevice;
          const some = here.year.lessons[r.int(here.year.lessons.length)];
          const what = r.int(10);
          n += 1;
          if (what < 3 || !some) {
            const body = `${word()} ${word()} ${n}q ${word()} ${word()}`;
            added.add(body);
            here.change((y) => add(nextNumber(y), body)(y));
          } else if (what === 3 && added.has(some.body)) {
            gone.add(some.body);
            here.change((y) => removeLessons(y, [some.id]));
          } else {
            const value = `${word()} ${n}`;
            here.change((y) => updateLessons(y, [some.id], (l) => ({ ...l, [field[who]]: value })));
            const key = `${some.body}|${field[who]}`;
            last.set(key, [value, ...(last.get(key) ?? [])]);
          }
        },
      }, 40);
      const [first, ...rest] = d.map((x) => says(x.year));
      for (const other of rest) expect(other, `seed ${seed}`).toEqual(first);
      const { lessons } = d[0].year;
      const bodies = lessons.map((l) => l.body);
      for (const body of [...added].filter((b) => !gone.has(b))) expect(bodies, `seed ${seed}`).toContain(body);
      expect(new Set(bodies).size, `seed ${seed}: twice`).toBe(bodies.length);
      expect(new Set(lessons.map((l) => l.number)).size, `seed ${seed}: numbers`).toBe(bodies.length);
      for (const [key, values] of last) {
        const [body, f] = key.split('|');
        // One that was deleted here and changed there is back, as it was there.
        if (gone.has(body)) continue;
        const now = lessons.find((x) => x.body === body)![f as (typeof field)[number]]!;
        // With three, words can arrive by way of the third before the newer ones of the first; there is no time on single fields.
        if (d.length === 2) expect(now, `seed ${seed}: ${key}`).toBe(values[0]);
        else expect(values.filter((v) => now.includes(v)), `seed ${seed}: ${key}`).not.toEqual([]);
      }
      d.forEach((x) => x.store.dispose());
    }
  });

  it('also when things are undone, renumbered, tagged, renamed and deleted all at once', () => {
    for (let seed = 1; seed <= 80; seed++) {
      const r = seeded(seed);
      const { server, d } = share(small(), 2);
      let n = 0;
      run(r, {
        all: d,
        year: (x) => (x as NewDevice).year,
        step: (x) => {
          const { store, year, change } = x as NewDevice;
          const act: typeof change = change.bind(x);
          const some = r.pick(year.lessons);
          n += 1;
          const what = r.int(12);
          if (what < 2 || !some) act((y) => add(nextNumber(y), `Lesson ${n}q ${r.pick(['about', 'without', 'beyond'])} ${n * 7}z`)(y));
          else if (what === 2) store.undo();
          else if (what === 3) store.redo();
          else if (what === 4) act((y) => renumber(y, [...y.lessons].sort((a, b) => (a.body < b.body ? -1 : 1)).map((l) => l.id)));
          else if (what === 5) {
            act((y) => {
              const made = ensureNamed(y, r.pick(['themes', 'sources'] as const), [r.pick(['path', 'faith', 'Rumi', 'Kabir'])]);
              return updateLessons(made.data, [some.id], (l) => (made.data.themes.some((t) => t.id === made.ids[0]) ? { ...l, themeIds: [...new Set([...l.themeIds, ...made.ids])] } : { ...l, sourceIds: [...new Set([...l.sourceIds, ...made.ids])] }));
            });
          } else if (what === 6 && year.themes.length > 0) act((y) => ({ ...y, themes: y.themes.map((t, i) => (i === 0 ? { ...t, name: `${t.name}${n}` } : t)) }));
          else if (what === 7) act((y) => removeLessons(y, [some.id]));
          else if (what === 8) store.setDraft(r.chance(0.3) ? null : { text: `${store.getSnapshot().draft?.text ?? ''}\nLine ${n}`.trim() });
          else if (what === 9) act((y) => ({ ...y, settings: { ...y.settings, paperMode: !y.settings.paperMode } }));
          else act((y) => updateLessons(y, [some.id], (l) => ({ ...l, reflection: `${l.reflection ?? ''}\nThought ${n}.`.trim() })));
        },
      }, 60);
      const [a, b] = d.map((x) => x.store.getSnapshot());
      const all = ({ data, draft }: typeof a) => ({ lessons: says(data), page: draft?.text ?? '', settings: data.settings, themes: data.themes.map((t) => t.name), people: data.sources.map((x) => x.name) });
      expect(all(b), `seed ${seed}`).toEqual(all(a));
      const note = parseMarkdown(server.text);
      expect(says(note), `seed ${seed}: the note`).toEqual(says(a.data));
      expect(note.draft?.text ?? '', `seed ${seed}: the page`).toBe(a.draft?.text ?? '');
      expect(new Set(a.data.lessons.map((l) => l.id)).size, `seed ${seed}: ids`).toBe(a.data.lessons.length);
      expect(new Set(a.data.lessons.map((l) => l.number)).size, `seed ${seed}: numbers ${numbers(a.data).join(' ')}`).toBe(a.data.lessons.length);
      for (const l of a.data.lessons) for (const id of [...l.themeIds, ...l.sourceIds]) expect([...a.data.themes, ...a.data.sources].some((x) => x.id === id), `seed ${seed}: a name is missing`).toBe(true);
      d.forEach((x) => x.store.dispose());
    }
  });

  it('also with a device where version 0.1 is still open and stars are tapped', () => {
    for (let seed = 1; seed <= 80; seed++) {
      const r = seeded(seed);
      const { server, d } = share(small(), 1);
      const older = new OldDevice(server);
      const stars = new Map<string, boolean>();
      const written = new Map<string, string>();
      let n = 0;
      run(r, {
        all: [...d, older],
        year: (x) => (x as NewDevice | OldDevice).year,
        step: (x) => {
          n += 1;
          if (x instanceof OldDevice) {
            const some = r.pick(x.year.lessons);
            x.change((y) => ({ ...y, lessons: y.lessons.map((l) => (l === some ? { ...l, important: !l.important, updatedAt: new Date().toISOString() } : l)) }));
            stars.set(some.body, !some.important);
          } else {
            const here = x as NewDevice;
            const some = r.pick(here.year.lessons);
            if (r.chance(0.3)) here.store.setDraft({ text: `Page ${n}` });
            else if (r.pick([true, false, false])) here.change((y) => add(nextNumber(y), `New lesson ${n}q`)(y));
            else {
              here.change((y) => updateLessons(y, [some.id], (l) => ({ ...l, reflection: `Thought ${n}` })));
              written.set(some.body, `Thought ${n}`);
            }
          }
        },
      }, 40);
      const { lessons } = d[0].year;
      expect(says(parseMarkdown(server.text)), `seed ${seed}`).toEqual(says(d[0].year));
      for (const [body, value] of written) expect(lessons.find((l) => l.body === body)!.reflection, `seed ${seed}`).toBe(value);
      d.forEach((x) => x.store.dispose());
      // A star that the old copy put on an old text can be overwritten by its own next arrival, not by us.
      void stars;
    }
  });

  describe('with the whole year on the page', () => {
    /** More of them by hand: DAYS=2000 npx vitest run src/lib/devices.test.ts */
    const DAYS = Number(process.env.DAYS ?? 25);
    /** As the Desk does it: he writes, and presses the button. */
    const write = ({ store }: NewDevice, change: (text: string, y: CommonplaceYear) => string) => {
      const { data, draft } = store.getSnapshot();
      store.setDraft(writtenOn(draft, change(draft?.text ?? restingPage(data), data), data));
    };
    const press = ({ store }: NewDevice) => {
      const { data, draft } = store.getSnapshot();
      if (!draft) return;
      const plan = makePlan(asRead(draft.text, data, choicesOf(draft)), data, loadedOnWhole(draft, data), choicesOf(draft));
      const applied = applyPlan(data, plan, choicesOf(draft));
      if (applied.data !== data) store.change('Add', applied.data, { draft: wholeAfterAdding(draft, plan, choicesOf(draft), data, applied.data) });
    };
    const more = (words: string) => (text: string, y: CommonplaceYear) => `${withNext(text, y)}${words}`;
    /** Everybody sees the same, and so does whoever opens the note next. */
    const agree = (server: Server, d: NewDevice[], seed: number) => {
      const [first, ...rest] = [...d, new NewDevice(server)].map(({ store }) => {
        const { data, draft } = store.getSnapshot();
        store.dispose();
        return { lessons: says(data), page: wordsOn(draft, data), whole: draft?.whole };
      });
      for (const other of rest) expect(other, `seed ${seed}`).toEqual(first);
      return first;
    };
    const count = (text: string, words: string) => text.split(words).length - 1;
    /** No two of them are alike, or one would be taken for a correction of the other. */
    const sentence = (n: number) => {
      const word = (k: number) => [...String((k * 99_991) % 1_000_003).padStart(6, '0')].map((c) => ['ba', 'ke', 'li', 'mo', 'nu', 'ra', 'se', 'ti', 'vo', 'zu'][Number(c)]).join('');
      return `Of ${word(n * 7 + 1)} and ${word(n * 7 + 2)} and ${word(n * 7 + 3)}.`;
    };

    it('nothing anyone wrote is missing, on the page or in the book, and nothing stands on it twice', () => {
      for (let seed = 1; seed <= DAYS; seed++) {
        const r = seeded(seed);
        const { server, d } = share(small(), 2);
        // A page that is added on both, while they are apart, is there twice, and nobody can know. So only one of them does it.
        const adds = r.pick(d);
        const typed = new Set<string>();
        let n = 0;
        run(r, {
          all: d,
          year: (x) => (x as NewDevice).year,
          step: (x) => {
            const here = x as NewDevice;
            n += 1;
            const what = r.int(6);
            const words = sentence(n);
            if (what < 2) {
              typed.add(words);
              write(here, more(words));
            } else if (what === 2) {
              // A line more below a lesson that is in the book, whoever has it on the page already.
              const some = r.pick(here.year.lessons);
              write(here, (text) => (text.includes(some.body) ? (typed.add(words), text.replace(some.body, `${some.body}\n${words}`)) : text));
            } else if (what === 3) {
              if (here === adds) press(here);
            } else if (what === 4) {
              typed.add(words);
              here.change((y) => insertByNumber(y, [createNewLesson(nextNumber(y), { body: words })]));
            } else {
              const some = r.pick(here.year.lessons);
              here.change((y) => updateLessons(y, [some.id], (l) => ({ ...l, important: !l.important })));
            }
          },
        }, 40);
        const { lessons, page, whole } = agree(server, d, seed);
        const book = lessons.map((l) => l.body).join('\n');
        for (const words of typed) {
          expect(`${book}\n${page}`, `seed ${seed}`).toContain(words);
          expect(count(book, words), `seed ${seed}: ${words} twice in the book`).toBeLessThan(2);
          expect(count(page, words), `seed ${seed}: ${words} twice on the page`).toBeLessThan(2);
        }
        // An unfinished page has all lessons, each once.
        if (page) expect([whole, ...lessons.map((l) => count(page, l.body.split('\n')[0]))], `seed ${seed}`).toEqual([true, ...lessons.map(() => 1)]);
      }
    });

    it('also when lessons are taken off, changes discarded and undone, and the book is changed all the time', () => {
      for (let seed = 1; seed <= DAYS; seed++) {
        const r = seeded(seed);
        const { server, d } = share(small(), 2 + r.int(2));
        let n = 0;
        run(r, {
          all: d,
          year: (x) => (x as NewDevice).year,
          step: (x) => {
            const here = x as NewDevice;
            const { store, year } = here;
            n += 1;
            const some = r.pick(year.lessons);
            const what = r.int(14);
            const words = sentence(n);
            if (what < 3 || !some) write(here, more(words));
            else if (what < 5) write(here, (text) => text.replace(some.body, `${some.body} ${words}`));
            else if (what === 5) write(here, (text) => text.split('\n\n').filter((p) => !p.includes(some.body)).join('\n\n') || text);
            else if (what === 6) press(here);
            else if (what === 7) store.change('Discard', (y) => y, { draft: null });
            else if (what === 8) store.undo();
            else if (what === 9) store.redo();
            else if (what === 10) here.change((y) => insertByNumber(y, [createNewLesson(nextNumber(y), { body: words })]));
            else if (what === 11) here.change((y) => removeLessons(y, [some.id]));
            else if (what === 12) here.change((y) => renumber(y, [...y.lessons].sort((a, b) => (a.body < b.body ? -1 : 1)).map((l) => l.id)));
            else here.change((y) => updateLessons(y, [some.id], (l) => ({ ...l, reflection: words })));
          },
        }, 60);
        agree(server, d, seed);
      }
    });
  });
});
