/**
 * The Desk's page while it shows the whole year.
 *
 * Untouched it is the year itself, with the next number waiting below the last
 * lesson, and nothing of it is kept. With the first letter he changes it
 * becomes an unfinished page. From then on it goes along with the book:
 * lessons he left alone always read as the book has them, new ones appear at
 * their place, deleted ones go. What he wrote stays as he wrote it, and what
 * the book had at that moment is remembered, so that a change made elsewhere
 * meanwhile is not taken back.
 */
import { readAlike } from './compare';
import { writeNumber } from './lesson-text';
import { mergePage } from './merge-text';
import { nextNumber, numberKey, readNumber } from './numbering';
import { choicesOf, loadedOn, stays, writeItem } from './page';
import { lessonsOnPage, makePlan, NO_CHOICES, writtenNumber, type Choices, type Loaded, type Plan, type PlanItem } from './plan';
import { ownNumbers, readNumberLine } from './reading/numbers';
import { untouched, yearPage } from './year-page';
import type { CommonplaceYear, Draft, Lesson } from '../types/commonplace';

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

/** The number after all those in the book and on the page. */
export function nextOnPage(text: string, data: CommonplaceYear): string {
  const own = ownNumbers(data);
  const there = text.split('\n').flatMap((s) => {
    const line = /\p{N}/u.test(s) ? readNumberLine(s, own) : null;
    const yy = line?.full ? readNumber(line.key)?.yy : undefined;
    return line && (yy === null || yy === data.year % 100) ? [{ number: line.key }] : [];
  });
  return writeNumber(nextNumber({ ...data, lessons: [...data.lessons, ...there] }), own);
}

/** Below the page: a blank line and the next number, or only the blank line in a year that doesn't number by itself. */
const below = (body: string, data: CommonplaceYear) => `${body}\n\n${data.settings.autoNumber ? `${nextOnPage(body, data)}\n` : ''}`;

