import type { CommonplaceYear, Lesson } from '../types/commonplace';
import type { ColumnId } from './table';

/** What a lesson can be without. Only the first two are worth pointing at. */
export type Missing = 'who' | 'themes' | 'title' | 'from' | 'date' | 'reflection';

export const MISSING: Array<{ id: Missing; without: string }> = [
  { id: 'who', without: 'Without a name' },
  { id: 'themes', without: 'Without a theme' },
  { id: 'title', without: 'Without a title' },
  { id: 'from', without: 'Without a book' },
  { id: 'date', without: 'Without a date' },
  { id: 'reflection', without: 'Without a reflection' },
];

export function isMissing(l: Lesson, what: Missing): boolean {
  switch (what) {
    case 'who':
      return l.sourceIds.length === 0;
    case 'themes':
      return l.themeIds.length === 0;
    case 'from':
      return l.referenceIds.length === 0;
    default:
      return !l[what];
  }
}

export function countMissing(data: CommonplaceYear, what: Missing): number {
  return data.lessons.filter((l) => isMissing(l, what)).length;
}

export const columnOf = (what: Missing): ColumnId => what;

export type Order = 'number' | 'date' | 'star' | 'who' | 'themes';
export const ORDERS: Array<{ id: Order; label: string }> = [
  { id: 'number', label: 'As in the book' },
  { id: 'date', label: 'Date' },
  { id: 'star', label: 'Starred first' },
  { id: 'who', label: 'Who' },
  { id: 'themes', label: 'Theme' },
];

/** Lessons in an order for working; what has no value goes last. */
export function inOrder(data: CommonplaceYear, lessons: Lesson[], order: Order): Lesson[] {
  if (order === 'number') return lessons;
  const names = new Map([...data.sources.map((s) => [s.id, s.name] as const), ...data.themes.map((t) => [t.id, t.name] as const)]);
  const key = (l: Lesson): string => {
    if (order === 'date') return l.date ?? '';
    if (order === 'who') return names.get(l.sourceIds[0] ?? '') ?? '';
    return names.get(l.themeIds[0] ?? '') ?? '';
  };
  const list = lessons.map((l, i) => ({ l, i, k: order === 'star' ? '' : key(l) }));
  list.sort((a, b) => {
    if (order === 'star') return Number(b.l.important) - Number(a.l.important) || a.i - b.i;
    if (!a.k || !b.k) return a.k ? -1 : b.k ? 1 : a.i - b.i;
    return a.k.localeCompare(b.k) || a.i - b.i;
  });
  return list.map((x) => x.l);
}
