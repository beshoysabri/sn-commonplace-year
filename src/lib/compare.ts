/**
 * One lesson against its text on the page: what changes in it.
 *
 * Three things are compared for a lesson that was brought in to be edited:
 * what was brought, what the page says now, and what the book says now. Only
 * what was changed on the page is offered. Where the book has moved on as well
 * (the Table, another device), its words are shown and nothing is ticked.
 */
import { splitSynthesis } from './fragments';
import { lessonToText, readOwn, writeDate, writeWho } from './lesson-text';
import { onlyCuts } from './match';
import { numberKey } from './numbering';
import { readLessons, type Field, type ReadLesson, type ReadOptions } from './reading';
import { fingerprint, textKey } from './similar';
import type { CommonplaceYear, Lesson, UUID } from '../types/commonplace';

export interface Change {
  field: Field | 'number' | 'also';
  before: string;
  after: string;
  /** Ticked unless he says otherwise. */
  on: boolean;
  /** Why it isn't ticked. */
  why?: string;
  /** It can't be ticked either: the number belongs to another lesson. */
  blocked?: boolean;
}

/** Lessons that were brought onto the page, and how they looked then. */
export interface Loaded {
  id: UUID;
  text: string;
  /** Changed on another device since; the page may be the older one. */
  movedOn?: boolean;
}

export const MOVED_ON = 'The book has changed since';
const ELSEWHERE = 'Changed on another device since';

const FIELDS = ['title', 'important', 'body', 'who', 'also', 'from', 'themes', 'date', 'reflection', 'original', 'links', 'shareable'] as const;
type Part = (typeof FIELDS)[number];

/** Names of quotes only where there are quotes to divide; else they are the lesson's as a whole. */
export function plainNames(r: ReadLesson): ReadLesson {
  const { who, whoByQuote, also, ...rest } = r;
  if (whoByQuote && whoByQuote.length > 1 && whoByQuote.some((s) => s.length > 0)) return { ...rest, whoByQuote, ...(also ? { also } : {}) };
  const all = [...(whoByQuote?.flat() ?? who ?? []), ...(also ?? [])];
  return { ...rest, ...(who || whoByQuote || also ? { who: [...new Set(all)] } : {}) };
}

export const everyone = (r: ReadLesson): string[] => [...(r.whoByQuote?.flat() ?? r.who ?? []), ...(r.also ?? [])];

const keyOf = (name: string) => textKey(name) || name;
const inAnyOrder = (list: string[]) => [...new Set(list.filter((x) => x.trim()))].sort().join('|');
const sameNames = (a: ReadLesson, b: ReadLesson) => inAnyOrder(everyone(a).map(keyOf)) === inAnyOrder(everyone(b).map(keyOf));

interface Value {
  /** For him to read. */
  shown: string;
  /** To be compared. */
  key: string;
}

/** What a text says about a field. `exact` tells even two kinds of quotation marks apart. */
function valueOf(r: ReadLesson, field: Part, year: number, exact: boolean): Value {
  const text = (s?: string): Value => {
    const shown = (s ?? '').split('\n').map((l) => l.trimEnd()).join('\n').trim();
    return { shown, key: exact ? shown : loose(shown) };
  };
  const names = (list: string[], sign: string): Value => ({ shown: list.join(sign), key: inAnyOrder(list.map(keyOf)) });
  switch (field) {
    case 'title':
      return text(r.title);
    case 'important':
      return { shown: r.important ? '★' : '', key: r.important ? '★' : '' };
    case 'body': {
      const { shown, key } = text(r.body);
      // The same words with quotation marks around them, or without, are the same text.
      return { shown, key: exact ? key : splitSynthesis(r.body).map((q) => unquoted(loose(q))).join(' / ') };
    }
    case 'who': {
      const who = plainNames(r);
      return {
        shown: writeWho(who).replace(/^[?\s/]+$/, ''),
        key: who.whoByQuote ? who.whoByQuote.map((s) => s.map(keyOf).join(';')).join('/') : (who.who ?? []).map(keyOf).join(';'),
      };
    }
    case 'also':
      return names(plainNames(r).also ?? [], '; ');
    case 'from':
      return names((r.from ?? []).map((w) => w.title), '; ');
    case 'themes':
      return names(r.themes ?? [], ', ');
    case 'date':
      return { shown: r.date ? writeDate(r.date, year) : '', key: r.date ?? '' };
    case 'reflection':
      return text(r.reflection);
    case 'original': {
      const { shown, key } = text(r.original);
      const add = (s: string) => [s, r.language].filter(Boolean).join(' · ');
      return { shown: add(shown), key: add(key) };
    }
    case 'links':
      return { shown: (r.links ?? []).join(', '), key: inAnyOrder((r.links ?? []).map(numberKey)) };
    case 'shareable':
      return { shown: r.shareable ? 'yes' : '', key: r.shareable ? 'yes' : '' };
  }
}

