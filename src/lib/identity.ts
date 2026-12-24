/**
 * Ids are not written into the note (it stays readable), so every reading of
 * it makes new ones. When the note changes on another device, `adoptIdentity`
 * gives the freshly read year the ids its lessons, people, themes and books
 * had before: open windows, selections and unfinished text stay valid.
 * `mergeYears` then puts what was changed here on top of what they have.
 */
import type { CommonplaceYear, Lesson, UUID } from '../types/commonplace';
import { splitSynthesis } from './fragments';
import { mergeText, type Later } from './merge-text';
import { compareNumbers, insertByNumber, numberDispenser, numberKey } from './numbering';
import { fingerprint, likeness, probablySameName, words, type Fingerprint } from './similar';

interface Entry {
  id: UUID;
}
type Kind = 'lessons' | 'sources' | 'themes' | 'references';
const KINDS: readonly Kind[] = ['lessons', 'sources', 'themes', 'references'];
type Lists = Pick<CommonplaceYear, Kind>;
const nameOf = (x: Entry): string => ('title' in x ? String(x.title) : 'name' in x ? String(x.name) : '');

/** `all` and whoever and whatever is new in `year`: one that comes back is still the same one. */
export function withAll(all: Lists, year: Lists): Lists {
  const more = <T extends Entry>(known: T[], now: T[]): T[] => {
    const have = new Map(known.map((x) => [x.id, x]));
    const size = have.size;
    let changed = false;
    for (const x of now) {
      if (have.get(x.id) === x) continue;
      have.set(x.id, x);
      changed = true;
    }
    return changed || have.size !== size ? [...have.values()] : known;
  };
  return { lessons: more(all.lessons, year.lessons), sources: more(all.sources, year.sources), themes: more(all.themes, year.themes), references: more(all.references, year.references) };
}

/**
 * `next` with the ids we know. It was written from `base`, so that comes
 * first; then what is here `now`, and `all` that ever was. What did not change
 * stays the very same object.
 */
export function adoptIdentity(now: CommonplaceYear, next: CommonplaceYear, base: Lists = now, all: Lists = now): CommonplaceYear {
  const known = [...new Set([base, now, all])];
  const ids = new Map<UUID, UUID>();
  for (const kind of ['sources', 'themes', 'references'] as const) matchNames(next[kind], known.map((y) => y[kind]), ids);
  const used = new Set<UUID>();
  // Not one time of birth in common: the note was made anew by something that doesn't keep them.
  const times = new Set(known.flatMap((y) => y.lessons.map((l) => l.createdAt)));
  const timeless = !next.lessons.some((l) => times.has(l.createdAt));
  for (const year of known) {
    const fresh = next.lessons.filter((l) => !ids.has(l.id));
    const old = year.lessons.filter((l) => !used.has(l.id));
    for (const [a, b] of matchLessons(fresh, old, timeless)) {
      ids.set(a, b);
      used.add(b);
    }
  }

  for (const kind of ['sources', 'themes', 'references'] as const) matchRenamed(kind, next, base, ids);

  const id = (x: UUID) => ids.get(x) ?? x;
  const same = <T extends Entry>(of: (y: Lists) => T[], fresh: T[]): T[] => {
    const lists = [now, base, all].map(of);
    const byId = lists.map((list) => new Map(list.map((x) => [x.id, x])));
    const out = fresh.map((x) => byId.map((m) => m.get(x.id)).find((o) => o && isSame(o, x)) ?? x);
    return lists.find((list) => list.length === out.length && out.every((x, i) => x === list[i])) ?? out;
  };
  return {
    ...next,
    sources: same((y) => y.sources, next.sources.map((s) => ({ ...s, id: id(s.id) }))),
    themes: same((y) => y.themes, next.themes.map((t) => ({ ...t, id: id(t.id) }))),
    references: same((y) => y.references, next.references.map((r) => ({ ...r, id: id(r.id) }))),
    lessons: same((y) => y.lessons, next.lessons.map((l) => ({
      ...l,
      id: id(l.id),
      sourceIds: l.sourceIds.map(id),
      themeIds: l.themeIds.map(id),
      referenceIds: l.referenceIds.map(id),
      linkedLessonIds: l.linkedLessonIds.map(id),
      ...(l.bodyAttributions
        ? { bodyAttributions: l.bodyAttributions.map((slot) => slot.map(id)) }
        : {}),
    }))),
  };
}

