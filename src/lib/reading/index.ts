/**
 * Turning any list of lessons into lessons: `divide` finds where each one
 * begins and ends, `readBlock` looks inside. Nothing is dropped without a
 * word: what has no place in a lesson is listed, or named in its `checks`.
 */
import { parseMarkdown } from '../markdown';
import { numberKey } from '../numbering';
import { textKey } from '../similar';
import type { CommonplaceYear } from '../../types/commonplace';
import { divide } from './divide';
import { readBlock } from './lesson';
import { isDivider, withoutPictureMarks } from './marks';
import { ownNumbers } from './numbers';
import { cleanLines, normalizeBreaks } from './text';
import type { Line, ReadLesson, ReadOptions, Reading, Split } from './types';

export { isDivider } from './marks';
export { isNumberLine } from './numbers';
export type { Field, Line, ReadLesson, ReadOptions, Reading, Split, Work } from './types';

const blank = (l: Line) => !l.s.trim();

/** What the reader can know of a year: its people, themes and books, and what each lesson says. */
export function knownIn(data: CommonplaceYear, year = data.year): ReadOptions {
  const knows = (names: string[]) => {
    const keys = new Set(names.map((n) => textKey(n)).filter(Boolean));
    // The same words are asked about again and again.
    const asked = new Map<string, boolean>();
    return (name: string) => {
      if (!asked.has(name)) asked.set(name, keys.has(textKey(name)));
      return asked.get(name)!;
    };
  };
  const lessons = new Map(data.lessons.map((l) => [numberKey(l.number), l]));
  return {
    year,
    isKnown: knows(data.sources.map((s) => s.name)),
    isTheme: knows(data.themes.map((t) => t.name)),
    isWork: knows(data.references.map((r) => r.title)),
    ownNumber: ownNumbers(year === data.year ? data : { ...data, year }),
    inBook: (number) => {
      const l = lessons.get(numberKey(number));
      return l && { body: l.body, ...(l.reflection ? { reflection: l.reflection } : {}), ...(l.originalText ? { original: l.originalText } : {}) };
    },
  };
}

export function readLessons(raw: string, options: ReadOptions): Reading {
  const lines = cleanLines(raw);
  if (lines.every(blank)) return { lessons: [], leftOut: [], split: 'one', splits: [] };
  const saved = lines.findIndex((l) => /^@(?:lesson|commonplace):/.test(l.s));
  if (saved >= 0) return fromNote(raw, lines);

  const page = divide(lines, options, normalizeBreaks(raw).split('\n'));
  const reading: Reading = { ...(page.year ? { year: page.year } : {}), ...(page.theme ? { theme: page.theme } : {}), lessons: [], leftOut: [...page.left], split: 'one', splits: [] };
  const count = new Map<Split, number>();
  for (const found of page.found) {
    const read = 'lesson' in found ? found.lesson : readBlock(found.block, options);
    const lesson = page.pictures ? asWritten(read) : read;
    if (!lesson) {
      const { start, head, lines: left } = (found as { block: { start?: Line; head?: Line; lines: Line[] } }).block;
      reading.leftOut.push(...(start ?? head ? [(start ?? head)!] : []), ...left);
      continue;
    }
    const split = 'lesson' in found ? found.split : (found.block.split ?? 'one');
    count.set(split, (count.get(split) ?? 0) + 1);
    reading.lessons.push(lesson);
  }
  reading.leftOut.push(...page.tops.filter((a) => !a.used).map((a) => a.line));
  reading.lessons.sort((a, b) => a.lines[0] - b.lines[0]);
  return withSplit(withLeftOut(reading, lines), count, page.found.length > 0);
}

/** The signs the reader put in front of lines for itself go before anybody sees them. */
function asWritten<T>(x: T): T {
  if (typeof x === 'string') return withoutPictureMarks(x) as T;
  if (Array.isArray(x)) return x.map(asWritten) as T;
  return x && typeof x === 'object' ? (Object.fromEntries(Object.entries(x).map(([k, v]) => [k, asWritten(v)])) as T) : x;
}

