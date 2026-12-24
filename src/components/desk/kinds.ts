import { ensureNamed, entityName, linkedIds, setLink, tidyNames, type Entity, type LinkKind } from '../../lib/ops';
import { fold, textKey } from '../../lib/similar';
import type { YearStore } from '../../lib/store';
import { COLUMNS, itemsIn, type Pasted } from '../../lib/table';
import type { CommonplaceYear, UUID } from '../../types/commonplace';

export const KIND_WORDS: Record<LinkKind, { title: string; one: string; many: string; add: string }> = {
  sources: { title: 'Who', one: 'person', many: 'people', add: 'Add a name' },
  themes: { title: 'Themes', one: 'theme', many: 'themes', add: 'Add a theme' },
  references: { title: 'From', one: 'book', many: 'books', add: 'Add a book' },
};

export const lessonsWord = (n: number) => `${n} lesson${n === 1 ? '' : 's'}`;

/** The entries of a kind, the most used first. */
export function byUse(data: CommonplaceYear, kind: LinkKind): Array<{ entity: Entity; count: number }> {
  const counts = new Map<UUID, number>();
  for (const l of data.lessons) for (const id of linkedIds(l, kind)) counts.set(id, (counts.get(id) ?? 0) + 1);
  return (data[kind] as Entity[])
    .map((entity) => ({ entity, count: counts.get(entity.id) ?? 0 }))
    .sort((a, b) => b.count - a.count || entityName(a.entity).localeCompare(entityName(b.entity)));
}

// ---------------------------------------------------------------
// What a typed name stands for. The same letters mean the same in the
// Table, in the selection bar and under a card on the phone.
// ---------------------------------------------------------------

const flat = (s: string) => fold(s).replace(/\s+/g, ' ').trim();

function same(list: Entity[], typed: string): Entity | undefined {
  const key = textKey(typed);
  return list.find((e) => flat(entityName(e)) === flat(typed)) ?? (key ? list.find((e) => textKey(entityName(e)) === key) : undefined);
}

/** Where a name can be begun: with or without its article, and a person at any of his names. */
function beginnings(kind: LinkKind, name: string): string[] {
  const s = flat(name).split(' ');
  const from = kind === 'sources' ? s.map((_, i) => s.slice(i).join(' ')) : [s.join(' ')];
  return from.flatMap((x) => [x, x.replace(/^(?:the|an?) (?=\S)|^(?:al|el)-|^ال(?=\S{2})/, '')]);
}

/** The name he means: the same one, or the only one that begins like it. Null when it is a new one. */
export function meantBy(list: Entity[], kind: LinkKind, typed: string): Entity | null {
  const there = same(list, typed);
  if (there) return there;
  const q = flat(typed);
  const begun = q ? list.filter((e) => beginnings(kind, entityName(e)).some((s) => s.startsWith(q))) : [];
  return begun.length === 1 ? begun[0] : null;
}

/** All the names in a field: commas between themes, `;` or ` / ` between people and between books. */
export function namesTyped(data: CommonplaceYear, kind: LinkKind, typed: string): Array<Entity | string> {
  const list = data[kind] as Entity[];
  if (!typed.trim()) return [];
  const whole = same(list, typed);
  if (whole) return [whole];
  const names = itemsIn(list.map(entityName), typed, kind === 'themes' ? ',' : ';').flatMap(({ text, quoted }) =>
    quoted ? [same(list, text) ?? text] : (kind === 'themes' ? [text] : apart(list, text)).map((name) => meantBy(list, kind, name) ?? name),
  );
  const key = (n: Entity | string) => (typeof n === 'string' ? flat(n) : n.id);
  // `?` is how an unknown person is written, not somebody's name.
  return names.filter((n, i) => names.findIndex((m) => key(m) === key(n)) === i && !(n === '?' && kind === 'sources'));
}

/** "Latin/English proverb" and "Martin Luther King, Jr." are one name; "Seneca, Epictetus" are two if both are here. */
function apart(list: Entity[], text: string): string[] {
  if (same(list, text)) return [text];
  const spaced = text.split(/\s+\/\s+/).filter((x) => x.trim());
  if (spaced.length !== 1) return spaced.flatMap((x) => apart(list, x));
  const close = text.split(/\s*[/,]\s*/).filter(Boolean);
  return close.length > 1 && close.every((x) => same(list, x)) ? close : [text];
}

/** One thing that can be taken: a name that is there, a new one, or all that he typed. */
export interface Offer {
  key: string;
  label: string;
  names: Array<Entity | string>;
  /** Taking it makes a name. */
  fresh?: boolean;
}

/**
 * What to offer while he types; the first is what Enter takes. `names` are the
 * ones to choose from, in their order: a string is one that is gone since.
 */