/** The same content; a lesson has its times in the note, the others get new ones at every reading. */
const isSame = (old: Entry, fresh: Entry): boolean =>
  sameContent(old, fresh) && (!('number' in old) || (old as Lesson).updatedAt === (fresh as Lesson).updatedAt);

/** People, themes and books by their names. */
function matchNames(fresh: Entry[], known: Entry[][], ids: Map<UUID, UUID>) {
  const used = new Set<UUID>();
  const pair = (x: Entry, old: Entry | undefined) => {
    if (!old) return;
    ids.set(x.id, old.id);
    used.add(old.id);
  };
  for (const list of known) {
    const free = new Map<string, Entry[]>();
    for (const old of list) if (!used.has(old.id)) free.set(nameOf(old), [...(free.get(nameOf(old)) ?? []), old]);
    for (const x of fresh) if (!ids.has(x.id)) pair(x, free.get(nameOf(x))?.shift());
  }
}

/** "C. G. Jung" for "Carl Jung", "the path" for "path": a word of it stayed, or it is spelled another way. */
const isLikeName = (a: string, b: string) => probablySameName(a, b) || words(a).some((w) => w.length > 2 && words(b).includes(w));

const ON = { sources: 'sourceIds', themes: 'themeIds', references: 'referenceIds' } as const;
/** What every person, theme and book has: it tells nobody from another. */
const COMMON = new Set(['id', 'name', 'title', 'kind', 'color', 'createdAt', 'updatedAt']);

/**
 * Whoever and whatever got another name there. One that went and another that
 * came may look the same, and then what was written about the one must not go
 * over to the other. So it has to stand in the same place between the others,
 * and either say the same of itself, on the same lessons or with something of
 * its own to be known by; or, on the same lessons, have a name like the old one.
 */
function matchRenamed(kind: keyof typeof ON, next: Lists, base: Lists, ids: Map<UUID, UUID>) {
  const [fresh, was] = [next[kind] as Entry[], base[kind] as Entry[]];
  const taken = new Set(ids.values());
  if (fresh.every((x) => ids.has(x.id)) || was.every((o) => taken.has(o.id))) return;
  const [here, there] = [new Set(was.map((o) => o.id)), new Set(ids.values())];
  /** Which of those that both have stand before and behind it. */
  const places = (list: Entry[], known: (x: Entry) => UUID | undefined) => {
    const all = list.map(known);
    return new Map(list.map((x, i) => [x, `${all.slice(0, i).reverse().find(Boolean) ?? ''}|${all.slice(i + 1).find(Boolean) ?? ''}`]));
  };
  const placeNow = places(fresh, (x) => (here.has(ids.get(x.id) ?? '') ? ids.get(x.id) : undefined));
  const placeWas = places(was, (o) => (there.has(o.id) ? o.id : undefined));
  const lessons = (y: Lists, x: Entry, idOf: (l: Lesson) => UUID, both: Set<UUID>) =>
    y.lessons.filter((l) => l[ON[kind]].includes(x.id) && both.has(idOf(l))).map(idOf).sort().join();
  const inBase = new Set(base.lessons.map((l) => l.id));
  const inBoth = new Set(next.lessons.map((l) => ids.get(l.id) ?? '').filter((x) => inBase.has(x)));
  for (const x of fresh) {
    if (ids.has(x.id)) continue;
    const old = was.find((o) => {
      if (taken.has(o.id) || placeWas.get(o) !== placeNow.get(x)) return false;
      const field = 'title' in o ? 'title' : 'name';
      const on = lessons(base, o, (l) => l.id, inBoth);
      const sameLessons = on !== '' && on === lessons(next, x, (l) => ids.get(l.id) ?? '', inBoth);
      if (!sameContent({ ...o, id: x.id, [field]: '' }, { ...x, [field]: '' })) return sameLessons && isLikeName(nameOf(o), nameOf(x));
      const itsOwn = Object.entries(o).some(([key, value]) => !COMMON.has(key) && value !== undefined && value !== '');
      return itsOwn || sameLessons || (was.length === fresh.length && was.indexOf(o) === fresh.indexOf(x));
    });
    if (!old) continue;
    ids.set(x.id, old.id);
    taken.add(old.id);
  }
}

