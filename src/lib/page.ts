/**
 * The Desk's page as a text: what stands on it, what Tidy makes of it, what
 * stays after adding, and how his choices stay with their lessons while he
 * goes on writing.
 */
import { readAlike, type Loaded } from './compare';
import { lessonToText, lostWords, writeAside, writeLesson, writeNumber, writeWho } from './lesson-text';
import { numberKey } from './numbering';
import { isLeftOut, isOpen, isPartOnly, lessonsOnPage, makePlan, NO_CHOICES, numberIn, plural, sayApplied, writtenNumber, type Applied, type Choices, type OnPage, type Plan, type PlanItem } from './plan';
import { readLessons, type ReadLesson } from './reading';
import { ownNumbers, readNumberLine } from './reading/numbers';
import { fingerprint, likeness, textKey } from './similar';
import { hisPart } from './year-page';
import type { ChangeOptions, YearStore } from './store';
import type { CommonplaceYear, Draft, Lesson, PageChoices, UUID } from '../types/commonplace';

// ---------------------------------------------------------------
// Steps
// ---------------------------------------------------------------

/** What can be done to the page as a whole. Each is a step that Undo takes back. */
export const PAGE_STEPS = {
  clear: 'Clear the page',
  tidy: 'Tidy the page',
  cells: 'Cells on the page',
  bring: 'Edit as text',
  list: 'A list on the page',
  discard: 'Discard the changes',
} as const;
/** What he types there, and what he decides on the cards: small steps, taken back one by one, and only there. */
export const ON_THE_PAGE = { typing: 'Typing', choosing: 'Your choice' } as const;
const STEPS = new Set<string>(Object.values(PAGE_STEPS));
export const isPageStep = (label: string | null): boolean => !!label && STEPS.has(label);
/** All that was on it is gone from the page, and comes back beside whatever he has written since. */
export const isClearing = (label: string | null): boolean => label === PAGE_STEPS.clear || label === PAGE_STEPS.discard;

export const changePage = (store: YearStore, step: keyof typeof PAGE_STEPS, draft: Draft | null, said?: string, more: Pick<ChangeOptions, 'note' | 'caret'> = {}): boolean =>
  store.change(PAGE_STEPS[step], (y) => y, { draft, ...(said ? { toast: said } : {}), ...more });

const whole = new WeakMap<PageChoices, Choices>();

/** What was decided so far; the same object as long as that is the same. */
export function choicesOf(draft: Draft | null): Choices {
  if (!draft?.choices) return NO_CHOICES;
  const known = whole.get(draft.choices) ?? ({ ...NO_CHOICES, ...draft.choices } as Choices);
  whole.set(draft.choices, known);
  return known;
}

// ---------------------------------------------------------------
// Choices stay with their lesson
// ---------------------------------------------------------------

type Known = Pick<OnPage, 'key' | 'text'>;

const keyOfTick = (tick: string) => tick.slice(0, tick.lastIndexOf('|'));

/** The names a lesson had before, while he wrote on: the first ones, and the latest. */
const earlier = new Map<string, string[]>();

/**
 * A lesson is known by its number and first words, so correcting one of them
 * gives it another name. What stands before and after the place where he
 * writes is as it was; so what is in between is the same lesson still. Words
 * written in front of a lesson belong to it until a blank line stands between
 * them: then the one that has its old name back is the one he decided about.
 */
export function followChoices(choices: Choices, before: Known[], after: Known[]): Choices {
  const used = decided(choices);
  let start = 0;
  while (start < before.length && start < after.length && before[start].key === after[start].key) start += 1;
  let end = 0;
  while (end < before.length - start && end < after.length - start && before[before.length - 1 - end].key === after[after.length - 1 - end].key) end += 1;
  const old = before.slice(start, before.length - end);
  const fresh = after.slice(start, after.length - end);
  const stayed = new Set(after.map((x) => x.key));
  const free = new Set(fresh.filter((x) => !before.some((o) => o.key === x.key)));
  const names = new Map<string, string>();
  const prints = old.map((o) => fingerprint(o.text));
  /** The lesson it became: much like it, and more like it than like any other that stood there. */
  const become = (i: number): Known | undefined => {
    let best: { x: Known; score: number } | undefined;
    for (const x of free) {
      const print = fingerprint(x.text);
      const score = likeness(prints[i], print);
      if (score >= 0.4 && score > (best?.score ?? 0) && prints.every((p) => likeness(p, print) <= score)) best = { x, score };
    }
    return best?.x;
  };
  // One that was written into another lesson, and stands by itself again under its old name.
  for (const { key, text } of before) {
    const was = used.has(key) ? earlier.get(key) : undefined;
    const back = was && [...free].find((x) => was.includes(x.key) && text.includes(x.text));
    if (back && free.delete(back)) names.set(key, back.key);
  }
  old.forEach((o, i) => {
    if (!used.has(o.key) || stayed.has(o.key) || names.has(o.key)) return;
    const was = earlier.get(o.key) ?? [];
    const next = old.length === fresh.length ? fresh[i] : become(i);
    if (!next || !free.delete(next)) return;
    names.set(o.key, next.key);
    if (earlier.size > 500) earlier.clear();
    earlier.set(next.key, [...was.slice(0, 20), ...was.slice(20).slice(-200), o.key]);
    earlier.delete(o.key);
  });
  return renamed(choices, names);
}