/** Each line that is in no lesson once, in the order of the page, as it stands there. */
function withLeftOut(reading: Reading, lines: Line[]): Reading {
  const left = new Map(reading.leftOut.filter((l) => l.s.trim() && !isDivider(l.s)).map((l) => [l.n, lines[l.n] && !blank(lines[l.n]) ? lines[l.n] : l]));
  return { ...reading, leftOut: [...left.values()].sort((a, b) => a.n - b.n) };
}

function withSplit(reading: Reading, count: Map<Split, number>, any: boolean): Reading {
  const splits = [...count.keys()];
  const most = [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
  return { ...reading, splits, split: count.has('numbers') ? 'numbers' : (most ?? (any ? 'numbers' : 'one')) };
}

// ---------------------------------------------------------------
// A saved note
// ---------------------------------------------------------------

function fromNote(raw: string, lines: Line[]): Reading {
  const whole = lines.some((l) => l.s.startsWith('@commonplace:'));
  const start = raw.search(whole ? /^@commonplace:/m : /^@lesson:/m);
  const year = parseMarkdown(whole ? raw.slice(start) : `@commonplace: year\n---\n${raw.slice(start)}`);
  // What belonged to nothing in it is left out like any other line.
  const at = raw.slice(0, start).split('\n').length - (whole ? 1 : 3);
  const homeless = new Set(year.homeless?.map((n) => at + n));
  const starts = lines.filter((l) => l.s.startsWith('@lesson:')).map((l) => l.n);
  const first = whole ? lines.findIndex((l) => l.s.startsWith('@commonplace:')) : (starts[0] ?? 0);
  return {
    ...(whole ? { year: year.year, ...(year.theme ? { theme: year.theme } : {}) } : {}),
    leftOut: lines.filter((l) => !blank(l) && (l.n < first || homeless.has(l.n))),
    lessons: year.lessons.map((l, i) => ({
      ...lessonOf(year, l.id),
      lines: [starts[i] ?? 0, (starts[i + 1] ?? lines.length) - 1],
    })),
    split: 'numbers',
    splits: ['numbers'],
  };
}

/** A lesson of a year in the shape the reader gives. */
export function lessonOf(year: CommonplaceYear, id: string): ReadLesson {
  const l = year.lessons.find((x) => x.id === id)!;
  const people = new Map(year.sources.map((s) => [s.id, s.name]));
  const themes = new Map(year.themes.map((t) => [t.id, t.name]));
  const works = new Map(year.references.map((r) => [r.id, r]));
  const numbers = new Map(year.lessons.map((x) => [x.id, x.number]));
  const names = (ids: string[], from: Map<string, string>) => ids.flatMap((x) => from.get(x) ?? []);
  const slots = l.bodyAttributions?.some((s) => s.length > 0) ? l.bodyAttributions : null;
  const placed = new Set(slots?.flat());
  const also = slots ? names(l.sourceIds.filter((x) => !placed.has(x)), people) : [];
  return {
    ...(l.number ? { number: l.number } : {}),
    ...(l.title ? { title: l.title } : {}),
    important: l.important,
    body: l.body,
    ...(slots ? { whoByQuote: slots.map((s) => names(s, people)) } : l.sourceIds.length > 0 ? { who: names(l.sourceIds, people) } : {}),
    ...(also.length > 0 ? { also } : {}),
    ...(l.referenceIds.length > 0
      ? { from: l.referenceIds.flatMap((x) => { const r = works.get(x); return r ? [{ title: r.title, ...(r.author ? { author: r.author } : {}) }] : []; }) }
      : {}),
    ...(l.themeIds.length > 0 ? { themes: names(l.themeIds, themes) } : {}),
    ...(l.date ? { date: l.date } : {}),
    ...(l.reflection ? { reflection: l.reflection } : {}),
    ...(l.originalText ? { original: l.originalText } : {}),
    ...(l.originalLanguage ? { language: l.originalLanguage } : {}),
    ...(l.linkedLessonIds.length > 0 || l.linkedElsewhere?.length
      ? { links: [...names(l.linkedLessonIds, numbers), ...(l.linkedElsewhere ?? [])] }
      : {}),
    shareable: l.visibility === 'shareable',
    emptied: [],
    guessed: [],
    checks: [],
    lines: [0, 0],
  };
}
