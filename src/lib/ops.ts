/**
 * Changes to a year, as plain functions: the year in, a new year out. A
 * function that changes nothing returns the very same object, so the store
 * can tell. Lessons that are touched get a new `updatedAt`; others are kept
 * as they are.
 */
import { colorFromString } from './colors';
import { createNewReference, createNewSource, createNewTheme } from './data';
import { splitSynthesis } from './fragments';
import { sameContent } from './identity';
import { numberWriter } from './numbering';
import { fingerprint, likeness, textKey } from './similar';
import type {
  CommonplaceYear,
  Lesson,
  Reference,
  Source,
  Theme,
  UUID,
  Visibility,
} from '../types/commonplace';

/** What a lesson can be linked to, and how to say it. */
export type LinkKind = 'sources' | 'themes' | 'references';

const LINK_FIELD = {
  sources: 'sourceIds',
  themes: 'themeIds',
  references: 'referenceIds',
} as const satisfies Record<LinkKind, keyof Lesson>;

export type Entity = Source | Theme | Reference;

export function entityName(e: Entity): string {
  return 'title' in e ? e.title : e.name;
}

export function linkedIds(lesson: Lesson, kind: LinkKind): UUID[] {
  return lesson[LINK_FIELD[kind]];
}

function now(): string {
  return new Date().toISOString();
}

/** Applies `update` to the given lessons (all of them when `ids` is null). */
export function updateLessons(
  data: CommonplaceYear,
  ids: Iterable<UUID> | null,
  update: (lesson: Lesson) => Lesson,
): CommonplaceYear {
  const wanted = ids === null ? null : new Set(ids);
  let changed = false;
  const at = now();
  const lessons = data.lessons.map((l) => {
    if (wanted && !wanted.has(l.id)) return l;
    const next = update(l);
    if (next === l || sameContent(next, l)) return l;
    changed = true;
    return { ...next, updatedAt: at };
  });
  return changed ? { ...data, lessons } : data;
}

// ---------------------------------------------------------------
// Names
// ---------------------------------------------------------------

/** The people, themes or books with these names; missing ones are made. */
export function ensureNamed(
  data: CommonplaceYear,
  kind: LinkKind,
  names: string[],
): { data: CommonplaceYear; ids: UUID[] } {
  const list: Entity[] = data[kind];
  const exact = new Map(list.map((e) => [entityName(e), e.id]));
  const loose = new Map(list.map((e) => [textKey(entityName(e)), e.id]));
  const made: Entity[] = [];
  const ids: UUID[] = [];
  for (const raw of names) {
    const name = raw.replace(/\s+/g, ' ').trim();
    if (!name) continue;
    const key = textKey(name);
    let id = exact.get(name) ?? (key ? loose.get(key) : undefined);
    if (!id) {
      const entity = createNamed(kind, name);
      made.push(entity);
      id = entity.id;
      exact.set(name, id);
      if (key) loose.set(key, id);
    }
    if (!ids.includes(id)) ids.push(id);
  }
  return {
    ids,
    data: made.length > 0 ? { ...data, [kind]: [...list, ...made] } : data,
  };
}

function createNamed(kind: LinkKind, name: string): Entity {
  if (kind === 'references') return createNewReference(name);
  if (kind === 'themes') return createNewTheme(name, { color: colorFromString(name) });
  return createNewSource(name, { color: colorFromString(name) });
}

// ---------------------------------------------------------------
// Several lessons at once
// ---------------------------------------------------------------

/** Links or unlinks one person, theme or book on many lessons. */
export function setLink(
  data: CommonplaceYear,
  ids: Iterable<UUID>,
  kind: LinkKind,
  entityId: UUID,
  on: boolean,
): CommonplaceYear {
  const field = LINK_FIELD[kind];
  return updateLessons(data, ids, (l) => {
    const has = l[field].includes(entityId);
    if (has === on) return l;
    if (on) return { ...l, [field]: [...l[field], entityId] };
    return withoutLink(l, kind, entityId);
  });
}

function withoutLink(l: Lesson, kind: LinkKind, id: UUID): Lesson {
  const field = LINK_FIELD[kind];
  const next: Lesson = { ...l, [field]: l[field].filter((x) => x !== id) };
  if (kind === 'sources' && l.bodyAttributions) {
    next.bodyAttributions = l.bodyAttributions.map((slot) => slot.filter((x) => x !== id));
    if (!next.bodyAttributions.some((slot) => slot.length > 0)) delete next.bodyAttributions;
  }
  return next;
}

export function setImportant(data: CommonplaceYear, ids: Iterable<UUID>, important: boolean) {
  return updateLessons(data, ids, (l) => ({ ...l, important }));
}

export function setVisibility(data: CommonplaceYear, ids: Iterable<UUID>, visibility: Visibility) {
  return updateLessons(data, ids, (l) => ({ ...l, visibility }));
}

/** An empty field is a missing one, so that files and comparisons stay clean. */
export function setField(
  data: CommonplaceYear,
  ids: Iterable<UUID>,
  field: 'title' | 'date' | 'reflection' | 'originalText' | 'originalLanguage',
  value: string | undefined,
): CommonplaceYear {
  return updateLessons(data, ids, (l) => withField(l, field, value));
}

export function withField(
  l: Lesson,
  field: 'title' | 'date' | 'reflection' | 'originalText' | 'originalLanguage',
  value: string | undefined,
): Lesson {
  const next = { ...l };
  if (value?.trim()) next[field] = value.trim();
  else delete next[field];
  return next;
}

