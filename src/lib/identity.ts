/**
 * Ids are not written into the note (it stays readable), so every reading of
 * it makes new ones. When the note changes on another device, `adoptIdentity`
 * gives the freshly read year the ids its lessons, people, themes and books
 * had before: open windows, selections and unfinished text stay valid.
 * `mergeYears` then keeps what was changed here and not yet saved.
 */
import type { CommonplaceYear, Lesson, UUID } from '../types/commonplace';
import { numberDispenser, numberKey } from './numbering';
import { fingerprint, likeness, type Fingerprint } from './similar';

export function adoptIdentity(
  before: CommonplaceYear,
  next: CommonplaceYear,
): CommonplaceYear {
  const ids = new Map<UUID, UUID>();
  const pair = <T extends { id: UUID }>(old: T[], fresh: T[], name: (x: T) => string) => {
    const free = new Map<string, T[]>();
    for (const x of old) free.set(name(x), [...(free.get(name(x)) ?? []), x]);
    for (const x of fresh) {
      const match = free.get(name(x))?.shift();
      if (match) ids.set(x.id, match.id);
    }
  };
  pair(before.sources, next.sources, (s) => s.name);
  pair(before.themes, next.themes, (t) => t.name);
  pair(before.references, next.references, (r) => r.title);
  for (const [fresh, old] of matchLessons(next.lessons, before.lessons)) ids.set(fresh, old);

  const id = (x: UUID) => ids.get(x) ?? x;
  return {
    ...next,
    sources: next.sources.map((s) => ({ ...s, id: id(s.id) })),
    themes: next.themes.map((t) => ({ ...t, id: id(t.id) })),
    references: next.references.map((r) => ({ ...r, id: id(r.id) })),
    lessons: next.lessons.map((l) => ({
      ...l,
      id: id(l.id),
      sourceIds: l.sourceIds.map(id),
      themeIds: l.themeIds.map(id),
      referenceIds: l.referenceIds.map(id),
      linkedLessonIds: l.linkedLessonIds.map(id),
      ...(l.bodyAttributions
        ? { bodyAttributions: l.bodyAttributions.map((slot) => slot.map(id)) }
        : {}),
    })),
  };
}

/**
 * Pairs of [fresh id, old id]. The text comes first: lessons added together
 * share their time of birth, and numbers move when a list is renumbered.
 */
function matchLessons(fresh: Lesson[], old: Lesson[]): Map<UUID, UUID> {
  const pairs = new Map<UUID, UUID>();
  const left = new Set(old);
  const prints = new Map<Lesson, Fingerprint>();
  const print = (l: Lesson) => {
    let p = prints.get(l);
    if (!p) prints.set(l, (p = fingerprint(l.body || (l.title ?? ''))));
    return p;
  };
  const pass = (test: (a: Lesson, b: Lesson) => boolean) => {
    if (pairs.size === fresh.length || left.size === 0) return;
    for (const a of fresh) {
      if (pairs.has(a.id)) continue;
      for (const b of left) {
        if (!test(a, b)) continue;
        pairs.set(a.id, b.id);
        left.delete(b);
        break;
      }
    }
  };
  const sameText = (a: Lesson, b: Lesson) => print(a).key === print(b).key;
  const alike = (a: Lesson, b: Lesson, least: number) => likeness(print(a), print(b)) >= least;
  pass((a, b) => a.number === b.number && sameText(a, b));
  pass((a, b) => a.createdAt === b.createdAt && sameText(a, b) && print(a).size > 0);
  pass((a, b) => sameText(a, b) && print(a).size > 0);
  pass((a, b) => a.number === b.number && a.createdAt === b.createdAt && alike(a, b, 0.5));
  pass((a, b) => a.createdAt === b.createdAt && alike(a, b, 0.5));
  pass((a, b) => a.number === b.number && alike(a, b, 0.5));
  pass((a, b) => alike(a, b, 0.8));
  return pairs;
}

const TIMES = new Set(['createdAt', 'updatedAt']);

/** The same content, whatever the order of the fields; times don't count. */
export function sameContent(a: object, b: object): boolean {
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  for (const key of new Set([...Object.keys(x), ...Object.keys(y)])) {
    if (TIMES.has(key) || x[key] === y[key]) continue;
    if (JSON.stringify(x[key]) !== JSON.stringify(y[key])) return false;
  }
  return true;
}

