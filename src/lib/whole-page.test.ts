import { describe, expect, it } from 'vitest';
import { readChoices, writeChoices } from './choices';
import { createEmptyYear, createNewLesson } from './data';
import { insertByNumber } from './numbering';
import { removeLessons, updateLessons } from './ops';
import { bringOnto, withText } from './page';
import { applyPlan, makePlan, NO_CHOICES, sayTally, tally, toCheck, type Choices } from './plan';
import corpus from './reading/reading.corpus.json';
import { addBelow, bringBack, completePage, followBook, isOutOfOrder, listOn, loadedOnWhole, mergeWhole, nextOnPage, numberBelow, planWhole, putBack, putList, restingPage, samePage, sayPut, saysTheYear, startPage, typedOn, waitsAt, wholeAfterAdding, withAllLessons, withNext, withoutWaiting, writtenOn } from './whole-page';
import { lessonOf } from './reading';
import { foldPage, unfoldPage, yearPage } from './year-page';
import { demoYear } from '../sample/demo';
import { lesson, says } from '../test/years';
import type { CommonplaceYear, Draft, Lesson } from '../types/commonplace';

const LIST = `26#1 ★
Who does not thank for little will not thank for much.
— Estonian Proverb

26#2
Simplicity, simplicity, simplicity!
— Henry David Thoreau
Themes: simplicity

26#3
Answer the message you have been avoiding.`;

function yearOf(text: string): CommonplaceYear {
  const empty = createEmptyYear(2026);
  return applyPlan(empty, makePlan(text, empty)).data;
}
const YEAR = yearOf(LIST);

/** He writes on the page. */
const write = (y: CommonplaceYear, change: (text: string) => string, from: Draft = startPage(y)) => withText(from, change(from.text), y);
const planOf = (d: Draft, y: CommonplaceYear) => planWhole(d.text, y, loadedOnWhole(d, y), { ...NO_CHOICES, ...d.choices } as Choices);
const button = (d: Draft, y: CommonplaceYear) => sayTally(tally(planOf(d, y), { ...NO_CHOICES, ...d.choices } as Choices));
const edit = (y: CommonplaceYear, number: string, patch: Partial<Lesson>) => updateLessons(y, [lesson(y, number).id], (l) => ({ ...l, ...patch }));
const add = (y: CommonplaceYear, number: string, body: string) => insertByNumber(y, [createNewLesson(number, { body })]);
const drop = (y: CommonplaceYear, number: string) => removeLessons(y, [lesson(y, number).id]);
const NEW = '\n\n26#4\nBread is a slow teacher.';

