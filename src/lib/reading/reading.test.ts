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

describe('reads lists as people write them', () => {
  it.each(corpus.map((c) => [c.name, c] as const))('%s', (_, c) => {
    expect(said(readLessons(c.text, { year: 2024 }))).toEqual(c.expect);
  });

  it.each(corpus.map((c) => [c.name, c] as const))('%s, with Windows line ends', (_, c) => {
    expect(said(readLessons(c.text.replace(/\r?\n/g, '\r\n'), { year: 2024 }))).toEqual(c.expect);
  });
});
