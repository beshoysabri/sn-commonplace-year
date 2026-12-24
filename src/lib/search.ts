import type {
  CommonplaceYear,
  Lesson,
  Reference,
  Source,
  Theme,
} from '../types/commonplace';

import { fold } from './similar';

export interface SearchResult {
  lessons: Lesson[];
  sources: Source[];
  themes: Theme[];
  references: Reference[];
}

function norm(s: string | undefined): string {
  return fold(s ?? '');
}

export function filterLessons(
  lessons: Lesson[],
  data: CommonplaceYear,
  query: string,
): Lesson[] {
  const q = fold(query.trim());
  if (!q) return lessons;
  const sourceName = new Map(data.sources.map((s) => [s.id, fold(s.name)]));
  const themeName = new Map(data.themes.map((t) => [t.id, fold(t.name)]));
  const refTitle = new Map(data.references.map((r) => [r.id, fold(r.title)]));
  return lessons.filter((l) => {
    if (norm(l.title).includes(q)) return true;
    if (norm(l.body).includes(q)) return true;
    if (norm(l.reflection).includes(q)) return true;
    if (norm(l.number).includes(q)) return true;
    if (norm(l.originalText).includes(q)) return true;
    for (const id of l.sourceIds) {
      if ((sourceName.get(id) ?? '').includes(q)) return true;
    }
    for (const id of l.themeIds) {
      if ((themeName.get(id) ?? '').includes(q)) return true;
    }
    for (const id of l.referenceIds) {
      if ((refTitle.get(id) ?? '').includes(q)) return true;
    }
    return false;
  });
}

export function searchAll(
  data: CommonplaceYear,
  query: string,
): SearchResult {
  const q = fold(query.trim());
  if (!q) {
    return {
      lessons: data.lessons,
      sources: data.sources,
      themes: data.themes,
      references: data.references,
    };
  }
  return {
    lessons: filterLessons(data.lessons, data, q),
    sources: data.sources.filter(
      (s) =>
        norm(s.name).includes(q) ||
        norm(s.role).includes(q) ||
        norm(s.notes).includes(q),
    ),
    themes: data.themes.filter(
      (t) => norm(t.name).includes(q) || norm(t.description).includes(q),
    ),
    references: data.references.filter(
      (r) =>
        norm(r.title).includes(q) ||
        norm(r.author).includes(q) ||
        norm(r.notes).includes(q),
    ),
  };
}