/**
 * Pairs of [fresh id, old id]. The text comes first: lessons added together
 * share their time of birth, and numbers move when a list is renumbered. A
 * text that was changed is known by its time of birth. A number and some of the
 * words are not enough, unless there are no times: the number of the last lesson
 * is given again when that one is deleted, and two devices give the same one to
 * two new lessons.
 */
function matchLessons(fresh: Lesson[], old: Lesson[], timeless: boolean): Map<UUID, UUID> {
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
  pass((a, b) => a.createdAt === b.createdAt && a.number === b.number);
  const alone = (list: Iterable<Lesson>, at: string) => [...list].filter((l) => l.createdAt === at && !pairs.has(l.id)).length === 1;
  pass((a, b) => a.createdAt === b.createdAt && alone(fresh, a.createdAt) && alone(left, a.createdAt));
  if (timeless) {
    pass((a, b) => a.number === b.number && alike(a, b, 0.5));
    pass((a, b) => alike(a, b, 0.8));
  }
  return pairs;
}

// ---------------------------------------------------------------
// The same?
// ---------------------------------------------------------------

const TIMES = new Set(['createdAt', 'updatedAt']);

const equal = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** The same content, whatever the order of the fields; times don't count. */
export function sameContent(a: object, b: object): boolean {
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  for (const key of new Set([...Object.keys(x), ...Object.keys(y)])) {
    if (!TIMES.has(key) && !equal(x[key], y[key])) return false;
  }
  return true;
}

const headOf = ({ lessons, sources, themes, references, ...head }: CommonplaceYear) => {
  void [lessons, sources, themes, references];
  return head;
};

/** Whether two years that share ids say the same, in the same order. */
export function sameYear(a: CommonplaceYear, b: CommonplaceYear): boolean {
  if (a === b) return true;
  const list = (x: Entry[], y: Entry[]) => x === y || (x.length === y.length && x.every((e, i) => e === y[i] || sameContent(e, y[i])));
  return KINDS.every((kind) => list(a[kind], b[kind])) && sameContent(headOf(a), headOf(b));
}

// ---------------------------------------------------------------
// Merging
// ---------------------------------------------------------------

/** Lists of names: each side adds and takes away its own. */
const NAMES = new Set(['sourceIds', 'themeIds', 'referenceIds', 'linkedLessonIds', 'linkedElsewhere', 'loaded']);
/** Those that are only there when they hold something. */
const MAY_BE_MISSING = new Set(['linkedElsewhere', 'loaded']);

function mergeNames(was: string[] = [], mine: string[] = [], theirs: string[] = []): string[] {
  const left = theirs.filter((x) => mine.includes(x) || !was.includes(x));
  return [...left, ...mine.filter((x) => !was.includes(x) && !left.includes(x))];
}

/** Texts long enough for two changes in different places. */
const TEXTS = new Set(['body', 'reflection', 'originalText', 'notes', 'description', 'summary']);
const isGroup = (x: unknown): x is object => typeof x === 'object' && x !== null && !Array.isArray(x);
const textOf = (x: unknown) => (typeof x === 'string' ? x : '');

