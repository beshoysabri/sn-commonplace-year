/**
 * What a text means for the year: which lessons are new, which are there
 * already, and what changes in them. Nothing here writes; `applyPlan` does,
 * with what he left ticked.
 *
 * The rule he can rely on: adding and changing start ticked, taking away
 * never does. A line, or a lesson, that is missing from the page is only
 * offered for removal, because half an answer from a chat, or a list from
 * last month, is missing things without meaning anything by it. Which lesson
 * of the book a text is, is decided in match.ts; what changes in it, in
 * compare.ts.
 */
import { titleHere } from './apply';
import { compareLesson, ELSEWHERE, everyone, MOVED_ON, readAlike, textAsWritten, type Change, type Loaded } from './compare';
import { splitSynthesis } from './fragments';
import { isAside, lostWords, readAside, readOwn, writeNumber } from './lesson-text';
import { parseMarkdown } from './markdown';
import { pairUp, type BookLesson, type PageLesson, type Pairing } from './match';
import { lastIndex, numberDispenser, numberKey, numberWriter, readNumber } from './numbering';
import { entityName, type Entity, type LinkKind } from './ops';
import { knownIn, readLessons, type Line, type ReadLesson, type Reading, type ReadOptions } from './reading';
import { GAP } from './reading/marks';
import { ownNumbers } from './reading/numbers';
import { cleanLines, normalizeBreaks } from './reading/text';
import { editDistance, probablySameName, textKey, words } from './similar';
import type { Applied } from './apply';
import type { Work } from './reading/types';
import type { CommonplaceYear, Lesson, PageChoices, UUID } from '../types/commonplace';

export { applyPlan, drawItem, isPartOnly, linkNumbers, type Applied } from './apply';
export type { Change, Loaded } from './compare';

export interface PlanItem {
  /** The lesson's name on the page; the same as long as its number and first words are. */
  key: string;
  /** 'none' brings nothing that could be used: a number the book doesn't have, without a text. */
  kind: 'new' | 'changed' | 'same' | 'none';
  /** As it was read, and the same with his answers about names put in. */
  source: ReadLesson;
  read: ReadLesson;
  /** The lesson it is, when there is one. */
  lesson: Lesson | null;
  /** The lesson it is much like, when that isn't sure. */
  like: Lesson | null;
  /** It has the number of `lesson`, and other words: nothing of it is ticked by itself. */
  other: boolean;
  /** The same words stand further up on the page: not taken unless he says so. */
  twin: boolean;
  /** It was deleted from the book since it was brought here, and nothing in it was changed: not taken either. */
  deleted: boolean;
  /** The number it has, or will get; empty while it is left out and has none. */
  number: string;
  /** The number a new lesson was written with, where it gets another one. */
  was?: string;
  changes: Change[];
  /** What he should know before pressing the button. */
  notes: string[];
  /** Notes to himself that stand under it on the page; they are among `notes`. */
  asides: string[];
  /** Questions about its names, by the keys of the plan's `names`. */
  asks: string[];
}

/** A new name that is probably a known one, or another new one on the page. */
export interface NewName {
  key: string;
  kind: LinkKind;
  name: string;
  like: { name: string };
  /** What he said; nothing yet when it is missing. */
  answer?: 'same' | 'other';
}

/** A year as it was saved, pasted as a whole. */
export interface WholeYear {
  year: CommonplaceYear;
  /** Its letter, theme and details come along. */
  taken: boolean;
  /** What of it is not taken, in words. */
  left: string[];
}

export interface Plan {
  /** The year these lessons belong to; not the note's when an empty note takes the list's. */
  year: number;
  yearFrom: { year: number; theme?: string; taken: boolean } | null;
  whole: WholeYear | null;
  items: PlanItem[];
  /** Lessons that were brought onto the page and are no longer there. */
  gone: Lesson[];
  names: NewName[];
  /** The list has numbers of its own: they stand for other lessons in the book. */
  ownCount: boolean;
  /** Numbers of another year in front of new lessons, as they are written. Only when he says so are they kept. */
  otherYears: string[];
  reading: Reading;
}

/** What he decided, by the keys of the plan. */
export interface Choices extends Omit<PageChoices, 'split' | Decided>, Required<Pick<PageChoices, Decided>> {
  split?: ReadOptions['split'];
}
type Decided = 'as' | 'ticks' | 'remove' | 'names';

export const NO_CHOICES: Choices = { as: {}, ticks: {}, remove: [], names: {} };

export const nameKey = (kind: LinkKind, name: string) => `${kind}|${textKey(name) || name}`;
export const tickKey = (item: Pick<PlanItem, 'key'>, field: Change['field']) => `${item.key}|${field}`;
/** He has written the lesson anew at its place: its other words are meant for it. */
export const anewKey = (item: Pick<PlanItem, 'key'>) => `${item.key}|anew`;
/** What moves out of the text goes with its tick. */
export const tickOf = (item: Pick<PlanItem, 'key'>, change: Change) => tickKey(item, change.with ?? change.field);
export const isTicked = (item: Pick<PlanItem, 'key'>, change: Change, choices: Choices) => !change.blocked && (choices.ticks[tickOf(item, change)] ?? change.on);

/** Left out by him, or because the same words stand on the page already, or were deleted from the book. */
export function isLeftOut(item: Pick<PlanItem, 'key' | 'twin' | 'deleted'>, choices: Choices): boolean {
  const as = choices.as[item.key];
  return as === 'skip' || ((item.twin || item.deleted) && as !== 'new');
}

/** What happens to an item, with his choices. */
export function outcome(item: PlanItem, choices: Choices): 'add' | 'change' | 'none' {
  if (item.kind === 'none' || isLeftOut(item, choices)) return 'none';
  if (item.kind === 'new' || choices.as[item.key] === 'new') return 'add';
  return item.changes.some((c) => isTicked(item, c, choices)) ? 'change' : 'none';
}

const SAYS_MORE = 'Up there it says something else about it';

/**
 * Words on the page that don't go into the book, though he never said so: a
 * change that waits for a tick or an answer, the same quote once more with
 * something else about it.
 */
export function isOpen(item: PlanItem, choices: Choices): boolean {
  if (choices.as[item.key]) return false;
  if (item.twin) return item.notes.includes(SAYS_MORE);
  const waits = (c: Change) => !c.on && !c.blocked && c.field !== 'number' && !!c.after && choices.ticks[tickOf(item, c)] === undefined;
  return item.kind === 'changed' && item.changes.some(waits);
}

