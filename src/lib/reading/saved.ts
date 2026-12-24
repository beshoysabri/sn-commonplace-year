/** A saved year, or a piece of one, among whatever else stands on a page. */
import { splitSynthesis } from '../fragments';
import { parseMarkdown } from '../markdown';
import type { CommonplaceYear } from '../../types/commonplace';
import type { Line, ReadLesson, Reading } from './types';

const START = /^@(?:lesson|commonplace):/;
/** "@body:" and its like. In a saved note they stand further in; some ways of copying take that away. */
const FIELD = /^@(?:title|important|date|sources|themes|references|original|originalLanguage|linkedLessons|visibility|createdAt|updatedAt|body|bodySources|reflection)\s*:/;

/** Its lines have lost the spaces in front of them, every one. */
const isFlat = (lines: string[]) => lines.some((s) => FIELD.test(s)) && !lines.some((s) => /^\s/.test(s) && FIELD.test(s.trim()));

/** Everything in a saved note is marked or stands further in: a line that does neither is not of it. */
const isOfNote = ({ s }: Line) => !s.trim() || /^(?:\s|@[a-z]+:|---$)/i.test(s);

/** The pieces of a saved note on a page, each from its first line to the one behind its last. */
export function findSaved(lines: Line[]): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const flat = isFlat(lines.map((l) => l.s));
  for (let i = 0; i < lines.length; i++) {
    if (!START.test(lines[i].s)) continue;
    // People, books and themes may have come along above the lessons.
    let from = i;
    const above = out.length > 0 ? out[out.length - 1][1] : 0;
    for (let k = i - 1; k >= above && isOfNote(lines[k]); k--) if (lines[k].s.startsWith('@')) from = k;
    let to = i + 1;
    for (i += 1; i < lines.length && (isOfNote(lines[i]) || flat); i++) if (lines[i].s.trim()) to = i + 1;
    out.push([from, to]);
    i -= 1;
  }
  return out;
}

interface Saved {
  year?: number;
  head: Pick<Reading, 'year' | 'theme'>;
  lessons: ReadLesson[];
  /** What it says besides its lessons. Of a whole year that is told in words, not line by line. */
  leftOut: Line[];
}

export function readSaved(written: string[], first: number): Saved {
  const start = written.findIndex((s) => START.test(s));
  const whole = written[start].startsWith('@commonplace:');
  const note = furtherIn(written.slice(start)).join('\n');
  const year = parseMarkdown(whole ? note : `@commonplace: year\n---\n${note}`);
  // Counted from the first line of what was read.
  const homeless = new Set(year.homeless?.map((n) => n + start - (whole ? 0 : 2)));
  const starts = written.flatMap((s, i) => (s.startsWith('@lesson:') ? [first + i] : []));
  return {
    ...(whole ? { year: year.year } : {}),
    head: whole ? { year: year.year, ...(year.theme ? { theme: year.theme } : {}) } : {},
    leftOut: written.flatMap((s, i) => (isLeftOut(s, i < start, whole) || homeless.has(i) ? [{ s, n: first + i }] : [])),
    lessons: year.lessons.map((l, i) => ({
      ...lessonOf(year, l.id),
      lines: [starts[i] ?? first, (starts[i + 1] ?? first + written.length) - 1],
    })),
  };
}

/** A line above the first lesson of a piece, or a field that no lesson has. */
const isLeftOut = (s: string, above: boolean, whole: boolean) =>
  !!s.trim() && s.trim() !== '---' && (above || (!whole && /^\s*@[a-z]+:/i.test(s) && !START.test(s) && !FIELD.test(s.trim())));

/** People, books and themes between the lessons of a piece are no part of them: each of their lines is listed. Of a whole year they are told in words. */
export function withoutOthers(written: string[], first: number): { lessons: string[]; left: Line[] } {
  const start = written.findIndex((s) => START.test(s));
  if (written[start].startsWith('@commonplace:')) return { lessons: written, left: [] };
  let inLesson = true;
  const others = written.map((s, i) => {
    if (START.test(s)) inLesson = true;
    else if (i > start && /^@[a-z]+:/i.test(s) && !FIELD.test(s)) inLesson = false;
    return !inLesson && !!s.trim() && s.trim() !== '---';
  });
  return { lessons: written.map((s, i) => (others[i] ? '' : s)), left: written.flatMap((s, i) => (others[i] ? [{ s, n: first + i }] : [])) };
}

/** Puts back the spaces in front of the lines of lessons that lost them. */
function furtherIn(written: string[]): string[] {
  if (!isFlat(written)) return written;
  let inLesson = false;
  return written.map((s) => {
    if (/^@[a-z]+:/i.test(s) && !FIELD.test(s)) {
      inLesson = s.startsWith('@lesson:');
      return s;
    }
    return inLesson && s.trim() && !/^\s/.test(s) ? `${FIELD.test(s) ? '  ' : '    '}${s}` : s;
  });
}

/** A lesson of a year in the shape the reader gives. */
export function lessonOf(year: CommonplaceYear, id: string): ReadLesson {
  const l = year.lessons.find((x) => x.id === id)!;
  const people = new Map(year.sources.map((s) => [s.id, s.name]));
  const themes = new Map(year.themes.map((t) => [t.id, t.name]));
  const works = new Map(year.references.map((r) => [r.id, r]));
  const numbers = new Map(year.lessons.map((x) => [x.id, x.number]));
  const names = (ids: string[], from: Map<string, string>) => ids.flatMap((x) => from.get(x) ?? []);
  // The note names nobody for the last quotes when nobody said them; here each quote has its place.
  const given = l.bodyAttributions?.some((s) => s.length > 0) ? l.bodyAttributions : null;
  const slots = given && Array.from({ length: Math.max(given.length, splitSynthesis(l.body).length) }, (_, i) => given[i] ?? []);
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