const loose = (s: string) => s.replace(/\s+/g, ' ').replace(/[“”„«»]/g, '"').replace(/[’‘]/g, "'").trim();
const unquoted = (s: string) => (/^"[^"]*"$/.test(s) ? s.slice(1, -1).trim() : s);

/** Whether the text speaks about a field at all. */
export function speaksOf(r: ReadLesson, field: Part): boolean {
  switch (field) {
    case 'who':
      return !!r.who?.length || !!r.whoByQuote || !!r.also?.length;
    case 'original':
      return r.original !== undefined;
    case 'body':
      return !!r.body;
    case 'important':
    case 'shareable':
      return !!r[field];
    default:
      return r[field] !== undefined;
  }
}

/** Whether two readings say the same, down to the author and the year of a book. */
export function readAlike(a: ReadLesson, b: ReadLesson, year: number): boolean {
  const works = (r: ReadLesson) => (r.from ?? []).map((w) => `${keyOf(w.title)}|${keyOf(w.author ?? '')}|${w.year ?? ''}`).sort().join('\n');
  return works(a) === works(b) && FIELDS.every((f) => valueOf(a, f, year, true).key === valueOf(b, f, year, true).key);
}

const quotesOf = (r: ReadLesson) => splitSynthesis(r.body).length;

/** Several names and several quotes, but not one for each: who said which is open. */
const isOpenDivision = (r: ReadLesson) => {
  const names = plainNames(r);
  const n = names.who?.length ?? 0;
  return !names.whoByQuote && n > 1 && quotesOf(r) > 1 && n !== quotesOf(r);
};

/** The new text is only a part of the old one, and little of it. */
function isCutShort(before: string, after: string): boolean {
  const a = fingerprint(before);
  const b = fingerprint(after);
  if (b.size >= a.size * 0.6) return false;
  let shared = 0;
  for (const [w, n] of b.counts) shared += Math.min(n, a.counts.get(w) ?? 0);
  return shared >= b.size * 0.9;
}

interface Own {
  /** As the reader sees it, and as it was written. */
  seen: ReadLesson | null;
  written: ReadLesson;
  faithful: boolean;
}
const owns = new WeakMap<CommonplaceYear, Map<string, Own>>();

/**
 * How the reader sees a lesson's own text. When it reads something into it that
 * isn't there (a name inside the text), page and lesson are both read as written.
 */
function readBoth(text: string, data: CommonplaceYear, options: ReadOptions): Own {
  let known = owns.get(data);
  if (!known) owns.set(data, (known = new Map()));
  let own = known.get(text);
  if (!own) {
    const seen = readLessons(text, options).lessons[0] ?? null;
    const written = readOwn(text, options.year)!;
    const faithful = !!seen && FIELDS.every((f) => valueOf(seen, f, options.year, true).key === valueOf(written, f, options.year, true).key);
    known.set(text, (own = { seen, written, faithful }));
  }
  return own;
}

export interface Comparison {
  read: ReadLesson;
  changes: Change[];
}

/**
 * @param r what was read on the page, with his answers about names put in by `answer`
 * @param block the lines it was read from
 */
