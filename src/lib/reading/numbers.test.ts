import { describe, expect, it } from 'vitest';
import { createEmptyYear, createNewLesson } from '../data';
import { lessonsToText } from '../lesson-text';
import { knownIn, readLessons } from './index';
import { ownNumbers, readDashed, readNumberLine } from './numbers';

describe('the number at the start of a line', () => {
  it.each([
    ['24#07', '24#07', ''],
    ['24#07 ★ On beginning', '24#07', '★ On beginning'],
    ['- 24#7', '24#7', ''],
    ['**24#12 ⭐ Title**', '24#12', '⭐ Title'],
    ['## 24#7 · Title', '24#7', 'Title'],
    ['2024.1', '2024.1', ''],
    ['٢٤#٧', '24#7', ''],
    ['#٢٩', '29', ''],
    ['Lesson 7:', '7', ''],
    ['Number: 26#40', '26#40', ''],
    ['★ 26#6', '26#6', '★'],
    ['⭐ 26#6 On bread', '26#6', '⭐ On bread'],
  ])('%s', (line, number, head) => {
    expect(readNumberLine(line)).toMatchObject({ number, head });
  });

  it.each(['2024', '24 hours', '#path', '7', '1. A list', 'The 24#7 of it', '24-7 is a lie', '12.03'])('%s has none', (line) => {
    expect(readNumberLine(line)).toBeNull();
  });

  it('with a dash it counts when nothing but a star stands behind it', () => {
    expect(readDashed('26-06')).toMatchObject({ number: '26#06', year: '26' });
    expect(readDashed('2024-1 ★')).toMatchObject({ number: '24#1', head: '★' });
    expect(readDashed('24-7 is a lie')).toBeNull();
    expect(readDashed('2026-03-12')).toBeNull();
  });
});

it('behind the number stands a title, or the day', () => {
  const read = (head: string) => readLessons(`26#1 ${head}\nSalt remembers the sea.`, { year: 2026 }).lessons[0];
  expect(read('On salt')).toMatchObject({ title: 'On salt', body: 'Salt remembers the sea.' });
  for (const day of ['24 Dec', '★ 24 Dec', '- 24/12/2026', '24.12.2026']) expect(read(day)).toMatchObject({ date: '2026-12-24', body: 'Salt remembers the sea.' });
  expect(read('24 Dec').title).toBeUndefined();
  for (const day of ['24/12', '24.12']) expect(read(day)).toMatchObject({ date: '2026-12-24', body: 'Salt remembers the sea.' });
  // Nobody means the day with these.
  for (const title of ['24/7', '9/11']) expect(read(title)).toMatchObject({ title, body: 'Salt remembers the sea.' });
  expect(readLessons('★ 26#1\nSalt remembers the sea.', { year: 2026 }).lessons[0]).toMatchObject({ number: '26#1', important: true, body: 'Salt remembers the sea.' });
  for (const hash of ['# ★', '★ #', '⭐#']) {
    const [lesson] = readLessons(`${hash}\nSalt remembers the sea.\n— Somebody`, { year: 2026 }).lessons;
    expect([lesson.important, lesson.title, lesson.body, lesson.who]).toEqual([true, undefined, 'Salt remembers the sea.', ['Somebody']]);
  }
});

describe('numbers with a dash on a page', () => {
  const numbers = (text: string, year = 2026) => readLessons(text, { year }).lessons.map((l) => l.number ?? null);

  it('26-06 is a lesson of 2026', () => {
    const r = readLessons('26-06\nOur life is frittered away by detail.\n\n26-15\nA foolish consistency.', { year: 2026 });
    expect(r.lessons.map((l) => [l.number, l.body])).toEqual([['26#06', 'Our life is frittered away by detail.'], ['26#15', 'A foolish consistency.']]);
  });

  it('2024-1 is no head of a list, and two of them are numbers in any year', () => {
    const r = readLessons('2024-1\nOne.\n\n2024-2\nTwo.', { year: 2026 });
    expect([r.year, r.theme]).toEqual([undefined, undefined]);
    expect(numbers('2024-1\nOne.\n\n2024-2\nTwo.')).toEqual(['24#1', '24#2']);
  });

  it('24.1, 24.2 are the lessons of 2024; 26.1 alone is a day, and so are the days of a month', () => {
    expect(numbers('- 24.1\n\t- One.\n\t  — Rumi\n- 24.2\n\t- Two.', 2024)).toEqual(['24#1', '24#2']);
    expect(readLessons('26.1\nOne.', { year: 2026 }).lessons).toMatchObject([{ body: 'One.', date: '2026-01-26' }]);
    expect(readLessons('12.3\nOne.\n\n13.3\nTwo.', { year: 2026 }).lessons.map((l) => l.date)).toEqual(['2026-03-12', '2026-03-13']);
  });

  it('two digits and two more in a sentence are none', () => {
    expect(numbers('10-4\nOver and out.')).toEqual([null]);
  });
});

describe('both kinds of numbers on one page', () => {
  it('#29 below 26#06 starts a lesson, with a blank line or without one', () => {
    const text = '26#06\nOur life is frittered away by detail.\n— Henry David Thoreau\nThemes: simplicity\n\n#29\nKeep the spare chair free.\n#30\nWash the cup.';
    expect(readLessons(text, { year: 2026 }).lessons.map((l) => l.number)).toEqual(['26#06', '29', '30']);
  });

  it('“#1 rule: …” inside a lesson is text', () => {
    const r = readLessons('26#06\nMy rules.\n#1 rule: never be late.', { year: 2026 });
    expect(r.lessons).toMatchObject([{ number: '26#06', body: 'My rules.\n#1 rule: never be late.' }]);
  });
});

describe('numbers as a year writes them', () => {
  const written = (numberFormat: string, ...lessons: Array<[string, string]>) => {
    const y = createEmptyYear(2026);
    return { ...y, settings: { ...y.settings, numberFormat }, lessons: lessons.map(([number, body]) => createNewLesson(number, { body })) };
  };

  it('a new lesson typed in the same way is one', () => {
    const y = written('YY/N', ['26/1', 'One.']);
    expect(readLessons('26/77\nA new one.\n— Kabir', knownIn(y)).lessons).toMatchObject([{ number: '26/77', body: 'A new one.', who: ['Kabir'] }]);
    expect(readLessons('٢٦/٧٧\nمن جد وجد', knownIn(y)).lessons).toMatchObject([{ number: '26/77', body: 'من جد وجد' }]);
  });

  it('where digits alone are a number, a line of digits in a text is marked', () => {
    const y = written('N', ['1', 'I was born in\n1984\nand still learn.']);
    const text = lessonsToText(y);
    expect(text).toBe('1\nI was born in\n\\1984\nand still learn.');
    expect(readLessons(text, knownIn(y)).lessons).toMatchObject([{ body: 'I was born in\n1984\nand still learn.' }]);
    // "7 habits" is no number with a title.
    expect(readLessons('7 habits of people I like', knownIn(y)).lessons[0].number).toBeUndefined();
  });

  it('the common formats need nothing special', () => {
    expect(ownNumbers(createEmptyYear(2026))).toBeUndefined();
  });
});
