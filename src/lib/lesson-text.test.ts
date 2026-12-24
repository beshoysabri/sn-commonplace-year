import { describe, expect, it } from 'vitest';
import { createSampleYear } from './data';
import { lessonsToText, lessonToText, readOwn, writeDate, writeLesson } from './lesson-text';
import { lessonOf, readLessons, type ReadLesson } from './reading';
import { randomYear } from '../test/randomYear';
import { seeded } from '../test/random';

/** What the text says, without how it was read. */
function said(l: ReadLesson | null) {
  if (!l) return null;
  const { lines, emptied, guessed, checks, ...rest } = l;
  void [lines, emptied, guessed, checks];
  const from = rest.from?.map((w) => w.title);
  // Blank lines around a text and spaces at the end of a line say nothing.
  const calm = (s?: string) => s?.split('\n').map((x) => x.trimEnd()).join('\n').replace(/^\n+/, '').trimEnd();
  const slots = rest.whoByQuote?.some((s) => s.length > 0) ? rest.whoByQuote : undefined;
  return JSON.parse(
    JSON.stringify({
      ...rest,
      body: calm(rest.body),
      reflection: calm(rest.reflection),
      original: calm(rest.original),
      from: from?.length ? from : undefined,
      who: !slots && rest.who?.length ? rest.who : undefined,
      whoByQuote: slots,
      important: rest.important || undefined,
      shareable: rest.shareable || undefined,
    }),
  );
}

describe('a lesson as text', () => {
  it('reads like something he would write', () => {
    const y = createSampleYear(2023);
    expect(lessonToText(y, y.lessons[1])).toBe(
      [
        '23#2 ★',
        '"I shall either find a way or make one." /',
        'Once you start to walk on the way, the way appears. /',
        '"Wherever you are is the entry point." /',
        'Above all, keep walking, but by sitting still, and the more one sits still, the closer one comes to feeling ill. Thus if one just keeps on walking, everything will be all right. /',
        'You cannot travel on the Path until you become the path itself.',
        '— Hannibal / Rumi / Kabir / Søren Kierkegaard / Helena Petrovna Blavatsky',
        'Themes: path',
        'Date: 14 Feb',
        'Original (latin): AUT VIAM INVENIAM AUT FACIAM',
        'Reflection: Five voices, one argument. The path is a verb, not a noun.',
      ].join('\n'),
    );
  });

  it('says that a title is one where it reads like a day', () => {
    const text = '26#1\nTitle: 12 March\nBread is a slow teacher.\nDate: 14 Mar';
    const read = readOwn(text, 2026)!;
    expect([read.title, read.date]).toEqual(['12 March', '2026-03-14']);
    expect(writeLesson(read, 2026)).toBe(text);
  });

  it('writes a date the short way inside the year', () => {
    expect(writeDate('2024-03-12', 2024)).toBe('12 Mar');
    expect(writeDate('2023-03-12', 2024)).toBe('2023-03-12');
  });

  it('comes back exactly, whatever the year holds', () => {
    for (let seed = 1; seed <= 400; seed++) {
      const y = randomYear(seeded(seed));
      for (const l of y.lessons) {
        const text = lessonToText(y, l);
        expect(said(readOwn(text, y.year)), `seed ${seed}, ${l.number}\n${text}`).toEqual(said(lessonOf(y, l.id)));
      }
    }
  });

  it('a whole year is divided into the same lessons by the reader', () => {
    for (let seed = 1; seed <= 400; seed++) {
      const y = randomYear(seeded(seed));
      const read = readLessons(lessonsToText(y), { year: y.year });
      expect(read.lessons.map((l) => l.number), `seed ${seed}`).toEqual(y.lessons.map((l) => l.number));
      expect(read.leftOut, `seed ${seed}`).toEqual([]);
    }
  });

  it('is read as it stands by the reader for the sample year', () => {
    const y = createSampleYear(2023);
    const read = readLessons(lessonsToText(y), { year: 2023 });
    expect(read.lessons.map(said)).toEqual(y.lessons.map((l) => said(lessonOf(y, l.id))));
  });
});
