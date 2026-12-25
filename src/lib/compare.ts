/**
 * One lesson against its text on the page: what changes in it.
 *
 * Three things are compared for a lesson that was brought in to be edited:
 * what was brought, what the page says now, and what the book says now. Only
 * what was changed on the page is offered. Where the book has moved on as well
 * (the Table, another device), its words are shown and nothing is ticked.
 *
 * A lesson out of a list or a chat has no such beginning. In it, adding and
 * changing start ticked, and taking away never does: fewer quotes, a shorter
 * piece of the text, some of the names. Quotation marks, stars and line breaks
 * that got lost on the way are no change; the lesson keeps its own.
 *
 * What is shown is what will be written, to the letter.
 */
import { splitSynthesis } from './fragments';
import { joinItems, lessonToText, olderText, readOwn, slotsOf, writeDate, writeWho } from './lesson-text';
import { takesAway } from './match';
import { mend } from './mend';
import { numberKey } from './numbering';
import { lessonOf, readLessons, type Field, type ReadLesson, type ReadOptions } from './reading';
import { fingerprint, textKey, words } from './similar';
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
  /** It goes with the tick of the text: one doesn't make sense without the other. */
  with?: 'body';
  /** It stood in the text until now, and moves into a field of its own. */
  moves?: boolean;
}

/** Lessons that were brought onto the page, and how they looked then. */
export interface Loaded {
  /** Empty when the book has no such lesson any more. */
  id: UUID;
  text: string;
  /** The number it was brought under. */
  number?: string;
  /** Changed on another device since; the page may be the older one. */
  movedOn?: boolean;
}

export const MOVED_ON = 'The book has changed since';
export const ELSEWHERE = 'Changed on another device since';
/** Only the number is the same. It may be a lesson of its own that got here by accident. */
export const ANOTHER = 'Another text. Tick it to replace the old one';

const FIELDS = ['title', 'important', 'body', 'who', 'also', 'from', 'themes', 'date', 'reflection', 'original', 'links', 'shareable'] as const;
type Part = (typeof FIELDS)[number];
const TEXTS = ['title', 'body', 'reflection', 'original'] as const;
type TextPart = (typeof TEXTS)[number];
const isText = (field: Part): field is TextPart => (TEXTS as readonly string[]).includes(field);

const EMPTY: ReadLesson = { body: '', emptied: [], guessed: [], checks: [], lines: [0, 0] };