// ---------------------------------------------------------------
// Reading the page
// ---------------------------------------------------------------

interface Page {
  reading: Reading;
  /** The lines of a lesson, without the notes between them. */
  block: (r: ReadLesson) => string;
  /** Notes to himself, by the line they stand on. */
  asides: Line[];
  lines: string[];
  /** Made of several texts, each read by itself, a list of another year with that year. */
  apart?: boolean;
}

const NOTE_TEXT = /^@(?:lesson|commonplace):/m;

const lastPages = new WeakMap<CommonplaceYear, Array<{ id: string; page: Page }>>();

/** One key asks for the page several times: for the plan, for what was decided about its lessons, before and after. */
function pageOf(text: string, data: CommonplaceYear, year: number, choices: Choices): Page {
  const id = `${year} ${choices.split ?? ''} ${text}`;
  const last = lastPages.get(data) ?? [];
  const known = last.find((p) => p.id === id);
  if (known) return known.page;
  const page = text.includes(GAP) ? readApart(text, data, year, choices) : readPage(text, optionsFor(data, year, choices));
  lastPages.set(data, [{ id, page }, ...last.slice(0, 3)]);
  return page;
}

const lastTexts = new WeakMap<CommonplaceYear, Map<string, Page>>();

/**
 * A page with lessons on it that he left alone. What he has written between two
 * of them is a text by itself: nothing in it goes on from what stands further
 * up, no heading reaches over them, and a list in it may have a year of its own.
 */
function readApart(text: string, data: CommonplaceYear, year: number, choices: Choices): Page {
  const known = lastTexts.get(data) ?? new Map<string, Page>();
  if (known.size > 500) known.clear();
  lastTexts.set(data, known);
  const options = optionsFor(data, year, choices);
  const read = (own: string): Page => {
    const id = `${year} ${choices.split ?? ''} ${own}`;
    let page = known.get(id);
    if (!page) {
      page = readPage(own, options);
      const listYear = yearOf(page.reading, data, true);
      if (listYear && listYear !== year) {
        page = readPage(own, optionsFor(data, listYear, choices));
        page = { ...page, reading: { ...page.reading, year: listYear } };
      }
      known.set(id, page);
    }
    return page;
  };
  const raw = normalizeBreaks(text).split('\n');
  const pages: Array<{ from: number; page: Page }> = [];
  let from = 0;
  for (let n = 0; n <= raw.length; n++) {
    if (n < raw.length && raw[n] !== GAP) continue;
    const own = raw.slice(from, n);
    if (own.some((s) => s.trim())) pages.push({ from, page: read(own.join('\n')) });
    from = n + 1;
  }
  const readings = pages.map((p) => movedBy(p.page.reading, (n) => n + p.from));
  const ofYear = readings.find((r) => r.year && r.year !== data.year) ?? readings.find((r) => r.year);
  const splits = [...new Set(readings.flatMap((r) => (r.lessons.length > 0 ? (r.splits ?? [r.split]) : [])))];
  return {
    reading: {
      ...(ofYear ? { year: ofYear.year, ...(ofYear.theme ? { theme: ofYear.theme } : {}) } : {}),
      lessons: readings.flatMap((r) => r.lessons),
      leftOut: readings.flatMap((r) => r.leftOut),
      above: readings.flatMap((r) => r.above ?? []),
      split: splits.includes('numbers') ? 'numbers' : (splits[0] ?? 'one'),
      splits,
    },
    block: (r) => {
      const { from: at, page } = pages.filter((p) => p.from <= r.lines[0]).at(-1)!;
      return page.block({ ...r, lines: [r.lines[0] - at, r.lines[1] - at] });
    },
    asides: pages.flatMap(({ from: at, page }) => page.asides.map((a) => ({ ...a, n: a.n + at }))),
    lines: cleanLines(text).map((l) => l.s),
    apart: true,
  };
}

function readPage(text: string, options: ReadOptions): Page {
  const lines = cleanLines(text).map((l) => l.s);
  const saved = NOTE_TEXT.test(text);
  const kept = lines.flatMap((s, n) => (!saved && isAside(s) ? [] : [n]));
  if (kept.length === lines.length) {
    return { reading: readLessons(text, options), block: (r) => lines.slice(r.lines[0], r.lines[1] + 1).join('\n'), asides: [], lines };
  }
  // The reader never sees the notes; its line numbers are put back to the page's.
  const reading = readLessons(kept.map((n) => lines[n]).join('\n'), options);
  return {
    reading: movedBy(reading, (n) => kept[n] ?? n),
    block: (r) => lines.slice(r.lines[0], r.lines[1] + 1).filter((s) => !isAside(s)).join('\n'),
    asides: lines.flatMap((s, n) => (isAside(s) && readAside(s) ? [{ s: readAside(s), n }] : [])),
    lines,
  };
}

/** The same, on other lines. */
const movedBy = (reading: Reading, at: (n: number) => number): Reading => ({
  ...reading,
  lessons: reading.lessons.map((l) => ({ ...l, lines: [at(l.lines[0]), at(l.lines[1])] as [number, number] })),
  leftOut: reading.leftOut.map((l) => ({ ...l, n: at(l.n) })),
  ...(reading.above ? { above: reading.above.map(({ line, by }) => ({ line: { ...line, n: at(line.n) }, by: by.map(at) })) } : {}),
});

/**
 * A lesson that was brought in ends where it ended then, however the reader
 * would divide its lines: a link in a paragraph of its own is no lesson because
 * it stands there. What was left alone says what it said.
 */
