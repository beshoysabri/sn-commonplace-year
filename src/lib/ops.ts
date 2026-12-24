/**
 * Changes to a year, as plain functions: the year in, a new year out. A
 * function that changes nothing returns the very same object, so the store
 * can tell. Lessons that are touched get a new `updatedAt`; others are kept
 * as they are.
 */
import { colorFromString } from './colors';
import { createNewReference, createNewSource, createNewTheme } from './data';
import { splitSynthesis } from './fragments';
import { mergeFields, sameContent } from './identity';
import { compareNumbers, numberWriter } from './numbering';
import { cleanName, fingerprint, isRespelled, likeness, textKey } from './similar';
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
    const name = cleanName(raw);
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

type Fingerprint = ReturnType<typeof fingerprint>;

/** A quote of a lesson, and who said it. */
interface Quote {
  print: Fingerprint;
  names: UUID[];
}

/** The names of a lesson with one quote, or with none yet, are that quote's. */
function quotesOf(l: Lesson): Quote[] {
  const texts = splitSynthesis(l.body);
  const said = l.bodyAttributions?.some((s) => s.length > 0) ? l.bodyAttributions : null;
  if (texts.length < 2 && !said) return [{ print: fingerprint(l.body), names: l.sourceIds }];
  return texts.map((text, i) => ({ print: fingerprint(text), names: said?.[i] ?? [] }));
}

const forTheWhole = (l: Lesson, quotes: Quote[]): UUID[] => l.sourceIds.filter((id) => !quotes.some((q) => q.names.includes(id)));

/** For every new quote the old one it was: word for word, or alike. Each is used once. */
function pairQuotes(fresh: Fingerprint[], old: Quote[], inPlace: boolean): Array<Quote | null> {
  const free = new Set(old);
  const out: Array<Quote | null> = fresh.map(() => null);
  const take = (i: number, q: Quote | undefined) => {
    if (q && !out[i] && free.delete(q)) out[i] = q;
  };
  fresh.forEach((f, i) => take(i, old.find((q) => free.has(q) && q.print.key === f.key)));
  fresh.forEach((f, i) => {
    if (out[i]) return;
    const best = [...free].map((q) => ({ q, score: likeness(q.print, f) })).sort((a, b) => b.score - a.score)[0];
    if (best && best.score >= 0.5) take(i, best.q);
  });
  // The same number of quotes: what is left was rewritten in its place.
  if (inPlace && old.length === fresh.length) fresh.forEach((_, i) => take(i, old[i]));
  return out;
}

/** The words of one text that are not in the other. */
function wordsBeyond(a: Fingerprint, b?: Fingerprint): Map<string, number> {
  const left = [...a.counts].map(([w, n]) => [w, n - (b?.counts.get(w) ?? 0)] as const);
  return new Map(left.filter(([, n]) => n > 0));
}

/** Whether these words are, nearly all of them, among those. */
function among(those: Map<string, number>, these: Fingerprint): boolean {
  let n = 0;
  for (const [w, times] of these.counts) n += Math.min(times, those.get(w) ?? 0);
  return these.size > 0 && n / these.size >= 0.8;
}

/**
 * New text for a lesson. The names go with the words of their quote, wherever
 * it moves: a name that was only there for a removed quote goes with it, two
 * quotes that become one have the names of both, and both halves of a divided
 * one keep its name. `first` is the lesson as it was before he began to type:
 * a quote that was gone for a moment, cut to be pasted elsewhere or without
 * its slash, finds its names there again.
 */
