/** Find and replace in the words of the lessons, and in the names of people, books and themes. */
import { entityName, tidyNames, updateLessons, withBody, withField, type Entity, type LinkKind } from './ops';
import type { CommonplaceYear, Lesson, UUID } from '../types/commonplace';

export type ReplaceField = 'body' | 'title' | 'reflection';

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
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function pattern(find: string, matchCase: boolean, wholeWord: boolean): RegExp {
  // Straight and curly marks are the same to whoever types them.
  const body = escape(find).replace(/['’‘]/g, "['’‘]").replace(/["“”]/g, '["“”]');
  const word = wholeWord ? `(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])` : body;
  return new RegExp(word, matchCase ? 'gu' : 'giu');
}

export interface ReplaceOptions {
  find: string;
  put: string;
  matchCase?: boolean;
  wholeWord?: boolean;
}

export function findHits(data: CommonplaceYear, lessons: Lesson[], { find, put, matchCase = false, wholeWord = false }: ReplaceOptions): Hit[] {
  if (!find.trim()) return [];
  const re = pattern(find, matchCase, wholeWord);
  const hits: Hit[] = [];
  const look = (text: string, add: (part: Pick<Hit, 'before' | 'found' | 'after' | 'times'>) => void) => {
    const all = [...text.matchAll(re)];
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
      const field = ({ sources: 'sourceIds', references: 'referenceIds', themes: 'themeIds' } as const)[kind];
      const n = lessons.filter((l) => l[field].includes(e.id)).length;
      if (n === 0) continue;
      look(entityName(e), (part) => hits.push({ key: `${kind}:${e.id}`, where: { kind, id: e.id }, label: `the name on ${n} lesson${n === 1 ? '' : 's'}`, ...part }));
    }
  }
  for (const l of lessons) {
    for (const field of ['title', 'body', 'reflection'] as const) {
      look(l[field] ?? '', (part) => hits.push({ key: `${l.id}:${field}`, where: { lesson: l.id, field }, label: field === 'body' ? l.number : `${l.number}, ${field}`, ...part }));
    }
  }
  void put;
  return hits;
}

/** Applies the ticked ones. A name is corrected where it is written, so its page stays. */
export function replaceHits(data: CommonplaceYear, hits: Hit[], { find, put, matchCase = false, wholeWord = false }: ReplaceOptions): CommonplaceYear {
  const re = pattern(find, matchCase, wholeWord);
  const swap = (s: string) => s.replace(re, () => put);
  let year = data;
  for (const { where } of hits) {
    if ('kind' in where) {
      year = {
        ...year,
        [where.kind]: (year[where.kind] as Entity[]).map((e) => {
          if (e.id !== where.id) return e;
          const name = swap(entityName(e)).trim() || entityName(e);
          return { ...e, ...('title' in e ? { title: name } : { name }), updatedAt: new Date().toISOString() };
        }),
      };
    } else {
      year = updateLessons(year, [where.lesson], (l) =>
        where.field === 'body' ? withBody(l, swap(l.body)) : withField(l, where.field, swap(l[where.field] ?? '')),
      );
    }
  }
  return tidyNames(data, year);
}
