/**
 * What a text means for the year: which lessons are new, which are there
 * already, and what changes in them. Nothing here writes; `applyPlan` does,
 * with what he left ticked.
 *
 * The rule he can rely on: adding and changing start ticked, taking away
 * never does. A line, or a lesson, that is missing from the page is only
 * offered for removal, because half an answer from a chat, or a list from
 * last month, is missing things without meaning anything by it.
 */
import { splitSynthesis } from './fragments';
import { lessonToText, readOwn, writeDate, writeWho } from './lesson-text';
import { lastIndex, numberDispenser, numberKey, numberWriter, readNumber } from './numbering';
import { ensureNamed, insertByNumber, entityName, removeLessons, tidyNames, withBody, withField, withSlots, type Entity, type LinkKind } from './ops';
import { readLessons, type Field, type ReadLesson, type Reading, type ReadOptions, type Work } from './reading';
import { cleanLines } from './reading/text';
import { fingerprint, holding, likeness, probablySameName, textKey, type Fingerprint } from './similar';
import { createNewLesson } from './data';
import type { CommonplaceYear, Lesson, UUID } from '../types/commonplace';

export interface Change {
  field: Field | 'number';
  before: string;
  after: string;
  /** Ticked unless he says otherwise. */
  on: boolean;
  /** Why it isn't ticked. */
  why?: string;
}

export interface PlanItem {
  /** The same as long as he types elsewhere. */
  key: string;
  kind: 'new' | 'changed' | 'same';
  read: ReadLesson;
  /** The lesson it is, when there is one. */
  lesson: Lesson | null;
  /** The number it has, or will get. */
  number: string;
  changes: Change[];
  /** What he should know before pressing the button. */
  notes: string[];
}

export interface NewName {
  kind: LinkKind;
  name: string;
  /** An existing entry that is probably the same. */
  like: Entity | null;
}

export interface Plan {
  /** The year these lessons belong to; not the note's when an empty note takes the list's. */
  year: number;
  yearFrom: { year: number; theme?: string; taken: boolean } | null;
  items: PlanItem[];
  /** Lessons that were brought onto the page and are no longer there. */
  gone: Lesson[];
  names: NewName[];
  reading: Reading;
}

/** What he decided, by the keys of the plan. */
export interface Choices {
  /** Items to leave out, or to add as new lessons although they are known. */
  as: Record<string, 'skip' | 'new'>;
  /** Ticks that differ from the start: `${item.key}|${field}`. */
  ticks: Record<string, boolean>;
  /** Lessons to delete because they are gone from the page. */
  remove: UUID[];
  /** New names that are somebody known: `${kind}|${name}` → id. */
  names: Record<string, UUID>;
  /** Take the year of the list for the note. */
  takeYear?: boolean;
  /** Keep numbers of another year as they are written. */
  keepNumbers?: boolean;
  split?: ReadOptions['split'];
}

export const NO_CHOICES: Choices = { as: {}, ticks: {}, remove: [], names: {} };

/** Lessons that were brought onto the page, and how they looked then. */
export interface Loaded {
  id: UUID;
  text: string;
  /** Changed on another device since; the page may be the older one. */
  movedOn?: boolean;
}

export const nameKey = (kind: LinkKind, name: string) => `${kind}|${textKey(name) || name}`;
export const tickKey = (item: PlanItem, field: Change['field']) => `${item.key}|${field}`;
export const isTicked = (item: PlanItem, change: Change, choices: Choices) =>
  choices.ticks[tickKey(item, change.field)] ?? change.on;

/** What happens to an item, with his choices. */
export function outcome(item: PlanItem, choices: Choices): 'add' | 'change' | 'none' {
  const as = choices.as[item.key];
  if (as === 'skip') return 'none';
  if (item.kind === 'new' || as === 'new') return 'add';
  return item.changes.some((c) => isTicked(item, c, choices)) ? 'change' : 'none';
}

// ---------------------------------------------------------------
// Making the plan
// ---------------------------------------------------------------