/** The page when nothing is unfinished. An empty year has an empty page. */
export function restingPage(data: CommonplaceYear, locked = false): string {
  const { text } = yearPage(data);
  return text && !locked ? below(text, data) : text;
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

/** Whether the page says what the book says, and nothing else. */
export const saysTheYear = (text: string, data: CommonplaceYear): boolean => calm(inTwo(text, data)[0]) === calm(yearPage(data).text);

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

const pageWith = (text: string, loaded: Loaded[], { since, choices }: Pick<Draft, 'since' | 'choices'>): Draft => ({
  text,
  ...listed(loaded),
  ...(since ? { since } : {}),
  whole: true,
  ...(choices ? { choices } : {}),
});

/** The year as an unfinished page: what he writes comes on top of it. */
export const startPage = (data: CommonplaceYear): Draft =>
  pageWith(yearPage(data).text, data.lessons.map((l) => asInBook(data, l)), { since: new Date().toISOString() });

/**
 * The page as it is read. A number without words is no lesson yet. And where a
 * lesson stands as the book has it, and is written once more further on, with a
 * correction or in a list he has pasted, the one of his own counts: nothing
 * takes its place but blank lines.
 */
export function asRead(text: string, data: CommonplaceYear, choices: Choices): string {
  const page = withoutWaiting(text, data);
  const lines = page.split('\n');
  const alone = untouched(lines, yearPage(data).texts);
  const without = (stand: typeof alone) => {
    const gone = new Set(stand.flatMap(({ lines: [from, to] }) => Array.from({ length: to - from + 1 }, (_, i) => from + i)));
    return lines.map((s, n) => (gone.has(n) ? '' : s)).join('\n');
  };
  const his = without(alone);
  if (alone.length === 0 || !his.trim()) return page;
  // By itself: the same number says it is that lesson only when the words are much like its own.
  const again = new Set(makePlan(his, data, [], choices).items.flatMap((i) => i.lesson?.id ?? []));
  const twice = alone.filter((s) => again.has(s.id));
  return twice.length > 0 ? without(twice) : page;
}

// ---------------------------------------------------------------
// The book changes, the page goes along
// ---------------------------------------------------------------

interface Placed {
  text: string;
  /** Those that were put in, and those that stood there already. */
  put: Lesson[];
  there: Lesson[];
  /** The line of the page on which the first of them begins. */
  line: number;
}

/** Puts lessons of the book where they belong on the page: below the one that comes before them. */
function putIn(text: string, data: CommonplaceYear, lessons: Lesson[], loaded: Loaded[], choices: Choices): Placed {
  const lines = text ? text.split('\n') : [];
  const { texts } = yearPage(data);
  const places = new Map(untouched(lines, texts).map((s) => [s.id, s.lines]));
  try {
    for (const { lesson, source } of makePlan(asRead(text, data, choices), data, loaded, choices).items) if (lesson && !places.has(lesson.id)) places.set(lesson.id, source.lines);
  } catch (error) {
    // Whatever stands on the page, the lessons come onto it.
    console.error(error);
  }
  const [there, put] = [lessons.filter((l) => places.has(l.id)), lessons.filter((l) => !places.has(l.id))];
  const wanted = new Set(put.map((l) => l.id));
  const pieces = new Map<number, string[]>();
  let above: number | null = null;
  const atTop: string[] = [];
  for (const l of data.lessons) {
    const place = places.get(l.id);
    if (place) above = place[1] + 1;
    if (!wanted.has(l.id)) continue;
    if (above === null) atTop.push(texts.get(l.id)!);
    else pieces.set(above, [...(pieces.get(above) ?? []), texts.get(l.id)!]);
  }
  for (const [at, news] of [...pieces].sort((a, b) => b[0] - a[0])) lines.splice(at, 0, ...news.flatMap((t) => ['', ...t.split('\n')]));
  if (atTop.length > 0) {
    const first = Math.min(...[...places.values()].map(([from]) => from));
    const at = Number.isFinite(first) ? first : 0;
    lines.splice(at, 0, ...atTop.flatMap((t) => [...t.split('\n'), '']));
  }
  const page = lines.join('\n');
  const found = new Map(untouched(lines, texts).map((s) => [s.id, s.lines[0]]));
  const starts = lessons.flatMap((l) => found.get(l.id) ?? places.get(l.id)?.[0] ?? []);
  return { text: page, put, there, line: starts.length > 0 ? Math.min(...starts) : 0 };
}

const sameTexts = (a: Map<string, string>, b: Map<string, string>) => a.size === b.size && [...a].every(([id, text]) => b.get(id) === text);

/** An unfinished page after the book has changed. Null when it says the same as the book by now. */
export function followBook(draft: Draft | null, was: CommonplaceYear, now: CommonplaceYear): Draft | null {
  if (!draft?.whole || was === now) return draft;
  const [before, after] = [yearPage(was).texts, yearPage(now).texts];
  if (before === after || sameTexts(before, after)) return draft;
  const loaded = loadedOnWhole(draft, was);
  const [body, end] = inTwo(draft.text, was);
  const lines = body.split('\n');
  const alone = untouched(lines, before);
  // From the end, so that the lines above keep their places.
  for (const { id, lines: [from, to] } of [...alone].reverse()) {
    const text = after.get(id);
    if (text !== undefined) lines.splice(from, to - from + 1, ...text.split('\n'));
    else lines.splice(from, to - from + 1 + (lines[to + 1]?.trim() === '' ? 1 : 0));
  }
  const left = new Set(alone.map((s) => s.id));
  const deleted = loaded.filter((l) => l.id && !left.has(l.id) && !after.has(l.id));
  const written = new Set(deleted.length > 0 ? idsOn(body, was, loaded, draft) : []);
  const here = new Map(now.lessons.map((l) => [l.id, l]));
  const kept = loaded.flatMap((l): Loaded[] => {
    const lesson = here.get(l.id);
    if (left.has(l.id)) return lesson ? [asInBook(now, lesson)] : [];
    // He has changed it here, and it was deleted there.
    return l.id && !lesson ? (written.has(l.id) ? [{ ...l, id: '' }] : []) : [l];
  });
  const news = now.lessons.filter((l) => !before.has(l.id));
  const page = settle(draft, lines.join('\n').trimEnd(), now, news, kept);
  const waits = waitingIn(draft.text, was);
  const text = page.text + (waits ? end.replace(waits.number, () => nextOnPage(page.text, now)) : end);
  return saysTheYear(text, now) ? null : pageWith(text, page.loaded, draft);
}

/** With the lessons that have come into the book: those he has written down here himself are not put in once more. */
function settle(draft: Draft, body: string, data: CommonplaceYear, news: Lesson[], loaded: Loaded[]): { text: string; loaded: Loaded[] } {
  if (news.length === 0) return { text: body, loaded };
  const { text, put, there } = putIn(body, data, news, loaded, choicesOf(draft));
  const back = new Map(there.map((l) => [numberKey(l.number), l]));
  const known = loaded.map((l): Loaded => {
    // Deleted, and back again.
    const lesson = l.id ? undefined : back.get(numberKey(l.number ?? ''));
    if (!lesson) return l;
    back.delete(numberKey(lesson.number));
    return l.text === l.number ? { ...asInBook(data, lesson), movedOn: true } : { ...l, id: lesson.id };
  });
  const order = new Map(data.lessons.map((l, i) => [l.id, i]));
  const all = [...known, ...put.map((l) => asInBook(data, l)), ...[...back.values()].map((l): Loaded => ({ ...asInBook(data, l), movedOn: true }))];
  const place = (l: Loaded) => order.get(l.id) ?? order.size;
  return { text, loaded: all.sort((a, b) => place(a) - place(b)) };
}

function idsOn(text: string, data: CommonplaceYear, loaded: Loaded[], draft: Draft): string[] {
  try {
    return makePlan(asRead(text, data, choicesOf(draft)), data, loaded, choicesOf(draft)).items.flatMap((i) => i.lesson?.id ?? []);
  } catch (error) {
    console.error(error);
    return loaded.map((l) => l.id);
  }
}

/** A page out of the note. Lessons that a version without whole pages has put into the book since come onto it. */
export function completePage(draft: Draft, data: CommonplaceYear): Draft {
  if (!draft.whole) return draft;
  const known = new Set((draft.loaded ?? []).map(numberKey));
  const news = data.lessons.filter((l) => !known.has(numberKey(l.number)));
  if (news.length === 0) return draft;
  const [body, end] = inTwo(draft.text, data);
  const page = settle(draft, body, data, news, loadedOn(draft, data, new Map()));
  // Their ids are not the ones the open note knows them by: only the numbers are kept.
  return { ...draft, text: page.text + end, loaded: page.loaded.map((l) => l.number ?? '') };
}

/** A page of some lessons, once all the others were brought onto it as well. */
export function asWhole(draft: Draft, loaded: Loaded[], data: CommonplaceYear): Draft {
  const order = new Map(data.lessons.map((l, i) => [l.id, i]));
  const place = (l: Loaded) => order.get(l.id) ?? order.size;
  return pageWith(draft.text, [...loaded].sort((a, b) => place(a) - place(b)), draft);
}

/** Brings lessons back that he has taken off the page. */
export function bringBack(draft: Draft, data: CommonplaceYear, lessons: Lesson[]): { draft: Draft; put: number; line: number } {
  const loaded = loadedOnWhole(draft, data);
  const [body, end] = inTwo(draft.text, data);
  const { text, put, line } = putIn(body, data, lessons, loaded, choicesOf(draft));
  return { draft: put.length > 0 ? pageWith(text + end, loaded, draft) : draft, put: put.length, line };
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
export function wholeAfterAdding(plan: Plan, choices: Choices, data: CommonplaceYear): Draft | null {
  const left = plan.items.filter((i) => stays(i, choices));
  if (left.length === 0) return null;
  const inYear = { ...data, year: plan.year };
  const say = (i: PlanItem) => writeItem(i, i.read, (i.source.number && writtenNumber(i.source.number, inYear, true)) || i.lesson?.number || '#', plan.year);
  const own = new Map<string, string[]>();
  for (const i of left) if (i.lesson) own.set(i.lesson.id, [...(own.get(i.lesson.id) ?? []), say(i)]);
  const { texts } = yearPage(data);
  const text = [...data.lessons.flatMap((l) => own.get(l.id) ?? texts.get(l.id)!), ...left.filter((i) => !i.lesson).map(say)].join('\n\n');
  const loaded = data.lessons.map((l) => asInBook(data, l));
  // What he left out is known by its new name on this page.
  const out = left.filter((i) => choices.as[i.key] === 'skip');
  const as: Choices['as'] = {};
  for (const l of lessonsOnPage(text, data, NO_CHOICES, loaded)) {
    const at = out.findIndex((i) => readAlike(i.read, l.read, plan.year) && (!i.lesson || !l.read.number || numberKey(l.read.number) === numberKey(i.source.number ?? i.lesson.number)));
    if (at < 0) continue;
    as[l.key] = 'skip';
    out.splice(at, 1);
  }
  return pageWith(text, loaded, { since: new Date().toISOString(), ...(Object.keys(as).length > 0 ? { choices: { ...NO_CHOICES, as } } : {}) });
}

/** The same whole page, changed on two devices. All three go by the same book. `both` says what became of the rest of it. */
export function mergeWhole(was: Draft | null, mine: Draft, theirs: Draft, both: Draft, data: CommonplaceYear): Draft | null {
  const [o, a, b] = [was?.whole ? was.text : yearPage(data).text, mine.text, theirs.text].map((t) => inTwo(t, data)[0]);
  const end = inTwo(mine.text, data)[1] || inTwo(theirs.text, data)[1];
  const text = mergePage(o, a, b) + end;
  if (saysTheYear(text, data)) return null;
  const since = [mine.since, theirs.since].filter((t) => t !== undefined).sort()[0];
  return pageWith(text, loadedOnWhole(mine, data), { ...both, since });
}

/** The words of a page. A number that waits is none. */
export const wordsOn = (draft: Draft | null, data: CommonplaceYear): string => (!draft ? '' : draft.whole ? inTwo(draft.text, data)[0] : draft.text);

/** Whether two pages are the same to the note: a number that waits is no reason to save it. */
export function samePage(a: Draft | null, b: Draft | null, data: CommonplaceYear): boolean {
  const said = (d: Draft | null) => d && JSON.stringify([wordsOn(d, data), !!d.whole, d.choices, ...(d.whole ? [] : [d.loaded, d.since])]);
  return a === b || said(a) === said(b);
}
