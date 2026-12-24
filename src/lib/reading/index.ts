/**
 * Turning any list of lessons into lessons: `divide` finds where each one
 * begins and ends, `readBlock` looks inside. Nothing is dropped without a
 * word: what has no place in a lesson is listed, or named in its `checks`.
 */
import { numberKey } from '../numbering';
import { textKey } from '../similar';
import type { CommonplaceYear } from '../../types/commonplace';
import { divide } from './divide';
import { readBlock } from './lesson';
import { isDivider, withoutPictureMarks } from './marks';
import { ownNumbers } from './numbers';
import { readReadable } from './readable';
import { findSaved, readSaved, withoutOthers } from './saved';
import { cleanLines, normalizeBreaks } from './text';
import type { Line, ReadLesson, ReadOptions, Reading, Split } from './types';

export { isDivider } from './marks';
export { isNumberLine } from './numbers';
export { lessonOf } from './saved';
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
  const names = new Map([...data.sources.map((s) => [s.id, s.name] as const), ...data.themes.map((t) => [t.id, t.name] as const), ...data.references.map((r) => [r.id, r.title] as const)]);
  return {
    year,
    isKnown: knows(data.sources.map((s) => s.name)),
    isTheme: knows(data.themes.map((t) => t.name)),
    isWork: knows(data.references.map((r) => r.title)),
    ownNumber: ownNumbers(year === data.year ? data : { ...data, year }),
    inBook: (number) => {
      const l = lessons.get(numberKey(number));
      return l && {
        body: l.body,
        names: [...l.sourceIds, ...l.themeIds, ...l.referenceIds].flatMap((id) => names.get(id) ?? []),
        ...(l.reflection ? { reflection: l.reflection } : {}),
        ...(l.originalText ? { original: l.originalText } : {}),
        ...(l.date ? { date: l.date } : {}),
      };
    },
  };
}

export function readLessons(raw: string, options: ReadOptions): Reading {
  const lines = cleanLines(raw);
  const written = normalizeBreaks(raw).split('\n');
  const readable = options.split ? null : readReadable(lines);
  if (readable) return readable;
  const saved = findSaved(lines);
  if (saved.length === 0) return readPage(lines, written, options);

  // Around a piece of a saved note other lessons may stand.
  const inside = (n: number) => saved.some(([from, to]) => n >= from && n < to);
  const around = readPage(lines.map((l) => (inside(l.n) ? { ...l, s: '' } : l)), written.map((s, n) => (inside(n) ? '' : s)), options);
  const pieces = saved.map(([from, to]) => {
    const { lessons, left } = withoutOthers(written.slice(from, to), from);
    const piece = readSaved(lessons, from);
    return { ...piece, leftOut: [...piece.leftOut, ...left] };
  });
  return {
    ...around,
    ...pieces.find((p) => p.year)?.head,
    lessons: [...around.lessons, ...pieces.flatMap((p) => p.lessons)].sort((a, b) => a.lines[0] - b.lines[0]),
    leftOut: [...around.leftOut, ...pieces.flatMap((p) => p.leftOut)].sort((a, b) => a.n - b.n),
    split: 'numbers',
    splits: ['numbers', ...(around.splits ?? []).filter((x) => x !== 'numbers')],
  };
}

/** "159866 likes", "Like": what stands below each quote on a page of Goodreads, and above the first one. */
const LIKES = /^\s*[\d.,]+\s+likes?(?:\s+like)?\s*$/i;
const ON_THAT_PAGE = /^\s*(?:like|(?:popular|all) quotes)\s*$/i;

function readPage(all: Line[], raw: string[], options: ReadOptions): Reading {
  const isPage = all.some((l) => LIKES.test(l.s));
  if (!isPage) return readLines(all, raw, options);
  const off = new Set(all.filter((l) => LIKES.test(l.s) || ON_THAT_PAGE.test(l.s)));
  // The tags belong to the quote above them, with or without a blank line in between.
  const tags = (i: number) => /^\s*tags:/i.test(all.slice(i).find((l) => !blank(l))?.s ?? '');
  const kept = all.flatMap((l, i) => (blank(l) && tags(i) ? [] : [i]));
  const reading = readLines(kept.map((i) => (off.has(all[i]) ? { ...all[i], s: '' } : all[i])), kept.map((i) => (off.has(all[i]) ? '' : raw[i])), options);
  return { ...reading, leftOut: [...reading.leftOut, ...off].sort((a, b) => a.n - b.n) };
}

function readLines(lines: Line[], written: string[], options: ReadOptions): Reading {
  if (lines.every(blank)) return { lessons: [], leftOut: [], split: 'one', splits: [] };
  const page = divide(lines, options, written);
  const reading: Reading = { ...(page.year ? { year: page.year } : {}), ...(page.theme ? { theme: page.theme } : {}), lessons: [], leftOut: [...page.left], split: 'one', splits: [] };
  const count = new Map<Split, number>();
  const lessons = new Map<ReadLesson, ReadLesson>();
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
    if (read) lessons.set(read, lesson);
  }
  reading.leftOut.push(...page.tops.filter((a) => !a.used).map((a) => a.line));
  const above = page.tops.flatMap(({ line, by = [] }) => {
    const starts = by.flatMap((l) => lessons.get(l)?.lines[0] ?? []);
    return starts.length > 0 ? [{ line, by: starts }] : [];
  });
  if (above.length > 0) reading.above = above;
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
  const all = reading.leftOut.flatMap((l) => [l, ...(l.with ?? [])]);
  const left = new Map(all.filter((l) => l.s.trim() && !isDivider(l.s)).map((l) => [l.n, lines[l.n] && !blank(lines[l.n]) ? lines[l.n] : l]));
  return { ...reading, leftOut: [...left.values()].sort((a, b) => a.n - b.n) };
}

function withSplit(reading: Reading, count: Map<Split, number>, any: boolean): Reading {
  const splits = [...count.keys()];
  const most = [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
  return { ...reading, splits, split: count.has('numbers') ? 'numbers' : (most ?? (any ? 'numbers' : 'one')) };
}