/** Field by field: what was changed here wins, everything else is theirs. */
export function mergeFields<T extends object>(was: T, mine: T, theirs: T): T {
  const out = { ...theirs } as Record<string, unknown>;
  const w = was as Record<string, unknown>;
  const m = mine as Record<string, unknown>;
  for (const key of new Set([...Object.keys(w), ...Object.keys(m)])) {
    if (JSON.stringify(w[key]) === JSON.stringify(m[key])) continue;
    if (m[key] === undefined) delete out[key];
    else out[key] = m[key];
  }
  return out as T;
}

function mergeList<T extends { id: UUID }>(base: T[], mine: T[], theirs: T[]): T[] {
  const was = new Map(base.map((x) => [x.id, x]));
  const here = new Map(mine.map((x) => [x.id, x]));
  const there = new Set(theirs.map((x) => x.id));
  const out: T[] = [];
  for (const x of theirs) {
    const before = was.get(x.id);
    const local = here.get(x.id);
    if (local) out.push(before ? mergeFields(before, local, x) : local);
    // Removed here: gone, unless it was changed there in the meantime.
    else if (!before || !sameContent(before, x)) out.push(x);
  }
  mine.forEach((x, i) => {
    if (there.has(x.id)) return;
    const before = was.get(x.id);
    // New here, or changed here and removed there: keep it, behind the one it stood behind.
    if (before && sameContent(before, x)) return;
    let at = 0;
    for (let k = i - 1; k >= 0 && at === 0; k--) at = out.findIndex((o) => o.id === mine[k].id) + 1;
    if (i === 0) out.unshift(x);
    else out.splice(at || out.length, 0, x);
  });
  return out;
}

/** A three-way merge of years that share ids (see adoptIdentity). */
export function mergeYears(
  base: CommonplaceYear,
  mine: CommonplaceYear,
  theirs: CommonplaceYear,
): CommonplaceYear {
  const head = ({ lessons, sources, themes, references, ...rest }: CommonplaceYear) => {
    void [lessons, sources, themes, references];
    return rest;
  };
  const merged: CommonplaceYear = {
    ...mergeFields(head(base), head(mine), head(theirs)),
    lessons: mergeList(base.lessons, mine.lessons, theirs.lessons),
    sources: mergeList(base.sources, mine.sources, theirs.sources),
    themes: mergeList(base.themes, mine.themes, theirs.themes),
    references: mergeList(base.references, mine.references, theirs.references),
  };
  return withCited(merged, [mine, theirs, base]);
}

/** Brings back every person, theme and book that a lesson still names. */
function withCited(year: CommonplaceYear, known: CommonplaceYear[]): CommonplaceYear {
  const bring = <T extends { id: UUID }>(list: T[], cited: Iterable<UUID>, from: (y: CommonplaceYear) => T[]): T[] => {
    const have = new Set(list.map((x) => x.id));
    const back: T[] = [];
    for (const id of new Set(cited)) {
      if (have.has(id)) continue;
      const found = known.map((y) => from(y).find((x) => x.id === id)).find(Boolean);
      if (found) back.push(found);
    }
    return back.length > 0 ? [...list, ...back] : list;
  };
  return {
    ...year,
    sources: bring(year.sources, year.lessons.flatMap((l) => l.sourceIds), (y) => y.sources),
    themes: bring(year.themes, year.lessons.flatMap((l) => l.themeIds), (y) => y.themes),
    references: bring(year.references, year.lessons.flatMap((l) => l.referenceIds), (y) => y.references),
  };
}

/**
 * Two devices that add a lesson at the same time give it the same number.
 * The lesson only this device has moves on to the next free one.
 */
export function settleNumbers(year: CommonplaceYear, theirs: CommonplaceYear): CommonplaceYear {
  const there = new Set(theirs.lessons.map((l) => l.id));
  const taken = new Set(theirs.lessons.map((l) => numberKey(l.number)));
  const clash = (l: Lesson) => !there.has(l.id) && taken.has(numberKey(l.number));
  if (!year.lessons.some(clash)) return year;
  const numbers = numberDispenser(year);
  return { ...year, lessons: year.lessons.map((l) => (clash(l) ? { ...l, number: numbers.next() } : l)) };
}