export function makePlan(text: string, data: CommonplaceYear, loaded: Loaded[] = [], choices: Choices = NO_CHOICES): Plan {
  const people = new Set(data.sources.map((s) => textKey(s.name)));
  const read = (year: number) =>
    readLessons(text, { year, isKnown: (n) => people.has(textKey(n)), ...(choices.split ? { split: choices.split } : {}) });
  let reading = read(data.year);

  // The first list in an empty note brings its year along.
  const listYear = reading.year ?? yearOfNumbers(reading, data.year);
  let yearFrom: Plan['yearFrom'] = null;
  let year = data.year;
  if (listYear && listYear !== data.year) {
    const taken = choices.takeYear ?? data.lessons.length === 0;
    yearFrom = { year: listYear, ...(reading.theme ? { theme: reading.theme } : {}), taken };
    if (taken) {
      year = listYear;
      reading = read(year);
    }
  }
  const inYear = year === data.year ? data : { ...data, year };
  const lines = cleanLines(text).map((l) => l.s);
  const items = matchAll(reading, lines, inYear, loaded);
  giveNumbers(items, inYear, reading, choices);
  const found = new Set(items.flatMap((i) => (i.lesson ? [i.lesson.id] : [])));
  return {
    year,
    yearFrom,
    items,
    gone: loaded.flatMap((l) => {
      const lesson = found.has(l.id) ? null : data.lessons.find((x) => x.id === l.id);
      return lesson ? [lesson] : [];
    }),
    names: newNames(items, inYear),
    reading,
  };
}

function yearOfNumbers(reading: Reading, noteYear: number): number | null {
  const years = reading.lessons.flatMap((l) => {
    const n = l.number ? readNumber(l.number) : null;
    return n && n.yy !== null ? [2000 + n.yy] : [];
  });
  const common = years[0];
  return common && common !== noteYear && years.length >= reading.lessons.length / 2 && years.every((y) => y === common)
    ? common
    : null;
}

const SIMILAR = 0.5;
const ALIKE = 0.8;

function matchAll(reading: Reading, lines: string[], data: CommonplaceYear, loaded: Loaded[]): PlanItem[] {
  const broughtIn = new Map(loaded.map((l) => [l.id, l]));
  const free = new Set(data.lessons);
  const prints = new Map<Lesson, Fingerprint>();
  const print = (l: Lesson) => {
    let p = prints.get(l);
    if (!p) prints.set(l, (p = fingerprint(l.body || (l.title ?? ''))));
    return p;
  };
  const reads = reading.lessons.map((r) => ({
    r,
    print: fingerprint(allText(r)),
    key: r.number ? numberKey(shortNumber(r.number, data)) : null,
  }));
  const matches = new Map<ReadLesson, Lesson>();
  const pass = (test: (x: (typeof reads)[number], l: Lesson) => boolean) => {
    for (const x of reads) {
      if (matches.has(x.r)) continue;
      for (const l of free) {
        if (!test(x, l)) continue;
        matches.set(x.r, l);
        free.delete(l);
        break;
      }
    }
  };
  const byNumber = (x: (typeof reads)[number], l: Lesson) => !!x.key && x.key === numberKey(l.number);
  /** The names may still stand inside the lesson's text, or inside the pasted one. */
  const like = (x: (typeof reads)[number], l: Lesson) =>
    Math.max(likeness(x.print, print(l)), likeness(fingerprint(x.r.body || (x.r.title ?? '')), print(l)));
  // A short quote that was finished, or a long one cut, is still the lesson of that number.
  pass((x, l) => byNumber(x, l) && (like(x, l) >= SIMILAR || holding(x.print, print(l)) >= ALIKE));
  pass((x, l) => x.print.size > 0 && like(x, l) === 1);
  pass((x, l) => x.print.size > 2 && like(x, l) >= ALIKE);
  // Brought in to be edited: the number is enough, he rewrote it on purpose.
  pass((x, l) => broughtIn.has(l.id) && byNumber(x, l));

  const keys = new Map<string, number>();
  return reads.map(({ r }) => {
    const lesson = matches.get(r) ?? null;
    const base = lesson ? `=${lesson.id}` : `${r.number ?? ''}~${textKey(r.body || (r.title ?? '')).slice(0, 60)}`;
    const seen = keys.get(base) ?? 0;
    keys.set(base, seen + 1);
    const key = seen ? `${base}#${seen}` : base;
    if (!lesson) {
      return { key, kind: 'new', read: r, lesson: null, number: '', changes: [], notes: [...r.checks] };
    }
    const page = lines.slice(r.lines[0], r.lines[1] + 1).join('\n');
    const compared = compare(r, page, lesson, data, broughtIn.get(lesson.id) ?? null, reading);
    return {
      key,
      kind: compared.changes.length > 0 ? 'changed' : 'same',
      read: compared.read,
      lesson,
      number: lesson.number,
      changes: compared.changes,
      notes: compared.changes.length > 0 ? [...compared.read.checks] : [],
    };
  });
}

