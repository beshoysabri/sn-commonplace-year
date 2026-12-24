import type { CommonplaceYear, Lesson } from '../types/commonplace';

/** Which lessons go into a file. */
export type Scope = 'all' | 'important' | 'shareable';

const TAKEN: Record<Scope, (l: Lesson) => boolean> = {
  all: () => true,
  important: (l) => l.important,
  shareable: (l) => l.visibility === 'shareable',
};

/**
 * The part of a year that goes into a file. "Shareable" is for other people:
 * it holds the lessons marked for them and whoever and whatever those name,
 * and nothing he wrote for himself about them. The letter of the year stays
 * out too, unless `summary` says otherwise.
 */
export function yearFor(data: CommonplaceYear, scope: Scope, summary = scope !== 'shareable'): CommonplaceYear {
  const { draft, ...year } = data;
  void draft;
  if (!summary) delete year.summary;
  if (scope === 'all') return year;
  const lessons = data.lessons.filter(TAKEN[scope]);
  const inside = new Set(lessons.map((l) => l.id));
  if (scope === 'important') {
    // A link to a lesson that stays out is one to a lesson elsewhere.
    const numbers = new Map(data.lessons.map((l) => [l.id, l.number]));
    const away = (l: Lesson) => l.linkedLessonIds.filter((id) => !inside.has(id)).flatMap((id) => numbers.get(id) ?? []);
    return { ...year, lessons: lessons.map((l) => (away(l).length === 0 ? l : { ...l, linkedLessonIds: l.linkedLessonIds.filter((id) => inside.has(id)), linkedElsewhere: [...away(l), ...(l.linkedElsewhere ?? [])] })) };
  }
  const named = new Set(lessons.flatMap((l) => [...l.sourceIds, ...l.themeIds, ...l.referenceIds, ...(l.bodyAttributions?.flat() ?? [])]));
  return {
    ...year,
    lessons: lessons.map(({ linkedElsewhere, ...l }) => {
      void linkedElsewhere;
      return { ...l, linkedLessonIds: l.linkedLessonIds.filter((id) => inside.has(id)) };
    }),
    sources: data.sources.filter((s) => named.has(s.id)).map(({ notes, reverence, ...s }) => (void [notes, reverence], s)),
    themes: data.themes.filter((t) => named.has(t.id)).map(({ description, ...t }) => (void description, t)),
    references: data.references.filter((r) => named.has(r.id)).map(({ notes, rating, status, ...r }) => (void [notes, rating, status], r)),
  };
}

/** For the file's name. */
export const scopeSuffix = (scope: Scope): string => (scope === 'all' ? '' : `-${scope}`);
