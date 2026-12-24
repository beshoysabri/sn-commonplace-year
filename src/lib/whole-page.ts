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
import { mergeList, mergePage, mergeText } from './merge-text';
import { nextNumber, numberKey, readNumber } from './numbering';
import { choicesOf, insertApart, loadedOn, stays, withText, writeItem, writePage } from './page';
import { isTicked, lessonsOnPage, makePlan, NO_CHOICES, writtenNumber, type Choices, type Loaded, type Plan, type PlanItem } from './plan';
import { ownNumbers, readNumberLine } from './reading/numbers';
import { untouched, yearPage } from './year-page';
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

/** Of one that is opened anew it is only known since when its changes are; a lesson that has changed after that waits for him. */
function pageWith(text: string, loaded: Loaded[], { since, choices }: Pick<Draft, 'since' | 'choices'>, data: CommonplaceYear): Draft {
  const { texts } = yearPage(data);
  // All changes on it are changes of what the book has now.
  const isNow = loaded.every((l) => !l.id || (!l.movedOn && l.text === texts.get(l.id)));
  const from = isNow ? [since ?? '', ...data.lessons.map((l) => l.updatedAt)].sort().at(-1) : since;
  return { text, ...listed(loaded), ...(from ? { since: from } : {}), whole: true, ...(choices ? { choices } : {}) };
}

/** The year as an unfinished page: what he writes comes on top of it. */
export const startPage = (data: CommonplaceYear): Draft =>
  pageWith(yearPage(data).text, data.lessons.map((l) => asInBook(data, l)), { since: new Date().toISOString() }, data);

/**
 * The unfinished page once this stands on it. None when it says what the book
 * says, or nothing at all. With no page to begin from it is the whole year.
 */
export function writtenOn(draft: Draft | null, text: string, data: CommonplaceYear): Draft | null {
  if (!text.trim()) return null;
  const from = draft ?? startPage(data);
  if ((from.whole || !from.text) && data.lessons.length > 0 && saysTheYear(text, data)) return null;
  return withText(from, text, data);
}

interface AsRead {
  text: string;
  loaded: Loaded[];
}

/**
 * The page as it is read. A number without words is no lesson yet. And where a
 * lesson stands as the book has it, and is written once more further on, with a
 * correction or in a list he has pasted, the one of his own counts: nothing
 * takes its place but blank lines. That one was never brought here, so what it
 * does not say is not missing.
 */
export function asRead(text: string, data: CommonplaceYear, loaded: Loaded[], choices: Choices): AsRead {
  const page = withoutWaiting(text, data);
  const lines = page.split('\n');
  const alone = untouched(lines, yearPage(data).texts);
  const without = (stand: typeof alone) => {
    const gone = new Set(stand.flatMap(({ lines: [from, to] }) => Array.from({ length: to - from + 1 }, (_, i) => from + i)));
    return lines.map((s, n) => (gone.has(n) ? '' : s)).join('\n');
  };
  const his = without(alone);
  if (alone.length === 0 || !his.trim()) return { text: page, loaded };
  // By itself: the same number says it is that lesson only when the words are much like its own.
  const again = new Set(makePlan(his, data, [], choices).items.flatMap((i) => i.lesson?.id ?? []));
  const twice = alone.filter((s) => again.has(s.id));
  return twice.length > 0 ? { text: without(twice), loaded: loadedBut(loaded, twice.map((s) => s.id)) } : { text: page, loaded };
}

const lately = new WeakMap<Loaded[], { but: string; list: Loaded[] }>();

/** The same list as long as the same ones are left out: much is remembered about it. */
function loadedBut(loaded: Loaded[], ids: UUID[]): Loaded[] {
  const but = ids.join();
  const known = lately.get(loaded);
  if (known?.but === but) return known.list;
  const list = loaded.filter((l) => !ids.includes(l.id));
  lately.set(loaded, { but, list });
  return list;
}