/** Names of quotes only where there are quotes to divide; else they are the lesson's as a whole. */
export function plainNames(r: ReadLesson): ReadLesson {
  const { who, whoByQuote: said, also, ...rest } = r;
  const whoByQuote = said && slotsOf(r);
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

const lined = (s: string) => s.split('\n').map((l) => l.trimEnd()).join('\n').trim();
const withLanguage = (s: string, r: ReadLesson) => [s, r.language].filter(Boolean).join(' · ');

/** What a text says about a field. `exact` tells even two kinds of quotation marks apart. */
function valueOf(r: ReadLesson, field: Part, year: number, exact: boolean): Value {
  const text = (s?: string): Value => {
    const shown = lined(s ?? '');
    return { shown, key: exact ? shown : loose(shown) };
  };
  const names = (list: string[], sign: ',' | ';'): Value => ({ shown: joinItems(list, sign), key: inAnyOrder(list.map(keyOf)) });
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
      return names(plainNames(r).also ?? [], ';');
    case 'from':
      return names((r.from ?? []).map((w) => w.title), ';');
    case 'themes':
      return names(r.themes ?? [], ',');
    case 'date':
      return { shown: r.date ? writeDate(r.date, year) : '', key: r.date ?? '' };
    case 'reflection':
      return text(r.reflection);
    case 'original': {
      const { shown, key } = text(r.original);
      return { shown: withLanguage(shown, r), key: withLanguage(key, r) };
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

// ---------------------------------------------------------------
// The lesson as the book has it
// ---------------------------------------------------------------

interface Own {
  /** In our own form, as it is put on the page. */
  text: string;
  /** Field by field, as it is… */
  written: ReadLesson;
  /** …and as the reader sees it. */
  seen: ReadLesson;
  faithful: boolean;
}

const owns = new WeakMap<CommonplaceYear, Map<string, Own>>();

function remembered<T>(all: WeakMap<CommonplaceYear, Map<string, T>>, data: CommonplaceYear, key: string, make: () => T): T {
  let known = all.get(data);
  if (!known) all.set(data, (known = new Map()));
  let value = known.get(key);
  if (value === undefined) known.set(key, (value = make()));
  return value;
}

/** How the reader sees a text of ours, and whether it says the same as what was written. */
function readBoth(text: string, written: ReadLesson, options: ReadOptions): Own {
  const { lessons } = readLessons(text, options);
  // Where the reader makes two lessons of it, the first of them is not this one.
  const seen = lessons.length === 1 ? lessons[0] : written;
  return { text, written, seen, faithful: FIELDS.every((f) => valueOf(seen, f, options.year, true).key === valueOf(written, f, options.year, true).key) };
}

const ownOf = (lesson: Lesson, data: CommonplaceYear, options: ReadOptions, older = false): Own =>
  remembered(owns, data, `${older ? '<' : ''}${lesson.id}`, () => {
    const text = lessonToText(data, lesson);
    return readBoth(older ? olderText(text, options.year, options.ownNumber) : text, lessonOf(data, lesson.id), options);
  });

/** Whether a copy has the older form of our text: a line that is marked now stands there without its mark, and none has a mark that it didn't have then. */
function isOlder(block: string, text: string, older: string): boolean {
  const [lines, now, then] = [block, text, older].map((t) => t.split('\n').map((l) => l.trim()));
  if (lines.some((l) => then.includes(l) && !now.includes(l))) return true;
  return !lines.some((l) => !then.includes(l) && (now.includes(l) || l.startsWith('\\')));
}

/** The same for a text it had once: as it was brought onto the page. */
const thenOf = (text: string, now: Own, data: CommonplaceYear, options: ReadOptions): Own =>
  text === now.text ? now : remembered(owns, data, `~${text}`, () => readBoth(text, readOwn(text, options.year, options.ownNumber) ?? EMPTY, options));

interface Plain {
  /** The lesson as it would come back in somebody's list: without stars, and a name under its text read as a name. */
  read: ReadLesson;
  /** Fields that stand inside its text, as the first Import wrote lessons. */
  inside: Part[];
}

const plains = new WeakMap<CommonplaceYear, Map<string, Plain>>();
const INSIDE = ['title', 'who', 'from', 'themes', 'date', 'reflection', 'original', 'links'] as const;

const plainOf = (lesson: Lesson, own: Own, data: CommonplaceYear, options: ReadOptions): Plain =>
  remembered(plains, data, own.text, () => {
    const base = asSeen(own);
    const { lessons } = readLessons(`#1\n${lesson.body}`, options);
    if (lessons.length !== 1 || !lessons[0].body) return { read: base, inside: [] };
    const [r] = lessons;
    const inside = INSIDE.filter((f) => speaksOf(r, f) && !speaksOf(base, f));
    const read: ReadLesson = { ...base, body: r.body, ...(base.themes && r.themes ? { themes: [...new Set([...base.themes, ...r.themes])] } : {}) };
    for (const f of inside) Object.assign(read, partOf(r, f));
    return { read, inside };
  });

/** The lesson as it is, its texts as the reader sees them. */
const asSeen = ({ written, seen }: Own): ReadLesson => (FIELDS.every((f) => speaksOf(seen, f) === speaksOf(written, f)) ? seen : written);

/** One field of a reading, with what belongs to it. */
function partOf(r: ReadLesson, field: Part): Partial<ReadLesson> {
  const keys: Array<keyof ReadLesson> = field === 'who' ? ['who', 'whoByQuote', 'also'] : field === 'original' ? ['original', 'language'] : [field];
  return Object.fromEntries(keys.filter((k) => r[k] !== undefined).map((k) => [k, r[k]]));
}

/** How many words and signs stand in one of two texts only. */
function apart(a: string, b: string): number {
  const left = new Map<string, number>();
  for (const w of loose(a).split(' ')) left.set(w, (left.get(w) ?? 0) + 1);
  let n = 0;
  for (const w of loose(b).split(' ')) {
    const k = left.get(w) ?? 0;
    if (k > 0) left.set(w, k - 1);
    else n += 1;
  }
  for (const k of left.values()) n += k;
  return n;
}

// ---------------------------------------------------------------
// The lesson against its text on the page
// ---------------------------------------------------------------

export interface Comparison {
  /** What will be written where it is ticked. */
  read: ReadLesson;
  changes: Change[];
}

/**
 * @param r what was read on the page, with his answers about names put in by `answer`
 * @param block the lines it was read from
 * @param other its words are not those of the lesson at all
 */
export function compareLesson(
  r: ReadLesson,
  block: string,
  lesson: Lesson,
  data: CommonplaceYear,
  brought: Loaded | null,
  options: ReadOptions,
  answer: (r: ReadLesson) => ReadLesson = (x) => x,
  other = false,
): Comparison {
  const now = ownOf(lesson, data, options);
  const text = brought?.text ?? now.text;
  const older = olderText(text, options.year, options.ownNumber);
  if ([text, older].some((t) => block.trim() === t.trim())) return { read: r, changes: [] };
  // Where the words of a lesson mislead the reader, what he does to it on its page is taken as written. The older form shows that.
  if (brought) {
    const found = compareBrought(r, block, { ...brought, text: older }, now, data, options, answer);
    return other ? { ...found, changes: notByItself(found.changes) } : found;
  }
  const own = older !== text && isOlder(block, text, older) ? ownOf(lesson, data, options, true) : now;
  // While he writes, the other lessons of the page say what they said a moment ago.
  const said = JSON.stringify({ ...r, lines: null });
  const last = lastPasted.get(lesson);
  if (last?.own !== own || last.said !== said) lastPasted.set(lesson, { own, said, found: comparePasted(r, lesson, own, data, options) });
  const { read, changes } = lastPasted.get(lesson)!.found;
  return { read: { ...read, lines: r.lines }, changes: changes.map((c) => ({ ...c })) };
}

const lastPasted = new WeakMap<Lesson, { own: Own; said: string; found: Comparison }>();

/**
 * The text of a lesson as its page has it, where a line that its mark keeps in the text has been read as something else:
 * a word corrected above it can mislead the reader. Null where every such line is in the text.
 */
export function textAsWritten(block: string, r: ReadLesson, { year, ownNumber }: ReadOptions): string | null {
  const marked = block.split('\n').flatMap((l) => /^\s*\\(.*\S)/.exec(l)?.[1].trim() ?? []);
  const text = marked.length > 0 ? readOwn(block, year, ownNumber)?.body : undefined;
  if (!text) return null;
  const [written, read] = [text, r.body].map((t) => t.split('\n').map((l) => l.replace(/\s+\/\s*$/, '').trim()));
  return marked.some((l) => written.includes(l) && !read.includes(l)) ? text : null;
}

/** He edited it as text: whatever he did there, he meant. */
function compareBrought(r: ReadLesson, block: string, brought: Loaded, today: Own, data: CommonplaceYear, options: ReadOptions, answer: (r: ReadLesson) => ReadLesson): Comparison {
  const { year } = options;
  const then = thenOf(brought.text, today, data, options);
  // Where the reader sees something in the text that isn't there, page and lesson are both read as written.
  const literal = !!r.number && block.trimStart().startsWith(r.number) && (!then.faithful || textAsWritten(block, r, options) !== null);
  const was = literal ? then.written : then.seen;
  const book = literal ? today.written : today.seen;
  const is = sayingItsLanguage(literal ? answer(readOwn(block, year, options.ownNumber) ?? r) : r, was);
  const read = { ...is };
  const changes: Change[] = [];
  const inOne = standsInOne(is);
  for (const field of FIELDS) {
    if (field === 'also' && inOne) continue;
    const [old, page, now] = [was, is, book].map((x) => valueOf(x, field, year, true));
    const moved = brought.movedOn ? ELSEWHERE : old.key !== now.key ? MOVED_ON : undefined;
    if (speaksOf(is, field)) {
      if (page.key === now.key || page.key === old.key || hasSameNames(field, is, book, true)) continue;
      let { after, before } = { after: page.shown, before: field === 'who' && inOne ? inOneLine(book, year) : now.shown };
      if (isText(field) && !literal && today.written[field] !== book[field]) {
        const own = today.written[field] ?? '';
        read[field] = mend(own, book[field] ?? '', is[field]!);
        [before, after] = field === 'original' ? [withLanguage(own, today.written), withLanguage(read[field]!, is)] : [own, read[field]!];
        if (before === after) continue;
      }
      const why = moved ?? (field !== 'also' && is.guessed.includes(field) ? 'A guess' : field === 'body' && isCutShort(book.body, is.body) ? 'Much shorter than the lesson' : undefined);
      changes.push({ field, before, after, on: !why, ...(why ? { why } : {}) });
    } else if (now.shown) {
      if (field !== 'also' && is.emptied.includes(field)) changes.push({ field, before: now.shown, after: '', on: !moved, ...(moved ? { why: moved } : {}) });
      else if (old.shown) changes.push({ field, before: now.shown, after: '', on: false, why: 'No longer on the page' });
    }
  }
  return { read, changes: withQuotes(changes, is, book) };
}

/** Nothing of another text goes into the lesson before he has said so, and then all of it together. */
function notByItself(changes: Change[]): Change[] {
  const text = changes.find((c) => c.field === 'body' && c.after);
  return changes.map((c): Change => {
    if (!c.on) return c;
    return c === text || !text ? { ...c, on: false, why: ANOTHER } : { ...c, on: false, with: 'body' };
  });
}

/** With a quote more or less, the names of the quotes go with the text: they would stand at other quotes without it. */
function withQuotes(changes: Change[], page: ReadLesson, book: ReadLesson): Change[] {
  const text = changes.find((c) => c.field === 'body');
  if (!text || quotesOf(page) === quotesOf(book)) return changes;
  const { on, why } = text;
  // A name that is not taken for a reason of its own needs no other one.
  return changes.map((c) => (c.field === 'who' && (c.on || !on) ? { field: c.field, before: c.before, after: c.after, on, ...(why ? { why } : {}), with: 'body' } : c));
}

/** It comes from a list or a chat: what it doesn't say, or says shorter, means nothing by itself. */
function comparePasted(r: ReadLesson, lesson: Lesson, own: Own, data: CommonplaceYear, options: ReadOptions): Comparison {
  const { year } = options;
  const plain = plainOf(lesson, own, data, options);
  // The text as it is, or without the name and the words of his own that still stand in it: whichever the page is nearer to.
  const taken = !!r.body && apart(r.body, plain.read.body) <= apart(r.body, asSeen(own).body);
  const book = taken ? plain.read : asSeen(own);
  const inside = new Set<Part>(taken ? plain.inside : []);
  const is = sayingItsLanguage(r, book);
  const read = { ...is };
  const value = (x: ReadLesson, field: Part) => valueOf(x, field, year, false);
  const asBefore = isDividedOtherwise(is, own.written) ? SHARED : [];
  // Our own text says a lesson as it is written, also what the reader would see otherwise in somebody's list.
  const isWritten = (field: Part) => value(is, field).key === value(own.written, field).key;
  const isSame = (field: Part) => value(is, field).key === value(book, field).key || isWritten(field) || hasSameNames(field, is, book, false) || asBefore.includes(field);

  const changes: Change[] = [];
  const inOne = standsInOne(is);
  for (const field of FIELDS) {
    if ((field === 'also' && inOne) || inside.has(field) || (field === 'body' && inside.size > 0)) continue;
    const was = value(own.written, field);
    if (!speaksOf(is, field)) {
      if (was.shown && field !== 'also' && is.emptied.includes(field)) changes.push({ field, before: was.shown, after: '', on: true });
      continue;
    }
    if (isSame(field)) continue;
    let { after, before } = { after: value(is, field).shown, before: field === 'who' && inOne ? inOneLine(own.written, year) : was.shown };
    if (isText(field)) {
      const mine = own.written[field] ?? '';
      read[field] = mend(mine, book[field] ?? '', is[field]!);
      [before, after] = field === 'original' ? [withLanguage(mine, own.written), withLanguage(read[field]!, is)] : [mine, read[field]!];
      if (before === after) continue;
    }
    const why = field !== 'also' && is.guessed.includes(field) ? 'A guess' : takenAway(field, is, book, year);
    changes.push({ field, before, after, on: !why, ...(why ? { why } : {}) });
  }

  // A name the reader misreads in our own text too ("Latin/English proverb") stays the one it is.
  if (!inside.has('who') && isSame('who') && value(own.seen, 'who').key !== value(own.written, 'who').key) {
    for (const k of ['who', 'whoByQuote', 'also'] as const) delete read[k];
    Object.assign(read, partOf(own.written, 'who'));
  }
  if (inside.size === 0) return { read, changes: withQuotes(changes, is, book) };
  changes.push(...changesInside());
  return { read, changes: FIELDS.flatMap((f) => changes.filter((c) => c.field === f)) };

  /** What differs in a text that holds its name, or his own words, as well. */
  function changesInside(): Change[] {
    const others = [...inside].filter((f) => speaksOf(is, f) && !isSame(f));
    if (isSame('body') && others.length === 0) return [];
    const mine = own.written.body;
    const why = [...inside].some((f) => f !== 'also' && is.guessed.includes(f as Field)) ? 'A guess' : takenAway('body', is, book, year);
    const state = { on: !why, ...(why ? { why } : {}) };
    if (others.length === 0) {
      // Only its words changed: they are changed where they stand.
      const body = mend(mine, book.body, is.body);
      const back = readLessons(`#1\n${body}`, options).lessons;
      if (back.length === 1 && value(back[0], 'body').key === value(is, 'body').key && [...inside].every((f) => value(back[0], f).key === value(book, f).key)) {
        read.body = body;
        return body === mine ? [] : [{ field: 'body', before: mine, after: body, ...state }];
      }
    }
    // Something else about it changed: the text keeps its own words, and the rest gets the field it belongs to.
    read.body = isSame('body') ? book.body : mend(book.body, book.body, is.body);
    const moves = [...inside].map((field): Change => {
      if (!speaksOf(is, field)) Object.assign(read, partOf(book, field));
      return { field, before: '', after: value(read, field).shown, ...state, with: 'body', moves: true };
    });
    return [{ field: 'body', before: mine, after: read.body, ...state }, ...moves];
  }
}

/** An original without its language says nothing about the language. */
const sayingItsLanguage = (is: ReadLesson, was: ReadLesson): ReadLesson => (is.original && !is.language && was.language ? { ...is, language: was.language } : is);

/** Without quotes to be divided among, all names of the page stand in one line. */
const standsInOne = (is: ReadLesson) => speaksOf(is, 'who') && !plainNames(is).whoByQuote;
const inOneLine = (r: ReadLesson, year: number) => [valueOf(r, 'who', year, true).shown, valueOf(r, 'also', year, true).shown].filter(Boolean).join('; ');

/** The same people. Which quote is whose is open on the page, or a pasted list with the same quotes doesn't say it. */
function hasSameNames(field: Part, page: ReadLesson, book: ReadLesson, brought: boolean): boolean {
  if (field !== 'who' || !sameNames(page, book)) return false;
  const silent = !brought && !!plainNames(book).whoByQuote && !plainNames(page).whoByQuote;
  return isOpenDivision(page) || (silent && (!page.body || quotesOf(page) === quotesOf(book)));
}

const SHARED: Part[] = ['body', 'who', 'also', 'reflection'];

/** The same words in all, but on one side a name, or his own words, still stand in the text: nothing was changed. */
function isDividedOtherwise(page: ReadLesson, book: ReadLesson): boolean {
  const all = (r: ReadLesson) => words([r.body, ...everyone(r), r.reflection ?? ''].join(' ')).sort().join(' ');
  return !!page.body && (!sameNames(page, book) || !page.reflection !== !book.reflection) && all(page) === all(book);
}

/** Adding and changing start ticked, taking away doesn't. */
function takenAway(field: Part, is: ReadLesson, book: ReadLesson, year: number): string | undefined {
  if (isText(field)) {
    if (field === 'body' && quotesOf(is) < quotesOf(book)) return 'Fewer quotes than the lesson';
    const [before, after] = [book[field] ?? '', is[field] ?? ''];
    return isCutShort(before, after) ? 'Much shorter than the lesson' : takesAway(before, after) ? 'Shorter than the lesson' : undefined;
  }
  // The names of half its quotes say nothing about the other half.
  if (field === 'who' && is.body && quotesOf(is) < quotesOf(book)) return 'Fewer quotes than the lesson';
  const list = (r: ReadLesson): string[] | null =>
    field === 'who' ? everyone(r).map(keyOf) : field === 'also' ? (r.also ?? []).map(keyOf) : field === 'from' || field === 'themes' || field === 'links' ? valueOf(r, field, year, false).key.split('|').filter(Boolean) : null;
  const [has, had] = [list(is), new Set(list(book))];
  return has && had.size > new Set(has).size && has.every((x) => had.has(x)) ? 'Fewer than the lesson has' : undefined;
}

/** The new text is only a part of the old one, and little of it. */
function isCutShort(before: string, after: string): boolean {
  const a = fingerprint(before);
  const b = fingerprint(after);
  if (b.size >= a.size * 0.6) return false;
  let shared = 0;
  for (const [w, n] of b.counts) shared += Math.min(n, a.counts.get(w) ?? 0);
  return shared >= b.size * 0.9;
}
