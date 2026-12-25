/** Doing what a plan says, with what he left ticked. The year in, a new year out. */
import { plainNames, speaksOf, type Change } from './compare';
import { createNewLesson } from './data';
import { splitSynthesis } from './fragments';
import { insertByNumber, numberDispenser, numberKey } from './numbering';
import { ensureNamed, entityName, removeLessons, tidyNames, withBody, withField, withSlots, type Entity, type LinkKind } from './ops';
import { isTicked, nameKey, NO_CHOICES, outcome, type Choices, type Plan, type PlanItem } from './plan';
import type { ReadLesson, Work } from './reading';
import { probablySameName, textKey } from './similar';
import type { CommonplaceYear, Lesson, Reference, UUID } from '../types/commonplace';

export interface Applied {
  data: CommonplaceYear;
  added: UUID[];
  changed: UUID[];
  removed: UUID[];
  /** The new lesson each item of the plan became, by its key. */
  made: Map<string, UUID>;
}

export function applyPlan(data: CommonplaceYear, plan: Plan, choices: Choices = NO_CHOICES): Applied {
  let year: CommonplaceYear = data;
  if (plan.yearFrom?.taken) {
    year = { ...year, year: plan.yearFrom.year, ...(plan.yearFrom.theme && !year.theme ? { theme: plan.yearFrom.theme } : {}) };
  }
  /** The entry he chose for a name, or the name as it is. */
  const chosen = (kind: LinkKind, name: string): string => {
    const answer = choices.names[nameKey(kind, name)];
    const entity = answer ? (year[kind] as Entity[]).find((e) => e.id === answer) : undefined;
    return entity ? entityName(entity) : answer || name;
  };
  const link = (kind: LinkKind, names: string[]): UUID[] => {
    const { data: next, ids } = ensureNamed(year, kind, names.map((n) => chosen(kind, n)));
    year = next;
    return ids;
  };
  const linkWorks = (list: Work[]): UUID[] =>
    list.map((w) => {
      const { data: next, id } = findWork(year, { ...w, title: chosen('references', w.title), ...(w.author ? { author: chosen('sources', w.author) } : {}) });
      year = next;
      return id;
    });

  /** `was` is the lesson before anything of the page went into it. */
  const set = (l: Lesson, field: Change['field'], r: ReadLesson, after: string, was: Lesson = l): Lesson => {
    switch (field) {
      case 'number':
        return { ...l, number: after };
      case 'title':
        return withField(l, 'title', r.title);
      case 'important':
        return { ...l, important: !!r.important };
      case 'body':
        return withText(l, r.body);
      case 'who':
        return withNames(l, r, was);
      case 'also': {
        const also = link('sources', r.also ?? []);
        const slots = l.bodyAttributions;
        return slots ? withSlots(l, slots, also) : { ...l, sourceIds: [...new Set([...l.sourceIds, ...also])] };
      }
      case 'from':
        return { ...l, referenceIds: [...new Set(linkWorks(r.from ?? []))] };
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

  /** The names as the page gives them. Those it had as a whole stay when the page divides only the quotes; the name of a quote that went doesn't become one of them. */
  const withNames = (l: Lesson, r: ReadLesson, was: Lesson): Lesson => {
    const names = plainNames(r);
    if (!names.whoByQuote) return withSlots(l, [], link('sources', names.who ?? []));
    const slots = names.whoByQuote.map((s) => link('sources', s));
    const whole = was.bodyAttributions ? alsoOf(was) : [];
    // The names were counted against the text on the page; the lesson may have kept another one.
    return slots.length === splitSynthesis(l.body).length ? withSlots(l, slots, whole) : withSlots(l, [], [...slots.flat(), ...whole]);
  };

  const at = new Date().toISOString();
  const lessons = new Map<UUID, Lesson>();
  const added: Lesson[] = [];
  const made = new Map<string, UUID>();
  const links: Array<{ id: UUID; numbers: string[] }> = [];
  for (const item of plan.items) {
    const what = outcome(item, choices);
    if (what === 'none') continue;
    const r = item.read;
    if (what === 'add') {
      const number = item.lesson || !item.number ? numberDispenser({ ...year, lessons: [...year.lessons, ...added] }).next() : item.number;
      let l = createNewLesson(number, { body: r.body });
      for (const field of ['title', 'important', 'who', 'also', 'from', 'themes', 'date', 'reflection', 'original', 'shareable'] as const) {
        if (speaksOf(r, field) && !isRefused(item, field, choices)) l = set(l, field, r, '');
      }
      const saved = plan.whole?.taken ? plan.whole.year.lessons.find((x) => x.number === r.number && x.body === r.body) : undefined;
      if (saved) l = { ...l, createdAt: saved.createdAt, updatedAt: saved.updatedAt };
      added.push(l);
      made.set(item.key, l.id);
      if (r.links?.length && !isRefused(item, 'links', choices)) links.push({ id: l.id, numbers: r.links });
      continue;
    }
    const was = lessons.get(item.lesson!.id) ?? data.lessons.find((x) => x.id === item.lesson!.id);
    if (!was) continue;
    let l = was;
    const ticked = item.changes.filter((c) => isTicked(item, c, choices));
    // The text first: names are matched to the quotes it has.
    if (ticked.some((c) => c.field === 'body')) {
      l = set(l, 'body', r, '');
      if (speaksOf(r, 'who') && !item.changes.some((c) => c.field === 'who')) {
        // Names the page repeats unchanged stand at its quotes, not where the old ones went; those it gives for the lesson as a whole stay so.
        const placed = plainNames(r).whoByQuote ? withNames(l, r, was) : was.bodyAttributions ? l : withSlots(l, [], was.sourceIds);
        if (saidBy(placed) !== saidBy(l)) l = placed;
      }
    }
    for (const c of ticked) {
      if (c.field !== 'body') l = set(l, c.field, r, c.after, was);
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
  if (added.length + lessons.size + removed.length === 0) return { data, added: [], changed: [], removed: [], made };
  if (plan.whole?.taken) year = withDetails(year, plan.whole.year, data);
  // To "No, someone else" belongs that nothing written about the one goes over to the other.
  const isOther = (kind: LinkKind, name: string) => choices.names[nameKey(kind, name)] === '';
  return { data: tidyNames(data, year, isOther), added: added.map((l) => l.id), changed: [...lessons.keys()], removed, made };
}

/** A new lesson as it will be, in a small year that has the names it needs: what its card shows. */
export function drawItem(data: CommonplaceYear, item: PlanItem, choices: Choices): { lesson: Lesson; data: CommonplaceYear } | null {
  const linked = new Set(item.read.links?.map(numberKey));
  const year = { ...data, lessons: linked.size > 0 ? data.lessons.filter((l) => linked.has(numberKey(l.number))) : [] };
  const plan: Plan = { year: data.year, yearFrom: null, whole: null, items: [item], gone: [], names: [], ownCount: false, otherYears: [], reading: { lessons: [], leftOut: [], split: 'one' } as unknown as Plan['reading'] };
  const { data: drawn, made } = applyPlan(year, plan, { ...choices, remove: [] });
  const lesson = drawn.lessons.find((l) => l.id === made.get(item.key));
  return lesson ? { lesson, data: drawn } : null;
}

/** A field he unticked before he chose to add the lesson as a new one. */
const isRefused = (item: PlanItem, field: Change['field'], choices: Choices) => choices.ticks[`${item.key}|${field}`] === false;

/** Whether something of a new lesson does not go into the book with it: he is told, for it goes from the page too. */
export const isPartOnly = (item: PlanItem, choices: Choices): boolean =>
  outcome(item, choices) === 'add' && (['title', 'important', 'who', 'also', 'from', 'themes', 'date', 'reflection', 'original', 'links', 'shareable'] as const).some((f) => speaksOf(item.read, f) && isRefused(item, f, choices));

/** Who said which quote, and who belongs to none: in whatever order it is kept. */
const saidBy = (l: Lesson) => JSON.stringify([(l.bodyAttributions ?? []).map((s) => [...s].sort()), alsoOf(l).sort()]);

const alsoOf = (l: Lesson): UUID[] => {
  const credited = new Set(l.bodyAttributions?.flat());
  return l.sourceIds.filter((id) => !credited.has(id));
};

/**
 * New words for a lesson. Names move with their quotes; the name of a quote
 * that is gone stays with the lesson as a whole, because nobody said that it
 * should go.
 */
function withText(l: Lesson, body: string): Lesson {
  const next = withBody(l, body);
  const lost = l.sourceIds.filter((id) => !next.sourceIds.includes(id));
  if (lost.length > 0) return withSlots(next, next.bodyAttributions ?? [], [...alsoOf(next), ...lost]);
  // The same people, in the order they had.
  return next.sourceIds.length === l.sourceIds.length ? { ...next, sourceIds: l.sourceIds } : next;
}

/** A work is known by its title and author: there is more than one "Confessions". */
function sameWork(data: CommonplaceYear, { title, author }: Work): { mine?: Reference; title: string } {
  const key = textKey(title);
  const same = data.references.filter((r) => r.title === title || textKey(r.title) === key);
  const mine = same.find((r) => !author || (r.author ? probablySameName(r.author, author) : mayBeBy(data, r, author)));
  return { mine, title: mine || same.length === 0 ? title : `${title} (${author})` };
}

/** Where a book doesn't say who wrote it, the names of its lessons do. */
function mayBeBy(data: CommonplaceYear, book: Reference, author: string): boolean {
  const names = new Map(data.sources.map((s) => [s.id, s.name]));
  const people = data.lessons.flatMap((l) => (l.referenceIds.includes(book.id) ? l.sourceIds.map((id) => names.get(id) ?? '') : []));
  return people.length === 0 || people.some((name) => probablySameName(name, author));
}

/** The title it has in this book, or will get. */
export const titleHere = (data: CommonplaceYear, work: Work): string => sameWork(data, work).title;

function findWork(data: CommonplaceYear, work: Work): { data: CommonplaceYear; id: UUID } {
  const { mine, title } = sameWork(data, work);
  if (mine) {
    if (!work.author || mine.author) return { data, id: mine.id };
    const filled = { ...mine, author: work.author, ...(mine.year || !work.year ? {} : { year: work.year }) };
    return { data: { ...data, references: data.references.map((r) => (r === mine ? filled : r)) }, id: mine.id };
  }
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

// ---------------------------------------------------------------
// A whole saved year
// ---------------------------------------------------------------

const NAMING = new Set(['id', 'name', 'title', 'createdAt', 'updatedAt']);
const details = (e: Entity) => Object.fromEntries(Object.entries(e).filter(([k, v]) => !NAMING.has(k) && v !== undefined && v !== ''));

/**
 * The letter, the theme, and what a saved year says about its people, books and
 * themes, also about those no lesson names. What this book said before stays.
 */
function withDetails(year: CommonplaceYear, saved: CommonplaceYear, before: CommonplaceYear): CommonplaceYear {
  const fill = <T extends Entity>(have: T[], from: T[], old: T[]): T[] => {
    const left = [...have];
    const out = from.map((s) => {
      const at = left.findIndex((e) => entityName(e) === entityName(s) || textKey(entityName(e)) === textKey(entityName(s)));
      const mine = at < 0 ? null : left.splice(at, 1)[0];
      if (!mine) return s;
      return old.some((e) => e.id === mine.id) ? { ...mine, ...details(s), ...details(mine) } : { ...mine, ...details(s) };
    });
    return [...out, ...left];
  };
  return {
    ...year,
    ...(saved.theme && !year.theme ? { theme: saved.theme } : {}),
    ...(saved.summary && !year.summary ? { summary: saved.summary } : {}),
    sources: fill(year.sources, saved.sources, before.sources),
    references: fill(year.references, saved.references, before.references),
    themes: fill(year.themes, saved.themes, before.themes),
  };
}