/** Text and names together, for lists where the name is still part of the text. */
function allText(r: ReadLesson): string {
  return r.body || (r.title ?? r.original ?? '');
}

/** "7" as this year writes it. */
function shortNumber(number: string, data: CommonplaceYear): string {
  const n = readNumber(number);
  return n && n.yy === null ? `${numberWriter(data)(n.index)}${n.suffix}` : number;
}

// ---------------------------------------------------------------
// One lesson against its text
// ---------------------------------------------------------------

/** The value of a field as one string; two readings are compared by it. */
function say(r: ReadLesson, field: Field, year: number, exact: boolean): string {
  const text = (s?: string) => {
    const lines = (s ?? '').split('\n').map((l) => l.trimEnd()).join('\n').trim();
    return exact ? lines : lines.replace(/\s+/g, ' ').replace(/[“”„]/g, '"').replace(/[’‘]/g, "'");
  };
  switch (field) {
    case 'title':
      return text(r.title);
    case 'important':
      return r.important ? '★' : '';
    case 'body':
      return text(r.body);
    case 'who': {
      const who = writeWho(r).replace(/^[?\s/]+$/, '');
      return [who, ...(r.also ?? [])].filter(Boolean).join('; ');
    }
    case 'from':
      return (r.from ?? []).map((w) => w.title).join('; ');
    case 'themes':
      return (r.themes ?? []).join(', ');
    case 'date':
      return r.date ? writeDate(r.date, year) : '';
    case 'reflection':
      return text(r.reflection);
    case 'original':
      return [text(r.original), r.language].filter(Boolean).join(' · ');
    case 'links':
      return (r.links ?? []).join(', ');
    case 'shareable':
      return r.shareable ? 'yes' : '';
  }
}

const NAMES = new Set<Field>(['who', 'from', 'themes', 'links']);
const TEXTS: Field[] = ['title', 'important', 'body', 'who', 'from', 'themes', 'date', 'reflection', 'original', 'links', 'shareable'];

function sameValue(field: Field, a: string, b: string): boolean {
  if (a === b) return true;
  if (!NAMES.has(field)) return false;
  const parts = (s: string) => {
    const list = s.split(field === 'who' ? /\s*(?:;|\s\/\s)\s*/ : /\s*[;,]\s*/).map((x) => (field === 'links' ? numberKey(x) : textKey(x) || x));
    return (field === 'who' ? list : list.sort()).join('|');
  };
  return parts(a) === parts(b);
}

