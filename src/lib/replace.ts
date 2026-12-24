/** Find and replace in the words of the lessons, and in the names of people, books and themes. */
import { entityName, mergeEntities, tidyNames, updateLessons, withBody, withField, type Entity, type LinkKind } from './ops';
import { textKey } from './similar';
import type { CommonplaceYear, Lesson, UUID } from '../types/commonplace';

export type ReplaceField = 'body' | 'title' | 'reflection' | 'originalText';

export interface Hit {
  key: string;
  /** A place in a lesson, or a name that is written once for all its lessons. */
  where: { lesson: UUID; field: ReplaceField } | { kind: LinkKind; id: UUID };
  label: string;
  before: string;
  found: string;
  after: string;
  /** How many times in this field. */
  times: number;
  /** What else it does: two names become one. */
  note?: string;
  /** Why it can't be done. */
  blocked?: string;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function pattern(find: string, matchCase: boolean, wholeWord: boolean): RegExp {
  // Straight and curly marks are the same to whoever types them.
  const body = escape(find).replace(/['’‘]/g, "['’‘]").replace(/["“”]/g, '["“”]');
  const word = wholeWord ? `(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])` : body;
  return new RegExp(word, matchCase ? 'gu' : 'giu');
}

/** The new words stand here already, and hold the old ones: "Pascal" in "Blaise Pascal". Changing it would double it. */
function standsThere(text: string, at: number, found: string, put: string): boolean {
  // As long as each other, they may differ in their capitals, and then that is what he wants to change.
  if (put.length <= found.length) return put === found;
  const [whole, old, now] = [text, found, put].map((s) => s.toLowerCase());
  for (let k = now.indexOf(old); k >= 0; k = now.indexOf(old, k + 1)) {
    if (at >= k && whole.startsWith(now, at - k)) return true;
  }
  return false;
}

export interface ReplaceOptions {
  find: string;
  put: string;
  matchCase?: boolean;
  wholeWord?: boolean;
}

const LINKS = { sources: 'sourceIds', references: 'referenceIds', themes: 'themeIds' } as const;
const FIELDS: Array<[ReplaceField, string]> = [['title', 'title'], ['body', ''], ['reflection', 'reflection'], ['originalText', 'original']];

/** The entry that has this name already; what is replaced by it becomes one with it. */
function twin(year: CommonplaceYear, kind: LinkKind, id: UUID, name: string): Entity | undefined {
  const others = (year[kind] as Entity[]).filter((e) => e.id !== id);
  return others.find((e) => entityName(e) === name) ?? (textKey(name) ? others.find((e) => textKey(entityName(e)) === textKey(name)) : undefined);
}

const WHAT = { sources: 'the name', themes: 'the theme', references: 'the book' };
const lessonsWord = (n: number) => `${n} lesson${n === 1 ? '' : 's'}`;

export function findHits(data: CommonplaceYear, lessons: Lesson[], { find, put, matchCase = false, wholeWord = false }: ReplaceOptions): Hit[] {
  if (!find.trim()) return [];
  const re = pattern(find, matchCase, wholeWord);
  const hits: Hit[] = [];
  const look = (text: string, add: (part: Pick<Hit, 'before' | 'found' | 'after' | 'times'>) => void) => {
    const all = [...text.matchAll(re)].filter((m) => !standsThere(text, m.index, m[0], put));
    if (all.length === 0) return;
    const at = all[0].index;
    const end = at + all[0][0].length;
    const flat = (s: string) => s.replace(/\s+/g, ' ');
    add({
      before: (at > 28 ? '…' : '') + flat(text.slice(Math.max(0, at - 28), at)),
      found: all[0][0],
      after: flat(text.slice(end, end + 36)) + (end + 36 < text.length ? '…' : ''),
      times: all.length,
    });
  };
  for (const kind of ['sources', 'references', 'themes'] as const) {
    for (const e of data[kind] as Entity[]) {
      const has = (l: Lesson) => l[LINKS[kind]].includes(e.id);
      const shown = lessons.filter(has).length;
      if (shown === 0) continue;
      // It is written once and stands on all its lessons, also on those that are not shown.
      const n = data.lessons.filter(has).length;
      const name = entityName(e).replace(re, (found, at: number, text: string) => (standsThere(text, at, found, put) ? found : put)).trim();
      const other = name ? twin(data, kind, e.id, name) : undefined;
      look(entityName(e), (part) =>
        hits.push({
          key: `${kind}:${e.id}`,
          where: { kind, id: e.id },
          label: `${WHAT[kind]} on ${lessonsWord(n)}${shown < n ? ` of the year, ${shown} of them shown` : ''}`,
          ...part,
          ...(other ? { note: `Becomes one with ${entityName(other)}, ${kind === 'sources' ? 'who' : 'which'} is here already.` } : {}),
          ...(name ? {} : { blocked: 'A name can’t be empty.' }),
        }),
      );
    }
  }
  for (const l of lessons) {
    for (const [field, word] of FIELDS) {
      look(l[field] ?? '', (part) => hits.push({ key: `${l.id}:${field}`, where: { lesson: l.id, field }, label: word ? `${l.number}, ${word}` : l.number, ...part }));
    }
  }
  return hits;
}

/**
 * Applies the ticked ones. A name is corrected where it is written, so its page
 * stays; when it becomes the name of somebody who is here, the two are one.
 */
export function replaceHits(data: CommonplaceYear, hits: Hit[], { find, put, matchCase = false, wholeWord = false }: ReplaceOptions): CommonplaceYear {
  const re = pattern(find, matchCase, wholeWord);
  const swap = (s: string) => s.replace(re, (found, at: number, text: string) => (standsThere(text, at, found, put) ? found : put));
  let year = data;
  for (const { where } of hits) {
    if ('kind' in where) {
      const { kind, id } = where;
      const now = (year[kind] as Entity[]).find((e) => e.id === id);
      const name = now ? swap(entityName(now)).trim() : '';
      if (!now || !name || name === entityName(now)) continue;
      const other = twin(year, kind, id, name);
      if (other) year = mergeEntities(year, kind, id, other.id);
      else {
        const at = new Date().toISOString();
        year = { ...year, [kind]: (year[kind] as Entity[]).map((e) => (e.id === id ? { ...e, ...('title' in e ? { title: name } : { name }), updatedAt: at } : e)) };
      }
    } else {
      year = updateLessons(year, [where.lesson], (l) => (where.field === 'body' ? withBody(l, swap(l.body)) : withField(l, where.field, swap(l[where.field] ?? ''))));
    }
  }
  return tidyNames(data, year);
}