type Side = 'mine' | 'theirs';
/** Which side's value stands where both changed a field, each in its own way. */
export type Decide = (field: string, mine: unknown, theirs: unknown) => Side;

/** Field by field: what was changed here, on top of what they have. `later`: whose words were written last. */
export function mergeFields<T extends object>(was: T, mine: T, theirs: T, decide: Decide = () => 'mine', later: Later = 'mine'): T {
  const out = { ...theirs } as Record<string, unknown>;
  const w = was as Record<string, unknown>;
  const m = mine as Record<string, unknown>;
  const t = theirs as Record<string, unknown>;
  // Without what it was, two texts may be the same one, written on and on.
  const known = Object.keys(w).some((key) => key !== 'id');
  for (const key of new Set([...Object.keys(w), ...Object.keys(m)])) {
    if (equal(w[key], m[key]) || equal(m[key], t[key])) continue;
    let value = m[key];
    if (!equal(w[key], t[key])) {
      if (TIMES.has(key)) value = String(m[key] ?? '') > String(t[key] ?? '') ? m[key] : t[key];
      else if (NAMES.has(key)) value = mergeNames(w[key] as string[], m[key] as string[], t[key] as string[]);
      else if (isGroup(w[key]) && isGroup(m[key]) && isGroup(t[key])) value = mergeFields(w[key], m[key], t[key], decide, later);
      else {
        const together = known && TEXTS.has(key) && textOf(m[key]) && textOf(t[key]) ? mergeText(textOf(w[key]), textOf(m[key]), textOf(t[key]), later) : null;
        if (together?.trim()) value = together;
        else if (decide(key, m[key], t[key]) === 'theirs') value = t[key];
      }
    }
    if (value === undefined || (MAY_BE_MISSING.has(key) && equal(value, []))) delete out[key];
    else out[key] = value;
  }
  if ('bodyAttributions' in out) matchQuotes(w, m, t, out);
  return out as T;
}

/**
 * The names of single quotes go by place, so they stay with the text they were
 * given to; whoever is named there is one of the lesson's people.
 */
function matchQuotes(w: Record<string, unknown>, m: Record<string, unknown>, t: Record<string, unknown>, out: Record<string, unknown>) {
  const [was, mine, theirs] = [w, m, t].map((x) => x.bodyAttributions as UUID[][] | undefined);
  if (!equal(was, mine) && !equal(was, theirs) && !equal(mine, theirs)) {
    const quotes = splitSynthesis(textOf(out.body)).length;
    const fits = (slots: UUID[][] | undefined, body: unknown) => !!slots && (equal(body, out.body) || slots.length === quotes);
    if (equal(m.body, t.body) && mine && theirs) out.bodyAttributions = Array.from({ length: Math.max(mine.length, theirs.length) }, (_, i) => mergeNames(was?.[i], mine[i], theirs[i]));
    else out.bodyAttributions = fits(mine, m.body) ? mine : fits(theirs, t.body) ? theirs : undefined;
    if (!out.bodyAttributions) delete out.bodyAttributions;
  }
  const people = (out.sourceIds as UUID[] | undefined) ?? [];
  const named = [...new Set(((out.bodyAttributions as UUID[][] | undefined) ?? []).flat())].filter((id) => !people.includes(id));
  if (named.length > 0) out.sourceIds = [...people, ...named];
}

/** A field that was changed on both sides: what stands now, and what the other side had. */
export interface Clash {
  kind: Kind | 'year';
  id: UUID | null;
  field: string;
  kept: unknown;
  other: unknown;
}

/** Where both changed a field: the later words, or what stands there now (for Undo). */
export type Rule = 'later' | 'now';

/**
 * The same on both devices, whichever of the two is asking: words that hold
 * the other's, then the later ones. Otherwise two open editors could go on
 * correcting each other for ever.
 */