export function withBody(lesson: Lesson, body: string, first: Lesson = lesson): Lesson {
  if (body === lesson.body) return lesson;
  const next: Lesson = { ...lesson, body };
  delete next.bodyAttributions;
  if (body === first.body) {
    return { ...next, sourceIds: first.sourceIds, ...(first.bodyAttributions ? { bodyAttributions: first.bodyAttributions } : {}) };
  }
  const now = quotesOf(lesson);
  const fresh = splitSynthesis(body).map((text) => fingerprint(text));
  // No text at the moment, or one quote as before: the names stay.
  if (fresh.length === 0 || (fresh.length === 1 && now.length === 1 && now[0].print.size > 0)) return next;

  const then = first === lesson ? now : quotesOf(first);
  // One quote has all the names; who was there for the lesson as a whole is known from before.
  const also = new Set(now.length > 1 ? forTheWhole(lesson, now) : forTheWhole(first, then).filter((id) => lesson.sourceIds.includes(id)));
  if (now.length === 1) now[0].names = now[0].names.filter((id) => !also.has(id));
  const was = pairQuotes(fresh, now, true);
  const began = pairQuotes(fresh, then, false);
  const slots = fresh.map((f, i) => {
    const own = (began[i] ?? was[i])?.names ?? null;
    if (began[i]?.print.key === f.key) return own;
    const joined = now.filter((q) => q === was[i] || (!was.includes(q) && among(wordsBeyond(f, was[i]?.print), q.print)));
    return joined.length > 1 ? [...new Set(joined.flatMap((q) => q.names))] : own;
  });
  // The other half of a quote that was divided just now.
  const divided = slots.map((names, i) => (names ? -1 : was.findIndex((q, k) => !!q && k !== i && q.names.length > 0 && among(wordsBeyond(q.print, fresh[k]), fresh[i]))));
  divided.forEach((j, i) => {
    if (j < 0) return;
    const names = was[j]!.names;
    const left = names.filter((id) => !slots[j]!.includes(id));
    if (names.length === 1 || left.length > 0) slots[i] = names.length === 1 ? names : left;
    // Two names, two halves: who said which is for him to say.
    else names.forEach((id) => also.add(id));
  });
  divided.forEach((j, i) => {
    if (j >= 0 && !slots[i]) slots[j] = [];
  });
  // Rewritten as a whole: the first is as good as any, and no name is lost.
  if (now.length === 1 && !slots.some((s) => s && s.length > 0)) slots[0] = now[0].names.filter((id) => !also.has(id));
  return withSlots(next, slots.map((s) => s ?? []), [...also]);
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

/** Another entry that goes by this name, however it is spelled: the two would be one. */
export function twinOf(data: CommonplaceYear, kind: LinkKind, id: UUID, name: string): Entity | null {
  const others = (data[kind] as Entity[]).filter((e) => e.id !== id);
  const key = textKey(name);
  return others.find((e) => entityName(e) === name) ?? (key ? others.find((e) => textKey(entityName(e)) === key) : null) ?? null;
}

/**
 * The entry whose name this one can't take. Two that share a name already, as
 * an old note may have them, can still be corrected, only not made the same.
 */
export function nameTaken(data: CommonplaceYear, kind: LinkKind, id: UUID, name: string): Entity | null {
  const twin = twinOf(data, kind, id, name);
  const now = (data[kind] as Entity[]).find((e) => e.id === id);
  const shared = !!now && textKey(entityName(now)) === textKey(name) && !!twin && entityName(twin) !== name;
  return shared ? null : twin;
}

const named = (e: Entity, name: string): Entity => ('title' in e ? { ...e, title: name } : { ...e, name });

/**
 * What was changed in the window of a person, a theme or a book: the fields
 * where `form` differs from `was`. Its name is taken over once it is one, and
 * nobody else's; the rest is kept all the same. One that was `begun` there is
 * in the year from the first letter that makes a name, and out again when the
 * name is gone and there is nothing else.
 */
export function putEntity(data: CommonplaceYear, kind: LinkKind, was: Entity, form: Entity, begun: boolean): CommonplaceYear {
  const list = data[kind] as Entity[];
  const there = list.find((e) => e.id === form.id);
  const name = cleanName(entityName(form));
  const free = !!name && !nameTaken(data, kind, form.id, name);
  if (!there) {
    // Removed on another device in the meantime: back, if something was changed here.
    if (!free || (!begun && sameContent(was, form))) return data;
    return { ...data, [kind]: [...list, { ...withoutBlank(named(form, name)), updatedAt: now() }] };
  }
  const next = withoutBlank(named(mergeFields(was, form, there), free ? name : entityName(there)));
  if (begun && !free && isBare(next)) return { ...data, [kind]: list.filter((e) => e !== there) };
  if (sameContent(next, there)) return data;
  return { ...data, [kind]: list.map((e) => (e === there ? { ...next, updatedAt: now() } : e)) };
}

/** An empty field is a missing one. */
function withoutBlank<T extends object>(x: T): T {
  return Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined && !(typeof v === 'string' && !v.trim()))) as T;
}

/**
 * Two entries for one person, theme or book become one; empty details are
 * filled in. What was `typed` a moment ago counts more than what stood there.
 */