/** What was decided, about the same lessons under other names. */
export function renamed(choices: Choices, names: Map<string, string>): Choices {
  if (names.size === 0) return choices;
  const rename = <T,>(all: Record<string, T>, key: (k: string) => string) => Object.fromEntries(Object.entries(all).map(([k, v]) => [key(k), v]));
  return {
    ...choices,
    as: rename(choices.as, (k) => names.get(k) ?? k),
    ticks: rename(choices.ticks, (k) => {
      const next = names.get(keyOfTick(k));
      return next === undefined ? k : `${next}${k.slice(k.lastIndexOf('|'))}`;
    }),
  };
}

/** How much of two texts is the same at the beginning, and at the end. */
function sameEnds(before: string, after: string): [number, number] {
  const least = Math.min(before.length, after.length);
  let start = 0;
  while (start < least && before[start] === after[start]) start += 1;
  let end = 0;
  while (end < least - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end += 1;
  return [start, end];
}

/** Another list in the place of the old one: nothing is left of it at either end. */
function isAnotherPage(before: string, after: string): boolean {
  const [start, end] = sameEnds(before, after);
  return start + end < Math.min(before.length, after.length) * 0.2;
}

/** The page as it was read last, with these choices. */
interface LastRead {
  text: string;
  lessons: OnPage[];
  /** The lines he had just written on when a lesson he decided about was no longer to be found: it may be back with the next letter. */
  lost: [number, number] | null;
}
const lastRead = new WeakMap<PageChoices, LastRead>();

const decided = (choices: Choices) => new Set([...Object.keys(choices.as), ...Object.keys(choices.ticks).map(keyOfTick)]);

/** The lines of a text that are not the same in another one. */
export function changedLines(text: string, other: string): [number, number] {
  const [start, end] = sameEnds(text, other);
  const line = (at: number) => text.slice(0, at).split('\n').length - 1;
  return [line(start), line(text.length - end)];
}

/** Whether he writes away from every lesson about which something was decided: then it needs no reading to know that they are still themselves. */
function isElsewhere({ text, lessons, lost }: LastRead, now: string, choices: Choices): boolean {
  const [from, to] = changedLines(text, now);
  const used = decided(choices);
  const isFar = ([first, last]: [number, number]) => last < from - 2 || first > to + 2;
  return lessons.every((l) => !used.has(l.key) || isFar(l.read.lines)) && (!lost || isFar(lost));
}

/** The page after he wrote on it, with what he decided so far. What he writes comes first, whatever becomes of the rest. */
export function withText(draft: Draft | null, text: string, data: CommonplaceYear): Draft {
  try {
    return withChoices(draft, text, data);
  } catch (error) {
    console.error(error);
    return { ...draft, text };
  }
}

function withChoices(draft: Draft | null, text: string, data: CommonplaceYear): Draft {
  const choices = choicesOf(draft);
  const next: Draft = { ...draft, text };
  if (!draft || choices === NO_CHOICES) return next;
  if (isAnotherPage(draft.text, text)) {
    // How the old list was divided says nothing about this one. A lesson that is on both keeps what was decided.
    const { as, ticks, remove, names } = choices;
    next.choices = { as, ticks, remove, names };
  } else if (Object.keys(choices.as).length + Object.keys(choices.ticks).length > 0) {
    const [was, now] = [draft.text, text].map((t) => (draft.whole ? hisPart(t, data).text : t));
    const last = lastRead.get(draft.choices!) ?? { text: was, lessons: lessonsOnPage(was, data, choices), lost: null };
    lastRead.set(draft.choices!, last);
    if (isElsewhere(last, now, choices)) return next;
    // One letter is followed at a time: what he wrote elsewhere since is no part of this one.
    const before = last.text === was ? last.lessons : lessonsOnPage(was, data, choices);
    const lessons = lessonsOnPage(now, data, choices);
    next.choices = followChoices(choices, before, lessons);
    const there = new Set(lessons.map((l) => l.key));
    const isLost = [...decided(next.choices as Choices)].some((key) => !there.has(key));
    lastRead.set(next.choices, { text: now, lessons, lost: isLost ? changedLines(now, was) : null });
  }
  return next;
}

// ---------------------------------------------------------------
// Lessons that are brought in
// ---------------------------------------------------------------

const texts = new WeakMap<readonly string[], Map<UUID, string>>();

/**
 * How the brought-in lessons looked when they were put on this page. It goes
 * with the page's own list of them: one that comes back with Undo has its own,
 * and of one from another device, or out of the note, nothing is known.
 */
export const broughtTexts = (draft: Pick<Draft, 'loaded'> | null): Map<UUID, string> => new Map(draft?.loaded && texts.get(draft.loaded));

/** The lessons that were brought onto the page, as they were then. */
export function loadedOn(draft: Draft | null, data: CommonplaceYear, then: Map<UUID, string>): Loaded[] {
  const lessons = new Map(data.lessons.map((l) => [l.id, l]));
  const deleted = [...then].filter(([id]) => !lessons.has(id)).map(([, text]) => text);
  const byNumber = new Map(data.lessons.map((l) => [numberKey(l.number), l]));
  const kept = new Map([...then].filter(([id]) => lessons.has(id)).map(([id, text]) => [numberKey(numberIn(text, data)), { id, text }]));
  return (draft?.loaded ?? []).flatMap((n): Loaded[] => {
    // The number it had then: in the Table it may have got another one since.
    const known = kept.get(numberKey(n));
    if (known) return [{ ...known, number: n }];
    const l = byNumber.get(numberKey(n));
    const text = deleted.find((t) => t === n || t.startsWith(`${n} `) || t.startsWith(`${n}\n`));
    // Not in the book any more, or not under this number.
    if (!l || text) return [{ id: '', text: text ?? n, number: n }];
    return [{ id: l.id, text: lessonToText(data, l), number: n, ...(draft!.since && l.updatedAt > draft!.since ? { movedOn: true } : {}) }];
  });
}

/**
 * When a page is made it knows all that was changed in the book until then. That
 * is the last change there is, and not the time on the clock: what another
 * device has written a moment before may not have come yet.
 */
export const lastChange = (data: CommonplaceYear): string | undefined => data.lessons.map((l) => l.updatedAt).sort().at(-1);

/** The number is the book's to give: it changes on the page as well, unless he has written another one there himself. */
export function withNumber(text: string, from: string, to: string, was: CommonplaceYear, now: CommonplaceYear): string {
  const [old, next] = [writeNumber(from, ownNumbers(was)), writeNumber(to, ownNumbers(now))];
  const first = text.split('\n', 1)[0];
  const isIts = old !== next && first.startsWith(old) && numberKey(readNumberLine(first, ownNumbers(was))?.key ?? '') === numberKey(from);
  return isIts ? next + text.slice(old.length) : text;
}

/**
 * A page of some lessons after the Table has given them other numbers: with
 * those they have now. Under the old one another lesson may be brought next.
 */
function underNewNumbers(draft: Draft | null, data: CommonplaceYear, then: Map<UUID, string>): Draft | null {
  const loaded = loadedOn(draft, data, then);
  const numbers = new Map(data.lessons.map((l) => [l.id, l.number]));
  const moved = new Map(loaded.flatMap(({ id, number: from }) => {
    const to = numbers.get(id);
    return from && to && numberKey(from) !== numberKey(to) ? [[id, { from, to }] as const] : [];
  }));
  if (!draft || moved.size === 0) return draft;
  const choices = choicesOf(draft);
  const lines = draft.text.split('\n');
  for (const { lesson, source: { lines: [first] } } of makePlan(draft.text, data, loaded, choices).items) {
    const number = lesson && moved.get(lesson.id);
    if (number) lines[first] = withNumber(lines[first], number.from, number.to, data, data);
  }
  const text = lines.join('\n');
  for (const [id, { from, to }] of moved) if (then.has(id)) then.set(id, withNumber(then.get(id)!, from, to, data, data));
  const next = draft.loaded!.map((n) => [...moved.values()].find(({ from }) => numberKey(from) === numberKey(n))?.to ?? n);
  texts.set(next, new Map(then));
  const [before, after] = [draft.text, text].map((t) => lessonsOnPage(t, data, choices));
  const decided = followChoices(choices, before, after);
  return { ...draft, text, loaded: next, ...(decided === choices ? {} : { choices: decided }) };
}

export interface Brought {
  draft: Draft;
  /** How many were put on the page, or brought up to date there. */
  put: number;
  /** The line the first of them stands on. */
  line: number;
}

/**
 * Puts lessons below whatever is on the page already. One that stands there
 * is left alone when he wrote in it, and brought up to date when he didn't.
 */
export function bringOnto(page: Draft | null, data: CommonplaceYear, lessons: Lesson[], then: Map<UUID, string>): Brought {
  const draft = underNewNumbers(page, data, then);
  const here = draft?.text.trimEnd() ?? '';
  const loadedNow = loadedOn(draft, data, then);
  // What is remembered of an earlier page would be compared with this one.
  for (const [id, text] of [...then]) if (!loadedNow.some((l) => l.id === id || l.text === text)) then.delete(id);
  const items = here ? makePlan(here, data, loadedNow, choicesOf(draft)).items : [];
  const lines = here ? here.split('\n') : [];
  const on = new Map(items.flatMap((i) => (i.lesson ?? i.like ? [[(i.lesson ?? i.like)!.id, i] as const] : [])));
  const fresh: Lesson[] = [];
  const first: number[] = [];
  let put = 0;
  // How these looked when they were brought is not known any more, only that the book has changed them since.
  const older = new Set(loadedNow.flatMap((l) => (l.movedOn && !then.has(l.id) ? [l.id] : [])));
  // From the end, so that the lines above keep their places.
  const there = lessons.filter((l) => on.get(l.id)?.lesson).sort((a, b) => on.get(b.id)!.source.lines[0] - on.get(a.id)!.source.lines[0]);
  for (const l of lessons) if (!there.includes(l)) fresh.push(l);
  for (const l of there) {
    const [from, to] = on.get(l.id)!.source.lines;
    const now = lessonToText(data, l);
    const was = then.get(l.id);
    first.push(from);
    if (older.has(l.id)) continue;
    const stands = lines.slice(from, to + 1).join('\n').trim();
    if (was === undefined) {
      // In other words it was never brought here, or nobody knows any more what the book said then: it stays as he has pasted it.
      if (stands === now.trim()) then.set(l.id, now);
    } else if (was !== now && stands === was.trim()) {
      lines.splice(from, to - from + 1, ...now.split('\n'));
      put += 1;
      then.set(l.id, now);
    }
  }
  const news = fresh.map((l) => lessonToText(data, l));
  const below = (page: string) => [page, ...news].filter(Boolean).join('\n\n');
  let above = lines.join('\n');
  let choices = draft?.choices;
  if (above && fresh.length > 0 && !readsAsBefore(above, below(above), fresh, data, choicesOf(draft), then)) {
    // Lines without numbers mean something else once numbered lessons stand below them: they get our own form first.
    const tidy = tidyPage(above, data, loadedNow, choicesOf(draft));
    if (tidy) [above, choices] = [tidy.text, tidy.choices];
  }
  const text = below(above);
  if (fresh.length > 0) first.push(above ? above.split('\n').length + 1 : 0);
  for (const l of fresh) then.set(l.id, lessonToText(data, l));
  const loaded = [...new Set([...(draft?.loaded ?? []), ...lessons.flatMap((l) => (then.has(l.id) ? [numberIn(then.get(l.id)!, data)] : []))])];
  texts.set(loaded, new Map(then));
  const since = draft?.since ?? lastChange(data);
  return {
    draft: { ...draft, text, ...(choices ? { choices } : {}), loaded, ...(since ? { since } : {}) },
    put: put + fresh.length,
    line: Math.min(...first),
  };
}

/** Whether everything on the page is still read as it was, with these lessons below it. */
function readsAsBefore(before: string, after: string, fresh: Lesson[], data: CommonplaceYear, choices: Choices, then: Map<UUID, string>): boolean {
  const loaded = [...[...then].map(([id, text]) => ({ id, text })), ...fresh.map((l) => ({ id: l.id, text: lessonToText(data, l) }))];
  const [was, is] = [before, after].map((text) => lessonsOnPage(text, data, choices, loaded));
  return is.length === was.length + fresh.length && was.every((l, i) => l.key === is[i].key && readAlike(l.read, is[i].read, data.year));
}

// ---------------------------------------------------------------
// Writing it down
// ---------------------------------------------------------------

const LABELS = { title: 'Title', who: 'Who', from: 'From', themes: 'Themes', date: 'Date', links: 'See also', original: 'Original', reflection: 'Reflection' } as const;

/** Whether a line is a lesson of its own is no question any more once it has a number. */
const SETTLED = 'Divided line by line';

/** A lesson of the page in our own form, with everything it says there, and every doubt about it that its card shows. */
export function writeItem(item: PlanItem, r: ReadLesson, number: string, year: number): string {
  const doubts = item.lesson && item.changes.length === 0 ? lostWords(r) : r.checks.filter((c) => c !== SETTLED);
  // Those that stand there already keep their places, so that a tidy page stays as it is.
  const notes = [...new Set([...item.asides, ...doubts])].map(writeAside);
  const emptied = (Object.keys(LABELS) as Array<keyof typeof LABELS>).filter((f) => r.emptied.includes(f)).map((f) => `${LABELS[f]}:`);
  const add = (text: string, more: string[] = []) => [text, ...emptied, ...more, ...notes].join('\n');
  const reads = (text: string) => {
    const back = readLessons(text, { year }).lessons;
    return back.length === 1 && readAlike(back[0], r, year);
  };
  const plain = writeLesson({ ...r, number }, year);
  if (!r.from?.some((w) => w.author || w.year)) return add(plain);
  // The author and the year of a book are only said behind a name: "— Augustine, Confessions (398)".
  const books = r.from.filter((w) => w.author);
  const names = r.whoByQuote ?? [r.who ?? []];
  const behind = names.map((slot) => slot.map((name) => {
    const at = books.findIndex((w) => textKey(w.author!) === textKey(name));
    const w = at < 0 ? null : books.splice(at, 1)[0];
    return w ? `${name}, ${w.title}${w.year ? ` (${w.year})` : ''}` : writeWho({ who: [name] });
  }).join('; ') || '?').join(' / ');
  const said = plain.split('\n').filter((l) => !l.startsWith('From: ')).map((l) => (/^— /.test(l) ? `— ${behind}` : l)).join('\n');
  if (books.length === 0 && reads(said)) return add(said);
  return add(plain, r.from.flatMap((w) => (w.author || w.year ? [writeAside(`${w.title}: ${[w.author, w.year].filter(Boolean).join(', ')}`)] : [])));
}

/** The number as it was written, or the one that it has or will get. */
export const numberFor = (i: PlanItem, inYear: CommonplaceYear) => (i.source.number && writtenNumber(i.source.number, inYear, true)) || i.lesson?.number || i.number || '#';

/** All lessons of a page as `say` writes them, and the lines that belong to none of them as notes, each at its place. */
export function writePage({ items, reading }: Plan, say: (item: PlanItem) => string): string {
  const pieces = [
    ...items.map((i) => ({ n: i.source.lines[0], note: false, text: say(i) })),
    ...reading.leftOut.map((l) => ({ n: l.n, note: true, text: writeAside(l.s) })),
  ].sort((a, b) => a.n - b.n || Number(a.note) - Number(b.note));
  return pieces.map((p, i) => (i === 0 ? '' : p.note && pieces[i - 1].note && pieces[i - 1].n === p.n - 1 ? '\n' : '\n\n') + p.text).join('');
}

/** What a plan does, to tell whether two texts mean the same for the year. */
export const signature = (plan: Plan) =>
  JSON.stringify([
    plan.items.map((i) => [i.lesson?.id, i.like?.id, i.twin, i.deleted, i.number, i.changes.map((c) => [c.field, c.before, c.after, c.on]), i.asks]),
    plan.gone.map((l) => l.id),
    plan.yearFrom,
  ]);

/**
 * The page in our own form: every lesson as it was understood, with the number
 * that was written, or the one it will get. Lines of no lesson stay, as notes.
 * Null when it would be read differently afterwards: then it stays as it is.
 */
export function tidyPage(text: string, data: CommonplaceYear, loaded: Loaded[], choices: Choices): { text: string; choices: Choices } | null {
  const plan = makePlan(text, data, loaded, choices);
  if (plan.whole || plan.items.length === 0) return null;
  const inYear = { ...data, year: plan.year };
  const { year, theme } = plan.reading;
  const head = year ? `${year}${theme ? `|${theme}` : ''}\n\n` : '';
  const tidy = head + writePage(plan, (i) => writeItem(i, i.source, numberFor(i, inYear), plan.year));
  const names = lessonsOnPage(tidy, inYear, { ...choices, split: undefined }, loaded);
  if (names.length !== plan.items.length) return null;
  const next = { ...renamed(choices, new Map(plan.items.map((item, i) => [item.key, names[i].key]))) };
  // The page has numbers now: it needs no telling how it is divided.
  delete next.split;
  const again = makePlan(tidy, data, loaded, next);
  const same = signature(again) === signature(plan) && plan.items.every((item, i) => readAlike(item.source, again.items[i].source, plan.year));
  return same ? { text: tidy, choices: next } : null;
}

/** What did not go in with the rest and stays on the page: what he left out, and what still waits for him. */
export const stays = (item: PlanItem, choices: Choices) => choices.as[item.key] === 'skip' || isOpen(item, choices);

/** The page after adding, with what stays on it and what that had from the lines above. What he left out stays left out until he takes it. */
export function leftAfterAdding(draft: Draft | null, plan: Plan, choices: Choices, data: CommonplaceYear): Draft | null {
  const left = plan.items.filter((i) => stays(i, choices));
  if (left.length === 0) return null;
  const inYear = { ...data, year: plan.year };
  const text = left.map((i) => writeItem(i, i.read, (i.source.number && writtenNumber(i.source.number, inYear, true)) || i.lesson?.number || '#', plan.year)).join('\n\n');
  const numbers = new Set(left.flatMap((i) => (i.lesson ? [numberKey(i.lesson.number), numberKey(i.read.number ?? '')] : [])));
  const loaded = (draft?.loaded ?? []).filter((n) => numbers.has(numberKey(n)));
  texts.set(loaded, broughtTexts(draft));
  const names = lessonsOnPage(text, data, NO_CHOICES);
  const isOut = names.length === left.length ? (i: number) => choices.as[left[i].key] === 'skip' : () => left.every((x) => choices.as[x.key] === 'skip');
  const as = Object.fromEntries(names.flatMap((l, i) => (isOut(i) ? [[l.key, 'skip' as const]] : [])));
  return { text, choices: { ...NO_CHOICES, as }, ...(loaded.length > 0 ? { loaded, ...(draft?.since ? { since: draft.since } : {}) } : {}) };
}

/** "3 lessons added. 1 is left on the page. 2 lines that belonged to no lesson are gone." */
export function sayAdded(applied: Applied, plan: Plan, choices: Choices): string {
  const left = plan.items.filter((i) => stays(i, choices)).length;
  // Notes to himself under a lesson go with it, unless the lesson stays. So does what found no place in one that
  // stands in the book already: a second date, which its card has named.
  const notes = plan.items.reduce((n, i) => n + (stays(i, choices) ? 0 : i.asides.length + (i.kind === 'same' ? lostWords(i.read).length : 0)), 0);
  const lost = plan.reading.leftOut.length + plan.items.filter((i) => i.kind === 'none' && !isLeftOut(i, choices)).length + notes;
  return [
    `${sayApplied(applied)}.`,
    left > 0 ? `${plural(left, 'lesson')} left on the page.` : '',
    lost > 0 ? (lost === 1 ? 'A line that belonged to no lesson is gone.' : `${lost} lines that belonged to no lesson are gone.`) : '',
    plan.items.some((i) => isPartOnly(i, choices)) ? 'What you had unticked was left out.' : '',
  ].filter(Boolean).join(' ');
}

/** Puts a text in at the caret, with a blank line before and after it. */
export function insertApart(text: string, from: number, to: number, piece: string): { text: string; caret: number } {
  const before = text.slice(0, from);
  const after = text.slice(to);
  const above = !before.trim() || /\n[ \t]*\n[ \t]*$/.test(before) ? '' : /\n[ \t]*$/.test(before) ? '\n' : '\n\n';
  const below = !after.trim() || /^[ \t]*\n[ \t]*\n/.test(after) ? '' : /^[ \t]*\n/.test(after) ? '\n' : '\n\n';
  const head = before + above + piece;
  return { text: head + below + after, caret: head.length };
}