/** What the whole page means for the year. */
export function planWhole(text: string, data: CommonplaceYear, loaded: Loaded[], choices: Choices): Plan {
  const page = asRead(text, data, loaded, choices);
  return makePlan(page.text, data, page.loaded, choices);
}

// ---------------------------------------------------------------
// The page in its parts
// ---------------------------------------------------------------

/** The lessons of a page as they are read there. None when it can't be read. */
function itemsOn(text: string, data: CommonplaceYear, loaded: Loaded[], choices: Choices): PlanItem[] {
  try {
    return planWhole(text, data, loaded, choices).items;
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
  const blocks = untouched(lines, yearPage(data).texts).map((s) => ({ ...s, own: null as string | null }));
  const known = new Set(blocks.map((b) => b.id));
  const items = itemsOn(text, data, loaded, choices);
  items.forEach(({ lesson, source: { lines: [from, to] } }, i) => {
    // Two lessons on one line can't be taken apart.
    if (!lesson || known.has(lesson.id) || items[i - 1]?.source.lines[1] >= from || items[i + 1]?.source.lines[0] <= to) return;
    known.add(lesson.id);
    let last = to;
    while (last + 1 < lines.length && isAside(lines[last + 1])) last += 1;
    blocks.push({ id: lesson.id, lines: [from, last], own: lines.slice(from, last + 1).join('\n') });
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
  const kept = loaded.flatMap((l): Loaded[] => {
    if (!l.id) return [l];
    const lesson = here.get(l.id);
    const own = parts.own.get(l.id);
    // He has changed it here, and it was deleted there.
    if (!lesson) return own ? [{ ...l, id: '' }] : [];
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
  const page = settle(next, now, now.lessons.filter((l) => !before.has(l.id)), kept, choices);
  const said = withoutCopies(page.text, now, page.loaded, choices);
  const waits = waitingIn(draft.text, was);
  const text = said + (waits ? end.replace(waits.number, () => nextOnPage(said, now)) : end);
  return saysTheYear(text, now) ? null : pageWith(text, page.loaded, draft, now);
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

/** The number is the book's to give: it changes on the page as well, unless he has written another one there himself. */
function withNumber(text: string, from: string, to: string, was: CommonplaceYear, now: CommonplaceYear): string {
  const [old, next] = [writeNumber(from, ownNumbers(was)), writeNumber(to, ownNumbers(now))];
  const first = text.split('\n', 1)[0];
  const isIts = old !== next && first.startsWith(old) && numberKey(readNumberLine(first, ownNumbers(was))?.key ?? '') === numberKey(from);
  return isIts ? next + text.slice(old.length) : text;
}

/** With the lessons that have come into the book. One that he has written down here himself is not put in once more. */
function settle(parts: Parts, data: CommonplaceYear, news: Lesson[], loaded: Loaded[], choices: Choices): { text: string; loaded: Loaded[] } {
  if (news.length === 0) return { text: putTogether(parts, data), loaded };
  const his = new Set(itemsOn(putTogether(parts, data), data, loaded, choices).flatMap((i) => i.lesson?.id ?? []));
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
function withoutCopies(text: string, data: CommonplaceYear, loaded: Loaded[], choices: Choices): string {
  const { texts } = yearPage(data);
  const lines = text.split('\n');
  const alone = untouched(lines, texts);
  const stand = new Set(alone.map((s) => s.id));
  const isAlone = (page: string) => {
    const starts = new Set(untouched(page.split('\n'), texts).map((s) => s.lines[0]));
    return (i: PlanItem) => starts.has(i.source.lines[0]);
  };
  // One that was added elsewhere may have got another number there, because this one was taken.
  const isCopy = (i: PlanItem) => !!i.lesson && i.notes.length === 0 && i.changes.every((c) => c.field === 'number' && !isTicked(i, c, choices));
  const his = itemsOn(text, data, loaded, choices).filter((i) => !isAlone(text)(i));
  const copies = his.filter(isCopy);
  if (copies.length === 0) return text;
  // From the end, so that the lines above keep their places.
  const isBlank = (n: number) => lines[n] === undefined || !lines[n].trim();
  for (const { lesson, source: { lines: [from, to] } } of [...copies].reverse()) {
    const own = stand.has(lesson!.id) ? null : texts.get(lesson!.id)!;
    stand.add(lesson!.id);
    if (own === null) lines.splice(from, to - from + 1 + (to + 1 < lines.length && isBlank(to + 1) ? 1 : 0));
    else lines.splice(from, to - from + 1, ...(isBlank(from - 1) ? [] : ['']), ...own.split('\n'), ...(isBlank(to + 1) ? [] : ['']));
  }
  const next = lines.join('\n').trimEnd();
  const [rest, now] = [his.filter((i) => !isCopy(i)), itemsOn(next, data, loaded, choices).filter((i) => !isAlone(next)(i))];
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
  return { ...draft, text: page.text + end, loaded: page.loaded.map((l) => l.number ?? '') };
}

/** A page of some lessons, once all the others were brought onto it as well. */
export const asWhole = (draft: Draft, loaded: Loaded[], data: CommonplaceYear): Draft => pageWith(draft.text, inOrder(loaded, data), draft, data);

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
    ...untouched(text.split('\n'), yearPage(data).texts).flatMap((s) => (wanted.has(s.id) ? s.lines[0] : [])),
    ...itemsOn(text, data, loaded, choices).flatMap((i) => (i.lesson && wanted.has(i.lesson.id) ? i.source.lines[0] : [])),
  ];
  return { draft: missing.length > 0 ? pageWith(text + end, loaded, draft, data) : draft, put: missing.length, line: starts.length > 0 ? Math.min(...starts) : 0 };
}

/**
 * A list from elsewhere, as it goes onto the whole year: read by itself, and
 * written in our own form with the next numbers. As it stands, its first lines
 * would be taken for a part of the lesson above it, and its last ones for a
 * part of the lesson below. Null for a single lesson, for a text that he puts
 * into the middle of a lesson, and where the reading would not be the same.
 */
export function putList(page: string, [start, end]: [number, number], list: string, data: CommonplaceYear): { text: string; caret: number; count: number } | null {
  // The number that waits makes room for those of the list.
  const waits = waitsAt(page, data);
  const [from, to] = waits >= 0 && start >= waits ? [waits, page.length] : [start, end];
  const [before, after] = [page.slice(0, from), page.slice(to)];
  if (after.trim() && !(/(?:^|\n[^\S\n]*\n)[^\S\n]*$/.test(before) && /^[^\S\n]*(?:\n|$)/.test(after))) return null;
  try {
    // What he has written down already keeps its numbers.
    const known = new Set(data.lessons.map((l) => numberKey(l.number)));
    const also = numbersOn(before + after, data).filter((n) => !known.has(numberKey(n)));
    const book = { ...data, lessons: [...data.lessons, ...also.map((number) => createNewLesson(number, { body: '' }))] };
    const plan = makePlan(list, book);
    if (plan.whole || plan.items.length === 0 || plan.items.length + plan.reading.leftOut.length < 2) return null;
    const numberOf = (i: PlanItem) => (i.lesson ? (i.source.number && writtenNumber(i.source.number, data, false)) || i.lesson.number : i.number || i.source.number || '#');
    const text = writePage(plan, numberOf, data.year);
    const again = makePlan(text, book);
    const isSame = again.items.length === plan.items.length && again.reading.leftOut.length === plan.reading.leftOut.length && plan.items.every((i, k) => readAlike(i.source, again.items[k].source, data.year));
    return isSame ? { ...insertApart(page, from, to, text), count: plan.items.length } : null;
  } catch (error) {
    console.error(error);
    return null;
  }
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
  for (const l of lessonsOnPage(text, now, NO_CHOICES, loaded)) {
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
    if (begins || !numbered) out.push(p);
    else out[out.length - 1] += `\n\n${p}`;
    numbered ||= begins;
  }
  return out;
}

/** New lessons from two devices: those of both, each once, and in the same order wherever they are put together. */
function mergeBetween(was: string, mine: string, theirs: string, data: CommonplaceYear): string {
  if (mine === theirs || theirs === was) return mine;
  if (mine === was) return theirs;
  const [o, a, b] = [was, mine, theirs].map((t) => piecesOf(t, data));
  if ([...a].sort().join('\n\n') === [...b].sort().join('\n\n')) return mine < theirs ? mine : theirs;
  const own = ownNumbers(data);
  const seen = new Set<string>();
  return mergeList(o, a, b)
    .filter((p) => {
      const first = p.split('\n', 1)[0];
      const words = (readNumberLine(first, own)?.head ?? first) + p.slice(first.length);
      return !seen.has(words) && seen.add(words);
    })
    .join('\n\n');
}

/**
 * The same whole page, changed on two devices: lesson by lesson, and place by
 * place between them. All three go by the same book. `both` says what became
 * of the rest of the page.
 */
export function mergeWhole(was: Draft | null, mine: Draft, theirs: Draft, both: Draft, data: CommonplaceYear): Draft | null {
  const apart = (d: Draft) => takeApart(inTwo(d.text, data)[0], data, loadedOnWhole(d, data), choicesOf(d));
  const [o, a, b] = [was?.whole ? apart(was) : { own: new Map<UUID, string | null>(data.lessons.map((l) => [l.id, null])), between: new Map<string, string>() }, apart(mine), apart(theirs)];
  const { texts } = yearPage(data);
  const next: Parts = { own: new Map(), between: new Map() };
  const [ours, others] = [mine, theirs].map((d) => loadedOnWhole(d, data));
  const [byUs, byThem] = [ours, others].map((list) => new Map(list.map((l) => [l.id, l])));
  const deleted = new Map([...ours, ...others].filter((l) => !l.id).map((l) => [l.text, l]));
  const loaded = data.lessons.map((lesson): Loaded => {
    const { id } = lesson;
    const [w, m, t] = [o, a, b].map(({ own }) => own.get(id));
    // What only one of them has changed, or taken off, is as that one has it. A change counts more than what was taken off or taken back.
    const one = m === t || m === w ? t : t === w ? m : m && t ? mergePage(w || texts.get(id)!, m, t) : m || t;
    if (one !== undefined) next.own.set(id, one);
    // With a change goes what the book had when it was made: what the book has got since is not taken away by it.
    const [then, other] = one === t && m !== t ? [byThem.get(id), undefined] : [byUs.get(id), one === m && m !== t ? undefined : byThem.get(id)];
    if (one === null || !then) return asInBook(data, lesson);
    return other && other.text !== then.text ? { ...then, movedOn: true } : then;
  });
  loaded.push(...deleted.values());
  for (const place of new Set([o, a, b].flatMap(({ between }) => [...between.keys()]))) {
    const [w, m, t] = [o, a, b].map(({ between }) => between.get(place) ?? '');
    put(next.between, place, mergeBetween(w, m, t, data));
  }
  const end = inTwo(mine.text, data)[1] || inTwo(theirs.text, data)[1];
  const text = withoutCopies(putTogether(next, data), data, loaded, choicesOf(both)) + end;
  if (saysTheYear(text, data)) return null;
  const since = [mine.since, theirs.since].filter((t) => t !== undefined).sort()[0];
  return pageWith(text, loaded, { ...both, since }, data);
}

/** The words of a page. A number that waits is none. */
export const wordsOn = (draft: Draft | null, data: CommonplaceYear): string => (!draft ? '' : draft.whole ? inTwo(draft.text, data)[0] : draft.text);

/** Whether two pages are the same to the note: a number that waits is no reason to save it. */
export function samePage(a: Draft | null, b: Draft | null, data: CommonplaceYear): boolean {
  const said = (d: Draft | null) => d && JSON.stringify([wordsOn(d, data), !!d.whole, d.choices, ...(d.whole ? [] : [d.loaded, d.since])]);
  return a === b || said(a) === said(b);
}
