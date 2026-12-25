/**
 * The Desk's page while it shows the whole year.
 *
 * Untouched it is the year itself, with the next number waiting below the last
 * lesson, and nothing of it is kept. With the first letter he changes it
 * becomes an unfinished page. From then on it goes along with the book:
 * lessons he left alone always read as the book has them, new ones appear at
 * their place, deleted ones go. What he has changed stays changed, on top of
 * what the book has now; where both changed the same words it waits for him.
 */
import { readAlike } from './compare';
import { createNewLesson } from './data';
import { isAside, writeNumber } from './lesson-text';
import { areUnlike } from './match';
import { mergeList, mergePage, mergeText } from './merge-text';
import { nextNumber, numberKey, readNumber } from './numbering';
import { bringOnto, broughtTexts, changedLines, choicesOf, insertApart, lastChange, loadedOn, numberFor, renamed, signature, stays, withNumber, withText, writeItem, writePage } from './page';
import { anewKey, isTicked, lessonsOnPage, makePlan, NO_CHOICES, plural, writtenNumber, type Choices, type Loaded, type Plan, type PlanItem } from './plan';
import { GAP, isLoneHash, readMark } from './reading/marks';
import { nameLine } from './reading/names';
import { ownNumbers, readNumberLine } from './reading/numbers';
import { lessonOf } from './reading/saved';
import { readLabel } from './reading/text';
import { hisPart, yearPage, type Standing, type YearPage } from './year-page';
import type { CommonplaceYear, Draft, Lesson, UUID } from '../types/commonplace';

// ---------------------------------------------------------------
// The number that waits at the end
// ---------------------------------------------------------------

/** A number on the last line that no lesson has: it waits for its words. */
function waitingIn(text: string, data: CommonplaceYear): { at: number; number: string } | null {
  const end = text.trimEnd().length;
  const at = text.lastIndexOf('\n', end - 1) + 1;
  const line = readNumberLine(text.slice(at, end), ownNumbers(data));
  if (!line?.full || line.bulleted || /[^\s★⭐☆🌟]/u.test(line.head)) return null;
  const key = numberKey(line.key);
  return data.lessons.some((l) => numberKey(l.number) === key) ? null : { at, number: line.key };
}

/** The page as it is read: a number without words is no lesson yet. */
export function withoutWaiting(text: string, data: CommonplaceYear): string {
  const waits = waitingIn(text, data);
  return waits ? text.slice(0, waits.at) : text;
}

/** Where the page ends that says something, and what stands below: the number that waits, and blank lines. */
function inTwo(text: string, data: CommonplaceYear): [body: string, end: string] {
  const body = withoutWaiting(text, data).trimEnd();
  return [body, text.slice(body.length)];
}

/** What stood below a page, below what it says now: a number that waited there and is taken by now is another one. */
function endOf(body: string, end: string, data: CommonplaceYear): string {
  const number = end.trim();
  if (!number) return end;
  if (body && !/^\s*\n/.test(end)) return endOf(body, `\n\n${end}`, data);
  const key = numberKey(readNumberLine(number, ownNumbers(data))?.key ?? number);
  const taken = data.lessons.some((l) => numberKey(l.number) === key) || numbersOn(body, data).some((n) => numberKey(n) === key);
  return taken ? end.replace(number, () => nextOnPage(body, data)) : end;
}

/** The numbers of this year that begin a line of the page. */
function numbersOn(text: string, data: CommonplaceYear): string[] {
  const own = ownNumbers(data);
  return text.split('\n').flatMap((s) => {
    const line = /\p{N}/u.test(s) ? readNumberLine(s, own) : null;
    const yy = line?.full ? readNumber(line.key)?.yy : undefined;
    return line && (yy === null || yy === data.year % 100) ? [line.key] : [];
  });
}

/** The number after all those in the book and on the page. */
export const nextOnPage = (text: string, data: CommonplaceYear): string =>
  writeNumber(nextNumber({ ...data, lessons: [...data.lessons, ...numbersOn(text, data).map((number) => ({ number }))] }), ownNumbers(data));

/** Below the page: a blank line and the next number, or only the blank line in a year that doesn't number by itself. */
const below = (body: string, data: CommonplaceYear) => `${body}\n\n${data.settings.autoNumber ? `${nextOnPage(body, data)}\n` : ''}`;

const atRest = new WeakMap<YearPage, { autoNumber: boolean; text: string }>();

/** The page when nothing is unfinished. An empty year has an empty page. */
export function restingPage(data: CommonplaceYear, locked = false): string {
  const page = yearPage(data);
  if (!page.text || locked) return page.text;
  const { autoNumber } = data.settings;
  let known = atRest.get(page);
  if (known?.autoNumber !== autoNumber) atRest.set(page, (known = { autoNumber, text: below(page.text, data) }));
  return known!.text;
}

/** The page with a number waiting at its end, for whoever goes on writing there. */
export function withNext(text: string, data: CommonplaceYear): string {
  const [body] = inTwo(text, data);
  return `${body}${body ? '\n\n' : ''}${waitingIn(text, data)?.number ?? nextOnPage(body, data)}\n`;
}

/**
 * What a second Enter puts there below the last lesson of the page: the next
 * number. Null where Enter is only a new line: in the middle of the page, below
 * a number that has no words yet, and where the lessons have no numbers.
 */
export function numberBelow(text: string, at: number, data: CommonplaceYear): string | null {
  if (!data.settings.autoNumber || text.slice(at).trim()) return null;
  // He stands on an empty line, right below words.
  const [here, over] = text.slice(0, at).split('\n').reverse();
  if (here.trim() || !over?.trim()) return null;
  const above = text.slice(0, at).trimEnd();
  if (waitingIn(above, data)) return null;
  const own = ownNumbers(data);
  for (const s of above.split('\n').reverse()) {
    const line = readNumberLine(s, own);
    if (!line) continue;
    const yy = line.full ? readNumber(line.key)?.yy : undefined;
    return yy === null || yy === data.year % 100 ? nextOnPage(above, data) : null;
  }
  return null;
}

/** Where the number stands that waits at the end; -1 when none does. */
export const waitsAt = (text: string, data: CommonplaceYear): number => waitingIn(text, data)?.at ?? -1;

// ---------------------------------------------------------------
// The page as he changes it
// ---------------------------------------------------------------