export function compareLesson(
  r: ReadLesson,
  block: string,
  lesson: Lesson,
  data: CommonplaceYear,
  brought: Loaded | null,
  options: ReadOptions,
  answer: (r: ReadLesson) => ReadLesson = (x) => x,
): Comparison {
  const nowText = lessonToText(data, lesson);
  const thenText = brought?.text ?? nowText;
  if (block.trim() === thenText.trim()) return { read: r, changes: [] };

  const then = readBoth(thenText, data, options);
  const today = thenText === nowText ? then : readBoth(nowText, data, options);
  const ours = !!r.number && block.trimStart().startsWith(r.number);
  const literal = !!brought && !then.faithful && ours;
  const pick = (o: Own) => (literal || !o.seen ? o.written : o.seen);
  const was = pick(then);
  const book = pick(today);
  let is = literal ? answer(readOwn(block, options.year) ?? r) : r;
  // An original without its language says nothing about the language.
  if (is.original && !is.language && was.language) is = { ...is, language: was.language };

  const exact = !!brought;
  const year = options.year;
  const value = (x: ReadLesson, f: Part) => valueOf(x, f, year, exact);
  const changes: Change[] = [];
  // Without quotes to be divided among, all names of the page stand in one line.
  const inOne = speaksOf(is, 'who') && !plainNames(is).whoByQuote;
  for (const field of FIELDS) {
    if (field === 'also' && inOne) continue;
    const [old, page, now] = [value(was, field), value(is, field), value(book, field)];
    if (speaksOf(is, field)) {
      if (page.key === now.key || (brought && page.key === old.key) || saysTheSame(field, is, book, !!brought)) continue;
      const why = brought?.movedOn
        ? ELSEWHERE
        : old.key !== now.key
          ? MOVED_ON
          : field !== 'also' && is.guessed.includes(field)
            ? 'A guess'
            : field === 'body'
              ? shorter(book.body, is.body, !!brought)
              : undefined;
      const before = field === 'who' && inOne ? [now.shown, value(book, 'also').shown].filter(Boolean).join('; ') : now.shown;
      changes.push({ field, before, after: page.shown, on: !why, ...(why ? { why } : {}) });
    } else if (now.shown) {
      const moved = brought?.movedOn ? ELSEWHERE : old.key !== now.key ? MOVED_ON : null;
      if (field !== 'also' && is.emptied.includes(field)) changes.push({ field, before: now.shown, after: '', on: !moved, ...(moved ? { why: moved } : {}) });
      else if (brought && old.shown) changes.push({ field, before: now.shown, after: '', on: false, why: 'No longer on the page' });
    }
  }
  // When a name was read out of the text on both sides, the text can't change without it.
  if (!literal && !today.faithful && changes.some((c) => c.field === 'body' && c.on)) {
    for (const field of ['who', 'from', 'reflection'] as const) {
      const [page, written] = [value(is, field), value(today.written, field)];
      if (page.shown && page.key !== written.key && !changes.some((c) => c.field === field)) changes.push({ field, before: written.shown, after: page.shown, on: true });
    }
  }
  return { read: is, changes };
}

/** Differences that mean nothing. */
function saysTheSame(field: Part, page: ReadLesson, book: ReadLesson, brought: boolean): boolean {
  // The name may still stand inside the text on one of the two sides.
  if (field === 'body' && !brought) return textKey(page.body) === textKey(`${book.body} ${everyone(book).join(' ')}`) && everyone(book).length > 0;
  if (field !== 'who' || !sameNames(page, book)) return false;
  // The same people. Which quote is whose is open on the page, or a pasted list with the same quotes doesn't say it.
  const silent = !brought && !!plainNames(book).whoByQuote && !plainNames(page).whoByQuote;
  return isOpenDivision(page) || (silent && (!page.body || quotesOf(page) === quotesOf(book)));
}

/** Adding and changing start ticked, taking words away does not. In a lesson he brought in, he cut them himself. */
function shorter(before: string, after: string, brought: boolean): string | undefined {
  if (isCutShort(before, after)) return 'Much shorter than the lesson';
  return !brought && onlyCuts(before, after) ? 'Shorter than the lesson' : undefined;
}