function laterOf(mine: unknown, theirs: unknown, mineAt: string, theirsAt: string): Side {
  const [a, b] = [mine, theirs].map((x) => (x === undefined ? '' : x));
  if (typeof a === 'string' && typeof b === 'string') {
    if (b.includes(a)) return 'theirs';
    if (a.includes(b)) return 'mine';
  }
  if (mineAt !== theirsAt) return mineAt > theirsAt ? 'mine' : 'theirs';
  return JSON.stringify(a) > JSON.stringify(b) ? 'mine' : 'theirs';
}

const holds = (a: unknown, b: unknown) => typeof a === 'string' && a.includes(typeof b === 'string' ? b : '');

/** To merge without knowing what both came from: all that is in either of them. */
export const NOTHING = { lessons: [], sources: [], themes: [], references: [] } as unknown as CommonplaceYear;

/**
 * A three-way merge of years that share ids (see adoptIdentity): what changed
 * from `base` to `mine`, on top of `theirs`.
 */
export function mergeYears(
  base: CommonplaceYear,
  mine: CommonplaceYear,
  theirs: CommonplaceYear,
  rule: Rule = 'later',
  onClash?: (c: Clash) => void,
): CommonplaceYear {
  /** Only a lesson has its own time in the note. */
  const times = (kind: Clash['kind'], a: object, b: object) => (kind === 'lessons' ? [(a as Lesson).updatedAt, (b as Lesson).updatedAt] : [mine.updatedAt, theirs.updatedAt]);
  const laterSide = (kind: Clash['kind'], a: object, b: object): Later => {
    const [mineAt, theirsAt] = times(kind, a, b);
    return mineAt === theirsAt ? null : mineAt > theirsAt ? 'mine' : 'theirs';
  };
  const decide = (kind: Clash['kind'], a: object, b: object): Decide => (field, x, y) => {
    if (rule === 'now') return 'theirs';
    // Numbers belong together: those of one side.
    const [mineAt, theirsAt] = times(kind, a, b);
    const side = field === 'number' ? 'theirs' : laterOf(x, y, mineAt, theirsAt);
    const [kept, other] = side === 'mine' ? [x, y] : [y, x];
    if (!holds(kept, other)) onClash?.({ kind, id: 'id' in a ? (a.id as UUID) : null, field, kept, other });
    return side;
  };
  const list = <T extends Entry>(kind: Kind) => {
    const [was, here, there] = [base, mine, theirs].map((y) => y[kind] as unknown as T[]);
    if (here === was) return there;
    if (there === was) return here;
    const merged = mergeList(was, here, there, rule, (before, a, b) => mergeFields<object>(before, a, b, decide(kind, a, b), laterSide(kind, a, b)) as T);
    const moved = inNewOrder(was, here) && (!inNewOrder(was, there) || (rule === 'later' && mine.updatedAt > theirs.updatedAt));
    return moved ? inOrderOf(here, merged) : merged;
  };
  const merged = {
    ...mergeFields(headOf(base), headOf(mine), headOf(theirs), decide('year', mine, theirs), laterSide('year', mine, theirs)),
    ...Object.fromEntries(KINDS.map((kind) => [kind, list(kind)])),
  } as CommonplaceYear;
  return withCited(merged, [mine, theirs, base]);
}

const WORDS = ['title', 'body', 'reflection', 'originalText', 'notes', 'description', 'name'];

/** Whether something was written on it since. */
function written(before: object, now: object): boolean {
  const b = before as Record<string, unknown>;
  const n = now as Record<string, unknown>;
  return WORDS.some((key) => typeof n[key] === 'string' && !!(n[key] as string).trim() && !equal(b[key], n[key]));
}

