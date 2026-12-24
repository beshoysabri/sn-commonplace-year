import { beforeEach, describe, expect, it, vi } from 'vitest';
import corpus from './reading/reading.corpus.json';
import { readAlike } from './compare';
import { createEmptyYear } from './data';
import { lessonsToText, lessonToText } from './lesson-text';
import { bringOnto, broughtTexts, choicesOf, followChoices, insertApart, leftAfterAdding, loadedOn, sayAdded, tidyPage, withText } from './page';
import { applyPlan, makePlan, NO_CHOICES, outcome, sayTally, tally, tickKey, type Choices, type Loaded } from './plan';
import { lessonOf } from './reading';
import { demoYear } from '../sample/demo';
import { randomYear } from '../test/randomYear';
import { seeded } from '../test/random';
import { bring, choose, lesson, says, textOf } from '../test/years';
import type { CommonplaceYear, Draft } from '../types/commonplace';

let y: CommonplaceYear;
beforeEach(() => {
  y = demoYear();
});
const button = (text: string, c = NO_CHOICES, loaded: Loaded[] = []) => sayTally(tally(makePlan(text, y, loaded, c), c));

describe('Tidy', () => {
  it('keeps the words around the list', () => {
    const text = 'Here are two from the retreat, the monk said they were his father’s:\n\n1. “Festina lente.” — Augustus\n2. Bring an umbrella for someone else.\n\nLet me know if you want more.';
    const tidy = tidyPage(text, y, [], NO_CHOICES)!;
    expect(tidy.text).toBe(
      '// Here are two from the retreat, the monk said they were his father’s:\n\n26#29\n“Festina lente.”\n— Augustus\n\n26#30\nBring an umbrella for someone else.\n\n// Let me know if you want more.',
    );
    expect(button(tidy.text)).toBe('Add 2 lessons');
    expect(makePlan(tidy.text, y).reading.leftOut.map((l) => l.s)).toEqual(makePlan(text, y).reading.leftOut.map((l) => l.s));
    // Once more changes nothing.
    expect(tidyPage(tidy.text, y, [], NO_CHOICES)!.text).toBe(tidy.text);
  });

  it('keeps the number as it was written, an emptied label, and a date it can’t read', () => {
    const loaded = bring(y, '26#03', '26#04');
    const text = textOf(y, '26#03', '26#04').replace('Themes: stillness', 'Themes:').replace(/Reflection: .*/, 'Reflection:').replace('Date: 11 Jan', 'Date: 31 Apr').replace('26#04', '26#40');
    const { text: tidy } = tidyPage(text, y, loaded, NO_CHOICES)!;
    expect(tidy).toContain('\nThemes:\n');
    expect(tidy).toContain('\nReflection:\n');
    expect(tidy).toContain('\n// “31 Apr” is not a date');
    expect(tidy).toMatch(/^26#40$/m);
    const changes = (t: string) => makePlan(t, y, loaded).items.map((i) => [i.number, i.changes, i.notes]);
    expect(changes(tidy)).toEqual(changes(text));
  });

  it('keeps the author and the year of a book', () => {
    const text = 'I went to the woods because I wished to live deliberately. — Henry David Thoreau, On Walden Pond (1854)';
    const { text: tidy } = tidyPage(text, y, [], NO_CHOICES)!;
    expect(tidy).toBe('26#29\nI went to the woods because I wished to live deliberately.\n— Henry David Thoreau, On Walden Pond (1854)');
    expect(applyPlan(y, makePlan(tidy, y)).data.references.at(-1)).toMatchObject({ title: 'On Walden Pond', author: 'Henry David Thoreau', year: 1854 });
  });

  it('a page that was divided by hand is read by its numbers afterwards', () => {
    const text = 'Happiness depends upon ourselves\nTurn your wounds into wisdom\nWe are what we repeatedly do';
    const lines = choose({ split: 'lines' });
    expect(button(text, lines)).toBe('Add 3 lessons');
    const tidy = tidyPage(text, y, [], lines)!;
    expect(tidy.choices.split).toBeUndefined();
    expect(button(tidy.text, tidy.choices)).toBe('Add 3 lessons');
  });

  it('what was left out, unticked, taken as new or answered stays so', () => {
    const text = 'Keep this one for the book.\n\nThis one is private, leave it out.\n\nLeave the last word on the table. Someone hungrier will take it tonight.\nThemes: patience\n\n“One thing.” — Nietzsche';
    const p = makePlan(text, y);
    const c = choose({
      as: { [p.items[1].key]: 'skip', [p.items[2].key]: 'new' },
      ticks: { [tickKey(p.items[2], 'themes')]: false },
      names: { [p.names[0].key]: 'Friedrich Nietzsche' },
    });
    const tidy = tidyPage(text, y, [], c)!;
    const q = makePlan(tidy.text, y, [], tidy.choices);
    expect(q.items.map((i) => outcome(i, tidy.choices))).toEqual(['add', 'none', 'add', 'add']);
    expect(applyPlan(y, q, tidy.choices).data.lessons.slice(-3).map((l) => [l.number, l.body])).toEqual(applyPlan(y, makePlan(text, y, [], c), c).data.lessons.slice(-3).map((l) => [l.number, l.body]));
    expect(q.names[0].answer).toBe('same');
  });

  it('the year at the top of a list stays', () => {
    const empty = createEmptyYear(2026);
    const { text } = tidyPage('2017|CODE\n#1\nSay the hard thing early.\n#2\nFeed them first.', empty, [], NO_CHOICES)!;
    expect(text).toBe('2017|CODE\n\n17#1\nSay the hard thing early.\n\n17#2\nFeed them first.');
    expect(makePlan(text, empty).yearFrom).toEqual({ year: 2017, theme: 'CODE', taken: true });
  });

  it('says the same as before for every list people write, or leaves the page alone', () => {
    const left: string[] = [];
    for (const { name, text } of corpus) {
      for (const year of [y, createEmptyYear(2024)]) {
        const p = makePlan(text, year);
        const tidy = tidyPage(text, year, [], NO_CHOICES);
        if (!tidy) {
          if (p.items.length > 0) left.push(name);
          continue;
        }
        const q = makePlan(tidy.text, year, [], tidy.choices);
        /** The year as it would be saved, without the ids. */
        const saved = (plan: typeof p) => {
          const { data } = applyPlan(year, plan);
          return [data.year, data.theme, data.lessons.map((l) => lessonOf(data, l.id)), data.references.map((r) => [r.title, r.author, r.year])];
        };
        expect(saved(q), name).toEqual(saved(p));
        expect(q.reading.leftOut.map((l) => l.s.trim()), name).toEqual(p.reading.leftOut.map((l) => l.s.trim()));
      }
    }
    expect(left).toEqual([]);
  });

  it('a random year on the page is already tidy', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const year = randomYear(seeded(seed));
      const text = lessonsToText(year);
      const loaded = year.lessons.map((l) => ({ id: l.id, text: lessonToText(year, l) }));
      const tidy = tidyPage(text, year, loaded, NO_CHOICES);
      if (tidy) expect(applyPlan(year, makePlan(tidy.text, year, loaded)).data, `seed ${seed}`).toBe(year);
    }
  });
});