const calm = (s: string) => s.replace(/[^\S\n]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim();

/** Whether the page says what the book says, and nothing else: every lesson word for word, wherever he has put it. */
export function saysTheYear(text: string, data: CommonplaceYear): boolean {
  const [page, year] = [inTwo(text, data)[0], yearPage(data).text].map(calm);
  if (page === year) return true;
  // The same lines in another order are as long together.
  const [one, other] = [page, year].map((s) => s.replace(/\n+/g, '\n').length);
  if (one !== other) return false;
  const his = hisPart(page, data);
  return his.alone.length === data.lessons.length && his.text.split('\n').every((s) => s === GAP || !s.trim());
}

/** Whether the lessons on the page stand in another order than their numbers have. */
export const isOutOfOrder = (text: string, data: CommonplaceYear): boolean => saysTheYear(text, data) && calm(inTwo(text, data)[0]) !== calm(yearPage(data).text);

/** What the lessons of a page looked like when they came onto it, by the page's own list of them. */
const cameAs = new WeakMap<readonly string[], Loaded[]>();

function listed(loaded: Loaded[]): Pick<Draft, 'loaded'> {
  if (loaded.length === 0) return {};
  const numbers = loaded.map((l) => l.number ?? '');
  cameAs.set(numbers, loaded);
  return { loaded: numbers };
}

/** The lessons of a whole page, as they were then. After the note was opened anew only their numbers are known, and since when. */
export function loadedOnWhole(draft: Draft, data: CommonplaceYear): Loaded[] {
  if (!draft.loaded) return [];
  const known = cameAs.get(draft.loaded) ?? loadedOn(draft, data, new Map());
  cameAs.set(draft.loaded, known);
  return known;
}

const asInBook = (data: CommonplaceYear, l: Lesson): Loaded => ({ id: l.id, text: yearPage(data).texts.get(l.id)!, number: l.number });

/** Of one that is opened anew it is only known since when its changes are; a lesson that has changed after that waits for him. */
function pageWith(text: string, loaded: Loaded[], { since, choices }: Pick<Draft, 'since' | 'choices'>, data: CommonplaceYear): Draft {
  const { texts } = yearPage(data);
  // All changes on it are changes of what the book has now.
  const isNow = loaded.every((l) => !l.id || (!l.movedOn && l.text === texts.get(l.id)));
  const from = isNow ? [since ?? '', lastChange(data) ?? ''].sort().at(-1) : since;
  return { text, ...listed(loaded), ...(from ? { since: from } : {}), whole: true, ...(choices ? { choices } : {}) };
}

/** The year as an unfinished page: what he writes comes on top of it. */
export const startPage = (data: CommonplaceYear): Draft =>
  pageWith(yearPage(data).text, data.lessons.map((l) => asInBook(data, l)), {}, data);

/** What the page means for the year as far as he has written on it, whether it shows all of it or only some lessons. */
const itemsOf = (draft: Draft, data: CommonplaceYear): PlanItem[] => {
  if (draft.whole) return itemsOn(draft.text, data, loadedOnWhole(draft, data), choicesOf(draft));
  try {
    return makePlan(draft.text, data, loadedOn(draft, data, broughtTexts(draft)), choicesOf(draft)).items;
  } catch (error) {
    console.error(error);
    return [];
  }
};

const decide = (draft: Draft, change: Partial<Choices>): Draft => ({ ...draft, choices: { ...choicesOf(draft), ...change } });

/**
 * The same after he has typed: `was` is what stood in the field. When he
 * writes a lesson anew, its old words go and others come below its number. That
 * is a change he means. Where another text comes to stand under the number of a
 * lesson in any other way, in a list, or when two versions are put together,
 * nothing is ticked before he has looked.
 */
export function typedOn(draft: Draft | null, was: string, text: string, data: CommonplaceYear): Draft | null {
  const now = writtenOn(draft, text, data);
  if (!now?.loaded) return now;
  const [lines, own] = [was.split('\n'), ownNumbers(data)];
  const [from, to] = changedLines(was, text);
  let first = from;
  while (first > 0 && !readNumberLine(lines[first] ?? '', own)) first -= 1;
  const number = first < from ? readNumberLine(lines[first], own)?.key : undefined;
  const lesson = number === undefined ? undefined : data.lessons.find((l) => numberKey(l.number) === numberKey(number));
  if (!lesson?.body) return now;
  /** What stands below the number, down to the next one. */
  const below = (page: string[]) => {
    const all = page.slice(first + 1);
    const end = all.findIndex((s) => readNumberLine(s, own));
    return end < 0 ? all : all.slice(0, end);
  };
  // Most of the time it still has words of what it was, or was looked at before. What he thinks about it is no part of it.
  const his = below(text.split('\n'));
  const end = his.findIndex((s) => readLabel(s.trim()) || nameLine(s.trim()));
  if (!areUnlike(his.slice(0, end < 0 ? undefined : end).join('\n'), lesson.body)) return now;
  const { ticks } = choicesOf(now);
  const here = lessonsOnPage(now.whole ? hisPart(text, data).text : text, data, choicesOf(now));
  if (here.some((l) => ticks[anewKey(l)] && l.read.lines[0] === first)) return now;
  const at = (item: { lesson: Lesson | null; source: PlanItem['source'] }) => item.lesson?.id === lesson.id && item.source.lines[0] === first;
  const item = itemsOf(now, data).find((i) => i.other && at(i));
  if (!item) return now;
  // It was this lesson before, or only its number was left of it, and he has written inside of it.
  const before = { ...(draft ?? startPage(data)), text: was };
  const alone = before.whole ? hisPart(was, data).alone.find((s) => s.id === lesson.id && s.lines[0] === first)?.lines : undefined;
  const last = below(lines).some((s) => s.trim()) ? (alone ?? itemsOf(before, data).find((i) => at(i) && !i.other)?.source.lines)?.[1] : first;
  const isInside = last !== undefined && lines.slice(last + 1, to + 1).every((s) => !s.trim());
  return isInside ? decide(now, { ticks: { ...ticks, [anewKey(item)]: true } }) : now;
}

/** The first and the last line of a text that were not there before. */
function linesThatCame(was: string, now: string): [number, number] {
  const [a, b] = [was.split('\n'), now.split('\n')];
  const least = Math.min(a.length, b.length);
  let from = 0;
  while (from < least && a[from] === b[from]) from += 1;
  let same = 0;
  while (same < least - from && a[a.length - 1 - same] === b[b.length - 1 - same]) same += 1;
  return [from, b.length - 1 - same];
}

/**
 * The same after a list has come in. Its new lessons are new, by the numbers
 * they got (`news`), also when one of them is a little like a lesson that he
 * has taken off the page. And what stands in it under the number of a lesson,
 * and says something else, is another lesson. The rest of the page stays as he
 * has decided it.
 */
export function listOn(draft: Draft | null, text: string, data: CommonplaceYear, news: string[] = []): Draft | null {
  const now = writtenOn(draft, text, data);
  if (!now?.loaded) return now;
  const { as } = choicesOf(now);
  const given = new Set(news.map(numberKey));
  // The number that waits is another one now, and no part of the list.
  const [was, is] = [draft?.text ?? yearPage(data).text, text].map((t) => inTwo(t, data)[0]);
  const [from, to] = linesThatCame(was, is);
  const isOfList = ({ lines: [first, last] }: PlanItem['source']) => last >= from && first <= to;
  const others = itemsOf(now, data).filter((i) => as[i.key] === undefined && isOfList(i.source) && (i.other || (i.lesson && given.has(numberKey(i.source.number ?? '')))));
  return others.length === 0 ? now : decide(now, { as: { ...as, ...Object.fromEntries(others.map((i) => [i.key, 'new' as const])) } });
}

/**
 * The unfinished page once this stands on it. None when it says what the book
 * says, or nothing at all. With no page to begin from it is the whole year.
 */
export function writtenOn(draft: Draft | null, text: string, data: CommonplaceYear): Draft | null {
  if (!text.trim()) return null;
  const from = draft ?? startPage(data);
  if ((from.whole || !from.text) && data.lessons.length > 0 && saysTheYear(text, data)) return null;
  return keptApart(from, withText(from, text, data), data);
}

/**
 * Two lessons stand on the page with one number: the Table, or another device,
 * has given the one he was writing under to a lesson of the book. Now he takes
 * that one off, or its words. His own must not be taken for it then, only
 * because it has its number: that would write the lesson over. It stays new,
 * as its card said. What he is writing himself just now is another matter.
 */
function keptApart(was: Draft, now: Draft, data: CommonplaceYear): Draft {
  if (!was.whole || !now.whole || now.text === was.text) return now;
  const own = ownNumbers(data);
  const keyAt = (line: string) => {
    const n = readNumberLine(line, own);
    return n && numberKey(n.key);
  };
  const lines = was.text.split('\n');
  const [from, last] = changedLines(was.text, now.text);
  let first = from;
  while (first > 0 && !keyAt(lines[first])) first -= 1;
  const touched = new Set(lines.slice(first, last + 1).flatMap((s) => keyAt(s) ?? []));
  const known = new Set(data.lessons.map((l) => numberKey(l.number)).filter((k) => touched.has(k)));
  if (known.size === 0 || lines.filter((s) => known.has(keyAt(s) ?? '')).length <= known.size) return now;
  const choices = choicesOf(now);
  const loaded = loadedOnWhole(was, data);
  const isHis = ({ key, kind, source }: PlanItem) => kind === 'new' && !choices.as[key] && known.has(keyAt(lines[source.lines[0]]) ?? '');
  const his = new Map(itemsOn(was.text, data, loaded, choicesOf(was)).filter(isHis).map((i) => [i.key, i.source.body]));
  const taken = his.size === 0 ? [] : itemsOn(now.text, data, loaded, choices).filter((i) => i.lesson && his.has(i.key) && his.get(i.key) === i.source.body);
  return taken.length === 0 ? now : { ...now, choices: { ...choices, as: { ...choices.as, ...Object.fromEntries(taken.map((i) => [i.key, 'new' as const])) } } };
}

const lately = new WeakMap<Loaded[], { but: string; list: Loaded[] }>();

/** Without the lessons he left alone. The same list as long as those are the same: much is remembered about it. */
function loadedBut(loaded: Loaded[], alone: Standing[]): Loaded[] {
  const ids = new Set(alone.map((s) => s.id));
  const but = [...ids].join();
  const known = lately.get(loaded);
  if (known?.but === but) return known.list;
  const list = loaded.filter((l) => !ids.has(l.id));
  lately.set(loaded, { but, list });
  return list;
}

/**
 * What he has written on the page, read by itself. A number without words is no
 * lesson yet. A lesson that he left alone at its place and has written once
 * more further on, corrected or in a list he pasted, is changed by that one: it
 * was never brought here, so what it does not say is not missing.
 */
function readHis(text: string, data: CommonplaceYear, loaded: Loaded[], choices: Choices): { plan: Plan; alone: Standing[] } {
  const { text: his, alone } = hisPart(withoutWaiting(text, data), data);
  return { plan: makePlan(withoutEmpty(his, data), data, loadedBut(loaded, alone), choices), alone };
}

/** Enter gave him a number, and he has written one of his own below it: the empty one says nothing. */
function withoutEmpty(his: string, data: CommonplaceYear): string {
  const own = ownNumbers(data);
  const lines = his.split('\n');
  let next: number | null = null;
  for (let n = lines.length - 1; n >= 0; n--) {
    if (!lines[n].trim()) continue;
    const isNumber = !!readNumberLine(lines[n], own)?.full;
    if (isNumber && next !== null && waitingIn(lines[n], data)) lines[n] = '';
    else next = isNumber ? n : null;
  }
  return lines.join('\n');
}

/** Nothing shows that it is a lesson of its own: it may be meant for the one above it. */
const isPlain = ({ who, whoByQuote, from, themes, title, body }: PlanItem['source']) => !who && !whoByQuote && !from && !themes && !title && !/^[«»„“”"'‘’]/.test(body);

/** How many items the list has that is all of a new lesson: "1. … 2. … 3. …", typed below one number. */
function listIn({ kind, source: { number, lines: [from, to] } }: PlanItem, lines: string[]): number {
  if (kind !== 'new' || !number) return 0;
  const own = lines.slice(from + 1, to + 1).filter((s) => s.trim());
  return own.length > 1 && readMark(own[0]) ? own.filter((s) => readMark(s)).length : 0;
}

/** What the whole page means for the year. */
export function planWhole(text: string, data: CommonplaceYear, loaded: Loaded[], choices: Choices): Plan {
  const { plan, alone } = readHis(text, data, loaded, choices);
  const again = new Set(plan.items.flatMap((i) => i.lesson?.id ?? []));
  const lessons = new Map(data.lessons.map((l) => [l.id, l]));
  const same = alone.flatMap(({ id, lines }): PlanItem[] => {
    const lesson = lessons.get(id)!;
    const read = { number: lesson.number, body: lesson.body, emptied: [], guessed: [], checks: [], lines };
    return again.has(id) ? [] : [{ key: `=${id}`, kind: 'same', source: read, read, lesson, like: null, other: false, twin: false, deleted: false, number: lesson.number, changes: [], notes: [], asides: [], asks: [] }];
  });
  const lines = text.split('\n');
  const ends = new Map(alone.map((s) => [s.lines[1], lessons.get(s.id)!.number]));
  const apart = new Set(alone.map((s) => s.id));
  const brought = new Set(loaded.flatMap((l) => (apart.has(l.id) ? [] : [l.id])));
  const more = (i: PlanItem, note: string): PlanItem => ({ ...i, notes: [note, ...i.notes] });
  const items = plan.items.map((i) => {
    // He has taken away its number, and nothing else.
    if (i.lesson && !i.source.number && i.kind === 'same' && brought.has(i.lesson.id)) return more(i, `Its number is gone from the page. By its words it is still ${i.lesson.number}`);
    const listed = listIn(i, lines);
    if (listed > 1) return more(i, `It is a list of ${listed} below one number. Each may be a lesson of its own`);
    if (i.lesson || i.source.number || i.kind !== 'new' || !isPlain(i.source) || readMark(lines[i.source.lines[0]])) return i;
    let above = i.source.lines[0] - 1;
    while (above >= 0 && !lines[above].trim()) above -= 1;
    const number = ends.get(above);
    return number ? more(i, `It stands below ${number} without a number`) : i;
  });
  // The lessons of the book have their numbers; how the rest is divided is only worth a word where it is divided in another way.
  const splits = [...new Set(['numbers' as const, ...(plan.reading.splits ?? []).filter((s) => s !== 'one')])];
  const reading = same.length > 0 ? { ...plan.reading, split: 'numbers' as const, splits } : plan.reading;
  return { ...plan, reading, items: [...items, ...same].sort((a, b) => a.source.lines[0] - b.source.lines[0]) };
}

/** The page with all he has written in our own form. Null when it would be read differently then. */
export function tidyWhole(text: string, data: CommonplaceYear, loaded: Loaded[], choices: Choices): { text: string; choices: Choices } | null {
  const plan = planWhole(text, data, loaded, choices);
  if (plan.whole || plan.items.length === 0) return null;
  const { texts } = yearPage(data);
  const inYear = { ...data, year: plan.year };
  const tidy = writePage(plan, (i) => (i.key.startsWith('=') ? texts.get(i.lesson!.id)! : writeItem(i, i.source, numberFor(i, inYear), plan.year)));
  const names = planWhole(tidy, data, loaded, NO_CHOICES).items;
  if (names.length !== plan.items.length) return null;
  const next = { ...renamed(choices, new Map(plan.items.map((item, k) => [item.key, names[k].key]))) };
  // It has numbers now: it needs no telling how it is divided.
  delete next.split;
  const again = planWhole(tidy, data, loaded, next);
  const same = signature(again) === signature(plan) && plan.items.every((item, k) => readAlike(item.source, again.items[k].source, plan.year));
  return same ? { text: tidy, choices: next } : null;
}

// ---------------------------------------------------------------
// The page in its parts
// ---------------------------------------------------------------

/** The lessons he has written on a page, or changed there. None when it can't be read. */
function itemsOn(text: string, data: CommonplaceYear, loaded: Loaded[], choices: Choices): PlanItem[] {
  try {
    return readHis(text, data, loaded, choices).plan.items;
  } catch (error) {
    // Whatever stands on the page, the book goes on.
    console.error(error);
    return [];
  }
}

/** A page taken apart: the lessons of the book on it, and what he has written between them. */
interface Parts {
  /** In the order of the page: as he has changed it, or null for one that reads as the book has it. */
  own: Map<UUID, string | null>;
  /** What stands below a lesson and is none of the book; above them all, and below the last. */
  between: Map<string, string>;
}
const TOP = 'top';
const END = 'end';

function put(between: Map<string, string>, place: string, text = '') {
  const words = text.replace(/^(?:[^\S\n]*\n)+/, '').trimEnd();
  if (words.trim()) between.set(place, [between.get(place), words].filter(Boolean).join('\n\n'));
}

function takeApart(text: string, data: CommonplaceYear, loaded: Loaded[], choices: Choices): Parts {
  const lines = text.split('\n');
  const { texts } = yearPage(data);
  const blocks = hisPart(text, data).alone.map((s) => ({ ...s, own: null as string | null }));
  const known = new Set(blocks.map((b) => b.id));
  const items = itemsOn(text, data, loaded, choices);
  items.forEach(({ lesson, source: { lines: [from, to] } }, i) => {
    // Two lessons on one line can't be taken apart.
    if (!lesson || known.has(lesson.id) || items[i - 1]?.source.lines[1] >= from || items[i + 1]?.source.lines[0] <= to) return;
    known.add(lesson.id);
    let last = to;
    while (last + 1 < lines.length && isAside(lines[last + 1])) last += 1;
    const own = lines.slice(from, last + 1).join('\n');
    // It may only look changed because his next words stand right below it.
    blocks.push({ id: lesson.id, lines: [from, last], own: own === texts.get(lesson.id) ? null : own });
  });
  const parts: Parts = { own: new Map(), between: new Map() };
  let [place, next] = [TOP, 0];
  for (const { id, lines: [from, to], own } of blocks.sort((a, b) => a.lines[0] - b.lines[0])) {
    put(parts.between, place, lines.slice(next, from).join('\n'));
    parts.own.set(id, own);
    [place, next] = [id, to + 1];
  }
  put(parts.between, END, lines.slice(next).join('\n'));
  return parts;
}

/** The lessons in the order of the book, and between them what stood there. */
function putTogether({ own, between }: Parts, data: CommonplaceYear): string {
  const { texts } = yearPage(data);
  const lesson = (id: UUID) => (own.has(id) ? (own.get(id) ?? texts.get(id)) : undefined);
  return [between.get(TOP), ...data.lessons.flatMap((l) => [lesson(l.id), between.get(l.id)]), between.get(END)].filter(Boolean).join('\n\n');
}

// ---------------------------------------------------------------
// The book changes, the page goes along
// ---------------------------------------------------------------

const sameTexts = (a: Map<string, string>, b: Map<string, string>) => a.size === b.size && [...a].every(([id, text]) => b.get(id) === text);

/** An unfinished page after the book has changed. Null when it says the same as the book by now. */
export function followBook(draft: Draft | null, was: CommonplaceYear, now: CommonplaceYear): Draft | null {
  if (!draft?.whole || was === now) return draft;
  const [before, after] = [yearPage(was).texts, yearPage(now).texts];
  if (before === after || sameTexts(before, after)) return draft;
  const choices = choicesOf(draft);
  const loaded = loadedOnWhole(draft, was);
  const [body, end] = inTwo(draft.text, was);
  const parts = takeApart(body, was, loaded, choices);
  const here = new Map(now.lessons.map((l) => [l.id, l]));
  const next: Parts = { own: new Map(), between: new Map() };
  // What he has made of a lesson and adds as a new one may still become a change of it, should he think again.
  const asNew = Object.values(choices.as).includes('new') ? itemsOn(body, was, loaded, choices).filter((i) => choices.as[i.key] === 'new') : [];
  const lent = new Set(asNew.map((i) => i.like?.id));
  const kept = loaded.flatMap((l): Loaded[] => {
    if (!l.id) return [l];
    const lesson = here.get(l.id);
    const own = parts.own.get(l.id);
    // He has changed it here, and it was deleted there.
    if (!lesson) return own ? [{ ...l, id: '' }] : [];
    if (own === undefined && lent.has(l.id)) return [{ ...l, number: lesson.number, text: withNumber(l.text, l.number ?? '', lesson.number, was, now) }];
    if (!own) return [{ ...asInBook(now, lesson), ...(own === undefined && l.movedOn ? { movedOn: true } : {}) }];
    const [his, then] = [own, l.text].map((text) => withNumber(text, l.number ?? '', lesson.number, was, now));
    const text = after.get(l.id)!;
    const both = l.movedOn ? null : onTop(then, his, text);
    next.own.set(l.id, both === null ? his : both === text ? null : both);
    return [both === null ? { ...l, number: lesson.number, text: then } : asInBook(now, lesson)];
  });
  let place = TOP;
  put(next.between, TOP, parts.between.get(TOP));
  for (const [id, own] of parts.own) {
    if (here.has(id)) {
      if (!next.own.has(id)) next.own.set(id, own);
      place = id;
    } else if (own !== null) put(next.between, place, own);
    put(next.between, place, parts.between.get(id));
  }
  put(next.between, END, parts.between.get(END));
  const news = now.lessons.filter((l) => !before.has(l.id));
  const his = itemsOn(body, was, loaded, choices);
  const still = followed(choices, his, () => itemsOn(putTogether(next, now), now, kept, choices));
  const page = settle(next, now, news, kept, still);
  const said = withoutCopies(page.text, now, page.loaded, still, news);
  const text = said + endOf(said, end, now);
  if (saysTheYear(text, now)) return null;
  const decided = stillNew(still, his, itemsOn(said, now, page.loaded, still), news);
  return pageWith(text, page.loaded, decided === choices ? draft : { ...draft, choices: decided }, now);
}

/** What a lesson of the page says, whatever its number is and wherever it stands. */
const saysOn = ({ source }: PlanItem) => JSON.stringify({ ...source, number: null, lines: null, emptied: null, guessed: null, checks: null });

/**
 * What he has decided, about the same lessons under the names they have now:
 * with another number, or with words from elsewhere in it, a lesson goes by
 * another one. It is known by what it says, or by the lesson of the book that
 * it is; never by the place where it stands, for that changes too.
 */
function followed(choices: Choices, before: PlanItem[], later: () => PlanItem[]): Choices {
  const used = new Set([...Object.keys(choices.as), ...Object.keys(choices.ticks).map((k) => k.slice(0, k.lastIndexOf('|')))]);
  if (used.size === 0) return choices;
  const after = later();
  const free = new Set(after);
  const names = new Map<string, string>();
  const meant = (i: PlanItem) => (i.lesson ?? i.like)?.id;
  const ways: Array<(a: PlanItem, b: PlanItem) => boolean> = [
    (a, b) => saysOn(a) === saysOn(b) && meant(a) === meant(b),
    (a, b) => saysOn(a) === saysOn(b),
    (a, b) => !!a.lesson && a.lesson.id === b.lesson?.id,
  ];
  for (const isIt of ways) {
    for (const a of before) {
      const b = names.has(a.key) ? undefined : [...free].find((x) => isIt(a, x));
      if (!b) continue;
      free.delete(b);
      names.set(a.key, b.key);
    }
  }
  if ([...used].every((k) => (names.get(k) ?? k) === k)) return choices;
  // One that is on the page no more leaves its decision to nobody who goes by its name now.
  const taken = new Set(after.map((i) => i.key));
  const isLeft = (k: string) => names.has(k) || !taken.has(k);
  const kept = <T,>(all: Record<string, T>, key: (k: string) => string) => Object.fromEntries(Object.entries(all).filter(([k]) => isLeft(key(k))));
  return renamed({ ...choices, as: kept(choices.as, (k) => k), ticks: kept(choices.ticks, (k) => k.slice(0, k.lastIndexOf('|'))) }, names);
}

/**
 * A lesson that was new on the page stays new, whatever has happened to the
 * numbers of the others, or to the others themselves: he has seen it so. Only
 * one that has come into the book with the same words is that one.
 */
function stillNew(choices: Choices, before: PlanItem[], after: PlanItem[], news: Lesson[] = []): Choices {
  const isNew = (i: PlanItem) => i.kind === 'new' && !i.twin;
  const [fresh, changed] = [true, false].map((is) => new Set(before.filter((i) => isNew(i) === is).map(saysOn)));
  const lost = after.filter((i) => i.lesson && !news.includes(i.lesson) && choices.as[i.key] === undefined && i.changes.length > 0 && fresh.has(saysOn(i)) && !changed.has(saysOn(i)));
  return lost.length === 0 ? choices : { ...choices, as: { ...choices.as, ...Object.fromEntries(lost.map((i) => [i.key, 'new' as const])) } };
}

/** What stands at the beginning of a line that a lesson has once: a label, or the dash in front of a name. */
const markOf = (line: string) => /^(?:—|\p{L}[\p{L} ]*(?: \([^)]*\))?:)/u.exec(line)?.[0];

/** His change of a lesson, on top of what the book has made of it since. Null when both have changed the same words. */
function onTop(then: string, his: string, now: string): string | null {
  if (then === now) return his;
  const text = mergeText(then, his, now);
  if (text === null) return null;
  const count = (t: string, mark: string) => t.split('\n').filter((s) => markOf(s) === mark).length;
  // A name here and another one there would be two lines with a name.
  const marks = new Set(text.split('\n').flatMap((s) => markOf(s) ?? []));
  return [...marks].some((m) => count(text, m) > Math.max(1, count(his, m), count(now, m))) ? null : text;
}

/**
 * The lesson of the book that he means with this one. Where he has said that it
 * is new: only one that has just come into the book, with the same words.
 */
function meantBy(item: PlanItem, lines: string[], data: CommonplaceYear, choices: Choices, news: Lesson[]): Lesson | null {
  const { lesson, like, source: { lines: [from, to] } } = item;
  if (lesson || !like || choices.as[item.key] !== 'new' || !news.includes(like)) return lesson;
  return saidIn(lines.slice(from, to + 1).join('\n'), data) === saidIn(yearPage(data).texts.get(like.id)!, data) ? like : null;
}

/** With the lessons that have come into the book. One that he has written down here himself is not put in once more. */
function settle(parts: Parts, data: CommonplaceYear, news: Lesson[], loaded: Loaded[], choices: Choices): { text: string; loaded: Loaded[] } {
  if (news.length === 0) return { text: putTogether(parts, data), loaded };
  const text = putTogether(parts, data);
  const lines = text.split('\n');
  const his = new Set(itemsOn(text, data, loaded, choices).flatMap((i) => meantBy(i, lines, data, choices, news)?.id ?? []));
  const own = new Map(parts.own);
  for (const l of news) if (!his.has(l.id)) own.set(l.id, null);
  const back = new Map(news.filter((l) => his.has(l.id)).map((l) => [numberKey(l.number), l]));
  const known = loaded.map((l): Loaded => {
    // Deleted, and back again.
    const lesson = l.id ? undefined : back.get(numberKey(l.number ?? ''));
    if (!lesson) return l;
    back.delete(numberKey(lesson.number));
    return l.text === l.number ? { ...asInBook(data, lesson), movedOn: true } : { ...l, id: lesson.id };
  });
  const all = [...known, ...news.filter((l) => !his.has(l.id)).map((l) => asInBook(data, l)), ...[...back.values()].map((l): Loaded => ({ ...asInBook(data, l), movedOn: true }))];
  return { text: putTogether({ ...parts, own }, data), loaded: inOrder(all, data) };
}

function inOrder(loaded: Loaded[], data: CommonplaceYear): Loaded[] {
  const order = new Map(data.lessons.map((l, i) => [l.id, i]));
  const place = (l: Loaded) => order.get(l.id) ?? order.size;
  return [...loaded].sort((a, b) => place(a) - place(b));
}

/**
 * What he has written here and the book has by now, added on another device or
 * by himself in the Table, stands there as the book has it, and once. The rest
 * must still be read as it was; else all of it stays as it is.
 */
function withoutCopies(text: string, data: CommonplaceYear, loaded: Loaded[], choices: Choices, news: Lesson[] = []): string {
  const { texts } = yearPage(data);
  const lines = text.split('\n');
  const stand = new Set(hisPart(text, data).alone.map((s) => s.id));
  const his = itemsOn(text, data, loaded, choices);
  // One that was added elsewhere may have got another number there, because this one was taken.
  const isSame = (i: PlanItem) => !i.lesson || (i.notes.length === 0 && i.changes.every((c) => c.field === 'number' && !isTicked(i, c, choices)));
  const copies = new Map(his.flatMap((i) => (isSame(i) ? [[i, meantBy(i, [...lines], data, choices, news)] as const] : [])).filter(([, lesson]) => lesson));
  const isCopy = (i: PlanItem) => copies.has(i);
  if (copies.size === 0) return text;
  // From the end, so that the lines above keep their places.
  const isBlank = (n: number) => lines[n] === undefined || !lines[n].trim();
  for (const [{ source: { lines: [from, to] } }, lesson] of [...copies].reverse()) {
    const own = stand.has(lesson!.id) ? null : texts.get(lesson!.id)!;
    stand.add(lesson!.id);
    if (own === null) lines.splice(from, to - from + 1 + (to + 1 < lines.length && isBlank(to + 1) ? 1 : 0));
    else lines.splice(from, to - from + 1, ...(isBlank(from - 1) ? [] : ['']), ...own.split('\n'), ...(isBlank(to + 1) ? [] : ['']));
  }
  const next = lines.join('\n').trimEnd();
  const [rest, now] = [his.filter((i) => !isCopy(i)), itemsOn(next, data, loaded, choices)];
  return rest.length === now.length && rest.every((i, k) => i.lesson?.id === now[k].lesson?.id && readAlike(i.source, now[k].source, data.year)) ? next : text;
}

/** A page out of the note. Lessons that a version without whole pages has put into the book since come onto it. */
export function completePage(draft: Draft, data: CommonplaceYear): Draft {
  if (!draft.whole) return draft;
  const known = new Set((draft.loaded ?? []).map(numberKey));
  const news = data.lessons.filter((l) => !known.has(numberKey(l.number)));
  if (news.length === 0) return draft;
  const [body, end] = inTwo(draft.text, data);
  const loaded = loadedOn(draft, data, new Map());
  const page = settle(takeApart(body, data, loaded, choicesOf(draft)), data, news, loaded, choicesOf(draft));
  // Their ids are not the ones the open note knows them by: only the numbers are kept.
  return { ...draft, text: page.text + endOf(page.text, end, data), loaded: page.loaded.map((l) => l.number ?? '') };
}

/** A page of some lessons with all the others: they stand in the order of the book. None when he has changed nothing on it. */
export function withAllLessons(draft: Draft, data: CommonplaceYear): { draft: Draft | null; put: number } {
  const { draft: next, put } = bringOnto(draft, data, data.lessons, broughtTexts(draft));
  const all = inOrder(loadedOn(next, data, broughtTexts(next)), data);
  const text = putTogether(takeApart(next.text, data, all, choicesOf(next)), data);
  return { draft: saysTheYear(text, data) ? null : pageWith(text, all, next, data), put };
}

/** Brings lessons back that he has taken off the page. */
export function bringBack(draft: Draft, data: CommonplaceYear, lessons: Lesson[]): { draft: Draft; put: number; line: number } {
  const loaded = loadedOnWhole(draft, data);
  const choices = choicesOf(draft);
  const [body, end] = inTwo(draft.text, data);
  const parts = takeApart(body, data, loaded, choices);
  const missing = lessons.filter((l) => !parts.own.has(l.id));
  for (const l of missing) parts.own.set(l.id, null);
  const text = missing.length > 0 ? putTogether(parts, data) : body;
  const wanted = new Set(lessons.map((l) => l.id));
  const starts = [
    ...hisPart(text, data).alone.flatMap((s) => (wanted.has(s.id) ? s.lines[0] : [])),
    ...itemsOn(text, data, loaded, choices).flatMap((i) => (i.lesson && wanted.has(i.lesson.id) ? i.source.lines[0] : [])),
  ];
  return { draft: missing.length > 0 ? pageWith(text + endOf(text, end, data), loaded, draft, data) : draft, put: missing.length, line: starts.length > 0 ? Math.min(...starts) : 0 };
}

/** A list on the page. */
export interface PutOn {
  text: string;
  caret: number;
  /** How many lessons it has, and the numbers of those that are new. */
  count: number;
  news: string[];
  /** The numbers that came with it and belong to other lessons, and those they got instead. */
  taken: Array<[from: string, to: string]>;
}

/** "3 lessons put on the page. 26#6 is another lesson in the book, so this one is 26#13." */
export function sayPut({ count, taken }: PutOn): string {
  const put = `${plural(count, 'lesson')} put on the page.`;
  if (taken.length === 0) return put;
  const [[from, to]] = taken;
  return `${put} ${taken.length === 1 ? `${from} is another lesson in the book, so this one is ${to}.` : `${taken.length} of their numbers belong to other lessons in the book, so they got the next ones.`}`;
}

/** The book, and with it what he has written on the page under a number of its own. */
function withHis(page: string, data: CommonplaceYear): CommonplaceYear {
  const known = new Set(data.lessons.map((l) => numberKey(l.number)));
  const said = new Map(lessonsOnPage(hisPart(page, data).text, data, NO_CHOICES).flatMap((l) => (l.read.number ? [[numberKey(l.read.number), l.text] as const] : [])));
  const also = numbersOn(page, data).filter((n) => !known.has(numberKey(n)));
  return { ...data, lessons: [...data.lessons, ...also.map((number) => createNewLesson(number, { body: said.get(numberKey(number)) || '…' }))] };
}

/** Between two lessons: nothing stands in front of the caret on its line, and what comes next is a number. */
type Place = {
  /** Right below words, and not set apart from them: what is put in there may be meant to go on from them. */
  close: boolean;
  /** And there is more room below it, as after an Enter behind the last word. */
  open: boolean;
};

/** Null in the middle of a lesson, and below a number that has no words yet. */
function placeBetween(before: string, after: string, data: CommonplaceYear): Place | null {
  const own = ownNumbers(data);
  const [here, above = ''] = before.split('\n').reverse();
  const [rest, below = ''] = after.split('\n');
  const next = after.split('\n').find((s) => s.trim()) ?? '';
  if (here.trim() || !(readNumberLine(next, own) || isLoneHash(next)) || readNumberLine(above, own) || isLoneHash(above)) return null;
  return { close: !!above.trim(), open: !rest.trim() && !below.trim() };
}

/**
 * A list from elsewhere, as it goes onto the whole year: read by itself, and
 * written in our own form with the next numbers. As it stands, its first lines
 * would be taken for a part of the lesson above it, and its last ones for a
 * part of the lesson below. One that comes with the number of another lesson
 * gets a free one too: under the old one it could be taken for that lesson,
 * and write it over. A single lesson only gets this between two others. Null
 * for a text that he puts into a lesson, and where the reading would not be
 * the same.
 */
export function putList(page: string, [start, end]: [number, number], list: string, data: CommonplaceYear): PutOn | null {
  // The whole page copied out and back has the number at its end that waited there.
  list = withoutWaiting(list, data);
  // The number that waits here makes room for those of the list.
  const waits = waitsAt(page, data);
  const [from, to] = waits >= 0 && start >= waits ? [waits, page.length] : [start, end];
  const [before, after] = [page.slice(0, from), page.slice(to)];
  const place = after.trim() ? placeBetween(before, after, data) : null;
  if (after.trim() && !place) return null;
  try {
    // What he has written down already keeps its numbers. The one that waits is still free.
    const plan = makePlan(list, withHis(withoutWaiting(before + after, data), data));
    if (plan.whole || plan.items.length === 0) return null;
    if (plan.items.length + plan.reading.leftOut.length < 2) {
      const [{ source }] = plan.items;
      const goesOn = place?.close && (place.open || (isPlain(source) && !source.number));
      if (!place || goesOn || !(source.body || source.title || source.original)) return null;
    }
    const lines = list.split('\n');
    const own = ownNumbers(data);
    const isFull = (i: PlanItem) => !!readNumberLine(lines[i.source.lines[0]], own)?.full;
    const written = (i: PlanItem) => i.source.number && writtenNumber(i.source.number, data, false);
    // One of the book may bring another number along; one that stands on the page already has its own there.
    const inBook = new Set(data.lessons.map((l) => l.id));
    // One of another year stays as he wrote it: the card says which one the lesson gets, and he can keep his.
    const ofOtherYear = (i: PlanItem) => i.source.number && !written(i) && isFull(i) && writtenNumber(i.source.number, data, true);
    // The page itself, corrected in a chat, has most of its lessons in their places. Then one that still has something of
    // the lesson with its number is that one, however much of it was rewritten.
    const under = (i: PlanItem) => data.lessons.find((l) => numberKey(l.number) === numberKey(written(i) || ''));
    const isInPlace = plan.items.filter((i) => i.lesson && under(i)?.id === i.lesson.id).length > plan.items.filter((i) => !i.lesson && under(i)).length;
    const isStill = (i: PlanItem) => !i.lesson && isInPlace && !!under(i) && !areUnlike(i.source.body, under(i)!.body);
    const numberOf = (i: PlanItem) =>
      i.lesson ? (inBook.has(i.lesson.id) && written(i)) || i.lesson.number : isStill(i) ? written(i) || '#' : ofOtherYear(i) || i.number || i.source.number || '#';
    const text = writePage(plan, (i) => writeItem(i, i.source, numberOf(i), data.year));
    const again = makePlan(text, withHis(withoutWaiting(before + after, data), data));
    const isSame = again.items.length === plan.items.length && again.reading.leftOut.length === plan.reading.leftOut.length && plan.items.every((i, k) => readAlike(i.source, again.items[k].source, data.year));
    if (!isSame) return null;
    const put = insertApart(page, from, to, text);
    const [body, tail] = inTwo(put.text, data);
    const news = plan.items.filter((i) => !i.lesson && i.kind === 'new' && i.number && !isStill(i));
    const isTaken = (i: PlanItem) => !!written(i) && numberKey(written(i)!) !== numberKey(i.number) && isFull(i);
    return {
      text: body + endOf(body, tail, data),
      caret: put.caret,
      count: plan.items.length,
      news: news.map(numberOf),
      taken: news.filter(isTaken).map((i) => [written(i)!, i.number]),
    };
  } catch (error) {
    console.error(error);
    return null;
  }
}

/**
 * Lessons that he has cut out of the page and puts in at another place: as they
 * stood, with a blank line before and behind them. Null for a piece of a
 * lesson, and in the middle of one.
 */
export function putBack(page: string, [start, end]: [number, number], words: string, data: CommonplaceYear): { text: string; caret: number } | null {
  const lessons = words.replace(/^(?:[^\S\n]*\n)+/, '').trimEnd();
  if (!readNumberLine(lessons.split('\n', 1)[0], ownNumbers(data))) return null;
  const waits = waitsAt(page, data);
  const [from, to] = waits >= 0 && start >= waits ? [waits, page.length] : [start, end];
  const [before, after] = [page.slice(0, from), page.slice(to)];
  if (after.trim() && !placeBetween(before, after, data)) return null;
  const put = insertApart(page, from, to, lessons);
  const [body, tail] = inTwo(put.text, data);
  return { text: body + endOf(body, tail, data), caret: put.caret };
}

/** The page with a list from elsewhere below all that is on it. */
export const addBelow = (draft: Draft | null, list: string, data: CommonplaceYear): Draft => ({
  ...draft,
  text: [draft ? inTwo(draft.text, data)[0] : '', list].filter(Boolean).join('\n\n'),
});

// ---------------------------------------------------------------
// Adding, and two devices
// ---------------------------------------------------------------

/** The page after adding: the year as it is now, and in it what did not go in. Null when all of it did. */
export function wholeAfterAdding(draft: Draft, plan: Plan, choices: Choices, was: CommonplaceYear, now: CommonplaceYear): Draft | null {
  const left = plan.items.filter((i) => stays(i, choices));
  if (left.length === 0) return null;
  const inYear = { ...now, year: plan.year };
  const say = (i: PlanItem) => writeItem(i, i.read, (i.source.number && writtenNumber(i.source.number, inYear, true)) || i.lesson?.number || '#', plan.year);
  const own = new Map<UUID, string[]>();
  for (const i of left) if (i.lesson) own.set(i.lesson.id, [...(own.get(i.lesson.id) ?? []), say(i)]);
  const { texts } = yearPage(now);
  const text = [...now.lessons.flatMap((l) => own.get(l.id) ?? texts.get(l.id)!), ...left.filter((i) => !i.lesson).map(say)].join('\n\n');
  // What the book had when he changed a lesson counts as long as that change waits here.
  const then = new Map(loadedOnWhole(draft, was).map((l) => [l.id, l]));
  const loaded = now.lessons.map((l) => {
    const before = own.has(l.id) ? then.get(l.id) : undefined;
    return before ? { ...before, number: l.number, text: withNumber(before.text, before.number ?? '', l.number, was, now) } : asInBook(now, l);
  });
  // What he left out is known by its new name on this page.
  const out = left.filter((i) => choices.as[i.key] === 'skip');
  const as: Choices['as'] = {};
  for (const l of lessonsOnPage(hisPart(text, now).text, now, NO_CHOICES, loaded)) {
    const at = out.findIndex((i) => readAlike(i.read, l.read, plan.year) && (!i.lesson || !l.read.number || numberKey(l.read.number) === numberKey(i.source.number ?? i.lesson.number)));
    if (at < 0) continue;
    as[l.key] = 'skip';
    out.splice(at, 1);
  }
  return pageWith(text, loaded, { since: draft.since, ...(Object.keys(as).length > 0 ? { choices: { ...NO_CHOICES, as } } : {}) }, now);
}

/** What he has written between the lessons, lesson by lesson: each begins with its number, or else each paragraph is one. */
function piecesOf(text: string, data: CommonplaceYear): string[] {
  const own = ownNumbers(data);
  const out: string[] = [];
  let numbered = false;
  for (const p of text.split(/\n(?:[^\S\n]*\n)+/).filter((x) => x.trim())) {
    const first = p.split('\n', 1)[0];
    const begins = !!readNumberLine(first, own) || /^#(?:\s|$)/.test(first);
    // Without numbers a name or a label may stand by itself: it goes with the words above it.
    const goesOn = out.length > 0 && p.split('\n').every((s) => !!readLabel(s.trim()) || !!nameLine(s.trim()));
    if (begins || (!numbered && !goesOn)) out.push(p);
    else out[out.length - 1] += `\n\n${p}`;
    numbered ||= begins;
  }
  return out;
}

/** What a lesson of his says, without its number. */
function saidIn(piece: string, data: CommonplaceYear): string {
  const first = piece.split('\n', 1)[0];
  return (readNumberLine(first, ownNumbers(data))?.head ?? (isLoneHash(first) ? '' : first)) + piece.slice(first.length);
}

/** New lessons from two devices: those of both, each once, and in the same order wherever they are put together. */
function mergeBetween(was: string, mine: string, theirs: string, data: CommonplaceYear): string {
  if (mine === theirs || theirs === was) return mine;
  if (mine === was) return theirs;
  const [o, a, b] = [was, mine, theirs].map((t) => piecesOf(t, data));
  if ([...a].sort().join('\n\n') === [...b].sort().join('\n\n')) return mine < theirs ? mine : theirs;
  // Only the very same words are one lesson, and what one of them has twice stays there twice: a name below two lessons
  // is no copy. One too many is seen, and left out with a tap; one that is missing is not. (What both have written into
  // one lesson is in neither of them.)
  const said = (p: string) => saidIn(p, data).trim();
  const times = (list: string[], words: string) => list.filter((p) => said(p) === words).length;
  const seen = new Map<string, number>();
  return mergeList(o, a, b)
    .filter((p) => {
      const words = said(p);
      const n = (seen.get(words) ?? 0) + 1;
      seen.set(words, n);
      return n <= Math.max(1, times(a, words), times(b, words));
    })
    .join('\n\n');
}

/**
 * The same whole page, changed on two devices: lesson by lesson, and place by
 * place between them. All three go by the same book. `both` says what became
 * of the rest of the page.
 */
export function mergeWhole(was: Draft | null, mine: Draft, theirs: Draft, both: Draft, data: CommonplaceYear): Draft | null {
  const [body, end] = inTwo(theirs.text, data);
  // Below the page he goes on where he was.
  const waits = inTwo(mine.text, data)[1];
  if (was && samePage(theirs, was, data)) return saysTheYear(mine.text, data) ? null : mine;
  if (was && samePage(mine, was, data)) return saysTheYear(body, data) ? null : end.trim() || !waits.trim() ? theirs : { ...theirs, text: body + endOf(body, waits, data) };
  const apart = (d: Draft) => takeApart(inTwo(d.text, data)[0], data, loadedOnWhole(d, data), choicesOf(d));
  const [o, a, b] = [was?.whole ? apart(was) : { own: new Map<UUID, string | null>(data.lessons.map((l) => [l.id, null])), between: new Map<string, string>() }, apart(mine), apart(theirs)];
  const { texts } = yearPage(data);
  const next: Parts = { own: new Map(), between: new Map() };
  const [ours, others] = [mine, theirs].map((d) => loadedOnWhole(d, data));
  const [byUs, byThem] = [ours, others].map((list) => new Map(list.map((l) => [l.id, l])));
  const deleted = new Map([...ours, ...others].filter((l) => !l.id).map((l) => [l.text, l]));
  const loaded = data.lessons.flatMap((lesson): Loaded[] => {
    const { id } = lesson;
    const [w, m, t] = [o, a, b].map(({ own }) => own.get(id));
    // What only one of them has changed, or taken off, is as that one has it. A change counts more than what was taken off or taken back.
    const one = m === t || m === w ? t : t === w ? m : m && t ? mergePage(w || texts.get(id)!, m, t) : m || t;
    if (one !== undefined) next.own.set(id, one);
    // With a change goes what the book had when it was made: what the book has got since is not taken away by it.
    const [then, other] = one === t && m !== t ? [byThem.get(id), undefined] : [byUs.get(id), one === m && m !== t ? undefined : byThem.get(id)];
    // What he has written under its number without having brought it here is no change of a lesson as he saw it.
    if (one && !then) return [];
    if (one === null || !then) return [asInBook(data, lesson)];
    return [other && other.text !== then.text ? { ...then, movedOn: true } : then];
  });
  loaded.push(...deleted.values());
  for (const place of new Set([o, a, b].flatMap(({ between }) => [...between.keys()]))) {
    const [w, m, t] = [o, a, b].map(({ between }) => between.get(place) ?? '');
    put(next.between, place, mergeBetween(w, m, t, data));
  }
  const said = withoutCopies(putTogether(next, data), data, loaded, choicesOf(both));
  const text = said + endOf(said, waits || end, data);
  if (saysTheYear(text, data)) return null;
  const since = [mine.since, theirs.since].filter((t) => t !== undefined).sort()[0];
  const before = [mine, theirs].flatMap((d) => itemsOn(inTwo(d.text, data)[0], data, loadedOnWhole(d, data), choicesOf(d)));
  const choices = stillNew(choicesOf(both), before, itemsOn(said, data, loaded, choicesOf(both)));
  return pageWith(text, loaded, { ...both, since, ...(choices === choicesOf(both) ? {} : { choices }) }, data);
}

/**
 * Undo of an adding: the page as it was before (`goal`) and what he has written
 * since (`page`) are both on it. Nothing of either is dropped. But a lesson that
 * had gone in and that he has written on since stands there twice then: as he
 * has it now, and, left out, as it was. And what he had left out before stays
 * left out. `now` is the book with the adding, `then` the one without it;
 * `made` says which lesson of the page became which of the book.
 */
export function withOldOnes(
  both: Draft | null,
  { goal, page }: { goal: Draft | null; page: Draft | null },
  now: CommonplaceYear,
  then: CommonplaceYear,
  made: ReadonlyMap<string, UUID> = new Map(),
): Draft | null {
  if (!both?.whole || !goal?.whole || !page?.whole) return both;
  const on = (d: Draft, data: CommonplaceYear) => itemsOn(d.text, data, loadedOnWhole(d, data), choicesOf(d));
  const { own } = takeApart(inTwo(page.text, now)[0], now, loadedOnWhole(page, now), choicesOf(page));
  const stay = new Set(then.lessons.map((l) => l.id));
  const rewritten = now.lessons.flatMap((l) => (!stay.has(l.id) && own.get(l.id) ? [l.id] : []));
  const here = new Set(on(page, now).map((i) => i.key));
  const was = choicesOf(goal);
  const all = on(both, then);
  const choices = choicesOf(both);
  const as = { ...choices.as };
  const ticks = { ...choices.ticks };
  for (const { key, lesson, read, source } of on(goal, then)) {
    const at = all.findIndex((i) => saysOn(i) === saysOn({ source } as PlanItem));
    if (at < 0) continue;
    const [{ key: is }] = all.splice(at, 1);
    // Where nobody has noted what it became, it is the one that says the same.
    const id = lesson ? undefined : (made.get(key) ?? rewritten.find((x) => readAlike(read, lessonOf(now, x), then.year)));
    if (id && rewritten.includes(id)) as[is] = 'skip';
    else if (!here.has(key)) {
      if (was.as[key]) as[is] ??= was.as[key];
      for (const [k, v] of Object.entries(was.ticks)) if (k.slice(0, k.lastIndexOf('|')) === key) ticks[`${is}${k.slice(k.lastIndexOf('|'))}`] ??= v;
    }
  }
  const isSame = JSON.stringify([as, ticks]) === JSON.stringify([choices.as, choices.ticks]);
  return isSame ? both : decide(both, { as, ticks });
}

/** The words of a page. A number that waits is none. */
export const wordsOn = (draft: Draft | null, data: CommonplaceYear): string => (!draft ? '' : draft.whole ? inTwo(draft.text, data)[0] : draft.text);

/** Whether two pages are the same to the note: a number that waits is no reason to save it. */
export function samePage(a: Draft | null, b: Draft | null, data: CommonplaceYear): boolean {
  const said = (d: Draft | null) => d && JSON.stringify([wordsOn(d, data), !!d.whole, d.choices, ...(d.whole ? [] : [d.loaded, d.since])]);
  return a === b || said(a) === said(b);
}