function mergeList<T extends Entry>(base: T[], mine: T[], theirs: T[], rule: Rule, both: (before: object, a: T, b: T) => T): T[] {
  const was = new Map(base.map((x) => [x.id, x]));
  const here = new Map(mine.map((x) => [x.id, x]));
  const there = new Set(theirs.map((x) => x.id));
  const out: T[] = [];
  for (const x of theirs) {
    const before = was.get(x.id);
    const local = here.get(x.id);
    if (local) out.push(local === x || local === before ? x : both(before ?? { id: x.id }, local, x));
    // Removed here: gone, unless it was changed there in the meantime. An Undo
    // that takes back an added lesson spares it only when words were written on it.
    else if (!before || (rule === 'now' ? written(before, x) : !sameContent(before, x))) out.push(x);
  }
  mine.forEach((x, i) => {
    if (there.has(x.id)) return;
    const before = was.get(x.id);
    // New here, or changed here and removed there: keep it, behind the one it stood behind.
    if (before && sameContent(before, x)) return;
    let at = 0;
    for (let k = i - 1; k >= 0 && at === 0; k--) at = out.findIndex((o) => o.id === mine[k].id) + 1;
    if (at === 0 && i > 0) at = out.length;
    // What came to the same place there goes first, lessons by their numbers.
    while (at < out.length && !was.has(out[at].id) && !here.has(out[at].id) && !comesAfter(out[at], x)) at += 1;
    out.splice(at, 0, x);
  });
  return out;
}

const comesAfter = (a: Entry, b: Entry): boolean => 'number' in a && 'number' in b && compareNumbers(String(a.number), String(b.number)) > 0;

/** Whether what both have stands in another order now. */
function inNewOrder(base: Entry[], now: Entry[]): boolean {
  const place = new Map(base.map((x, i) => [x.id, i]));
  let last = -1;
  for (const x of now) {
    const at = place.get(x.id) ?? last;
    if (at < last) return true;
    last = at;
  }
  return false;
}

/** `list` in the order of `model`; what that one doesn't know stays at the end, or behind its neighbour. */
function inOrderOf<T extends Entry>(model: T[], list: T[]): T[] {
  const place = new Map(model.map((x, i) => [x.id, i]));
  const out = list.filter((x) => place.has(x.id)).sort((a, b) => place.get(a.id)! - place.get(b.id)!);
  const end = list.length - [...list].reverse().findIndex((x) => place.has(x.id));
  list.forEach((x, i) => {
    if (place.has(x.id)) return;
    if (i >= end) out.push(x);
    else out.splice(i === 0 ? 0 : out.findIndex((o) => o.id === list[i - 1].id) + 1, 0, x);
  });
  return out;
}

/** Brings back every person, theme and book that a lesson still names. */
function withCited(year: CommonplaceYear, known: CommonplaceYear[]): CommonplaceYear {
  const bring = <T extends Entry>(list: T[], cited: Iterable<UUID>, from: (y: CommonplaceYear) => T[]): T[] => {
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
 * Two devices that add a lesson at the same time give it the same number, and
 * so does a lesson that comes back after its number was given to another. The
 * one that is not `there`, or had another number there, takes the next free one
 * and the place that goes with it.
 */
export function settleNumbers(year: CommonplaceYear, there: CommonplaceYear): CommonplaceYear {
  const theirs = new Map(there.lessons.map((l) => [l.id, numberKey(l.number)]));
  const times = new Map<string, number>();
  for (const l of year.lessons) times.set(numberKey(l.number), (times.get(numberKey(l.number)) ?? 0) + 1);
  const clash = (l: Lesson) => times.get(numberKey(l.number))! > 1 && theirs.get(l.id) !== numberKey(l.number);
  if (!year.lessons.some(clash)) return year;
  const numbers = numberDispenser(year);
  const moved: Lesson[] = [];
  const stay = year.lessons.filter((l) => {
    if (!clash(l)) return true;
    times.set(numberKey(l.number), times.get(numberKey(l.number))! - 1);
    moved.push({ ...l, number: numbers.next() });
    return false;
  });
  return insertByNumber({ ...year, lessons: stay }, moved);
}