describe('choices stay with their lesson', () => {
  const list = 'Keep this one for the book.\n\nThis one is private, leave it out.\n\nAnd keep this one as well.';
  const draftOf = (text: string, c: (p: ReturnType<typeof makePlan>) => Partial<Choices>): Draft => ({ text, choices: choose(c(makePlan(text, y))) });
  const says = (d: Draft) => sayTally(tally(makePlan(d.text, y, [], choicesOf(d)), choicesOf(d)));

  it('when a word of it is corrected, letter by letter', () => {
    let d = draftOf(list, (p) => ({ as: { [p.items[1].key]: 'skip' } }));
    expect(says(d)).toBe('Add 2 lessons');
    for (const text of ['This one is v private', 'This one is ver private', 'This one is very private']) {
      d = withText(d, list.replace('This one is private', text), y);
      expect(says(d), text).toBe('Add 2 lessons');
    }
    // Something else is written above it and below it.
    d = withText(d, `First of all, this.\n\n${d.text}\n\nAnd last of all, that.`, y);
    expect(says(d)).toBe('Add 4 lessons');
  });

  it('when it is divided, with the larger part', () => {
    const d = withText(draftOf(list, (p) => ({ as: { [p.items[1].key]: 'skip' } })), list.replace('private, leave', 'private.\n\nLeave'), y);
    expect(says(d)).toBe('Add 3 lessons');
  });

  it('when something new is written right in front of it, letter by letter', () => {
    const type = (d: Draft, at: number, typed: string) => [...typed].reduce((now, c, i) => withText(now, now.text.slice(0, at + i) + c + now.text.slice(at + i), y), d);
    let d = draftOf(list, (p) => ({ as: { [p.items[1].key]: 'skip' } }));
    for (const thought of ['A new one.', 'A new thought, and quite a long one, about bread and salt.', 'A thought that is so long that its first sixty letters are over before he is anywhere near the end of it.']) {
      d = type(d, d.text.indexOf('This one'), `${thought}\n\n`);
      const p = makePlan(d.text, y, [], choicesOf(d));
      expect(p.items.filter((i) => choicesOf(d).as[i.key] === 'skip').map((i) => i.read.body), thought).toEqual(['This one is private, leave it out.']);
    }
    expect(says(d)).toBe('Add 5 lessons');
    // The same with numbers, where the first digits make one lesson of it and the one above.
    const numbered = '26#30\nWater the plants before the sun is on them, he said, and close the gate.\n\n26#31\nThis one is private.';
    d = draftOf(numbered, (p) => ({ as: { [p.items[1].key]: 'skip' } }));
    d = type(d, numbered.indexOf('26#31'), '26#32\nA new thought.\n\n');
    expect(makePlan(d.text, y, [], choicesOf(d)).items.map((i) => [i.read.body.slice(0, 9), choicesOf(d).as[i.key] === 'skip'])).toEqual([['Water the', false], ['A new tho', false], ['This one ', true]]);
  });

  it('and writing elsewhere on a long page doesn’t have to find out', () => {
    const d = draftOf(`${list}\n\nOne more.\n\nAnd the last one of them.`, (p) => ({ as: { [p.items[1].key]: 'skip' } }));
    const far = withText(d, d.text.replace('the last one', 'the very last one'), y);
    expect(far.choices).toBe(d.choices);
    const near = withText(far, far.text.replace('This one is private', 'This is private'), y);
    expect(near.choices).not.toBe(d.choices);
    expect(says(near)).toBe('Add 4 lessons');
  });

  it('ticks and number too', () => {
    const text = '26#23\nAnswer the message you have been avoiding before you open a new one.\n— Seneca\nThemes: work';
    let d = draftOf(text, (p) => ({ ticks: { [tickKey(p.items[0], 'who')]: false } }));
    d = withText(d, text.replace('before you open', 'before opening'), y);
    const p = makePlan(d.text, y, [], choicesOf(d));
    expect(p.items[0].changes.map((c) => [c.field, choicesOf(d).ticks[tickKey(p.items[0], c.field)] ?? c.on])).toEqual([['body', true], ['who', false], ['themes', true]]);
  });

  it('a division chosen for one list is not kept for the next', () => {
    const d: Draft = { text: 'One line\nAnother line', choices: choose({ split: 'lines' }) };
    expect(choicesOf(withText(d, 'One line\nAnother line here', y)).split).toBe('lines');
    const next = withText(d, '26#29\nSomething with a number.\n— Seneca', y);
    expect(choicesOf(next).split).toBeUndefined();
    expect(says(next)).toBe('Add 1 lesson');
  });

  it('a whole page pasted over the old one keeps what was decided about the lessons that are on both', () => {
    const d = draftOf(list, (p) => ({ as: { [p.items[1].key]: 'skip' } }));
    expect(says(withText(d, 'Something new on top!\n\nThis one is private, leave it out.\n\nAnd a new end?', y))).toBe('Add 2 lessons');
  });

  it('follows nothing that isn’t there', () => {
    const c = choose({ as: { a: 'skip' } });
    expect(followChoices(c, [{ key: 'a', text: 'One' }], [])).toBe(c);
    expect(followChoices(NO_CHOICES, [], [{ key: 'b', text: 'Two' }])).toBe(NO_CHOICES);
  });
});