describe('the page at rest', () => {
  it('is the year, and below it the next number waits', () => {
    expect(restingPage(YEAR)).toBe(`${LIST}\n\n26#4\n`);
    expect(saysTheYear(restingPage(YEAR), YEAR)).toBe(true);
    expect(saysTheYear(`${LIST}\n`, YEAR)).toBe(true);
    expect(saysTheYear(`${LIST}\n\n\n\n26#9 \n\n`, YEAR)).toBe(true);
    expect(saysTheYear(LIST.replace('little', 'less'), YEAR)).toBe(false);
    expect(saysTheYear(LIST.slice(0, LIST.indexOf('26#3')), YEAR)).toBe(false);
  });

  it('only leaves room where lessons are not numbered by themselves, in a locked note not even that', () => {
    expect(restingPage({ ...YEAR, settings: { ...YEAR.settings, autoNumber: false } })).toBe(`${LIST}\n\n`);
    expect(restingPage(YEAR, true)).toBe(LIST);
    expect(restingPage(createEmptyYear(2026))).toBe('');
  });

  it('writes the numbers as the year does', () => {
    const old = { ...YEAR, lessons: YEAR.lessons.map((l) => ({ ...l, number: l.number.replace('#', '#0') })) };
    expect(restingPage(old)).toMatch(/\n\n26#04\n$/);
  });
});

describe('a number that waits', () => {
  it('is no lesson yet, and nothing to look at', () => {
    const page = write(YEAR, (t) => `${t}${NEW}\n\n26#5\n`);
    expect(button(page, YEAR)).toBe('Add 1 lesson');
    expect(toCheck(planOf(page, YEAR), NO_CHOICES)).toEqual([]);
    expect(withoutWaiting(page.text, YEAR)).toBe(`${LIST}${NEW}\n\n`);
  });

  it('is only one that the book does not have, alone on the last line', () => {
    const cut = (text: string) => withoutWaiting(text, YEAR);
    expect(cut(`${LIST}\n\n26#4 ★`)).toBe(`${LIST}\n\n`);
    for (const end of ['26#3', '26#4 A title', '#', '4', '- 26#4', 'See 26#4']) expect(cut(`${LIST}\n\n${end}`)).toBe(`${LIST}\n\n${end}`);
    expect(waitsAt(`${LIST}\n\n26#4\n`, YEAR)).toBe(LIST.length + 2);
    expect(waitsAt(LIST, YEAR)).toBe(-1);
  });

  it('comes with a second Enter, below the words of the last lesson and nowhere else', () => {
    const at = (text: string, behind = '') => numberBelow(text + behind, text.length, YEAR);
    expect(at(`${LIST}\n`)).toBe('26#4');
    expect(at(`${LIST}${NEW}\n`)).toBe('26#5');
    expect(at(`${LIST}${NEW}\n— Somebody\n`, '\n  \n')).toBe('26#5');
    // Not at the end of a line, not twice, not without words, not in the middle.
    expect(at(LIST)).toBeNull();
    expect(at(`${LIST}\n\n`)).toBeNull();
    expect(at(`${LIST}\n\n26#4\n`)).toBeNull();
    expect(at(`${LIST}\n`, '\n26#4\nBread.')).toBeNull();
    // Another list on an empty page goes on in its own way.
    for (const list of ['1. One.\n', '#1\nOne.\n', '24#1\nOne.\n', 'Only words.\n', '']) expect(at(list)).toBeNull();
    expect(numberBelow(`${LIST}\n`, LIST.length + 1, { ...YEAR, settings: { ...YEAR.settings, autoNumber: false } })).toBeNull();
  });

  it('counts on from what is on the page', () => {
    expect(nextOnPage(`${LIST}\n\n26#7\nSeven.\n\n24#30\nAn old one.\n\nI read 26#50 today.`, YEAR)).toBe('26#8');
    expect(withNext(`${LIST}${NEW}`, YEAR)).toBe(`${LIST}${NEW}\n\n26#5\n`);
    expect(withNext(`${LIST}${NEW}\n\n26#5\n`, YEAR)).toBe(`${LIST}${NEW}\n\n26#5\n`);
    expect(withNext('', createEmptyYear(2026))).toBe('26#1\n');
  });
});

describe('what he does to the page', () => {
  it('a word changed, a lesson more, one taken off', () => {
    expect(button(write(YEAR, (t) => t.replace('little', 'less')), YEAR)).toBe('Change 1 lesson');
    expect(button(write(YEAR, (t) => t + NEW), YEAR)).toBe('Add 1 lesson');
    expect(button(write(YEAR, (t) => t.replace('little', 'less') + NEW), YEAR)).toBe('Add 1 and change 1');
    const off = write(YEAR, (t) => t.slice(0, t.indexOf('26#3')));
    expect(button(off, YEAR)).toBe('Nothing to add');
    expect(planOf(off, YEAR).gone.map((l) => l.number)).toEqual(['26#3']);
  });

  it('a label or a name that he puts below a lesson belongs to it, also after a blank line', () => {
    const page = write(YEAR, (t) => t.replace('— Estonian Proverb', '— Estonian Proverb\n\nReflection: I say it too seldom.').replace('avoiding.', 'avoiding.\n\n— Seneca'));
    expect(button(page, YEAR)).toBe('Change 2 lessons');
    expect(planOf(page, YEAR).items.map((i) => [i.number, ...i.changes.map((c) => c.field)])).toEqual([['26#1', 'reflection'], ['26#2'], ['26#3', 'who']]);
  });

  it('a text without a number is a lesson of its own, and it is said where it stands', () => {
    const page = write(YEAR, (t) => t.replace('— Estonian Proverb', '— Estonian Proverb\n\nBread is a slow teacher.'));
    expect(button(page, YEAR)).toBe('Add 1 lesson');
    expect(planOf(page, YEAR).items[1]).toMatchObject({ kind: 'new', number: '26#4', notes: ['It stands below 26#1 without a number'] });
    // With a name or a sign of its own there is no doubt.
    const named = write(YEAR, (t) => `${t}\n\n“Festina lente.” — Augustus`);
    expect(planOf(named, YEAR).items.at(-1)).toMatchObject({ kind: 'new', notes: [] });
  });

  it('is kept in the note, and is the same page the next time', () => {
    const page = write(YEAR, (t) => `${t.replace('little', 'less')}${NEW}\n\n26#5\n`);
    const kept = foldPage(page, YEAR);
    expect(kept.text).toBe('26#1 ★\nWho does not thank for less will not thank for much.\n— Estonian Proverb\n\n// = 26#2 … 26#3\n\n26#4\nBread is a slow teacher.\n\n26#5\n');
    const back = completePage(unfoldPage({ ...kept, loaded: [...kept.loaded!] }, YEAR), YEAR);
    expect(back).toEqual(page);
    expect(button(back, YEAR)).toBe('Add 1 and change 1');
  });
});

describe('what stands between lessons he left alone is read by itself', () => {
  const SIX = yearOf(`${LIST}

26#4
Bread is a slow teacher.

26#5
Well begun is half done.
— Aristotle

26#6
Every river begins small.`);
  const FAR = '\n\nI keep my notes in one place.';
  const changes = (d: Draft, y: CommonplaceYear) => planOf(d, y).items.filter((i) => i.kind !== 'same').map((i) => [i.number, i.kind, ...i.changes.map((c) => `${c.field}: ${c.after}`)]);

  it('a thought without a number goes to no lesson further up that he has changed', () => {
    const page = write(SIX, (t) => t.replace('message', 'letter').replace('— Aristotle', `— Aristotle${FAR}`));
    expect(changes(page, SIX)).toEqual([['26#3', 'changed', 'body: Answer the letter you have been avoiding.'], ['26#7', 'new']]);
    expect(planOf(page, SIX).items.at(-2)).toMatchObject({ kind: 'new', notes: ['It stands below 26#5 without a number'] });
  });

  it('and no lesson between the two is on the page twice once the book has changed', () => {
    const page = write(SIX, (t) => t.replace('little', 'less').replace('slow teacher.', `slow teacher.${FAR}`));
    const later = edit(SIX, '26#3', { body: 'Answer the message you have been avoiding. Today, before noon.' });
    const next = followBook(page, SIX, later)!;
    expect(next.text).toBe(page.text.replace('avoiding.', 'avoiding. Today, before noon.'));
    expect(button(next, later)).toBe('Add 1 and change 1');
    const { data } = applyPlan(later, planOf(next, later), NO_CHOICES);
    expect(data.lessons.map((l) => l.body)).toContain('Answer the message you have been avoiding. Today, before noon.');
    expect(data.lessons.at(-1)!.body).toBe('I keep my notes in one place.');
  });

  it('a hashtag, a label or a day belongs to the lesson right above it', () => {
    const below = (line: string) => changes(write(SIX, (t) => t.replace('message', 'letter').replace('— Aristotle', `— Aristotle\n\n${line}`)), SIX)[1];
    expect(below('#courage')).toEqual(['26#5', 'changed', 'themes: courage']);
    expect(below('Date: 12 Mar')).toEqual(['26#5', 'changed', 'date: 12 Mar']);
    expect(below('12 March')).toEqual(['26#5', 'changed', 'date: 12 Mar']);
  });

  it('but not one that stands above a new lesson: that may be a heading', () => {
    for (const line of ['24 Dec', '#courage']) {
      const page = write(SIX, (t) => t.replace('— Aristotle', `— Aristotle\n\n${line}\n\n26#7\nThe sea refuses no river.`));
      expect(changes(page, SIX)).toEqual([['26#7', 'new']]);
      expect(planOf(page, SIX).reading.leftOut.map((l) => l.s)).toEqual([line]);
    }
  });

  it('and it is his also when the lesson below is corrected as well', () => {
    for (const [line, change] of [['24 Dec', 'date: 24 Dec'], ['#courage', 'themes: courage'], ['#courage #luck', 'themes: courage, luck']]) {
      const page = write(SIX, (t) => t.replace('— Aristotle', `— Aristotle\n\n${line}`).replace('26#6\n', '26#6\nFor once: '));
      expect(changes(page, SIX).map(([number, kind, what]) => [number, kind, number === '26#5' ? what : '']), line).toEqual([['26#5', 'changed', change], ['26#6', 'changed', '']]);
    }
  });

  it('a day written with a dot is a day, also when another lesson has one', () => {
    const page = write(SIX, (t) => t.replace('— Aristotle', '— Aristotle\n26.11').replace('26#3', '26#13\nLend the ladder before you are asked.\n26.12\n\n26#3'));
    expect(planOf(page, SIX).items.filter((i) => i.kind !== 'same').map((i) => [i.number, i.read.date])).toEqual([['26#13', '2026-12-26'], ['26#5', '2026-11-26']]);
  });

  it('a label above the first lesson says nothing about the others, and he is told', () => {
    for (const label of ['Themes: courage', 'Date: 12 Mar', 'From: Walden']) {
      for (const change of [(t: string) => t.replace('message', 'letter'), (t: string) => t.replace('little', 'less'), (t: string) => `${t}\n\n26#7\nThe sea refuses no river.`]) {
        const plan = planOf(write(SIX, (t) => `${label}\n\n${change(t)}`), SIX);
        expect(plan.reading.leftOut.map((l) => l.s)).toEqual([label]);
        for (const i of plan.items) expect([i.read.themes?.includes('courage') ?? false, i.read.date, i.changes.length > 1]).toEqual([false, undefined, false]);
      }
    }
  });

  it('a list of another year keeps its days, and the lessons of this year keep theirs', () => {
    const y = yearOf('26#1\nWho does not thank for little will not thank for much.\nDate: 12 Mar\n\n26#2\nBread is a slow teacher.');
    const page = write(y, (t) => `${t.replace('little', 'less')}\n\nLessons 2017\n\n#1\nSalt remembers the sea.\nDate: 3 Apr`);
    expect(planOf(page, y).yearFrom).toMatchObject({ year: 2017 });
    expect(changes(page, y)).toEqual([['26#1', 'changed', 'body: Who does not thank for less will not thank for much.'], ['26#3', 'new']]);
    expect(planOf(page, y).items.at(-1)!.read.date).toBe('2017-04-03');
  });

  it('two changes do what each of them does alone', () => {
    const one = (t: string) => t.replace('message', 'letter');
    const others: Array<(t: string) => string> = [
      (t) => t.replace('— Aristotle', '— Aristotle\n\n- Salt.\n- Bread and salt.'),
      (t) => t.replace('— Aristotle', '— Aristotle\n\n“Festina lente.” — Augustus'),
      (t) => t.replace('begins small.', 'begins small.\nReflection: So do I.'),
      (t) => t.replace(/26#6[\s\S]*/, ''),
      (t) => `${t}\n\n## Rest\n\n26#7\nLeave the last word to the other.`,
    ];
    for (const other of others) {
      const [alone, both] = [other, (t: string) => one(other(t))].map((f) => planOf(write(SIX, f), SIX));
      const rest = (p: typeof alone) => p.items.filter((i) => i.number !== '26#3').map((i) => [i.number, i.kind, i.read.body, i.read.who, i.read.themes, i.read.reflection, i.notes]);
      expect(rest(both)).toEqual(rest(alone));
      expect(both.gone).toEqual(alone.gone);
      expect(both.reading.leftOut).toEqual(alone.reading.leftOut);
    }
  });
});

describe('what the page says where nothing is to be added', () => {
  it('lessons in another order are the year all the same', () => {
    const [a, b, c] = LIST.split('\n\n');
    const moved = `${a}\n\n${c}\n\n${b}\n\n26#4\n`;
    expect(saysTheYear(moved, YEAR)).toBe(true);
    expect([moved, restingPage(YEAR)].map((t) => isOutOfOrder(t, YEAR))).toEqual([true, false]);
    expect(writtenOn(null, moved, YEAR)).toBeNull();
    // Nor does it matter how many lines are left between two of them.
    expect(saysTheYear(restingPage(YEAR).replace('\n\n26#2', '\n26#2').replace('\n\n26#3', '\n\n\n\n26#3'), YEAR)).toBe(true);
    // One of them twice, or one word in it, is something he has done.
    expect(saysTheYear(`${a}\n\n${c}\n\n${c}`, YEAR)).toBe(false);
    expect(saysTheYear(moved.replace('message', 'massage'), YEAR)).toBe(false);
  });

  it('a lesson that has lost its number is still the one, and he is told', () => {
    const page = write(YEAR, (t) => t.replace('26#3\n', ''));
    expect(button(page, YEAR)).toBe('Nothing to add');
    expect(planOf(page, YEAR).items.at(-1)).toMatchObject({ kind: 'same', notes: ['Its number is gone from the page. By its words it is still 26#3'] });
    expect(toCheck(planOf(page, YEAR), NO_CHOICES)).toHaveLength(1);
  });

  it('a list typed below one number may be several lessons', () => {
    const listed = (list: string) => planOf(write(YEAR, (t) => `${t}\n\n26#4\n${list}`), YEAR).items.at(-1)!.notes;
    expect(listed('1. The obstacle is the way. — Marcus Aurelius\n2. A closed door is also an answer.\n3. Festina lente. — Augustus')).toEqual(['It is a list of 3 below one number. Each may be a lesson of its own']);
    expect(listed('- Bread.\n- Salt.')).toHaveLength(1);
    // With words above it, it is a part of the text.
    expect(listed('Three things to carry:\n- Bread.\n- Salt.')).toEqual([]);
  });

  it('an empty number above the one he wrote himself is nothing', () => {
    const plan = planOf(write(YEAR, (t) => `${t}\n\n26#4\n\n26#7 ★\nBread is a slow teacher.`), YEAR);
    expect([plan.items.length, plan.reading.leftOut, plan.items.at(-1)!.number]).toEqual([4, [], '26#7']);
    // Where nothing follows it, he is told.
    expect(planOf(write(YEAR, (t) => t.replace('26#3', '26#9\n\n26#3')), YEAR).reading.leftOut.length + planOf(write(YEAR, (t) => t.replace('26#3', '26#9\n\n26#3')), YEAR).items.filter((i) => i.kind === 'none').length).toBe(1);
  });

  it('how it is divided is only said where something is divided in another way', () => {
    const splits = (d: Draft) => planOf(d, YEAR).reading.splits;
    expect(splits(write(YEAR, (t) => t.replace('little', 'less')))).toEqual(['numbers']);
    expect(splits(write(YEAR, (t) => t.replace('— Estonian Proverb', '— Estonian Proverb\n\nBread is a slow teacher.')))).toEqual(['numbers']);
    expect(splits(write(YEAR, (t) => `${t}\n\n- Bread is a slow teacher.\n- Salt remembers the sea.`))).toEqual(['numbers', 'bullets']);
  });
});

describe('a lesson that is written once more further on', () => {
  const also = (list: string) => write(YEAR, (t) => `${t}\n\n${list}`);
  const changes = (d: Draft) => planOf(d, YEAR).items.flatMap((i) => i.changes.map((c) => [i.number, c.field, c.after]));

  it('is changed, by its number or by its words, and stands there once', () => {
    const list = also('26#1 ★\nWho does not thank for little will not thank for anything.\n— Estonian Proverb\n\n26#4\nBread is a slow teacher.');
    expect(button(list, YEAR)).toBe('Add 1 and change 1');
    expect(changes(list)).toEqual([['26#1', 'body', 'Who does not thank for little will not thank for anything.']]);
    const words = also('“Answer the message you have been avoiding.”\nThemes: work\n\nSalt remembers the sea.');
    expect(button(words, YEAR)).toBe('Add 1 and change 1');
    // Pasted, and not brought: marks around it are no change, and what it does not say is not missing.
    expect(changes(words)).toEqual([['26#3', 'themes', 'work']]);
  });

  it('and all of them, when the whole list comes back corrected', () => {
    const back = also(LIST.replace('Who does not', 'He who does not').replace('Themes: simplicity', 'Themes: simplicity, work'));
    expect(button(back, YEAR)).toBe('Change 2 lessons');
    expect(planOf(back, YEAR).items).toHaveLength(3);
    // The same list once more says nothing.
    expect(button(also(LIST), YEAR)).toBe('Nothing to add');
  });

  it('but another text with a number that is taken is another lesson', () => {
    const slip = also('26#3\nBread is a slow teacher.');
    expect(button(slip, YEAR)).toBe('Add 1 lesson');
    expect(planOf(slip, YEAR).items.at(-1)).toMatchObject({ kind: 'new', number: '26#4', notes: ['26#3 is another lesson in the book'] });
  });

  it('one that he changed at its place as well is not decided for him', () => {
    const both = write(YEAR, (t) => `${t.replace('little', 'less')}\n\n26#1\nWho does not thank will not thank for much.`);
    expect(planOf(both, YEAR).items.at(-1)!.notes.join()).toMatch(/twice|another lesson/);
  });
});

describe('the book changes while the page is unfinished', () => {
  const page = write(YEAR, (t) => `${t.replace('little', 'less')}${NEW}\n\n26#5\n`);

  it('lessons he left alone read as the book has them', () => {
    const later = edit(YEAR, '26#2', { reflection: 'Two or three affairs, not a hundred.' });
    const next = followBook(page, YEAR, later)!;
    expect(next.text).toBe(page.text.replace('Themes: simplicity', 'Themes: simplicity\nReflection: Two or three affairs, not a hundred.'));
    expect(button(next, later)).toBe('Add 1 and change 1');
    // Back again, it is the page it was.
    expect(followBook(next, later, YEAR)!.text).toBe(page.text);
  });

  it('what he has changed is changed on top of what the book has made of it', () => {
    const later = edit(edit(YEAR, '26#1', { body: 'Who does not thank for little will not thank for anything.' }), '26#1', { title: 'Thanks' });
    const next = followBook(page, YEAR, later)!;
    expect(next.text.startsWith('26#1 ★ Thanks\nWho does not thank for less will not thank for anything.\n— Estonian Proverb\n')).toBe(true);
    expect(planOf(next, later).items[0].changes).toMatchObject([{ field: 'body', on: true, after: 'Who does not thank for less will not thank for anything.' }]);
    expect(followBook(next, later, YEAR)!.text).toBe(page.text);
  });

  it('the same words changed here and there wait for him', () => {
    const later = edit(YEAR, '26#1', { body: 'Who does not thank for nothing will not thank for much.' });
    const next = followBook(page, YEAR, later)!;
    expect(next.text).toBe(page.text);
    const [first] = planOf(next, later).items;
    expect(first.changes).toMatchObject([{ field: 'body', on: false, why: 'The book has changed since' }]);
  });

  it('a name here and another one there are not two lines with a name', () => {
    const named = write(YEAR, (t) => `${t}\n— Seneca`);
    const later = applyPlan(YEAR, makePlan('26#3\nAnswer the message you have been avoiding.\n— Epictetus', YEAR)).data;
    const next = followBook(named, YEAR, later)!;
    expect(next.text).toBe(named.text);
    expect(planOf(next, later).items[2].changes).toMatchObject([{ field: 'who', before: 'Epictetus', after: 'Seneca', on: false }]);
  });

  it('new ones stand at their place, deleted ones are gone, and the number that waits is free', () => {
    const later = add(add(drop(YEAR, '26#2'), '26#4', 'From the phone.'), '26#2a', 'In between.');
    const next = followBook(page, YEAR, later)!;
    const numbers = next.text.split('\n').filter((s) => /^26#/.test(s));
    expect(numbers).toEqual(['26#1 ★', '26#2a', '26#3', '26#4', '26#4', '26#5']);
    expect(next.text.endsWith('26#4\nFrom the phone.\n\n26#4\nBread is a slow teacher.\n\n26#5\n')).toBe(true);
    // Two have the same number now: his gets the next one, and it is said.
    const plan = planOf(next, later);
    expect(plan.items.at(-1)).toMatchObject({ kind: 'new', number: '26#5', notes: ['26#4 is another lesson in the book'] });
    const waits = followBook(write(YEAR, (t) => `${t.replace('little', 'less')}\n\n26#4\n`), YEAR, add(YEAR, '26#4', 'From the phone.'))!;
    expect(waits.text.endsWith('From the phone.\n\n26#5\n')).toBe(true);
  });

  it('a lesson that he has changed here gets the number that it has there now, unless he gave it one', () => {
    const later = { ...YEAR, lessons: YEAR.lessons.map((l) => ({ ...l, number: { '26#1': '26#12', '26#2': '26#1', '26#3': '26#3' }[l.number]! })) };
    const next = followBook(page, YEAR, later)!;
    expect(next.text.startsWith('26#12 ★\nWho does not thank for less')).toBe(true);
    expect(next.loaded).toEqual(['26#12', '26#1', '26#3']);
    expect(button(next, later)).toBe('Add 1 and change 1');
    expect(planOf(next, later).items[0].changes).toMatchObject([{ field: 'body', on: true }]);
    const his = followBook(write(YEAR, (t) => t.replace('26#1 ★', '26#10 ★')), YEAR, later)!;
    expect(his.text.startsWith('26#10 ★\n')).toBe(true);
    expect(planOf(his, later).items[0].changes).toMatchObject([{ field: 'number', before: '26#12', after: '26#10', on: true }]);
  });

  it('one that he changed here and that was deleted there is not brought back without a word', () => {
    const later = drop(YEAR, '26#1');
    const next = followBook(page, YEAR, later)!;
    expect(next.text).toBe(page.text);
    expect(planOf(next, later).items[0]).toMatchObject({ kind: 'new', notes: ['It was deleted from the book since'] });
    // And back in the book it is the lesson it was.
    const again = followBook(next, later, YEAR)!;
    expect(button(again, YEAR)).toBe('Add 1 and change 1');
    expect(planOf(again, YEAR).items[0].changes).toMatchObject([{ field: 'body', on: true }]);
  });

  it('what he wrote was added elsewhere: the page is the year again', () => {
    const later = add(YEAR, '26#4', 'Bread is a slow teacher.');
    expect(followBook(write(YEAR, (t) => t + NEW), YEAR, later)).toBeNull();
    // Also when he wrote it in his own way: it is not put there a second time.
    const own = write(YEAR, (t) => `${t}\n\n26#4 - Bread is a slow teacher.\n\n26#5\nSalt.`);
    const next = followBook(own, YEAR, later)!;
    expect(next.text).toBe(`${LIST}${NEW}\n\n26#5\nSalt.`);
    expect(button(next, later)).toBe('Add 1 lesson');
    // And when it has another number there, because that one was taken.
    const other = add(add(YEAR, '26#4', 'From the phone.'), '26#5', 'Bread is a slow teacher.');
    expect(followBook(write(YEAR, (t) => t + NEW), YEAR, other)).toBeNull();
    // Out of a list without numbers of its own nothing is taken: the rest of it would be read differently.
    const list = write(YEAR, (t) => `${t}\n\n- Bread is a slow teacher.\n- Salt remembers the sea.`);
    expect(button(followBook(list, YEAR, later)!, later)).toBe('Add 1 lesson');
  });

  it('a lesson he took off the page stays off, unless he brings it back', () => {
    const off = write(YEAR, (t) => t.replace(/26#2[\s\S]*?\n\n/, ''));
    const later = edit(YEAR, '26#3', { important: true });
    const next = followBook(off, YEAR, later)!;
    expect(next.text).not.toContain('Thoreau');
    expect(planOf(next, later).gone.map((l) => l.number)).toEqual(['26#2']);
    const back = bringBack(next, later, [lesson(later, '26#2'), lesson(later, '26#3')]);
    expect(back.put).toBe(1);
    expect(saysTheYear(back.draft.text, later)).toBe(true);
    expect(back.draft.text.split('\n')[back.line]).toBe('26#2');
    expect(bringBack(next, later, [lesson(later, '26#3')])).toEqual({ draft: next, put: 0, line: 4 });
  });

  it('an empty year fills up', () => {
    const empty = createEmptyYear(2026);
    const first = write(empty, () => 'Bread is a slow teacher.');
    expect(first).toEqual({ text: 'Bread is a slow teacher.', whole: true });
    const later = add(empty, '26#1', 'From the phone.');
    expect(followBook(first, empty, later)!.text).toBe('26#1\nFrom the phone.\n\nBread is a slow teacher.');
  });

  it('leaves other pages alone', () => {
    const some: Draft = { text: '26#1\nHalf a thought', loaded: ['26#1'] };
    expect(followBook(some, YEAR, drop(YEAR, '26#1'))).toBe(some);
    expect(followBook(null, YEAR, drop(YEAR, '26#1'))).toBeNull();
  });
});

describe('two lessons with one number on the page', () => {
  // He wrote below 26#4, and the Table has given that number away meanwhile.
  const later = add(YEAR, '26#4', 'From the phone.');
  const page = followBook(write(YEAR, (t) => t + NEW), YEAR, later)!;
  const off = (text: string) => text.replace('26#4\nFrom the phone.\n\n', '');

  it('when he takes the one of the book off, his own does not write it over', () => {
    expect(button(page, later)).toBe('Add 1 lesson');
    const next = writtenOn(page, off(page.text), later)!;
    expect(button(next, later)).toBe('Add 1 lesson');
    const { data } = applyPlan(later, planOf(next, later), { ...NO_CHOICES, ...next.choices } as Choices);
    expect(data.lessons.map((l) => [l.number, l.body]).slice(3)).toEqual([['26#4', 'From the phone.'], ['26#5', 'Bread is a slow teacher.']]);
    // The note remembers it.
    const again = completePage(unfoldPage({ ...foldPage(next, later), loaded: [...next.loaded!] }, later), later);
    expect(button(again, later)).toBe('Add 1 lesson');
  });

  it('nor when he deletes it letter by letter', () => {
    let d = page;
    const at = d.text.indexOf('From the phone.') + 'From the phone.'.length;
    for (let n = at; n > at - 'From the phone.'.length - 6; n--) d = writtenOn(d, d.text.slice(0, n - 1) + d.text.slice(n), later)!;
    expect(d.text).not.toContain('phone');
    expect(button(d, later)).toBe('Add 1 lesson');
  });

  it('nor when he puts a longer list over it', () => {
    const over = putList(page.text, [page.text.indexOf('26#4\nFrom'), page.text.indexOf('26#4\nBread')], '1. Rain is not late, it is thorough and it has all day.\n2. Snow is quiet, and nobody has ever asked it why it is.', later)!;
    const next = listOn(page, over.text, later)!;
    expect(button(next, later)).toBe('Add 3 lessons');
    expect(applyPlan(later, planOf(next, later), { ...NO_CHOICES, ...next.choices } as Choices).data.lessons.map((l) => l.body)).toContain('From the phone.');
  });
});

describe('another text under the number of a lesson', () => {
  const OLD = 'Answer the message you have been avoiding.';
  /** He types, or takes away, one letter after the other. */
  const typing = (from: Draft | null, texts: string[], y = YEAR) => texts.reduce<[Draft | null, string]>(([d, was], text) => [typedOn(d, was, text, y), text], [from, from?.text ?? restingPage(y)])[0]!;
  const at = (words: string) => restingPage(YEAR).replace(OLD, words);
  const letters = (words: string) => [...words].map((_, i) => at(words.slice(0, i + 1)));

  it('is meant to replace it when he writes it there, whichever way he begins', () => {
    const all = 'Bread is a slow teacher.';
    const ways = {
      'over the marked words': letters(all),
      'after taking them away at once': [at(''), ...letters(all)],
      'after taking them away letter by letter': [...[...OLD].map((_, i) => at(OLD.slice(0, OLD.length - 1 - i))), ...letters(all)],
      'pasted in one piece': [at(all)],
    };
    for (const [way, texts] of Object.entries(ways)) {
      const d = typing(null, texts);
      expect(button(d, YEAR), way).toBe('Change 1 lesson');
      expect(planOf(d, YEAR).items[2].changes, way).toMatchObject([{ field: 'body', on: true }]);
      // Also when the note is opened again, and when he goes on elsewhere.
      const again = completePage(unfoldPage({ ...foldPage(d, YEAR), loaded: [...d.loaded!], choices: readChoices([writeChoices(d.choices)!]).choices }, YEAR), YEAR);
      expect(button(typing(again, [again.text.replace('little', 'less')]), YEAR), way).toBe('Change 2 lessons');
    }
  });

  it('but not once the book has other words there: those are not taken back unseen', () => {
    const d = typing(null, letters('Bread is a slow teacher.'));
    const later = edit(YEAR, '26#3', { body: `${OLD} Today, before noon.` });
    const next = followBook(d, YEAR, later)!;
    expect(button(next, later)).toBe('Nothing to add');
    expect(planOf(next, later).items[2].changes).toMatchObject([{ field: 'body', on: false, why: 'The book has changed since' }]);
  });

  it('is another lesson when it comes in a list', () => {
    const LISTED = '26#1\nA quiet house hears the rain first.\n\n26#2\nLend the ladder before you are asked.\n\n26#4\nThe market forgives a late baker once.';
    const rest = restingPage(YEAR);
    // Over everything, over two lessons, and below a page that he has taken them off.
    const without = rest.slice(rest.indexOf('26#3'));
    const pages: Array<[Draft | null, string, [number, number]]> = [
      [null, rest, [0, rest.length]],
      [null, rest, [0, rest.indexOf('26#3')]],
      [typedOn(null, rest, without, YEAR), without, [without.length, without.length]],
    ];
    for (const [draft, text, place] of pages) {
      const next = listOn(draft, putList(text, place, LISTED, YEAR)!.text, YEAR)!;
      const choices = { ...NO_CHOICES, ...next.choices } as Choices;
      expect(button(next, YEAR)).toBe('Add 3 lessons');
      const { data } = applyPlan(YEAR, planOf(next, YEAR), choices);
      expect(data.lessons.slice(0, 3).map((l) => l.body)).toEqual(YEAR.lessons.map((l) => l.body));
    }
  });

  it('and one he has written anew stays the lesson when such a list is put above it', () => {
    const d = typing(null, letters('Bread is a slow teacher.'));
    const place = d.text.indexOf('26#2');
    const list = putList(d.text, [place, place], '26#1\nA quiet house hears the rain first.\n\n26#3\nLend the ladder before you are asked.', YEAR)!;
    const next = listOn(d, list.text, YEAR)!;
    expect(button(next, YEAR)).toBe('Add 2 and change 1');
    expect(planOf(next, YEAR).items.find((i) => i.lesson?.number === '26#3')!.read.body).toBe('Bread is a slow teacher.');
  });

  it('is meant so too when he says in the reflection what it was before', () => {
    const y = edit(YEAR, '26#3', { reflection: 'The message you have been avoiding: answer it, I told myself.' });
    const rest = restingPage(y);
    const d = typing(null, [rest.replace(OLD, 'Bread is a slow teacher.')], y);
    expect(button(d, y)).toBe('Change 1 lesson');
  });

  it('and stays so when the lessons get other numbers, for him and for a list that comes after that', () => {
    const d = typing(null, letters('Bread is a slow teacher.'));
    const later = { ...drop(YEAR, '26#1'), lessons: drop(YEAR, '26#1').lessons.map((l, i) => ({ ...l, number: `26#${i + 1}` })) };
    const next = followBook(d, YEAR, later)!;
    expect(button(next, later)).toBe('Change 1 lesson');
    expect(planOf(next, later).items[1]).toMatchObject({ number: '26#2', changes: [{ field: 'body', on: true }] });
    const list = putList(next.text, [next.text.length, next.text.length], '1. Salt remembers the sea.\n2. Festina lente.', later)!;
    expect(button(listOn(next, list.text, later, list.news)!, later)).toBe('Add 2 and change 1');
  });

  it('what he has ticked stays ticked when a list comes onto the page', () => {
    const d = write(YEAR, (t) => t.replace(OLD, 'Bread is a slow teacher.'));
    const { key } = planOf(d, YEAR).items[2];
    const ticked = { ...d, choices: { ...NO_CHOICES, ticks: { [`${key}|body`]: true } } };
    expect(button(ticked, YEAR)).toBe('Change 1 lesson');
    const list = putList(ticked.text, [ticked.text.length, ticked.text.length], '1. Salt remembers the sea.\n2. Festina lente.', YEAR)!;
    expect(button(listOn(ticked, list.text, YEAR, list.news)!, YEAR)).toBe('Add 2 and change 1');
  });

  it('and a list that he puts above it leaves it as it was', () => {
    const d = write(YEAR, (t) => `${t.replace(OLD, 'Moss grows where nobody walks.')}\n\n26#4\n`);
    expect(button(d, YEAR)).toBe('Nothing to add');
    const at = d.text.indexOf('26#2');
    const list = putList(d.text, [at, at], '1. Salt remembers the sea.\n2. Festina lente.', YEAR)!;
    const next = listOn(d, list.text, YEAR, list.news)!;
    expect(button(next, YEAR)).toBe('Add 2 lessons');
    expect(planOf(next, YEAR).items.at(-1)).toMatchObject({ kind: 'changed', number: '26#3', other: true });
  });

  it('waits for his tick when it got there in any other way', () => {
    const d = write(YEAR, (t) => t.replace(OLD, 'Bread is a slow teacher.'));
    expect(button(d, YEAR)).toBe('Nothing to add');
    expect(toCheck(planOf(d, YEAR), NO_CHOICES)).toHaveLength(1);
  });
});

describe('a lesson he has changed, adds as new, and changes after all', () => {
  it('goes on top of what the book has made of it since', () => {
    const d = write(YEAR, (t) => t.replace('Answer the message', 'Always answer the message'));
    const [item] = planOf(d, YEAR).items.filter((i) => i.kind === 'changed');
    const asNew = { ...d, choices: { ...NO_CHOICES, as: { [item.key]: 'new' as const } } };
    expect(button(asNew, YEAR)).toBe('Add 1 lesson');
    const later = edit(YEAR, '26#3', { body: 'Answer the message you have been avoiding. Today, before noon.' });
    const back = { ...followBook(asNew, YEAR, later)!, choices: NO_CHOICES };
    expect(planOf(back, later).items.find((i) => i.lesson?.number === '26#3')!.changes).toMatchObject([{ field: 'body', on: false, why: 'The book has changed since' }]);
  });
});

describe('what he has decided goes with the lesson', () => {
  const y = add(add(YEAR, '26#4', 'Be kind.'), '26#5', 'Be brave.');
  const swapped = { ...y, lessons: [...y.lessons.slice(0, 3), { ...lesson(y, '26#5'), number: '26#4' }, { ...lesson(y, '26#4'), number: '26#5' }] };
  const d = write(y, (t) => t.replace('Be kind.', 'Be kind and patient.').replace('Be brave.', 'Be brave and loud.'));
  const loud = planOf(d, y).items.at(-1)!;
  const kept = (next: Draft, book: CommonplaceYear) => {
    const choices = { ...NO_CHOICES, ...next.choices } as Choices;
    return applyPlan(book, planOf(next, book), choices).data.lessons.map((l) => l.body);
  };

  it('also when two of them change places in the Table', () => {
    for (const choices of [{ ...NO_CHOICES, ticks: { [`${loud.key}|body`]: false } }, { ...NO_CHOICES, as: { [loud.key]: 'skip' as const } }]) {
      expect(kept({ ...d, choices }, y)).toEqual([...YEAR.lessons.map((l) => l.body), 'Be kind and patient.', 'Be brave.']);
      const next = followBook({ ...d, choices }, y, swapped)!;
      expect(next.text).toContain('26#4\nBe brave and loud.\n\n26#5\nBe kind and patient.');
      expect(kept(next, swapped)).toEqual([...YEAR.lessons.map((l) => l.body), 'Be brave.', 'Be kind and patient.']);
    }
  });

  it('a new one stays new when the numbers of the others move under it', () => {
    const off = write(y, (t) => `${t.replace('\n\n26#5\nBe brave.', '')}\n\n26#6\nBe calm.`);
    expect(button(off, y)).toBe('Add 1 lesson');
    const later = { ...y, lessons: [createNewLesson('26#1', { body: 'Rain comes first.' }), ...y.lessons.map((l, i) => ({ ...l, number: `26#${i + 2}` }))] };
    const next = followBook(off, y, later)!;
    expect(button(next, later)).toBe('Add 1 lesson');
    expect(kept(next, later)).toEqual(['Rain comes first.', ...y.lessons.map((l) => l.body), 'Be calm.']);
  });
});

describe('a page from which he has taken everything but the number that waits', () => {
  it('stays where it was when he has left a space behind his last word', () => {
    const d = write(YEAR, (t) => `${t} And mark it \n\n26#4\n`);
    expect(followBook(d, YEAR, edit(YEAR, '26#1', { title: 'Thanks' }))!.text.endsWith(' And mark it \n\n26#4\n')).toBe(true);
  });

  it('has a blank line above it when something comes onto the page', () => {
    const only = write(YEAR, () => '26#4\n');
    expect(followBook(only, YEAR, add(YEAR, '26#4', 'Be bold.'))!.text).toBe('26#4\nBe bold.\n\n26#5\n');
    expect(bringBack(only, YEAR, [lesson(YEAR, '26#3')]).draft.text).toBe('26#3\nAnswer the message you have been avoiding.\n\n26#4\n');
    const theirs = write(YEAR, () => '26#4\nBe bold.');
    expect(mergeWhole(null, only, theirs, { ...theirs, ...only }, YEAR)!.text).toBe('26#4\nBe bold.\n\n26#5\n');
  });
});

describe('lessons that are a little like one he has taken off the page', () => {
  const y = yearOf('26#1\nEvery locked garden keeps the shape of the road, and nobody asks why.\n\n26#2\nBread is a slow teacher.');
  const [one, other, third] = ['A borrowed umbrella outlasts the shape of the road, and nobody asks why.', 'An empty house remembers the shape of the road, and nobody asks why.', 'The old postman knows the shape of the road, and nobody asks why.'];
  const kept = (d: Draft) => {
    const choices = { ...NO_CHOICES, ...d.choices } as Choices;
    return applyPlan(y, planOf(d, y), choices).data.lessons.map((l) => l.body);
  };

  it('are all new when they come in a list, however many of them', () => {
    const page = restingPage(y);
    const off = writtenOn(null, page.slice(page.indexOf('26#2')), y)!;
    for (const list of [[one, other], [one, other, third]]) {
      for (const [draft, text, place] of [[null, page, [0, page.indexOf('26#2')]], [off, off.text, [off.text.length, off.text.length]]] as Array<[Draft | null, string, [number, number]]>) {
        const over = putList(text, place, list.map((s, i) => `${i + 1}. ${s}`).join('\n'), y)!;
        const next = listOn(draft, over.text, y, over.news)!;
        expect(button(next, y)).toBe(`Add ${list.length} lessons`);
        expect(kept(next)).toEqual([...y.lessons.map((l) => l.body), ...list]);
      }
    }
  });

  it('“Add as new” on one card makes no other card a change of the lesson', () => {
    const d = write(y, (t) => t.replace(/^[\s\S]*?\n\n/, `26#4\n${one}\n\n26#5\n${other}\n\n`));
    const [first, second] = planOf(d, y).items;
    expect([first.kind, second.kind]).toEqual(['changed', 'new']);
    const asNew = { ...d, choices: { ...NO_CHOICES, as: { [first.key]: 'new' as const } } };
    expect(planOf(asNew, y).items.slice(0, 2).map((i) => [i.kind, i.like?.number])).toEqual([['new', '26#1'], ['new', '26#1']]);
    expect(kept(asNew)).toEqual([...y.lessons.map((l) => l.body), one, other]);
  });

  it('one that he keeps as new is there once when it was added on another device', () => {
    const page = restingPage(y);
    const over = putList(page, [0, page.indexOf('26#2')], `1. ${one}\n2. Salt remembers the sea.`, y)!;
    const d = listOn(null, over.text, y, over.news)!;
    expect(Object.values(d.choices!.as!)).toEqual(['new']);
    const later = add(add(y, '26#3', one), '26#4', 'Salt remembers the sea.');
    const next = followBook(write(y, (t) => `${t}\n\n26#5\nMeasure twice.`, d), y, later)!;
    expect(button(next, later)).toBe('Add 1 lesson');
    expect(planOf(next, later).gone.map((l) => l.number)).toEqual(['26#1']);
  });
});

describe('what he has cut out of the page', () => {
  const page = restingPage(YEAR);
  const back = (text: string, words: string, at: number, end = at) => putBack(text, [at, end], words, YEAR)?.text;

  it('goes in as it was, with its number, and with a blank line on both sides', () => {
    const [a, b, c] = LIST.split('\n\n');
    const without = `${b}\n\n${c}\n\n26#4\n`;
    const own = a.replace('Who does not thank for little', 'Bread');
    for (const words of [own, `${own}\n\n`, `\n\n${own}`]) {
      for (const at of [without.indexOf('26#3'), without.indexOf('26#3') - 1]) expect(back(without, words, at)).toBe(`${b}\n\n${own}\n\n${c}\n\n26#4\n`);
      expect(back(without, words, without.length)).toBe(`${b}\n\n${c}\n\n${own}`);
    }
  });

  it('but a piece of a lesson, or into the middle of one, as it stands', () => {
    expect(back(page, 'Simplicity, simplicity', page.length)).toBeUndefined();
    expect(back(page, '26#1 ★\nWho does not', page.indexOf('avoiding'))).toBeUndefined();
  });
});

describe('a page of some lessons that becomes the whole year', () => {
  const some = (y: CommonplaceYear, then = new Map<string, string>()) => bringOnto(null, y, [lesson(y, '26#2'), lesson(y, '26#3')], then);

  it('knows of the book what was changed in it until then, whatever the clock says', () => {
    const old = { ...YEAR, lessons: YEAR.lessons.map((l, i) => ({ ...l, updatedAt: `2026-01-0${i + 1}T00:00:00.000Z` })) };
    expect(some(old).draft.since).toBe('2026-01-03T00:00:00.000Z');
    expect(startPage(old).since).toBe('2026-01-03T00:00:00.000Z');
  });

  it('is nothing unfinished when he has changed nothing, and stands in the order of the book', () => {
    const { draft } = some(YEAR);
    expect(withAllLessons(draft, YEAR)).toEqual({ draft: null, put: 1 });
    const typed = withAllLessons({ ...draft, text: draft.text.replace('message', 'letter') }, YEAR).draft!;
    expect(typed.text).toBe(LIST.replace('message', 'letter'));
    expect(button(typed, YEAR)).toBe('Change 1 lesson');
  });
});

describe('a page of some lessons after the Table has given them other numbers', () => {
  const then = new Map<string, string>();
  const { draft } = bringOnto(null, YEAR, [lesson(YEAR, '26#2')], then);
  const later = { ...drop(YEAR, '26#1'), lessons: drop(YEAR, '26#1').lessons.map((l, i) => ({ ...l, number: `26#${i + 1}` })) };
  const typed = { ...draft, text: draft.text.replace('Simplicity, simplicity, simplicity!', 'Less, less, less!') };

  it('has those of now once others are brought, and his change stays the change of its lesson', () => {
    const more = bringOnto(typed, later, [lesson(later, '26#2')], new Map(then)).draft;
    expect(more.text).toBe('26#1\nLess, less, less!\n— Henry David Thoreau\nThemes: simplicity\n\n26#2\nAnswer the message you have been avoiding.');
    const all = withAllLessons(typed, later).draft!;
    expect(all.text).toBe(more.text);
    expect(planOf(all, later).items.map((i) => [i.number, i.kind])).toEqual([['26#1', 'changed'], ['26#2', 'same']]);
  });
});

describe('a page out of the note', () => {
  it('has the lessons that a version without whole pages has put into the book', () => {
    const page = foldPage(write(YEAR, (t) => t + NEW), YEAR);
    const later = add(edit(YEAR, '26#1', { title: 'Thanks' }), '26#3a', 'From the older one.');
    const back = completePage(unfoldPage({ ...page, loaded: [...page.loaded!] }, later), later);
    expect(back.text).toBe(`${yearPage(later).text}${NEW}`);
    expect(back.loaded).toEqual(['26#1', '26#2', '26#3', '26#3a']);
    expect(button(back, later)).toBe('Add 1 lesson');
  });
});

describe('after adding', () => {
  const added = (d: Draft, y: CommonplaceYear, choices: Choices = NO_CHOICES) => {
    const plan = makePlan(withoutWaiting(d.text, y), y, loadedOnWhole(d, y), choices);
    const { data } = applyPlan(y, plan, choices);
    return { data, page: wholeAfterAdding(d, plan, choices, y, data) };
  };

  it('nothing is left, and the page is the year with it', () => {
    const { data, page } = added(write(YEAR, (t) => t.replace('little', 'less') + NEW), YEAR);
    expect(page).toBeNull();
    expect(restingPage(data)).toBe(`${LIST.replace('little', 'less')}${NEW}\n\n26#5\n`);
  });

  it('what he left out and what waits for an answer stay, each at its place', () => {
    const d = write(YEAR, (t) => `${t.replace('— Henry David Thoreau', '— Thoreau').replace('little', 'less')}${NEW}\n\n26#5\nNot yet.`);
    const plan = planOf(d, YEAR);
    const out = plan.items.at(-1)!;
    const { data, page } = added(d, YEAR, { ...NO_CHOICES, as: { [out.key]: 'skip' } });
    expect(data.lessons.map((l) => l.number)).toEqual(['26#1', '26#2', '26#3', '26#4']);
    expect(page!.text).toBe(`${LIST.replace('little', 'less').replace('— Henry David Thoreau', '— Thoreau')}${NEW}\n\n26#5\nNot yet.`);
    const next = planOf(page!, data);
    expect(sayTally(tally(next, { ...NO_CHOICES, ...page!.choices } as Choices))).toBe('Nothing to add');
    expect(next.names).toMatchObject([{ name: 'Thoreau' }]);
    expect(Object.values(page!.choices!.as!)).toEqual(['skip']);
    expect(says(data, '26#2').who).toEqual(['Henry David Thoreau']);
  });
});

describe('a change that waits because the book was changed elsewhere', () => {
  it('waits on after the rest was added, and takes nothing away unasked', () => {
    const page = { ...write(YEAR, (t) => `${t.replace('26#3\nAnswer', '26#3\nAlways answer')}${NEW}`), since: '2026-01-02T00:00:00.000Z' };
    const later = edit(YEAR, '26#3', { body: 'Never answer the message you have been avoiding.' });
    const d = followBook(page, YEAR, later)!;
    const plan = planOf(d, later);
    expect(plan.items[2].changes).toMatchObject([{ on: false, why: 'The book has changed since' }]);
    const { data } = applyPlan(later, plan, NO_CHOICES);
    expect(data.lessons).toHaveLength(4);
    const left = wholeAfterAdding(d, plan, NO_CHOICES, later, data)!;
    expect(left.text).toContain('Always answer');
    expect(planOf(left, data).items[2].changes).toMatchObject([{ on: false, why: 'The book has changed since' }]);
    // Also when the note is opened anew: then it is only known that it was changed since.
    const again = completePage(unfoldPage({ ...foldPage(left, data), loaded: [...left.loaded!] }, data), data);
    expect(planOf(again, data).items[2].changes).toMatchObject([{ on: false }]);
  });
});

describe('two devices write on the same page', () => {
  const merged = (was: Draft | null, mine: Draft, theirs: Draft, y = YEAR) => mergeWhole(was, mine, theirs, { ...theirs, ...mine }, y);

  it('both changes stay, and no lesson stands there twice', () => {
    const mine = write(YEAR, (t) => t.replace('little', 'less'));
    const theirs = write(YEAR, (t) => `${t.replace('avoiding', 'putting off')}\n\n26#4\nFrom the phone.`);
    const both = merged(null, mine, theirs)!;
    expect(both.text).toBe(`${LIST.replace('little', 'less').replace('avoiding', 'putting off')}\n\n26#4\nFrom the phone.`);
    expect(button(both, YEAR)).toBe('Add 1 and change 2');
    expect(samePage(both, merged(null, theirs, mine), YEAR)).toBe(true);
  });

  it('a new lesson on each, below the same number: two lessons', () => {
    const mine = write(YEAR, (t) => `${t}${NEW}\n\n26#5\n`);
    const theirs = write(YEAR, (t) => `${t}\n\n26#4\nFrom the phone.\n`);
    const both = merged(null, mine, theirs)!;
    expect(both.text.endsWith('\n\n26#5\n')).toBe(true);
    const news = planOf(both, YEAR).items.filter((i) => i.kind === 'new');
    expect(news.map((i) => [i.number, i.read.body])).toEqual([['26#4', 'Bread is a slow teacher.'], ['26#5', 'From the phone.']]);
  });

  it('the same new lessons in another order are there once, and in one order on both', () => {
    const [one, other] = ['26#4\nBread is a slow teacher.', '26#5\nSalt remembers the sea.\n\nAnd the ship.'];
    const mine = write(YEAR, (t) => `${t}\n\n${one}\n\n${other}`);
    const theirs = write(YEAR, (t) => `${t}\n\n${other}\n\n${one}`);
    const both = merged(null, mine, theirs)!;
    expect(both.text).toBe(merged(null, theirs, mine)!.text);
    expect(button(both, YEAR)).toBe('Add 2 lessons');
    const more = write(YEAR, (t) => `${t}\n\n${other}\n\n${one}\n\n26#6\nWind.`);
    for (const [x, z] of [[mine, more], [more, mine]]) expect(button(merged(null, x, z)!, YEAR)).toBe('Add 3 lessons');
  });

  it('two lessons that are like each other are two, whichever of them is longer', () => {
    const pairs = [
      ['Be kind.', 'Be as brave as you can, and when you cannot be brave be kind to those who are.'],
      ['Never give up.', 'Never lend a book that you would not give away, and never look up to a borrower.'],
      ['Silence is an answer.', 'Silence is not always an answer, and sometimes it is only a man who has not heard the question.'],
      ['الصبر جميل', 'الصبر على ما تكره صعب، ولكن ما بعده جميل'],
    ];
    for (const [short, long] of pairs) {
      const [a, b] = [short, long].map((words) => write(YEAR, (t) => `${t}\n\n26#4\n${words}`));
      for (const both of [merged(null, a, b)!, merged(null, b, a)!]) {
        expect(both.text).toContain(`26#4\n${short}`);
        expect(both.text).toContain(`26#4\n${long}`);
        expect(button(both, YEAR)).toBe('Add 2 lessons');
      }
    }
  });

  it('what both write into the same new lesson is there, from both', () => {
    const was = write(YEAR, (t) => `${t}\n\n26#4\nBread is a slow teacher.`);
    const mine = write(YEAR, (t) => t.replace('Bread is a', 'Bread, they say, is a'), was);
    const theirs = write(YEAR, (t) => `${t} Salt is not.\n\n26#5\nFestina lente.`, was);
    for (const both of [merged(was, mine, theirs)!, merged(was, theirs, mine)!]) {
      expect(both.text.endsWith('26#4\nBread, they say, is a slow teacher. Salt is not.\n\n26#5\nFestina lente.')).toBe(true);
      expect(button(both, YEAR)).toBe('Add 2 lessons');
    }
  });

  it('the same name below a lesson of each, in a paragraph of its own, is there for both', () => {
    for (const line of ['— Seneca', 'Themes: patience']) {
      const mine = write(YEAR, (t) => `${t}\n\n“Every door is a question.”\n\n${line}`);
      const theirs = write(YEAR, (t) => `${t}\n\n“The kettle knows the hour.”\n\n${line}`);
      for (const both of [merged(null, mine, theirs)!, merged(null, theirs, mine)!]) expect(both.text.split(line)).toHaveLength(3);
    }
  });

  it('a name that stands below two lessons stays below both, also without numbers', () => {
    const mine = write(YEAR, (t) => `${t}\n\nBread is slow.\n\n— Seneca\n\nSalt is quick.\n\n— Seneca`);
    const theirs = write(YEAR, (t) => `${t}\n\nMoss is green.`);
    for (const both of [merged(null, mine, theirs)!, merged(null, theirs, mine)!]) {
      expect(both.text).toContain('Bread is slow.\n\n— Seneca\n\nSalt is quick.\n\n— Seneca');
      expect(both.text).toContain('Moss is green.');
    }
  });

  it('the words of a lesson that was deleted there, written down again, are a new lesson', () => {
    const his = write(YEAR, (t) => t.replace('Answer the message', 'Always answer the message'));
    const later = drop(YEAR, '26#3');
    const mine = followBook(his, YEAR, later)!;
    const theirs = write(later, (t) => `${t}\n\n26#4\nAnswer the message you have been avoiding.`);
    const both = merged(null, mine, theirs, later)!;
    expect(both.text).toContain('Always answer the message');
    expect(both.text).toContain('26#4\nAnswer the message');
    expect(button(both, later)).toBe('Add 2 lessons');
  });

  it('where one of them has only decided something, the page is the other one, letter for letter', () => {
    const was = write(YEAR, (t) => `${t.replace('26#1 ★', '26#1  ★')}\n\n\n\n26#4\nBread.`);
    const { key } = planOf(was, YEAR).items.at(-1)!;
    const decided = { ...was, choices: { ...NO_CHOICES, as: { [key]: 'skip' as const } } };
    const typed = { ...was, text: `${was.text} And salt.` };
    for (const [a, b] of [[decided, typed], [typed, decided]]) expect(mergeWhole(was, a, b, { ...b, ...a, choices: decided.choices }, YEAR)!.text).toContain('Bread. And salt.');
  });

  it('where only one of them wrote, that is the page; the number that waits here stays, or becomes the next', () => {
    const was = write(YEAR, (t) => t + NEW);
    const waits = { ...was, text: `${was.text}\n\n26#5\n` };
    const more = write(YEAR, (t) => `${t}\n\n26#5\nSalt.`, was);
    expect(merged(was, waits, more)!.text).toBe(`${more.text}\n\n26#6\n`);
    expect(merged(was, more, waits)).toBe(more);
    const other = write(YEAR, (t) => t.replace('little', 'less'), was);
    expect(merged(was, waits, other)!.text).toBe(`${other.text}\n\n26#5\n`);
  });

  it('what one of them took back is gone, and the page is the year again', () => {
    const was = write(YEAR, (t) => t + NEW);
    expect(merged(was, startPage(YEAR), was)).toBeNull();
  });

  it('a number that waits is no difference', () => {
    const page = write(YEAR, (t) => t + NEW);
    expect(samePage(page, { ...page, text: `${page.text}\n\n26#5\n` }, YEAR)).toBe(true);
    expect(samePage(page, { ...page, text: `${page.text}\n\n26#5\nx` }, YEAR)).toBe(false);
    expect(samePage(page, null, YEAR)).toBe(false);
  });
});

describe('a list that is pasted onto the whole year', () => {
  const put = (list: string, page = restingPage(YEAR)) => putList(page, [page.length, page.length], list, YEAR);

  it('gets our form and the next numbers; what stands around it belongs to no lesson', () => {
    const list = put('Here are two:\n\n1. **Seneca**: "While we are postponing, life speeds by."\n2. Festina lente.\n\nWould you like more?')!;
    expect(list.count).toBe(2);
    expect(list.text).toBe(`${LIST}\n\n// Here are two:\n\n26#4\n"While we are postponing, life speeds by."\n— Seneca\n\n26#5\nFestina lente.\n\n// Would you like more?`);
    const one = put('Here is one:\n\n"Festina lente." — Augustus')!;
    expect(one.text).toBe(`${LIST}\n\n// Here is one:\n\n26#4\n"Festina lente."\n— Augustus`);
  });

  it('counts on from what he has written there, and stands apart from it', () => {
    const page = `${LIST}${NEW}`;
    expect(put('- One thing.\n- Another thing.', page)!.text).toBe(`${page}\n\n26#5\nOne thing.\n\n26#6\nAnother thing.`);
    const between = `${LIST.slice(0, LIST.indexOf('26#2'))}\n${LIST.slice(LIST.indexOf('26#2'))}`;
    const at = between.indexOf('26#2') - 1;
    expect(putList(between, [at, at], '- One thing.\n- Another thing.', YEAR)!.text).toContain('— Estonian Proverb\n\n26#4\nOne thing.\n\n26#5\nAnother thing.\n\n26#2\n');
  });

  it('the whole page, copied out and back with a correction, leaves nothing behind but that', () => {
    const list = put(restingPage(YEAR).replace('Answer', 'Always answer'))!;
    expect(list.text).toBe(`${LIST}\n\n${LIST.replace('Answer', 'Always answer')}`);
  });

  it('keeps the numbers of lessons it knows, and the day of another year', () => {
    const list = put('2024|CODE\n\n24#01\nBread is a slow teacher.\nDate: 28 Dec\n\n24#02\nAnswer the message you have been avoiding.\nThemes: work')!;
    expect(list.text).toBe(`${LIST}\n\n24#01\nBread is a slow teacher.\nDate: 2024-12-28\n\n26#3\nAnswer the message you have been avoiding.\nThemes: work`);
    // The number of another year stands there as he wrote it. The card says which one the lesson gets, and he can keep his.
    const draft = writtenOn(null, list.text, YEAR)!;
    const bread = (d: Draft) => planOf(d, YEAR).items.filter((i) => i.kind === 'new').map((i) => [i.number, i.was]);
    expect(planOf(draft, YEAR).otherYears).toEqual(['24#01']);
    expect(bread(draft)).toEqual([['26#4', '24#01']]);
    expect(bread({ ...draft, choices: { keepNumbers: true } })).toEqual([['24#01', undefined]]);
  });

  it('a lesson that has kept a number of another year is corrected like any other', () => {
    const y = add(YEAR, '24#7', 'Bread is a slow teacher.');
    const dated = edit(y, '24#7', { date: `${y.year}-03-12` });
    const plan = planOf(writtenOn(null, restingPage(dated).replace('slow', 'patient'), dated)!, dated);
    expect([plan.yearFrom, plan.items.flatMap((i) => i.changes.map((c) => c.field))]).toEqual([null, ['body']]);
  });

  describe('between two lessons', () => {
    const page = restingPage(YEAR);
    /** The caret stands in front of these words, and so many letters further up. */
    const at = (words: string, up = 0) => page.indexOf(words) - up;
    const between = (list: string, place: number, end = place) => putList(page, [place, end], list, YEAR);

    it('on the blank line, or in front of a number, it stands apart from both; the number that waits moves on', () => {
      const LISTED = '1. One thing.\n2. Another thing.';
      const want = `${LIST.replace('\n\n26#3', '\n\n26#4\nOne thing.\n\n26#5\nAnother thing.\n\n26#3')}\n\n26#6\n`;
      for (const place of [at('26#3', 1), at('26#3')]) expect(between(LISTED, place)!.text).toBe(want);
      expect(between(LISTED, at('26#3'))!.caret).toBe(want.indexOf('Another thing.') + 'Another thing.'.length);
      // Also in the place of a lesson that he has selected.
      const over = between(LISTED, at('26#2'), at('26#3'))!;
      expect(over.text).toContain('— Estonian Proverb\n\n26#4\nOne thing.\n\n26#5\nAnother thing.\n\n26#3\n');
    });

    it('one lesson as well, when it is one by itself; words alone go on where they are put', () => {
      expect(between('Festina lente.\n— Augustus', at('26#3', 1))!.text).toContain('Themes: simplicity\n\n26#4\nFestina lente.\n— Augustus\n\n26#3\n');
      expect(between('Festina lente.', at('26#3'))!.text).toContain('Themes: simplicity\n\n26#4\nFestina lente.\n\n26#3\n');
      expect(between('Festina lente.', at('26#3', 1))).toBeNull();
      expect(between('Themes: work', at('26#3', 1))).toBeNull();
      // Right behind the last word he goes on with the lesson above.
      const more = page.replace('Themes: simplicity\n', 'Themes: simplicity\n\n');
      expect(putList(more, [more.indexOf('26#3') - 2, more.indexOf('26#3') - 2], 'Festina lente.\n— Augustus', YEAR)).toBeNull();
    });

    it('below a number that has no words yet it is the text of that lesson', () => {
      const empty = page.replace('Answer the message you have been avoiding.', '');
      const below = empty.indexOf('26#3\n') + 5;
      expect(putList(empty, [below, below], 'One thing.\n\nAnother thing.', YEAR)).toBeNull();
    });
  });

  it('one that comes with the number of another lesson gets a free one, and he is told', () => {
    const list = put('26#2\nالبساطة.\n\n26#3\nأجب على الرسالة.')!;
    expect(list.text).toBe(`${LIST}\n\n26#4\nالبساطة.\n\n26#5\nأجب على الرسالة.`);
    expect(sayPut(list)).toBe('2 lessons put on the page. 2 of their numbers belong to other lessons in the book, so they got the next ones.');
    const one = put('26#3\nBread is a slow teacher.\n\n26#9\nSalt remembers the sea.')!;
    expect(sayPut(one)).toBe('2 lessons put on the page. 26#3 is another lesson in the book, so this one is 26#4.');
    // A place in a list is no number of the year, and nothing to speak of.
    expect(sayPut(put('#2\nBread is a slow teacher.\n\n#3\nSalt remembers the sea.')!)).toBe('2 lessons put on the page.');
    // All of it copied out and back, and one of them written anew over there.
    const all = restingPage(YEAR).replace('Answer the message you have been avoiding.', 'Reply today, however late it is.');
    const over = putList(restingPage(YEAR), [0, restingPage(YEAR).length], all, YEAR)!;
    const plan = planOf(listOn(null, over.text, YEAR, over.news)!, YEAR);
    expect(plan.items.map((i) => [i.number, i.kind])).toEqual([['26#1', 'same'], ['26#2', 'same'], ['26#4', 'new']]);
    expect(plan.gone.map((l) => l.number)).toEqual(['26#3']);
  });

  it('the page itself, corrected in a chat, changes its lessons, however much of one was rewritten', () => {
    const y = yearOf('26#1 ★\nHe who has a why to live can bear almost any how.\n— Friedrich Nietzsche\n\n26#2\nBread is a slow teacher.\n\n26#3\nWell begun is half done.\n— Aristotle');
    const page = `26#4\nWolves share while hyenas quarrel.\n\n${restingPage(y)}`;
    const over = putList(page, [0, page.length], page.replace('can bear almost', 'can softly almost'), y)!;
    const next = listOn(write(y, () => page), over.text, y, over.news)!;
    expect(over.taken).toEqual([]);
    expect(button(next, y)).toBe('Add 1 and change 1');
    expect(planOf(next, y).items.find((i) => i.kind === 'changed')).toMatchObject({ number: '26#1' });
  });

  it('pasted twice it is there twice under the same numbers, and only one of them is taken', () => {
    const first = put('1. Bread is a slow teacher.\n2. Salt remembers the sea.')!;
    const again = put('26#4\nBread is a slow teacher.\n\n26#5\nSalt remembers the sea.', first.text)!;
    expect(button(listOn(null, again.text, YEAR, again.news)!, YEAR)).toBe('Add 2 lessons');
    // Also when it comes with the numbers of other lessons, both times.
    const other = '26#1\nBread is a slow teacher.\n\n26#2\nSalt remembers the sea.';
    const twice = put(other, put(other)!.text)!;
    expect(twice.text).toBe(`${LIST}\n\n${['26#4\nBread is a slow teacher.\n\n26#5\nSalt remembers the sea.', '26#4\nBread is a slow teacher.\n\n26#5\nSalt remembers the sea.'].join('\n\n')}`);
    expect(button(listOn(null, twice.text, YEAR, twice.news)!, YEAR)).toBe('Add 2 lessons');
  });

  it('a new one that is a little like a lesson he has taken off the page is new all the same', () => {
    const y = yearOf('26#1\nEvery locked garden keeps the shape of the road, and nobody asks why.\n\n26#2\nBread is a slow teacher.');
    const page = restingPage(y);
    const over = putList(page, [0, page.indexOf('26#2')], '1. A borrowed umbrella outlasts the shape of the road, and nobody asks why.\n2. Salt remembers the sea.', y)!;
    expect(button(listOn(null, over.text, y, over.news)!, y)).toBe('Add 2 lessons');
  });

  it('but not one lesson, nor a text in the middle of a lesson', () => {
    expect(put('Bread is a slow teacher.\n— Somebody')).toBeNull();
    expect(put('')).toBeNull();
    const at = LIST.indexOf('simplicity!');
    expect(putList(LIST, [at, at], 'One thing.\n\nAnother thing.', YEAR)).toBeNull();
  });

  it('is read as it would be by itself, whatever list it is', () => {
    const y = demoYear();
    const page = restingPage(y);
    const asIs: string[] = [];
    const saved = (data: CommonplaceYear) => data.lessons.map((l) => lessonOf(data, l.id));
    for (const { name, text } of corpus) {
      const alone = makePlan(text, y);
      const list = putList(page, [page.length, page.length], text, y);
      if (!list) {
        if (alone.items.length > 1) asIs.push(name);
        continue;
      }
      const d = writtenOn(null, list.text, y)!;
      const [there, here] = [planOf(d, y), alone].map((p) => saved(applyPlan(y, p).data));
      expect(there, name).toEqual(here);
    }
    expect(asIs).toEqual([]);
  });
});

it('a list from elsewhere goes below the page, and the number that waits makes room for it', () => {
  expect(addBelow(null, '1. One.\n2. Two.', YEAR)).toEqual({ text: '1. One.\n2. Two.' });
  const page = write(YEAR, (t) => `${t}${NEW}\n\n26#5\n`);
  expect(addBelow(page, '1. One.\n2. Two.', YEAR).text).toBe(`${LIST}${NEW}\n\n1. One.\n2. Two.`);
});