export function removeLessons(data: CommonplaceYear, ids: Iterable<UUID>): CommonplaceYear {
  const gone = new Set(ids);
  const lessons = data.lessons.filter((l) => !gone.has(l.id));
  if (lessons.length === data.lessons.length) return data;
  return {
    ...data,
    lessons: lessons.map((l) =>
      l.linkedLessonIds.some((id) => gone.has(id))
        ? { ...l, linkedLessonIds: l.linkedLessonIds.filter((id) => !gone.has(id)) }
        : l,
    ),
  };
}

/** Numbers all lessons 1, 2, 3… in the given order, and puts them in it. Links follow. */
export function renumber(data: CommonplaceYear, order: UUID[], from = 1): CommonplaceYear {
  const write = numberWriter(data);
  const byId = new Map(data.lessons.map((l) => [l.id, l]));
  const at = now();
  const lessons = order
    .map((id) => byId.get(id))
    .filter((l): l is Lesson => !!l)
    .map((l, i) => {
      const number = write(from + i);
      return l.number === number ? l : { ...l, number, updatedAt: at };
    });
  const listed = new Set(order);
  lessons.push(...data.lessons.filter((l) => !listed.has(l.id)));
  return lessons.every((l, i) => l === data.lessons[i]) ? data : { ...data, lessons };
}

// ---------------------------------------------------------------
// A lesson's text and the names that go with its quotes
// ---------------------------------------------------------------

/**
 * New text for a lesson. Names belong to quotes by position, so when a quote
 * is added, removed or moved the names move with the quotes they were for;
 * a name that was only there for a removed quote goes with it.
 */
export function withBody(lesson: Lesson, body: string): Lesson {
  if (body === lesson.body) return lesson;
  const next: Lesson = { ...lesson, body };
  const slots = lesson.bodyAttributions;
  if (!slots?.some((s) => s.length > 0)) {
    delete next.bodyAttributions;
    return next;
  }
  const before = splitSynthesis(lesson.body);
  const after = splitSynthesis(body);
  const moved = alignSlots(before, after, slots);
  const also = lesson.sourceIds.filter((id) => !slots.some((s) => s.includes(id)));
  return withSlots(next, moved, also);
}

function alignSlots(before: string[], after: string[], slots: UUID[][]): UUID[][] {
  const old = before.map((text, i) => ({ print: fingerprint(text), slot: slots[i] ?? [], used: false }));
  const fresh = after.map((text) => fingerprint(text));
  const out: Array<UUID[] | null> = after.map(() => null);
  const take = (i: number, o: (typeof old)[number] | undefined) => {
    if (!o || o.used || out[i]) return;
    o.used = true;
    out[i] = o.slot;
  };
  fresh.forEach((f, i) => take(i, old.find((o) => !o.used && o.print.key === f.key)));
  fresh.forEach((f, i) => {
    if (out[i]) return;
    const best = old
      .filter((o) => !o.used)
      .map((o) => ({ o, score: likeness(o.print, f) }))
      .sort((a, b) => b.score - a.score)[0];
    if (best && best.score >= 0.5) take(i, best.o);
  });
  // Same number of quotes: what is left was rewritten in place.
  if (before.length === after.length) fresh.forEach((_, i) => take(i, old[i]));
  return out.map((s) => s ?? []);
}

/** Names per quote, and names for the lesson as a whole. */
export function withSlots(lesson: Lesson, slots: UUID[][], also: UUID[]): Lesson {
  const next = { ...lesson };
  next.sourceIds = [...new Set([...slots.flat(), ...also])];
  if (slots.length > 1 && slots.some((s) => s.length > 0)) next.bodyAttributions = slots;
  else delete next.bodyAttributions;
  return next;
}

// ---------------------------------------------------------------
// People, themes and books
// ---------------------------------------------------------------

export function removeEntity(data: CommonplaceYear, kind: LinkKind, id: UUID): CommonplaceYear {
  const list: Entity[] = data[kind];
  const cleaned = updateLessons(data, null, (l) =>
    linkedIds(l, kind).includes(id) ? withoutLink(l, kind, id) : l,
  );
  return { ...cleaned, [kind]: list.filter((e) => e.id !== id) };
}

/** Two entries for one person, theme or book become one; empty details are filled in. */
export function mergeEntities(
  data: CommonplaceYear,
  kind: LinkKind,
  from: UUID,
  into: UUID,
): CommonplaceYear {
  const list: Entity[] = data[kind];
  const gone = list.find((e) => e.id === from);
  const kept = list.find((e) => e.id === into);
  if (!gone || !kept || from === into) return data;
  const field = LINK_FIELD[kind];
  const swap = (ids: UUID[]) => [...new Set(ids.map((id) => (id === from ? into : id)))];
  const moved = updateLessons(data, null, (l) =>
    l[field].includes(from)
      ? {
          ...l,
          [field]: swap(l[field]),
          ...(kind === 'sources' && l.bodyAttributions
            ? { bodyAttributions: l.bodyAttributions.map(swap) }
            : {}),
        }
      : l,
  );
  const filled = { ...gone, ...withoutEmpty(kept), updatedAt: now() } as Entity;
  return {
    ...moved,
    [kind]: list.filter((e) => e.id !== from).map((e) => (e.id === into ? filled : e)),
  };
}

function withoutEmpty<T extends object>(x: T): Partial<T> {
  return Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined && v !== '')) as Partial<T>;
}