function asBrought(page: Page, loaded: Loaded[], data: CommonplaceYear): Page {
  const { lines, reading } = page;
  if (loaded.length === 0) return page;
  const numbers = new Map(data.lessons.map((l) => [l.id, numberKey(l.number)]));
  const byStart = new Map(reading.lessons.map((r) => [r.lines[0], r]));
  const byNumber = new Map(reading.lessons.flatMap((r) => (r.number ? [[numberKey(r.number), r] as const] : [])));
  const starts = new Map<string, number[]>();
  lines.forEach((s, n) => s && !lines[n - 1]?.trim() && starts.set(s, [...(starts.get(s) ?? []), n]));
  let { lessons, leftOut } = reading;
  const put = (first: ReadLesson, to: number, whole: ReadLesson) => {
    const from = first.lines[0];
    const rest = lessons.filter((r) => r !== first && r.lines[0] > from && r.lines[0] <= to);
    // Where he went on writing below it, the reader has the word.
    if (rest.some((r) => r.lines[1] > to)) return;
    lessons = lessons.flatMap((r) => (r === first ? [{ ...whole, ...(first.number ? { number: first.number } : {}), lines: [from, to] as [number, number] }] : rest.includes(r) ? [] : [r]));
    leftOut = leftOut.filter((l) => l.n < from || l.n > to);
  };
  for (const { id, text } of loaded) {
    const own = cleanLines(text).map((l) => l.s);
    const from = starts.get(own[0])?.find((n) => own.every((s, i) => s === lines[n + i]) && !lines[n + own.length]?.trim());
    const first = from === undefined ? byNumber.get(numbers.get(id) ?? '') : byStart.get(from);
    if (!first || !lessons.includes(first)) continue;
    if (from !== undefined) {
      const to = from + own.length - 1;
      if (first.lines[1] > to || (first.lines[1] === to && first.number)) continue;
      const whole = readAs(text, first.number, data.year);
      if (whole) put(first, to, whole);
      continue;
    }
    const to = goesOn(lines, first.lines, own);
    const longer = to > first.lines[1] ? readAs(lines.slice(first.lines[0], to + 1).join('\n'), first.number, data.year) : null;
    if (longer && isMoreOf(longer, first)) put(first, to, longer);
  }
  return lessons === reading.lessons ? page : { ...page, reading: { ...reading, lessons, leftOut } };
}

/** Our own text, read as it is written. Its number is known already, however this year writes them. */
const readAs = (text: string, number: string | undefined, year: number) => readOwn(number && text.startsWith(number) ? `#${text.slice(number.length)}` : text, year);

/** The last line up to which the page goes on, below a lesson, with paragraphs of the text that was brought in. */
function goesOn(lines: string[], [start, end]: [number, number], own: string[]): number {
  let from = 1;
  for (let n = start + 1; n <= end; n++) from = (lines[n] ? own.indexOf(lines[n], from) : -1) + 1 || from;
  let last = end;
  for (let n = end + 1; n < lines.length; n++) {
    if (!lines[n]) continue;
    // Whatever was changed above it: what begins a paragraph here began one there.
    const begins = !lines[n - 1];
    const at = own.findIndex((s, i) => i >= from && s === lines[n] && (begins ? !own[i - 1] : n === last + 1 && i === from));
    if (at < 0) return last;
    [last, from] = [n, at + 1];
  }
  return last;
}

/** The same lesson, with more at the end of a text, or labels behind it. */
function isMoreOf(longer: ReadLesson, r: ReadLesson): boolean {
  const texts = ['body', 'reflection', 'original'] as const;
  const others = ['title', 'important', 'who', 'whoByQuote', 'also', 'from', 'themes', 'date'] as const;
  return texts.every((f) => (longer[f] ?? '').startsWith(r[f] ?? '')) && others.every((f) => JSON.stringify(longer[f] || undefined) === JSON.stringify(r[f] || undefined));
}

const keyText = (r: ReadLesson) => r.body || (r.title ?? r.original ?? '');

/** Names for the lessons of a page, taken from what stands there and not from the book. */
export function keysOf(lessons: ReadLesson[]): string[] {
  const seen = new Map<string, number>();
  return lessons.map((r) => {
    const base = `${r.number ?? ''}~${(textKey(keyText(r)) || keyText(r).trim()).slice(0, 60)}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return n ? `${base}#${n}` : base;
  });
}

const optionsFor = (data: CommonplaceYear, year: number, choices: Choices): ReadOptions => ({
  ...knownIn(data, year),
  ...(choices.split ? { split: choices.split } : {}),
});

export interface OnPage {
  key: string;
  text: string;
  read: ReadLesson;
}

/** The lessons of a page as far as his choices know them. */
export function lessonsOnPage(text: string, data: CommonplaceYear, choices: Choices, loaded: Loaded[] = []): OnPage[] {
  const { reading } = asBrought(pageOf(text, data, data.year, choices), loaded, data);
  const keys = keysOf(reading.lessons);
  return reading.lessons.map((read, i) => ({ key: keys[i], text: keyText(read), read }));
}

// ---------------------------------------------------------------
// Making the plan
// ---------------------------------------------------------------

export function makePlan(text: string, data: CommonplaceYear, loaded: Loaded[] = [], choices: Choices = NO_CHOICES): Plan {
  let options = optionsFor(data, data.year, choices);
  let page = asBrought(pageOf(text, data, data.year, choices), loaded, data);

  // The first list in an empty note brings its year along.
  const listYear = yearOf(page.reading, data, loaded.length > 0 || !!page.apart);
  let yearFrom: Plan['yearFrom'] = null;
  let year = data.year;
  if (listYear && listYear !== data.year) {
    const taken = choices.takeYear ?? data.lessons.length === 0;
    const { theme } = page.reading;
    yearFrom = { year: listYear, ...(theme ? { theme } : {}), taken };
    // "28 Dec" on a list of 2026 is a day of 2026, in whatever book it goes.
    if (!page.apart) page = pageOf(text, data, listYear, choices);
    if (taken) {
      year = listYear;
      options = optionsFor(data, year, choices);
    } else page = asBrought(page, loaded, data);
  }
  const inYear = year === data.year ? data : { ...data, year };
  return { ...planPage(page, inYear, loaded, choices, options), year, yearFrom, whole: wholeYear(text.replaceAll(GAP, ''), data, yearFrom) };
}

/** The same for lessons that were read already. */
export function planReading(reading: Reading, text: string, data: CommonplaceYear, loaded: Loaded[] = [], choices: Choices = NO_CHOICES): Plan {
  const lines = cleanLines(text).map((l) => l.s);
  const page = asBrought({ reading, block: (r) => lines.slice(r.lines[0], r.lines[1] + 1).join('\n'), asides: [], lines }, loaded, data);
  return { ...planPage(page, data, loaded, choices, optionsFor(data, data.year, choices)), year: data.year, yearFrom: null, whole: null };
}

/** The year of a list, as it says itself or as its numbers do. */
const yearOf = (reading: Reading, data: CommonplaceYear, onItsPage: boolean): number | null => reading.year ?? yearOfNumbers(reading, data, onItsPage);

/**
 * A lesson that keeps a number of another year in this book is no sign of that
 * year: not on the book's own page, and not where it has a day of this one.
 */