export function offers(data: CommonplaceYear, kind: LinkKind, text: string, names: Array<Entity | string>): Offer[] {
  const known = (n: Entity | string): Offer => (typeof n === 'string' ? { key: `gone ${n}`, label: n, names: [n] } : { key: n.id, label: entityName(n), names: [n] });
  const typed = namesTyped(data, kind, text);
  if (typed.length === 0) return names.map(known);
  if (typed.length > 1) return [{ key: 'all', label: `Add ${sayNames(typed.map(nameOf))}`, names: typed }];
  const [meant] = typed;
  const q = flat(text);
  const begins = (o: Offer) => (flat(o.label).split(' ').some((w) => w.startsWith(q)) ? 0 : 1);
  const like = names
    .map(known)
    .filter((o) => flat(o.label).includes(q) && o.names[0] !== meant)
    .sort((a, b) => begins(a) - begins(b));
  const name = typeof meant === 'string' ? meant : text.trim();
  const made: Offer = { key: 'new', label: `New ${KIND_WORDS[kind].one}: ${name}`, names: [name], fresh: true };
  if (typeof meant === 'string') return [made, ...like];
  return [known(meant), ...like, ...(same([meant], text) ? [] : [made])];
}

const nameOf = (n: Entity | string) => (typeof n === 'string' ? n : entityName(n));

/** `“a”, “b” and “c”` */
export function sayNames(names: string[]): string {
  const said = names.map((n) => `“${n}”`);
  return said.length < 2 ? said.join('') : `${said.slice(0, -1).join(', ')} and ${said[said.length - 1]}`;
}

/** The names that a change has made. */
function madeIn(before: CommonplaceYear, after: CommonplaceYear, kind: LinkKind): string[] {
  const had = new Set((before[kind] as Entity[]).map((e) => e.id));
  return (after[kind] as Entity[]).filter((e) => !had.has(e.id)).map(entityName);
}

/** They are said in a message: a new name may be a slip. */
export function newNames(before: CommonplaceYear, after: CommonplaceYear): string {
  return (['sources', 'references', 'themes'] as const)
    .flatMap((kind) => {
      const made = madeIn(before, after, kind);
      const { one, many } = KIND_WORDS[kind];
      if (made.length === 0) return [];
      if (made.length === 1) return [`${sayNames(made)} is a new ${one}.`];
      return [made.length > 3 ? `${made.length} new ${many}.` : `${sayNames(made)} are new ${many}.`];
    })
    .join(' ');
}

/**
 * Gives lessons some people, themes or books, or takes them away: one step for
 * Undo, whether it is one lesson or fifty. `prepare` adds the lesson that is
 * begun with a name, in the empty last row. False when none of the lessons is
 * there any more, because another device deleted them or another note is open
 * by now: no name is made for nobody.
 */
export function link(
  store: YearStore,
  kind: LinkKind,
  ids: UUID[],
  names: Array<Entity | string>,
  on: boolean,
  prepare: (y: CommonplaceYear) => CommonplaceYear = (y) => y,
): boolean {
  const { data } = store.getSnapshot();
  const ready = prepare(data);
  const wanted = new Set(ids);
  const there = ready.lessons.filter((l) => wanted.has(l.id));
  if (there.length === 0) return false;
  if (names.length === 0) return true;
  let year = ready;
  for (const name of names) {
    const made = typeof name === 'string' ? ensureNamed(year, kind, [name]) : { data: year, ids: [name.id] };
    year = setLink(made.data, ids, kind, made.ids[0], on);
  }
  const next = year === ready ? data : tidyNames(data, year);
  const said = sayNames(names.map(nameOf));
  const many = there.length > 1;
  const where = many ? lessonsWord(there.length) : there[0].number;
  const made = newNames(data, next);
  const toast =
    many && made && names.length === 1
      ? `${said}, a new ${KIND_WORDS[kind].one}, on ${where}.`
      : [many ? `${said} ${on ? 'on' : 'taken off'} ${where}.` : '', made].filter(Boolean).join(' ');
  store.change(`${said} ${on ? 'on' : 'off'} ${where}`, next, toast ? { toast } : {});
  return true;
}

const times = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** What a paste did, and what it could not do: "10 cells pasted, 2 lessons added, 4 cells had no place." */
export function sayPasted(p: Pasted, before: CommonplaceYear, done: 'pasted' | 'filled' = 'pasted'): string {
  const news = (['sources', 'references', 'themes'] as const).flatMap((kind) => {
    const n = madeIn(before, p.data, kind).length;
    return n > 0 ? [`${n} new ${n === 1 ? KIND_WORDS[kind].one : KIND_WORDS[kind].many}`] : [];
  });
  const [problem] = p.problems;
  const alone = p.cells + p.refused === 1 && p.added.length + p.noPlace + p.homeless === 0;
  if (alone) return problem ? `${problem}.` : newNames(before, p.data);
  const said = [
    p.cells > 0 ? `${times(p.cells, 'cell')} ${done}` : '',
    p.added.length > 0 ? `${lessonsWord(p.added.length)} added` : '',
    ...news,
    p.homeless > 0 ? `${times(p.homeless, 'row')} had no lesson` : '',
    p.noPlace > 0 ? `${times(p.noPlace, 'cell')} had no place` : '',
    p.refused > 0 ? `${p.cells > 0 ? `${p.refused} not` : `${times(p.refused, 'cell')} not ${done}`}: ${problem}` : (problem ?? ''),
  ].filter(Boolean);
  const unseen = p.unseen.map((c) => COLUMNS.find((x) => x.id === c)!.label);
  return `${said.join(', ')}.${unseen.length > 0 ? ` ${unseen.join(' and ')} ${unseen.length === 1 ? 'is' : 'are'} filled too, and not shown here.` : ''}`;
}