/** Whether the text speaks about a field at all. */
function speaksOf(r: ReadLesson, field: Field): boolean {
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

function compare(
  r: ReadLesson,
  page: string,
  lesson: Lesson,
  data: CommonplaceYear,
  brought: Loaded | null,
  reading: Reading,
): { read: ReadLesson; changes: Change[] } {
  const year = data.year;
  const own = brought?.text ?? lessonToText(data, lesson);
  if (page.trim() === own.trim()) return { read: r, changes: [] };

  // How the reader sees the lesson's own text. When it reads something into it
  // that isn't there (a name inside the text), both are read as written.
  const seen = readLessons(own, { year }).lessons[0];
  const written = readOwn(own, year)!;
  const faithful = !!seen && TEXTS.every((f) => say(seen, f, year, true) === say(written, f, year, true));
  const literal = !!brought && !faithful && reading.split === 'numbers';
  const before = literal || !seen ? written : seen;
  let now = literal ? (readOwn(page, year) ?? r) : r;
  // An original without its language says nothing about the language.
  if (now.original && !now.language && before.language) now = { ...now, language: before.language };
  const exact = !!brought;

  const changes: Change[] = [];
  const movedOn = brought?.movedOn ?? false;
  for (const field of TEXTS) {
    const was = say(before, field, year, exact);
    const is = say(now, field, year, exact);
    const speaks = speaksOf(now, field);
    if (speaks && !sameValue(field, was, is)) {
      const guessed = now.guessed.includes(field);
      const short = field === 'body' && isCutShort(was, is);
      const why = movedOn
        ? 'Changed on another device since'
        : guessed
          ? 'A guess'
          : short
            ? 'Much shorter than the lesson'
            : undefined;
      changes.push({ field, before: was, after: is, on: !why, ...(why ? { why } : {}) });
    } else if (!speaks && was) {
      if (now.emptied.includes(field)) changes.push({ field, before: was, after: '', on: !movedOn, ...(movedOn ? { why: 'Changed on another device since' } : {}) });
      else if (brought) changes.push({ field, before: was, after: '', on: false, why: 'No longer on the page' });
    }
  }
  // When a name was read out of the text on both sides, the text can't change without it.
  if (!literal && !faithful && changes.some((c) => c.field === 'body' && c.on)) {
    for (const field of ['who', 'from', 'reflection'] as const) {
      const is = say(now, field, year, exact);
      if (is && !changes.some((c) => c.field === field) && !sameValue(field, say(written, field, year, exact), is)) {
        changes.push({ field, before: say(written, field, year, exact), after: is, on: true });
      }
    }
  }
  return { read: now, changes };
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

// ---------------------------------------------------------------
// Numbers and names
// ---------------------------------------------------------------

function giveNumbers(items: PlanItem[], data: CommonplaceYear, reading: Reading, choices: Choices) {
  const numbers = numberDispenser(data);
  const write = numberWriter(data);
  const yy = data.year % 100;
  const written = new Map<PlanItem, string>();
  const count = new Map<string, number>();
  for (const item of items) {
    const n = item.read.number ? readNumber(item.read.number) : null;
    if (!n) continue;
    const foreign = n.yy !== null && n.yy !== yy;
    if (foreign && !choices.keepNumbers) continue;
    const number = n.yy === null ? `${write(n.index)}${n.suffix}` : foreign ? item.read.number! : item.read.number!;
    written.set(item, number);
    count.set(numberKey(number), (count.get(numberKey(number)) ?? 0) + 1);
  }
  // Numbers the text asks for are given first, so that nobody else gets them.
  const first = new Set<string>();
  const later: PlanItem[] = [];
  for (const item of items) {
    const number = written.get(item);
    if (item.lesson) {
      renumbered(item, number, data, items, written);
      continue;
    }
    const key = number ? numberKey(number) : null;
    if (number && key && !numbers.isTaken(number) && !first.has(key)) {
      item.number = number;
      first.add(key);
      numbers.take(number);
    } else {
      if (number && key) {
        item.notes.push(first.has(key) && (count.get(key) ?? 0) > 1 ? `${number} is on the page twice` : `${number} is another lesson in the book`);
      }
      later.push(item);
    }
  }
  // A lone "#" follows the lesson above it, when that number is free.
  let above: string | null = null;
  const last = lastIndex(data);
  for (const item of items) {
    if (!item.number && reading.split === 'numbers' && above) {
      const n = readNumber(above);
      const candidate = n ? write(n.index + 1) : null;
      if (candidate && !item.read.number && n!.index > last - 1 && !numbers.isTaken(candidate)) {
        item.number = candidate;
        numbers.take(candidate);
      }
    }
    if (!item.number) item.number = numbers.next();
    above = item.number;
  }
  void later;
}

/** A known lesson that stands on the page under another number. */
function renumbered(
  item: PlanItem,
  number: string | undefined,
  data: CommonplaceYear,
  items: PlanItem[],
  written: Map<PlanItem, string>,
) {
  const lesson = item.lesson!;
  if (!number || numberKey(number) === numberKey(lesson.number)) return;
  const holder = data.lessons.find((l) => l !== lesson && numberKey(l.number) === numberKey(number));
  // Taken, unless its holder gets another number on this page too.
  const moves = holder && items.some((i) => i.lesson === holder && written.has(i) && numberKey(written.get(i)!) !== numberKey(holder.number));
  item.changes.unshift({
    field: 'number',
    before: lesson.number,
    after: number,
    on: !holder || !!moves,
    ...(holder && !moves ? { why: `${number} is another lesson in the book` } : {}),
  });
  item.kind = 'changed';
}

const FIELD_KIND: Partial<Record<Field, LinkKind>> = { who: 'sources', from: 'references', themes: 'themes' };

function newNames(items: PlanItem[], data: CommonplaceYear): NewName[] {
  const out = new Map<string, NewName>();
  const known = (['sources', 'themes', 'references'] as const).map((kind) => [kind, data[kind] as Entity[]] as const);
  const lists = new Map(known);
  const keys = new Map(known.map(([kind, list]) => [kind, new Set(list.map((e) => textKey(entityName(e)) || entityName(e)))]));
  for (const item of items) {
    if (item.kind === 'same') continue;
    const fields = item.kind === 'new' ? (['who', 'from', 'themes'] as const) : item.changes.map((c) => c.field);
    for (const field of fields) {
      const kind = FIELD_KIND[field as Field];
      if (!kind) continue;
      for (const name of namesOf(item.read, kind)) {
        const key = nameKey(kind, name);
        if (out.has(key) || keys.get(kind)!.has(textKey(name) || name)) continue;
        const like = kind === 'themes' ? null : (lists.get(kind)!.find((e) => probablySameName(entityName(e), name)) ?? null);
        out.set(key, { kind, name, like });
      }
    }
  }
  return [...out.values()];
}

function namesOf(r: ReadLesson, kind: LinkKind): string[] {
  if (kind === 'themes') return r.themes ?? [];
  if (kind === 'references') return (r.from ?? []).map((w) => w.title);
  return [...(r.whoByQuote?.flat() ?? r.who ?? []), ...(r.also ?? [])];
}

// ---------------------------------------------------------------
// Doing it
// ---------------------------------------------------------------

export interface Applied {
  data: CommonplaceYear;
  added: UUID[];
  changed: UUID[];
  removed: UUID[];
}

export function applyPlan(data: CommonplaceYear, plan: Plan, choices: Choices = NO_CHOICES): Applied {
  let year: CommonplaceYear = data;
  if (plan.yearFrom?.taken) {
    year = { ...year, year: plan.yearFrom.year, ...(plan.yearFrom.theme && !year.theme ? { theme: plan.yearFrom.theme } : {}) };
  }
  const link = (kind: LinkKind, names: string[]): UUID[] => {
    const ids: UUID[] = [];
    for (const name of names) {
      const chosen = choices.names[nameKey(kind, name)];
      if (chosen && (year[kind] as Entity[]).some((e) => e.id === chosen)) {
        if (!ids.includes(chosen)) ids.push(chosen);
        continue;
      }
      const made = ensureNamed(year, kind, [name]);
      year = made.data;
      for (const id of made.ids) if (!ids.includes(id)) ids.push(id);
    }
    return ids;
  };
  const works = (list: Work[]): UUID[] => list.map((w) => ensureWork(w, choices)).filter((x): x is UUID => !!x);
  const ensureWork = (work: Work, { names }: Choices): UUID | null => {
    const chosen = names[nameKey('references', work.title)];
    if (chosen) return chosen;
    const { data: next, id } = findWork(year, work);
    year = next;
    return id;
  };

  const set = (l: Lesson, field: Change['field'], r: ReadLesson, after: string): Lesson => {
    switch (field) {
      case 'number':
        return { ...l, number: after };
      case 'title':
        return withField(l, 'title', r.title);
      case 'important':
        return { ...l, important: !!r.important };
      case 'body':
        return withBody(l, r.body);
      case 'who': {
        const also = link('sources', r.also ?? []);
        if (!r.whoByQuote) return withSlots(l, [], [...link('sources', r.who ?? []), ...also]);
        const slots = r.whoByQuote.map((names) => link('sources', names));
        // The names were counted against the text on the page; the lesson may keep another one.
        return slots.length === splitSynthesis(l.body).length ? withSlots(l, slots, also) : withSlots(l, [], [...slots.flat(), ...also]);
      }
      case 'from':
        return { ...l, referenceIds: [...new Set(works(r.from ?? []))] };
      case 'themes':
        return { ...l, themeIds: link('themes', r.themes ?? []) };
      case 'date':
        return withField(l, 'date', r.date);
      case 'reflection':
        return withField(l, 'reflection', r.reflection);
      case 'original':
        return withField(withField(l, 'originalText', r.original), 'originalLanguage', r.original ? r.language : undefined);
      case 'links':
        return l; // when every number is known, below
      case 'shareable':
        return { ...l, visibility: r.shareable ? 'shareable' : 'private' };
    }
  };

  const at = new Date().toISOString();
  const lessons = new Map<UUID, Lesson>();
  const added: Lesson[] = [];
  const links: Array<{ id: UUID; numbers: string[] }> = [];
  for (const item of plan.items) {
    const what = outcome(item, choices);
    if (what === 'none') continue;
    const r = item.read;
    if (what === 'add') {
      const number = item.lesson ? numberDispenser({ ...year, lessons: [...year.lessons, ...added] }).next() : item.number;
      let l = createNewLesson(number, { body: r.body });
      for (const field of ['title', 'important', 'who', 'from', 'themes', 'date', 'reflection', 'original', 'shareable'] as const) {
        if (speaksOf(r, field)) l = set(l, field, r, '');
      }
      added.push(l);
      if (r.links?.length) links.push({ id: l.id, numbers: r.links });
      continue;
    }
    let l = data.lessons.find((x) => x.id === item.lesson!.id);
    if (!l) continue;
    const ticked = item.changes.filter((c) => isTicked(item, c, choices));
    // The text first: names are matched to the quotes it has.
    for (const c of [...ticked].sort((a, b) => Number(b.field === 'body') - Number(a.field === 'body'))) {
      l = set(l, c.field, r, c.after);
      if (c.field === 'links') links.push({ id: l.id, numbers: r.links ?? [] });
    }
    lessons.set(l.id, { ...l, updatedAt: at });
  }
  year = { ...year, lessons: year.lessons.map((l) => lessons.get(l.id) ?? l) };
  // A lesson with a new number takes its place by it.
  const moved = [...lessons.values()].filter((l) => data.lessons.find((x) => x.id === l.id)!.number !== l.number);
  if (moved.length > 0) {
    const ids = new Set(moved.map((l) => l.id));
    year = insertByNumber({ ...year, lessons: year.lessons.filter((l) => !ids.has(l.id)) }, moved);
  }
  year = insertByNumber(year, added);
  year = linkNumbers(year, links);
  const removed = choices.remove.filter((id) => plan.gone.some((l) => l.id === id));
  year = removeLessons(year, removed);
  if (added.length + lessons.size + removed.length === 0) return { data, added: [], changed: [], removed: [] };
  return { data: tidyNames(data, year), added: added.map((l) => l.id), changed: [...lessons.keys()], removed };
}

/** A work is known by its title and author: there is more than one "Confessions". */
function findWork(data: CommonplaceYear, work: Work): { data: CommonplaceYear; id: UUID } {
  const key = textKey(work.title);
  const same = data.references.filter((r) => r.title === work.title || textKey(r.title) === key);
  const mine = same.find((r) => !work.author || !r.author || probablySameName(r.author, work.author));
  if (mine) {
    if (!work.author || mine.author) return { data, id: mine.id };
    const filled = { ...mine, author: work.author, ...(mine.year || !work.year ? {} : { year: work.year }) };
    return { data: { ...data, references: data.references.map((r) => (r === mine ? filled : r)) }, id: mine.id };
  }
  const title = same.length > 0 ? `${work.title} (${work.author})` : work.title;
  const { data: next, ids } = ensureNamed(data, 'references', [title]);
  return {
    id: ids[0],
    data: {
      ...next,
      references: next.references.map((r) =>
        r.id === ids[0] && !data.references.includes(r)
          ? { ...r, ...(work.author ? { author: work.author } : {}), ...(work.year ? { year: work.year } : {}) }
          : r,
      ),
    },
  };
}

/** "See also" by number: lessons of this note, and numbers of others as written. */
export function linkNumbers(data: CommonplaceYear, links: Array<{ id: UUID; numbers: string[] }>): CommonplaceYear {
  if (links.length === 0) return data;
  const byNumber = new Map(data.lessons.map((l) => [numberKey(l.number), l.id]));
  const wanted = new Map(links.map((l) => [l.id, l.numbers]));
  return {
    ...data,
    lessons: data.lessons.map((l) => {
      const numbers = wanted.get(l.id);
      if (!numbers) return l;
      const next: Lesson = { ...l, linkedLessonIds: [] };
      const elsewhere: string[] = [];
      for (const n of numbers) {
        const id = byNumber.get(numberKey(n));
        if (id && id !== l.id) next.linkedLessonIds.push(id);
        else if (!id) elsewhere.push(n);
      }
      if (elsewhere.length > 0) next.linkedElsewhere = elsewhere;
      else delete next.linkedElsewhere;
      return next;
    }),
  };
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
    if (what === 'none') out.same += choices.as[item.key] === 'skip' ? 0 : 1;
    else out[what] += 1;
  }
  return out;
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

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
export function sayApplied({ added, changed, removed }: Applied): string {
  const parts = [
    added.length ? `${plural(added.length, 'lesson')} added` : '',
    changed.length ? `${changed.length} changed` : '',
    removed.length ? `${removed.length} deleted` : '',
  ].filter(Boolean);
  return parts.join(', ');
}