function yearOfNumbers(reading: Reading, data: CommonplaceYear, onItsPage: boolean): number | null {
  const ours = new Set(data.lessons.flatMap((l) => (onItsPage || l.date?.startsWith(`${data.year}-`) ? [numberKey(l.number)] : [])));
  const years = reading.lessons.flatMap((l) => {
    const n = l.number ? readNumber(l.number) : null;
    return n && n.yy !== null ? [ours.has(numberKey(l.number!)) ? data.year : 2000 + n.yy] : [];
  });
  const common = years[0];
  return common && common !== data.year && years.length >= reading.lessons.length / 2 && years.every((y) => y === common)
    ? common
    : null;
}

function planPage(page: Page, data: CommonplaceYear, loaded: Loaded[], choices: Choices, options: ReadOptions): Pick<Plan, 'items' | 'gone' | 'names' | 'ownCount' | 'otherYears' | 'reading'> {
  const { reading } = page;
  const answer = answers(data, choices);
  const brought = new Map(loaded.map((l) => [l.id, l]));
  /** By the numbers they were brought under, whatever became of them since. */
  const had = new Map(loaded.flatMap((l) => (l.number ? [[numberKey(l.number), l] as const] : [])));
  const keys = keysOf(reading.lessons);
  const sources = [...reading.lessons];
  const reads = sources.map(answer);
  const there = new Set(data.lessons.map((l) => numberKey(l.number)));
  const numbers = reads.map((r) => (r.number ? writtenNumber(r.number, data, true) : null));

  const book = bookFor(data, loaded);
  const wasBrought = new Set(book.flatMap((l) => (l.brought ? [l.number] : [])));
  const lessons = reads.map((r, i) => {
    const number = numbers[i] ? numberKey(numbers[i]) : null;
    const known = !!number && there.has(number);
    const written = number && wasBrought.has(number) ? textAsWritten(page.block(r), r, options) : null;
    return {
      // A number of another year is no number here, unless the book has it. Nor is one it was brought with, and that the book has taken from it since.
      number: known || (r.number && writtenNumber(r.number, data, !!choices.keepNumbers) && had.get(number ?? '')?.id !== '') ? number : null,
      // A number without a text speaks of the lesson it belongs to. One that was brought here has its marked lines in its text, whatever the reader took them for.
      text: written ?? (r.body || (known ? '' : keyText(r))),
      raw: withoutNumber(page.block(r), r.number),
    };
  });
  // Neither one that he adds as new nor one that he has left out stands in the way of the others.
  const pairs = pairOthersFirst(lessons, keys.map((k) => choices.as[k] === 'new' || choices.as[k] === 'skip'), book);

  // Labels on top of the page speak of the lessons that are new on it, not of those brought in.
  let forNone: Line[] = [];
  if (brought.size > 0 && hasLabelsAbove(page)) {
    const apart = new Set<number>();
    pairs.lesson.forEach((l, i) => {
      if (l === null || !brought.has(data.lessons[l].id)) return;
      sources[i] = byItself(sources[i], page, data, options);
      if (sources[i] !== reading.lessons[i]) apart.add(sources[i].lines[0]);
      reads[i] = answer(sources[i]);
    });
    // Those that only stand above such are of no use, and he is told.
    forNone = (reading.above ?? []).filter(({ by }) => by.every((n) => apart.has(n))).map(({ line }) => line);
  }

  const claimed = new Set<UUID>();
  const items = reads.map((r, i): PlanItem => {
    const base = { key: keys[i], source: sources[i], read: r, other: false, twin: false, deleted: false, number: '', changes: [], asides: [], asks: [] };
    const as = choices.as[keys[i]];
    let lesson = pairs.lesson[i] === null ? null : data.lessons[pairs.lesson[i]];
    let like = pairs.like[i] === null ? null : data.lessons[pairs.like[i]];
    if (lesson && as === 'new') [lesson, like] = [null, lesson];
    else if (!lesson && like && as === 'that' && !claimed.has(like.id)) [lesson, like] = [like, null];
    if (lesson) {
      claimed.add(lesson.id);
      const other = pairs.other[i] && !choices.ticks[anewKey({ key: keys[i] })];
      return { ...base, ...judge(r, lesson, other), lesson, like: null, other, number: lesson.number };
    }
    const nothing = !keyText(r) && !r.reflection;
    // A thought about a lesson that isn't there: a lesson of its own, unless its number is a slip.
    const alone = !keyText(r) && !!r.reflection && !!r.number && data.lessons.length > 0 && !!writtenNumber(r.number, data, !!choices.keepNumbers);
    const then = r.number ? had.get(numberKey(r.number)) : undefined;
    // Where only its number is remembered, one much like it may be it, under another number.
    const isGone = !!then && !then.id && !nothing && (then.text !== then.number || !like);
    const deleted = isGone && page.block(r).trim() === then.text.trim();
    return { ...base, kind: nothing ? 'none' : 'new', deleted, lesson: null, like: like && !claimed.has(like.id) ? like : null, notes: [...(isGone && !deleted ? ['It was deleted from the book since'] : []), ...(alone ? [`The book has no ${numbers[i] ?? r.number}, and here is only a reflection for it`] : []), ...r.checks] };
  });

  /** A known lesson against its text: changed or not, and what of the text wasn't used. */
  function judge(r: ReadLesson, lesson: Lesson, other = false): Pick<PlanItem, 'kind' | 'read' | 'changes' | 'notes'> {
    const { read, changes } = compareLesson(r, page.block(r), lesson, data, brought.get(lesson.id) ?? null, options, answer, other);
    // Words that found no place are worth a look also where nothing changes.
    return { kind: changes.length > 0 ? 'changed' : 'same', read, changes, notes: changes.length > 0 ? [...read.checks] : lostWords(read) };
  }

  findTwins(items, data.year, judge);
  const reading2 = { ...reading, leftOut: placeAsides(page, items, [...reading.leftOut, ...forNone]) };
  // One or two numbers that are taken are said on their cards; a whole list of them is said once.
  const ownCount = !pairs.believed && pairs.astray > 2;

  const onPage = new Set(items.map((i) => i.lesson?.id));
  const standing = new Set(numbers.map((n) => n && numberKey(n)));
  /** Another lesson has that number now: the one that was brought with it is still here. */
  const isOther = (l: Loaded) => !!l.movedOn && !!l.number && standing.has(numberKey(l.number));
  const gone = loaded.flatMap((l) => {
    const lesson = onPage.has(l.id) || isOther(l) ? null : data.lessons.find((x) => x.id === l.id);
    return lesson ? [lesson] : [];
  });
  // One that he wanted deleted and that is back on the page keeps its number.
  const removed = new Set(gone.flatMap((l) => (choices.remove.includes(l.id) ? [l.id] : [])));
  giveNumbers(items, data, reading, choices, { brought, had, removed }, pairs.believed, ownCount);
  const otherYears = sayNumbers(items, data, choices);
  for (const item of items) {
    if (item.changes.some((c) => c.why === MOVED_ON && !(choices.ticks[tickOf(item, c)] ?? false))) item.notes.push('Both the page and the book were changed');
  }
  const names = askNames(items, data, choices);
  for (const item of items) if (losesDivision(item, choices)) item.notes.push('With fewer quotes, its names stand for the lesson as a whole');
  for (const item of items) if (item.lesson && item.kind !== 'same' && item.changes.length === 0) item.kind = 'same';

  return { items, gone, names, ownCount, otherYears, reading: reading2 };
}