export function mergeEntities(
  data: CommonplaceYear,
  kind: LinkKind,
  from: UUID,
  into: UUID,
  typed: string[] = [],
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
  const mine = Object.fromEntries(Object.entries(withoutBlank(gone)).filter(([k]) => typed.includes(k)));
  const filled = named({ ...gone, ...withoutBlank(kept), ...mine, ...joinedNotes(kept, gone), id: kept.id, updatedAt: now() } as Entity, entityName(kept));
  return {
    ...moved,
    [kind]: list.filter((e) => e.id !== from).map((e) => (e.id === into ? filled : e)),
  };
}

/** What he wrote about both stays, one below the other. */
function joinedNotes(kept: Entity, gone: Entity): object {
  const field = 'title' in kept || 'kind' in kept ? 'notes' : 'description';
  const [a, b] = [kept, gone].map((e) => (e as unknown as Record<string, string | undefined>)[field]?.trim());
  if (!a || !b) return {};
  return { [field]: a.includes(b) ? a : b.includes(a) ? b : `${a}\n\n${b}` };
}

/**
 * After names were changed on lessons: a corrected spelling keeps the page of
 * the person or book it was; an entry that was nothing but a name goes with its
 * last lesson. Any other that has something written on its page stays, without
 * a lesson: whether the two are one is his to say, and `isOther` when he has.
 */
export function tidyNames(before: CommonplaceYear, after: CommonplaceYear, isOther: (kind: LinkKind, name: string) => boolean = () => false): CommonplaceYear {
  let year = after;
  for (const kind of ['sources', 'themes', 'references'] as const) {
    if (year[kind] === before[kind] && year.lessons === before.lessons) continue;
    const had = citations(before, kind);
    const has = citations(year, kind);
    const known = new Set<UUID>((before[kind] as Entity[]).map((e) => e.id));
    for (const old of before[kind] as Entity[]) {
      const was = had.get(old.id);
      if (!was || has.has(old.id) || !(year[kind] as Entity[]).some((e) => e.id === old.id)) continue;
      const lessons = [...was].filter((id) => year.lessons.some((l) => l.id === id));
      const corrected = (year[kind] as Entity[]).find(
        (e) =>
          !known.has(e.id) &&
          !isOther(kind, entityName(e)) &&
          lessons.length > 0 &&
          lessons.every((id) => has.get(e.id)?.has(id)) &&
          (kind === 'themes' ? textKey(entityName(e)) === textKey(entityName(old)) : isRespelled(entityName(e), entityName(old))),
      );
      if (corrected) {
        const name = entityName(corrected);
        year = mergeEntities(year, kind, corrected.id, old.id);
        year = {
          ...year,
          [kind]: (year[kind] as Entity[]).map((e) =>
            e.id === old.id ? { ...e, ...('title' in e ? { title: name } : { name }) } : e,
          ),
        };
      } else if (isBare(old)) year = { ...year, [kind]: (year[kind] as Entity[]).filter((e) => e.id !== old.id) };
    }
  }
  return year;
}

function citations(data: CommonplaceYear, kind: LinkKind): Map<UUID, Set<UUID>> {
  const out = new Map<UUID, Set<UUID>>();
  for (const l of data.lessons) {
    for (const id of linkedIds(l, kind)) {
      if (!out.has(id)) out.set(id, new Set());
      out.get(id)!.add(l.id);
    }
  }
  return out;
}

const PLAIN_COLORS = new Set(['#4C6B8A', '#6B8E23']);
const PLAIN_FIELDS = new Set(['id', 'name', 'title', 'kind', 'color', 'createdAt', 'updatedAt']);

/** Nothing but a name: no notes, no years, no colour of its own. */
function isBare(e: Entity): boolean {
  const color = 'color' in e ? e.color : null;
  return (
    Object.entries(e).every(([k, v]) => PLAIN_FIELDS.has(k) || v === undefined || v === '') &&
    (!('kind' in e) || e.kind === 'person' || e.kind === 'book') &&
    (color === null || PLAIN_COLORS.has(color) || color === colorFromString(entityName(e)))
  );
}

/** New lessons take their place by number; the others stay where they are. */
export function insertByNumber(data: CommonplaceYear, added: Lesson[]): CommonplaceYear {
  const lessons = [...data.lessons];
  for (const l of added) {
    let at = lessons.length;
    while (at > 0 && compareNumbers(lessons[at - 1].number, l.number) > 0) at -= 1;
    lessons.splice(at, 0, l);
  }
  return { ...data, lessons };
}