it('what he writes is kept, whatever becomes of his choices', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const draft: Draft = { text: 'One thing.\n\nAnother.', choices: choose({ as: { '~onething': 'skip' } }) };
  expect(withText(draft, 'One thing.\n\nAnother one.', {} as CommonplaceYear)).toEqual({ ...draft, text: 'One thing.\n\nAnother one.' });
  vi.restoreAllMocks();
});

describe('after adding', () => {
  it('a lesson that was left out stays with what stood above it', () => {
    const text = 'From: Walden\nWho: Henry David Thoreau\nThemes: simplicity\n\nThings do not change; we change.\n\nTo affect the quality of the day, that is the highest of arts.';
    const p = makePlan(text, y);
    const c = choose({ as: { [p.items[1].key]: 'skip' } });
    const plan = makePlan(text, y, [], c);
    const draft = leftAfterAdding({ text }, plan, c, y);
    expect(draft!.text).toBe('#\nTo affect the quality of the day, that is the highest of arts.\n— Henry David Thoreau\nThemes: simplicity\nFrom: Walden');
    expect(sayAdded(applyPlan(y, plan, c), plan, c)).toBe('1 lesson added. 1 lesson left on the page.');
    expect(makePlan(draft!.text, y).items[0].read).toMatchObject({ who: ['Henry David Thoreau'], themes: ['simplicity'], from: [{ title: 'Walden' }] });
    // It was left out for a reason, and the next "Add" must not take it either.
    const after = applyPlan(y, plan, c).data;
    expect(sayTally(tally(makePlan(draft!.text, after, [], choicesOf(draft)), choicesOf(draft)))).toBe('Nothing to add');
  });

  it('what waits for a tick or an answer stays too, and is offered again as it was', () => {
    const then = new Map<string, string>();
    const { draft } = bringOnto(null, y, [lesson(y, '26#06'), lesson(y, '26#20')], then);
    const loaded = (d: typeof draft) => loadedOn(d, y, then);
    const text = draft.text.replace('by detail.', 'by detail. Simplify.').replace(/(No man is an island, entire of itself)[^\n]*/, '$1.');
    const plan = makePlan(text, y, loaded(draft));
    const applied = applyPlan(y, plan);
    expect(sayAdded(applied, plan, NO_CHOICES)).toBe('1 changed. 1 lesson left on the page.');
    const left = leftAfterAdding({ ...draft, text }, plan, NO_CHOICES, y)!;
    expect(left.text).toMatch(/^26#20\nNo man is an island, entire of itself\.\n/);
    expect(makePlan(left.text, applied.data, loadedOn(left, applied.data, then), choicesOf(left)).items[0].changes).toMatchObject([{ field: 'body', on: false, why: 'Much shorter than the lesson' }]);
    // Said to be left as it is: then it is gone.
    const no = choose({ ticks: { [tickKey(plan.items[1], 'body')]: false } });
    expect(leftAfterAdding({ ...draft, text }, makePlan(text, y, loaded(draft), no), no, y)).toBeNull();
  });

  it('the same quote once more with something else about it stays, and one that says nothing more does not', () => {
    const quote = '“Know thyself.” — Pausanias';
    const twice = makePlan(`${quote}\n\n${quote}\nReflection: Written on the train.`, y);
    expect(sayAdded(applyPlan(y, twice), twice, NO_CHOICES)).toBe('1 lesson added. 1 lesson left on the page.');
    expect(leftAfterAdding(null, twice, NO_CHOICES, y)!.text).toContain('Reflection: Written on the train.');
    expect(leftAfterAdding(null, makePlan(`${quote}\n\n${quote}`, y), NO_CHOICES, y)).toBeNull();
  });

  it('nothing else stays, and what belonged to no lesson is named', () => {
    const text = 'Sure! Here are two quotes on patience:\n\n1. **Seneca**: "While we are postponing, life speeds by."\n2. **Epictetus**: "No great thing is created suddenly."\n\nWould you like more in the same spirit?';
    const plan = makePlan(text, y);
    expect(leftAfterAdding({ text }, plan, NO_CHOICES, y)).toBeNull();
    expect(sayAdded(applyPlan(y, plan), plan, NO_CHOICES)).toBe('2 lessons added. 2 lines that belonged to no lesson are gone.');
  });

  it('a note to himself under a lesson is one of those lines, unless its lesson stays', () => {
    const text = '26#30\nBring an umbrella.\n// ask mother who said it\n\n26#31\nKnow thyself.\n// Delphi?';
    const p = makePlan(text, y);
    expect(sayAdded(applyPlan(y, p), p, NO_CHOICES)).toBe('2 lessons added. 2 lines that belonged to no lesson are gone.');
    const c = choose({ as: { [p.items[1].key]: 'skip' } });
    const q = makePlan(text, y, [], c);
    expect(sayAdded(applyPlan(y, q, c), q, c)).toBe('1 lesson added. 1 lesson left on the page. A line that belonged to no lesson is gone.');
    expect(leftAfterAdding({ text }, q, c, y)!.text).toBe('26#31\nKnow thyself.\n// Delphi?');
  });

  it('a lesson of the book that was left out is still one that was brought in', () => {
    const then = new Map<string, string>();
    const { draft } = bringOnto(null, y, [lesson(y, '26#04'), lesson(y, '26#23')], then);
    const text = draft.text.replace('the message', 'the letter').replace('26#04', '26#04 ★');
    const p = makePlan(text, y, loadedOn(draft, y, then));
    const c = choose({ as: { [p.items[1].key]: 'skip' } });
    const left = leftAfterAdding({ ...draft, text }, makePlan(text, y, loadedOn(draft, y, then), c), c, y)!;
    expect(left.loaded).toEqual(['26#23']);
    expect(left.text).toMatch(/^26#23\nAnswer the letter/);
  });
});

describe('Edit as text', () => {
  const then = new Map<string, string>();
  beforeEach(() => then.clear());

  it('puts lessons below what is there, each once', () => {
    const one = bringOnto({ text: '26#30\nHalf a thought' }, y, [lesson(y, '26#04')], then);
    expect(one.draft.text).toBe(`26#30\nHalf a thought\n\n${textOf(y, '26#04')}`);
    expect([one.put, one.line]).toEqual([1, 3]);
    const two = bringOnto(one.draft, y, [lesson(y, '26#04'), lesson(y, '26#06')], then);
    expect(two.draft.text).toBe(`26#30\nHalf a thought\n\n${textOf(y, '26#04')}\n\n${textOf(y, '26#06')}`);
    expect(two.draft.loaded).toEqual(['26#04', '26#06']);
    expect(two.put).toBe(1);
  });

  it('what stood on the page is read as before: quotes without numbers, and what stands above them', () => {
    const pages = [
      'Leave the lamp on for the others.\n— Kabir\n\nAsk the second question, and then wait.\n— Rumi',
      'From: Walden\nWho: Henry David Thoreau\nThemes: simplicity\n\nOur days are frittered away.\n\nThings do not change; we change.',
      '- Festina lente.\n- Know thyself.',
    ];
    for (const text of pages) {
      then.clear();
      const was = makePlan(text, y).items.map((i) => i.read);
      expect(was).toHaveLength(2);
      const { draft } = bringOnto({ text }, y, [lesson(y, '26#17')], then);
      const p = makePlan(draft.text, y, loadedOn(draft, y, then), choicesOf(draft));
      expect(p.items).toHaveLength(3);
      was.forEach((r, i) => expect(readAlike(p.items[i].read, r, 2026), draft.text).toBe(true));
      expect(p.items[2]).toMatchObject({ kind: 'same', number: '26#17' });
      // A star for the one that was brought in, and all three are taken.
      const starred = draft.text.replace('26#17', '26#17 ★');
      const { data, added, changed } = applyPlan(y, makePlan(starred, y, loadedOn({ ...draft, text: starred }, y, then)));
      expect([added.length, changed.length]).toEqual([2, 1]);
      expect(says(data, '26#17')).toEqual({ ...says(y, '26#17'), important: true });
    }
  });

  it('a lesson that is left alone stays whole, however the page is divided', () => {
    const book = { ...y, lessons: y.lessons.map((l) => (l.number === '26#05' ? { ...l, reflection: 'A talk worth hearing again.\n\nhttps://example.com/two' } : l)) };
    const { draft } = bringOnto({ text: 'One thing.\nAnother thing.' }, book, [lesson(book, '26#05'), lesson(book, '26#17')], then);
    for (const split of [undefined, 'lines', 'paragraphs'] as const) {
      const choices = choose(split ? { split } : {});
      const p = makePlan(draft.text, book, loadedOn(draft, book, then), choices);
      expect(p.items.filter((i) => i.lesson).map((i) => [i.number, i.kind]), split).toEqual([['26#05', 'same'], ['26#17', 'same']]);
      expect(applyPlan(book, p, choices).changed).toEqual([]);
      expect(tidyPage(draft.text, book, loadedOn(draft, book, then), choices)!.text).toContain(textOf(book, '26#05', '26#17'));
    }
    // He goes on writing in it: now it is what the page says.
    const more = draft.text.replace('example.com/two', 'example.com/two\nand its slides');
    expect(makePlan(more, book, loadedOn({ ...draft, text: more }, book, then)).items.find((i) => i.number === '26#05')!.changes).toMatchObject([{ field: 'reflection', on: true }]);
  });

  it('labels on top of the page say nothing about a lesson that is brought in', () => {
    const top = 'From: Walden\nWho: Henry David Thoreau\nThemes: simplicity\n\n';
    const { draft } = bringOnto({ text: `${top}Things do not change; we change.` }, y, [lesson(y, '26#23')], then);
    for (const text of [draft.text, `${top}${textOf(y, '26#23')}\n\n26#29\nThings do not change; we change.`]) {
      const page = text.replace('avoiding before', 'avoiding, before');
      const p = makePlan(page, y, loadedOn({ ...draft, text: page }, y, then));
      const item = p.items.find((i) => i.lesson?.number === '26#23')!;
      expect(item.changes.map((c) => c.field)).toEqual(['body']);
      expect(p.items.find((i) => i.kind === 'new')!.read).toMatchObject({ who: ['Henry David Thoreau'], themes: ['simplicity'] });
      // Nor does Tidy write them under it.
      const tidy = tidyPage(page, y, loadedOn({ ...draft, text: page }, y, then), NO_CHOICES)!;
      expect(tidy.text.split(/\n\n/).find((l) => l.startsWith('26#23'))).toBe(textOf(y, '26#23').replace('avoiding before', 'avoiding, before'));
    }
  });

  it('brings back a lesson that was taken off the page', () => {
    const { draft } = bringOnto(null, y, [lesson(y, '26#04'), lesson(y, '26#06')], then);
    const off = { ...draft, text: draft.text.split('\n\n')[0] };
    const again = bringOnto(off, y, [lesson(y, '26#06')], then);
    expect(again.draft.text).toBe(draft.text);
    expect(makePlan(again.draft.text, y, loadedOn(again.draft, y, then)).gone).toEqual([]);
  });

  it('brings an old copy he did not touch up to date, and leaves one he wrote in', () => {
    const { draft } = bringOnto(null, y, [lesson(y, '26#22'), lesson(y, '26#23'), lesson(y, '26#24')], then);
    const now = { ...y, lessons: y.lessons.map((l) => (l.number === '26#23' ? { ...l, body: `${l.body} Kindly.` } : l)) };
    const again = bringOnto(draft, now, [lesson(now, '26#23')], then);
    expect(again.draft.text).toBe(textOf(now, '26#22', '26#23', '26#24'));
    expect(again.put).toBe(1);
    const p = makePlan(again.draft.text, now, loadedOn(again.draft, now, then));
    expect(p.items.every((i) => i.kind === 'same')).toBe(true);

    then.clear();
    const mine = bringOnto(null, y, [lesson(y, '26#23')], then).draft;
    const wrote = { ...mine, text: mine.text.replace('the message', 'the letter') };
    const kept = bringOnto(wrote, now, [lesson(now, '26#23')], then);
    expect(kept.draft.text).toBe(wrote.text);
    expect(kept.put).toBe(0);
    expect(makePlan(kept.draft.text, now, loadedOn(kept.draft, now, then)).items[0].changes).toMatchObject([{ field: 'body', on: false, why: 'The book has changed since' }]);
  });

  it('knows a lesson that got another number in the Table', () => {
    const { draft } = bringOnto(null, y, [lesson(y, '26#28')], then);
    const now = { ...y, lessons: y.lessons.map((l) => (l.number === '26#28' ? { ...l, number: '26#40' } : l)) };
    const loaded = loadedOn(draft, now, then);
    expect(loaded.map((l) => l.id)).toEqual([lesson(now, '26#40').id]);
    expect(makePlan(draft.text, now, loaded)).toMatchObject({ gone: [], items: [{ kind: 'same' }] });
    // Also when hardly a word of it is left on the page.
    const text = '26#28\nGive the bread away while it is warm.';
    expect(makePlan(text, now, loadedOn({ ...draft, text }, now, then)).items[0]).toMatchObject({ kind: 'changed', number: '26#40', lesson: { number: '26#40' } });
  });

  it('after the note was opened again, says when a lesson has moved on', () => {
    const { draft } = bringOnto(null, y, [lesson(y, '26#23')], then);
    const later = new Date(Date.now() + 60_000).toISOString();
    const now = { ...y, lessons: y.lessons.map((l) => (l.number === '26#23' ? { ...l, body: `${l.body} Kindly.`, updatedAt: later } : l)) };
    expect(loadedOn(draft, now, new Map())).toMatchObject([{ movedOn: true }]);
    expect(makePlan(draft.text, now, loadedOn(draft, now, new Map())).items[0].changes).toMatchObject([{ on: false, why: 'Changed on another device since' }]);
  });

  it('each page knows how its own lessons looked: one that comes back with Undo takes nothing back', () => {
    const first = bringOnto(null, y, [lesson(y, '26#23')], new Map()).draft;
    const now = { ...y, lessons: y.lessons.map((l) => (l.number === '26#23' ? { ...l, body: `${l.body} Kindly.` } : l)) };
    const second = bringOnto(first, now, [lesson(now, '26#23'), lesson(now, '26#24')], broughtTexts(first)).draft;
    expect(second.text).toContain('Kindly.');
    for (const page of [first, second]) expect(makePlan(page.text, now, loadedOn(page, now, broughtTexts(page))).items.map((i) => i.kind)).toEqual(page === first ? ['same'] : ['same', 'same']);
    // Of a page from the note, or from another device, nothing is known but its numbers.
    expect(broughtTexts({ loaded: [...second.loaded!] }).size + broughtTexts(null).size).toBe(0);
  });

  it('nor is that forgotten when more lessons are brought in, or the same one again', () => {
    const { draft } = bringOnto(null, y, [lesson(y, '26#23')], new Map());
    const later = new Date(Date.now() + 60_000).toISOString();
    const now = { ...y, lessons: y.lessons.map((l) => (l.number === '26#23' ? { ...l, body: `${l.body} Kindly.`, updatedAt: later } : l)) };
    for (const more of [[lesson(now, '26#23')], [lesson(now, '26#23'), lesson(now, '26#24')], now.lessons]) {
      const then = new Map<string, string>();
      const next = bringOnto(draft, now, more, then).draft;
      const [item] = makePlan(next.text, now, loadedOn(next, now, then)).items;
      expect(item).toMatchObject({ number: '26#23', changes: [{ field: 'body', on: false, why: 'Changed on another device since' }] });
      expect(next.loaded!.filter((n) => n === '26#23')).toHaveLength(1);
    }
  });
});

describe('a page of lessons that were brought in, when the book has moved on and the note was opened again', () => {
  const later = new Date(Date.now() + 60_000).toISOString();
  const number = (book: CommonplaceYear, from: number, by: number): CommonplaceYear => ({
    ...book,
    lessons: book.lessons.map((l) => (Number(l.number.slice(3)) >= from ? { ...l, number: `26#${String(Number(l.number.slice(3)) + by).padStart(2, '0')}`, updatedAt: later } : l)),
  });
  const open = (book: CommonplaceYear, now: CommonplaceYear, change: (t: string) => string, ...numbers: string[]) => {
    const { draft } = bringOnto(null, book, numbers.map((n) => lesson(book, n)), new Map());
    const text = change(draft.text);
    return makePlan(text, now, loadedOn({ ...draft, text }, now, new Map()));
  };
  const ticked = (p: ReturnType<typeof makePlan>) => sayTally(tally(p, NO_CHOICES));

  it('a number it got in the Table is not taken back', () => {
    const now = number(y, 28, 12);
    expect(open(y, now, (t) => t, '26#28')).toMatchObject({ gone: [], items: [{ kind: 'same', number: '26#40', changes: [] }] });
    // What he did write on the page is offered, without the number.
    expect(open(y, now, (t) => t.replace('will take it', 'will be glad to take it'), '26#28').items[0].changes.map((c) => c.field)).toEqual(['body']);
    // Where it could also be another lesson, it is asked about; nobody says that it was deleted.
    expect(open(y, now, (t) => t.replace('the last word', 'the last loaf'), '26#28').items[0]).toMatchObject({ kind: 'new', like: { number: '26#40' }, notes: [] });
  });

  it('nor when all of them moved on by one, and none of the others is called missing', () => {
    const p = open(y, number(y, 5, 1), (t) => t, '26#05', '26#06');
    expect(ticked(p)).toBe('Nothing to add');
    expect(p.items.map((i) => i.number)).toEqual(['26#06', '26#07']);
    expect(p.gone).toEqual([]);
  });

  it('a number he changed on the page is offered, ticked when nothing else happened', () => {
    expect(open(y, y, (t) => t.replace('26#28', '26#40'), '26#28').items[0].changes).toMatchObject([{ field: 'number', after: '26#40', on: true }]);
    const now = { ...y, lessons: y.lessons.map((l) => (l.number === '26#28' ? { ...l, reflection: 'From the phone.', updatedAt: later } : l)) };
    expect(open(y, now, (t) => t.replace('26#28', '26#40'), '26#28').items[0].changes).toMatchObject([
      { field: 'number', on: false, why: 'Changed on another device since' },
      { field: 'reflection', on: false, why: 'No longer on the page' },
    ]);
  });
});

describe('a lesson that was deleted from the book while it stands on the page', () => {
  const without = (n: string): CommonplaceYear => ({ ...y, lessons: y.lessons.filter((l) => l.number !== n) });
  const then = new Map<string, string>();
  beforeEach(() => then.clear());

  it('is not brought back by itself', () => {
    const { draft } = bringOnto(null, y, [lesson(y, '26#22'), lesson(y, '26#23')], then);
    const now = without('26#23');
    const loaded = loadedOn(draft, now, then);
    const p = makePlan(draft.text, now, loaded);
    expect(p.items[1]).toMatchObject({ kind: 'new', deleted: true, notes: [] });
    expect(sayTally(tally(p, NO_CHOICES))).toBe('Nothing to add');
    const take = choose({ as: { [p.items[1].key]: 'new' } });
    const { data } = applyPlan(now, makePlan(draft.text, now, loaded, take), take);
    expect(says(data, '26#23')).toEqual(says(y, '26#23'));
    // Another lesson that is brought in meanwhile changes nothing about that.
    const more = bringOnto(draft, now, [lesson(now, '26#04')], then);
    expect(makePlan(more.draft.text, now, loadedOn(more.draft, now, then)).items.map((i) => [i.number, i.deleted])).toEqual([['26#22', false], ['26#23', true], ['26#04', false]]);
  });

  it('is offered, with a word about it, when he wrote in it, or when nobody knows', () => {
    const { draft } = bringOnto(null, y, [lesson(y, '26#23')], then);
    const now = without('26#23');
    const text = draft.text.replace('the message', 'the letter');
    for (const [page, known] of [[text, then], [draft.text, new Map<string, string>()]] as const) {
      const p = makePlan(page, now, loadedOn({ ...draft, text: page }, now, known));
      expect(p.items[0]).toMatchObject({ kind: 'new', number: '26#23', deleted: false, notes: ['It was deleted from the book since'] });
      expect(sayTally(tally(p, NO_CHOICES))).toBe('Add 1 lesson');
    }
  });

  it('is never taken for the one that has its number now', () => {
    const { draft } = bringOnto(null, y, [lesson(y, '26#23')], then);
    const now = { ...without('26#23'), lessons: without('26#23').lessons.map((l) => (l.number === '26#24' ? { ...l, number: '26#23' } : l)) };
    const p = makePlan(draft.text, now, loadedOn(draft, now, then));
    expect(p.items[0]).toMatchObject({ kind: 'new', lesson: null, deleted: true });
    expect(p.gone).toEqual([]);
  });
});

describe('cells put in at the caret', () => {
  it.each([
    ['at the end of a line', 'One.|', 'One.\n\nX|'],
    ['on the line below', 'One.\n|', 'One.\n\nX|'],
    ['after a blank line', 'One.\n\n|', 'One.\n\nX|'],
    ['between two lessons', 'One.\n\n|Two.', 'One.\n\nX|\n\nTwo.'],
    ['in front of one', '|Two.', 'X|\n\nTwo.'],
    ['on a blank line between', 'One.\n|\nTwo.', 'One.\n\nX|\n\nTwo.'],
    ['on an empty page', '|', 'X|'],
  ])('%s', (_, before, after) => {
    const at = before.indexOf('|');
    const text = before.replace('|', '');
    const r = insertApart(text, at, at, 'X');
    expect(`${r.text.slice(0, r.caret)}|${r.text.slice(r.caret)}`).toBe(after);
  });
});