/**
 * One that he adds as new, or has left out (`aside`), takes no lesson away from
 * the one that stands under its number. But it leaves none to the others
 * either: that he says of one card "this is new" never makes another card a
 * change of the lesson.
 */
function pairOthersFirst(lessons: PageLesson[], aside: boolean[], book: BookLesson[]): Pairing {
  const all = pairUp(lessons, book);
  if (!aside.some(Boolean)) return all;
  const rest = pairUp(lessons.map((x, p) => (aside[p] ? { number: null, text: '' } : x)), book);
  const given = new Set(all.lesson.filter((_, p) => aside[p]));
  const isIts = (p: number, i: number | null) => i !== null && (all.lesson[p] === i || (given.has(i) && lessons[p].number === book[i].number));
  const lesson = rest.lesson.map((i, p) => (!aside[p] && isIts(p, i) ? i : null));
  const free = (i: number | null) => (i === null || lesson.includes(i) ? null : i);
  lessons.forEach((_, p) => {
    if (!aside[p] && lesson[p] === null) lesson[p] = free(all.lesson[p]);
  });
  return {
    ...rest,
    // Which lesson it would be is still said on its card.
    lesson: lesson.map((i, p) => (aside[p] ? free(all.lesson[p]) : i)),
    like: lesson.map((i, p) => (i !== null ? null : free(aside[p] ? all.like[p] : (rest.lesson[p] ?? rest.like[p])))),
    other: rest.other.map((is, p) => (aside[p] ? all.other[p] : is) && lesson[p] === (aside[p] ? null : rest.lesson[p])),
  };
}

/** Lines that stand in no lesson and were used all the same. */
function hasLabelsAbove({ reading, asides, lines }: Page): boolean {
  const known = new Set([...reading.leftOut, ...asides].map((l) => l.n));
  for (const { lines: [from, to] } of reading.lessons) for (let n = from; n <= to; n++) known.add(n);
  return lines.some((s, n) => s.trim() && s !== GAP && !known.has(n));
}

const alone = new WeakMap<CommonplaceYear, Map<string, ReadLesson[]>>();

/** A lesson as its own lines say it, without what stands above them. */
function byItself(r: ReadLesson, page: Page, data: CommonplaceYear, options: ReadOptions): ReadLesson {
  const known = alone.get(data) ?? new Map<string, ReadLesson[]>();
  alone.set(data, known);
  const block = page.block(r);
  const lessons = known.get(block) ?? readLessons(block, options).lessons;
  known.set(block, lessons);
  return lessons.length === 1 ? { ...lessons[0], lines: r.lines } : r;
}

/** Two quotes with a name each become one text, and the page's own names are not taken. */
function losesDivision(item: PlanItem, choices: Choices): boolean {
  const ticked = (field: Change['field']) => item.changes.find((c) => c.field === field && isTicked(item, c, choices));
  const text = ticked('body');
  return !!text && !ticked('who') && !!item.lesson?.bodyAttributions?.some((s) => s.length > 0) && splitSynthesis(text.after).length < splitSynthesis(text.before).length;
}

const books = new WeakMap<CommonplaceYear, { loaded: Loaded[]; book: BookLesson[] }>();

/** The lessons of the year for `pairUp`: the same list as long as nothing changed, because much is remembered about it. */
function bookFor(data: CommonplaceYear, loaded: Loaded[]): BookLesson[] {
  const known = books.get(data);
  if (known && (known.loaded === loaded || known.loaded.length + loaded.length === 0)) return known.book;
  const brought = new Map(loaded.map((l) => [l.id, l]));
  const book = data.lessons.map((l) => {
    const mine = brought.get(l.id);
    return { number: numberKey(mine ? numberIn(mine.text, data) : l.number), text: l.body || (l.title ?? l.originalText ?? ''), open: !l.body, brought: !!mine };
  });
  books.set(data, { loaded, book });
  return book;
}

/** The number of a lesson as text: the first thing on its first line. */
export const numberIn = (text: string, data: CommonplaceYear) => ownNumbers(data)?.(text.split('\n', 1)[0])?.key ?? /^\S*/.exec(text)![0];

function withoutNumber(block: string, number?: string): string {
  const s = block.replace(/^\s*(?:[-*•]\s+)?/, '');
  return number && s.startsWith(number) ? s.slice(number.length) : s.replace(/^\d{1,3}\s*[.)-]\s+/, '');
}

/** "7" as this year writes it, "26#07" as it stands. Null for a number of another year that doesn't count here. */
export function writtenNumber(number: string, data: CommonplaceYear, keep: boolean): string | null {
  const n = readNumber(number);
  if (!n) return null;
  if (n.yy === null) return `${numberWriter(data)(n.index)}${n.suffix}`;
  return keep || n.yy === data.year % 100 ? number : null;
}

/** Notes under a lesson belong to it; the others are lines of no lesson. */
function placeAsides(page: Page, items: PlanItem[], leftOut: Line[]): Line[] {
  const left = [...leftOut];
  for (const a of page.asides) {
    let above = a.n - 1;
    while (above >= 0 && isAside(page.lines[above])) above -= 1;
    const item = page.lines[above]?.trim() ? items.find((i) => above >= i.source.lines[0] && above <= i.source.lines[1]) : undefined;
    if (item) {
      const note = a.s.replace(/\.$/, '');
      item.asides.push(a.s);
      if (!item.notes.includes(note)) item.notes.push(note);
    } else left.push(a);
  }
  return left.sort((a, b) => a.n - b.n);
}

// ---------------------------------------------------------------
// The same words twice on the page
// ---------------------------------------------------------------

