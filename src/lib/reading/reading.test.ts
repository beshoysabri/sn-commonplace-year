import { describe, expect, it } from 'vitest';
import corpus from './reading.corpus.json';
import { readLessons, type ReadLesson, type Reading } from './index';

/** The corpus speaks only of what a text says; what the reader adds (guesses, lines) is tested below. */
interface Expected {
  number?: string;
  title?: string;
  important?: boolean;
  body: string;
  who?: string[];
  whoByQuote?: string[][];
  from?: string[];
  themes?: string[];
  date?: string;
  reflection?: string;
  original?: string;
}

function plain(l: ReadLesson): Expected {
  const some = <T,>(x: T[] | undefined) => (x && x.length > 0 ? x : undefined);
  const out: Expected = {
    number: l.number,
    title: l.title,
    important: l.important || undefined,
    body: l.body,
    who: some(l.who),
    whoByQuote: l.whoByQuote,
    from: some(l.from?.map((w) => w.title)),
    themes: some(l.themes),
    date: l.date,
    reflection: l.reflection,
    original: l.original,
  };
  return JSON.parse(JSON.stringify(out));
}

const said = (r: Reading) =>
  JSON.parse(
    JSON.stringify({
      year: r.year,
      theme: r.theme,
      lessons: r.lessons.map(plain),
      leftover: r.leftOut.map((l) => l.s.trim()).join('\n') || undefined,
    }),
  );

describe('reads the lists the old importer read', () => {
  // The sample the importer of version 0.1 was tested with.
  const SAMPLE = `2024|CODE

- 24#01
\t- "The difficulty in the spiritual path is always what comes from ourselves."
\t  — Hazrat Inayat Khan
- 24#03
\t- Those who seek knowledge, collect something every day.
\t  Those who seek the Way, let go of something every day.
\t  — Lao Tzu
- 24#05
\t- Speak to people in a way that if they died the next day, you'd be satisfied with the last thing you said to them.
- 24#21
\t- "道恆無為而無不為" Nature always does nothing (does not hurry),
\t  yet nothing it does not accomplish. /
\t  No one seems to know How useful it is to be useless. /
\t  The wise man, then, when he must govern, knows how to do nothing. /
\t  That which acts on all and meddles in none-is heaven.
\t  —Lao Tzu / Thomas Merton / Thomas Merton / Thomas Merton
- 24#23
\t- "Judge not, that ye be not judged."/"The most dangerous psychological mistake is the projection of the shadow onto others."
\t  —Mathew 7:1-5/Carl Jung
- 24#33
\t- "Quod fieri non potest, patiendum est"  What Can't Be (Done) Cured Must Be Endured. /
\t  "Remove the judgment, and you have removed the thought 'I am hurt'."
\t- —Latin/English Proverb / Marcus Aurelius
`;

  it('the same lessons, with the same names', () => {
    const r = readLessons(SAMPLE, { year: 2024 });
    expect([r.year, r.theme, r.leftOut]).toEqual([2024, 'CODE', []]);
    expect(r.lessons.map((l) => [l.number, l.whoByQuote ?? l.who ?? null])).toEqual([
      ['24#01', ['Hazrat Inayat Khan']],
      ['24#03', ['Lao Tzu']],
      ['24#05', null],
      ['24#21', [['Lao Tzu'], ['Thomas Merton'], ['Thomas Merton'], ['Thomas Merton']]],
      ['24#23', [['Mathew 7:1-5'], ['Carl Jung']]],
      ['24#33', [['Latin/English Proverb'], ['Marcus Aurelius']]],
    ]);
    expect(r.lessons.flatMap((l) => l.checks)).toEqual([]);
  });

  it('says when quotes and names don’t match in number', () => {
    const r = readLessons('- 24#1\n\t- A / B / C\n\t  — One / Two\n', { year: 2024 });
    expect(r.lessons[0]).toMatchObject({ who: ['One', 'Two'], checks: ['3 quotes, 2 names'] });
  });

  it('an Arabic bullet is a text, not a name', () => {
    const r = readLessons('- 24#1\n\t- الصبر مفتاح الفرج\n\t  — مثل', { year: 2024 });
    expect(r.lessons[0]).toMatchObject({ body: 'الصبر مفتاح الفرج', who: ['مثل'] });
  });
});

describe('reads lists as people write them', () => {
  it.each(corpus.map((c) => [c.name, c] as const))('%s', (_, c) => {
    expect(said(readLessons(c.text, { year: 2024 }))).toEqual(c.expect);
  });

  it.each(corpus.map((c) => [c.name, c] as const))('%s, with Windows line ends', (_, c) => {
    expect(said(readLessons(c.text.replace(/\r?\n/g, '\r\n'), { year: 2024 }))).toEqual(c.expect);
  });
});