function findTwins(items: PlanItem[], year: number, judge: (r: ReadLesson, lesson: Lesson) => Pick<PlanItem, 'kind' | 'read' | 'changes' | 'notes'>) {
  const first = new Map<string, PlanItem>();
  for (const item of items) {
    const words = textKey(item.read.body);
    const above = words ? first.get(words) : undefined;
    if (words && !above) first.set(words, item);
    if (!above || item.lesson) continue;
    // Two numbers are two lessons, even with the same words.
    const [one, other] = [above.read.number, item.read.number];
    if (one && other && numberKey(one) !== numberKey(other)) {
      item.notes.unshift(`The same words as ${one}`);
      continue;
    }
    // A second copy of a lesson that is in the book, and says nothing more, is in the book too.
    const known = above.lesson && judge(item.read, above.lesson);
    if (known && known.changes.length === 0 && known.notes.length === 0) {
      Object.assign(item, known, { lesson: above.lesson, number: above.lesson!.number, like: null });
      continue;
    }
    item.twin = true;
    item.like = null;
    item.notes = [
      ...(above.lesson ? [`The book has it as ${above.lesson.number}`] : []),
      ...(readAlike(above.source, item.source, year) ? [] : [SAYS_MORE]),
    ];
  }
}

// ---------------------------------------------------------------
// Numbers
// ---------------------------------------------------------------

/** What was brought onto the page: by lesson, and by the number it had then; and which of it goes from the book. */
interface Then {
  brought: Map<UUID, Loaded>;
  had: Map<string, Loaded>;
  removed: Set<UUID>;
}

/**
 * Every lesson ends with a number of its own. First the lessons of the book
 * that are renumbered on the page move, as far as the way is free; what they
 * leave is free for the new ones, what they take is taken.
 */
function giveNumbers(items: PlanItem[], data: CommonplaceYear, reading: Reading, choices: Choices, then: Then, believed: boolean, ownCount: boolean) {
  const { removed } = then;
  const moves = new Map<UUID, { item: PlanItem; change: Change }>();
  for (const item of items) {
    if (!item.lesson || !item.read.number || moves.has(item.lesson.id)) continue;
    const change = renumbered(item.lesson, item.read.number, data, choices, then, believed);
    if (!change) continue;
    item.changes.unshift(change);
    item.kind = 'changed';
    moves.set(item.lesson.id, { item, change });
  }
  const goes = (id: UUID) => {
    const m = moves.get(id);
    return m && !isLeftOut(m.item, choices) && isTicked(m.item, m.change, choices) ? m : undefined;
  };
  for (let again = true; again; ) {
    again = false;
    const holders = new Map<string, string>();
    for (const l of data.lessons) if (!removed.has(l.id) && !goes(l.id)) holders.set(numberKey(l.number), 'book');
    for (const [id, m] of moves) {
      if (!goes(id)) continue;
      const holder = holders.get(numberKey(m.change.after));
      if (!holder) holders.set(numberKey(m.change.after), 'page');
      else {
        const { after } = m.change;
        Object.assign(m.change, { on: false, blocked: true, why: holder === 'book' ? `${after} is another lesson in the book` : `${after} is on the page twice` });
        again = true;
      }
    }
  }

  const final: CommonplaceYear = {
    ...data,
    lessons: data.lessons.filter((l) => !removed.has(l.id)).map((l) => (goes(l.id) ? { ...l, number: goes(l.id)!.change.after } : l)),
  };
  const numbers = numberDispenser(final);
  const write = numberWriter(data);
  const last = lastIndex(final);
  const written = (i: PlanItem) => (i.read.number ? writtenNumber(i.read.number, data, !!choices.keepNumbers) : null);
  const count = new Map<string, number>();
  for (const i of items) {
    const key = written(i) && numberKey(written(i)!);
    if (key) count.set(key, (count.get(key) ?? 0) + 1);
  }
  // Numbers the text asks for are given first, so that nobody else gets them.
  const first = new Set<string>();
  for (const item of items) {
    if (item.lesson) continue;
    const number = written(item);
    const key = number ? numberKey(number) : null;
    if (item.kind === 'none') {
      item.number = number ?? '';
      item.notes.unshift(key && items.some((i) => i.lesson && numberKey(i.lesson.number) === key) ? `${number} is on the page twice` : `The book has no ${number ?? 'lesson with this number'}, and here is no text for it`);
    } else if (isLeftOut(item, choices)) item.number = number ?? '';
    else if (number && key && !numbers.isTaken(number)) {
      item.number = number;
      first.add(key);
      numbers.take(number);
    } else if (number && key && !(item.like && numberKey(item.like.number) === key)) {
      const twice = first.has(key) && (count.get(key) ?? 0) > 1;
      if (twice) item.notes.push(`${number} is on the page twice`);
      else if (!ownCount) item.notes.push(`${number} is another lesson in the book`);
    }
  }
  // A lone "#" follows the lesson above it, when that number is free.
  let above: string | null = null;
  for (const item of items) {
    if (item.kind === 'none' || (!item.lesson && isLeftOut(item, choices))) continue;
    if (!item.number && reading.split === 'numbers' && above && !item.read.number) {
      const n = readNumber(above);
      const candidate = n && n.index > last - 1 ? write(n.index + 1) : null;
      if (candidate && !numbers.isTaken(candidate)) {
        item.number = candidate;
        numbers.take(candidate);
      }
    }
    if (!item.number) item.number = numbers.next();
    above = item.number;
  }
}

/**
 * A number that he wrote is never changed without a word: the card of a new
 * lesson says which one it had. Returns those of another year.
 */
function sayNumbers(items: PlanItem[], data: CommonplaceYear, choices: Choices): string[] {
  const own = ownNumbers(data);
  return items.flatMap((item) => {
    const { number } = item.read;
    if (item.kind !== 'new' || !number || isLeftOut(item, choices)) return [];
    const written = writtenNumber(number, data, true);
    if (numberKey(written ?? number) !== numberKey(item.number)) item.was = writeNumber(number, own);
    return written && !writtenNumber(number, data, false) ? [number] : [];
  });
}

/** A known lesson that stands on the page under another number. */
function renumbered(lesson: Lesson, number: string, data: CommonplaceYear, choices: Choices, { brought: all, had }: Then, believed: boolean): Change | null {
  const brought = all.get(lesson.id);
  const after = writtenNumber(number, data, !!choices.keepNumbers || !!brought);
  if (!after || numberKey(after) === numberKey(lesson.number)) return null;
  // It stands here under the number it was brought with: the book has given it another one since.
  if (!brought && had.has(numberKey(after))) return null;
  // What it was then isn't known any more, only that the book was changed.
  if (brought?.movedOn) return { field: 'number', before: lesson.number, after, on: false, why: ELSEWHERE };
  const change = { field: 'number' as const, before: lesson.number, after };
  if (!brought) return believed ? { ...change, on: true } : null;
  const then = numberIn(brought.text, data);
  if (numberKey(after) === numberKey(then)) return null;
  return numberKey(then) === numberKey(lesson.number) ? { ...change, on: true } : { ...change, on: false, why: MOVED_ON };
}

// ---------------------------------------------------------------
// Names
// ---------------------------------------------------------------

const worksHere = new WeakMap<CommonplaceYear, Map<string, string>>();

/** Puts his answers in the place of the names he was asked about, and says a book as this year knows it. */
function answers(data: CommonplaceYear, choices: Choices): (r: ReadLesson) => ReadLesson {
  const titles = keysOfNames(data.references);
  const found = worksHere.get(data) ?? new Map<string, string>();
  worksHere.set(data, found);
  /** There may be two "Confessions": the second one has its author behind the title. */
  const here = (w: Work): Work => {
    if (!w.author || !titles.has(textKey(w.title))) return w;
    const id = `${w.title}\n${w.author}`;
    if (!found.has(id)) found.set(id, titleHere(data, w));
    return { ...w, title: found.get(id)! };
  };
  if (!Object.values(choices.names).some(Boolean)) return (r) => (r.from?.some((w) => w.author) ? { ...r, from: r.from.map(here) } : r);
  const say = (kind: LinkKind) => (name: string) => {
    const answer = choices.names[nameKey(kind, name)];
    if (!answer) return name;
    const known = (data[kind] as Entity[]).find((e) => e.id === answer);
    return known ? entityName(known) : answer;
  };
  const who = say('sources');
  const work = say('references');
  return (r) => ({
    ...r,
    ...(r.who ? { who: r.who.map(who) } : {}),
    ...(r.whoByQuote ? { whoByQuote: r.whoByQuote.map((s) => s.map(who)) } : {}),
    ...(r.also ? { also: r.also.map(who) } : {}),
    ...(r.from ? { from: r.from.map((w) => here({ ...w, title: work(w.title), ...(w.author ? { author: who(w.author) } : {}) })) } : {}),
  });
}

const ALIKE = { sources: probablySameName, references: probablySameTitle };
const alikeSoFar = { sources: new Map<string, Map<string, boolean>>(), references: new Map<string, Map<string, boolean>>() };

/** Whether two names may be one. With every letter he types all of them are asked about again. */
function areAlike(kind: 'sources' | 'references', a: string, b: string): boolean {
  const all = alikeSoFar[kind];
  if (all.size > 3000) all.clear();
  const known = all.get(a) ?? new Map<string, boolean>();
  all.set(a, known);
  let same = known.get(b);
  if (same === undefined) known.set(b, (same = ALIKE[kind](a, b)));
  return same;
}

const likeInBook = new WeakMap<Entity[], Map<string, string | undefined>>();

const keySets = new WeakMap<Entity[], Set<string>>();
function keysOfNames(entities: Entity[]): Set<string> {
  let keys = keySets.get(entities);
  if (!keys) keySets.set(entities, (keys = new Set(entities.map((e) => textKey(entityName(e)) || entityName(e)))));
  return keys;
}

/** The first name of the book that a new name may be. */
function knownLike(kind: 'sources' | 'references', entities: Entity[], name: string): string | undefined {
  const known = likeInBook.get(entities) ?? new Map<string, string | undefined>();
  likeInBook.set(entities, known);
  if (!known.has(name)) known.set(name, entities.map(entityName).find((n) => ALIKE[kind](n, name)));
  return known.get(name);
}

const QUESTION: Partial<Record<LinkKind, Change['field'][]>> = { sources: ['who', 'also'], references: ['from'] };
const namesOf = (r: ReadLesson, kind: LinkKind) => (kind === 'sources' ? everyone(r) : (r.from ?? []).map((w) => w.title));

/**
 * New names that are probably known ones, or one name in two spellings on the
 * page. While a question is open, a lesson of the book keeps the names it has.
 */
function askNames(items: PlanItem[], data: CommonplaceYear, choices: Choices): NewName[] {
  const out: NewName[] = [];
  for (const kind of ['sources', 'references'] as const) {
    const known = keysOfNames(data[kind] as Entity[]);
    const fresh = new Map<string, { key: string; name: string; count: number; items: PlanItem[] }>();
    for (const item of items) {
      if (item.kind === 'none' || isLeftOut(item, choices)) continue;
      const changes = item.changes.filter((c) => QUESTION[kind]!.includes(c.field));
      const answered = (name: string) => choices.names[nameKey(kind, name)] !== undefined;
      for (const name of namesOf(item.source, kind)) {
        if (known.has(textKey(name) || name)) continue;
        // In a known lesson a name is a question only as long as it would change something.
        if (item.lesson && !answered(name) && !changes.some((c) => c.on)) continue;
        const key = nameKey(kind, name);
        const f = fresh.get(key) ?? { key, name, count: 0, items: [] };
        f.count += 1;
        if (!f.items.includes(item)) f.items.push(item);
        fresh.set(key, f);
      }
    }
    // Among new spellings the fullest is the name, then the one that is there most often.
    const full = (name: string) => words(name).filter((w) => w.length > 1).length;
    const order = [...fresh.values()].sort((a, b) => full(b.name) - full(a.name) || b.count - a.count || b.name.length - a.name.length);
    const settled: string[] = [];
    for (const f of order) {
      const like = knownLike(kind, data[kind] as Entity[], f.name) ?? settled.find((n) => areAlike(kind, n, f.name));
      if (!like) {
        settled.push(f.name);
        continue;
      }
      const said = choices.names[f.key];
      out.push({ key: f.key, kind, name: f.name, like: { name: like }, ...(said === undefined ? {} : { answer: said ? 'same' : 'other' }) });
      for (const item of f.items) {
        item.asks.push(f.key);
        if (said !== undefined || !item.lesson) continue;
        const asked = item.changes.filter((c) => QUESTION[kind]!.includes(c.field));
        for (const c of asked.some((c) => c.moves) ? item.changes.filter((c) => c.with || c.field === 'body') : asked) {
          // A quote more goes in without waiting for its name.
          if (c.on && c.with && !c.moves) delete c.with;
          Object.assign(c, { on: false, why: c.why ?? 'Waits for your answer below' });
        }
      }
    }
  }
  return out;
}

/** "The Meditations" and "Meditations", "Walden" and "Walden, or Life in the Woods", one letter more or less. */
function probablySameTitle(a: string, b: string): boolean {
  const bare = (s: string) => words(s).filter((w, i) => i > 0 || !/^(?:the|a|an|la|le|el|il|der|die|das)$/.test(w)).join(' ').replace(/^ال/, '');
  const [x, y] = [bare(a), bare(b)];
  if (!x || !y) return false;
  if (x === y) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (long.toLowerCase().startsWith(short.toLowerCase()) && /^(?:\s*[:;,(]|\s+[–—-]\s)/.test(long.slice(short.length))) return true;
  const longest = Math.max(x.length, y.length);
  return longest >= 6 && editDistance(x, y, 2) <= (longest >= 12 ? 2 : 1);
}

// ---------------------------------------------------------------
// A whole saved year
// ---------------------------------------------------------------

function wholeYear(text: string, data: CommonplaceYear, yearFrom: Plan['yearFrom']): WholeYear | null {
  const start = text.search(/^@commonplace:/m);
  if (start < 0) return null;
  const { draft, seen, homeless, ...year } = parseMarkdown(text.slice(start));
  void [seen, homeless];
  const taken = data.lessons.length === 0 && (yearFrom?.taken ?? true);
  /** Entries that say more than a name, and more than this book has already. */
  const more = (kind: LinkKind) => {
    const here = new Map((data[kind] as Entity[]).map((e) => [entityName(e), JSON.stringify(saysAbout(e))]));
    return (year[kind] as Entity[]).filter((e) => Object.keys(saysAbout(e)).length > 0 && here.get(entityName(e)) !== JSON.stringify(saysAbout(e))).length;
  };
  const left = [
    year.summary && year.summary !== data.summary && (!taken || data.summary) ? 'the letter of the year' : '',
    year.theme && year.theme !== data.theme && (!taken || data.theme) ? 'its theme' : '',
    ...(taken
      ? []
      : ([['sources', 'person', 'people'], ['references', 'book', 'books'], ['themes', 'theme', 'themes']] as const).map(([kind, one, many]) => {
          const n = more(kind);
          return n > 0 ? `what it says about ${n} ${n === 1 ? one : many}` : '';
        })),
    draft?.text.trim() && /^@draft:/m.test(text) ? 'its unfinished page' : '',
  ].filter(Boolean);
  return { year, taken, left };
}

const NOT_SAID = new Set(['id', 'name', 'title', 'kind', 'color', 'createdAt', 'updatedAt']);
const saysAbout = (e: Entity) => Object.fromEntries(Object.entries(e).filter(([k, v]) => !NOT_SAID.has(k) && v !== undefined && v !== ''));

// ---------------------------------------------------------------
// What has to be looked at, and what happens, in words
// ---------------------------------------------------------------

/** The cards as they stand below each other: what changes in the book, then what is new or was not used. */
export function cardsOf(plan: Plan): PlanItem[] {
  const says = (i: PlanItem) => i.kind === 'changed' || i.notes.length > 0;
  return [...plan.items.filter((i) => i.lesson && says(i)), ...plan.items.filter((i) => !i.lesson)];
}

export interface Check {
  /** The card it stands on, or `NUMBERS`. */
  item: string;
  /** The question about a name; else the card has something to say. */
  name?: string;
}

/** The line above the cards that speaks of numbers of another year. No card has this key: theirs have a "~" in them. */
export const NUMBERS = 'numbers';

/** Open questions, each once, and cards with a word of warning, in the order they are shown. */
export function toCheck(plan: Plan, choices: Choices): Check[] {
  const open = new Set(plan.names.filter((n) => !n.answer).map((n) => n.key));
  // Of a list that is all from another year he is told as it comes.
  const elsewhere = plan.yearFrom && !plan.yearFrom.taken;
  const out: Check[] = plan.otherYears.length > 0 && !choices.keepNumbers && !elsewhere ? [{ item: NUMBERS }] : [];
  for (const item of cardsOf(plan)) {
    if (choices.as[item.key] === 'skip') continue;
    const asked = item.asks.length > 0;
    for (const key of item.asks) if (open.delete(key)) out.push({ item: item.key, name: key });
    // The same words once more, and nothing else, need no look.
    const news = item.twin ? item.notes.some((n) => !n.startsWith('The book has it')) : item.notes.length > 0;
    if (news || (item.like && choices.as[item.key] !== 'new') || (!asked && isOpen(item, choices))) out.push({ item: item.key });
  }
  return out;
}

export function sayChecks(checks: Check[]): string {
  const names = checks.length > 0 && checks.every((c) => c.name);
  return names ? `${plural(checks.length, 'name')} to check` : `${checks.length} to check`;
}

export interface Tally {
  add: number;
  change: number;
  remove: number;
  same: number;
}

export function tally(plan: Plan, choices: Choices): Tally {
  const out: Tally = { add: 0, change: 0, remove: choices.remove.filter((id) => plan.gone.some((l) => l.id === id)).length, same: 0 };
  for (const item of plan.items) {
    const what = outcome(item, choices);
    if (what !== 'none') out[what] += 1;
    else if (item.lesson && !isLeftOut(item, choices)) out.same += 1;
  }
  return out;
}

export const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** What the button says: "Add 9 and change 3". */
export function sayTally({ add, change, remove }: Tally): string {
  const parts = [
    add > 0 ? `add ${change || remove ? add : plural(add, 'lesson')}` : '',
    change > 0 ? `change ${add || remove ? change : plural(change, 'lesson')}` : '',
    remove > 0 ? `delete ${add || change ? remove : plural(remove, 'lesson')}` : '',
  ].filter(Boolean);
  if (parts.length === 0) return 'Nothing to add';
  const s = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
  return s[0].toUpperCase() + s.slice(1);
}

/** What happened, for the message afterwards. */
export function sayApplied({ added, changed, removed }: Pick<Applied, 'added' | 'changed' | 'removed'>): string {
  const parts = [
    added.length ? `${plural(added.length, 'lesson')} added` : '',
    changed.length ? `${changed.length} changed` : '',
    removed.length ? `${removed.length} deleted` : '',
  ].filter(Boolean);
  return parts.join(', ');
}
