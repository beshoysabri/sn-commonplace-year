import type { CommonplaceYear } from '../types/commonplace';
import { saveText } from './download';
import { joinItems } from './lesson-text';
import { scopeSuffix, yearFor, type Scope } from './scope';

function escapeCell(v: string | number | boolean | undefined | null): string {
  if (v === undefined || v === null) return '';
  const s = String(v);
  if (/[",\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export interface CsvExportOptions {
  scope: Scope;
}

export function exportCsv(
  data: CommonplaceYear,
  options: CsvExportOptions = { scope: 'all' },
) {
  // The mark in front tells Excel that the letters are Unicode.
  saveText(`\uFEFF${csvText(data, options)}`, `commonplace-${data.year}${scopeSuffix(options.scope)}.csv`, 'text/csv;charset=utf-8');
}

export function csvText(whole: CommonplaceYear, options: CsvExportOptions): string {
  const data = yearFor(whole, options.scope);
  const sourceById = new Map(data.sources.map((s) => [s.id, s]));
  const themeById = new Map(data.themes.map((t) => [t.id, t]));
  const refById = new Map(data.references.map((r) => [r.id, r]));
  const numberById = new Map(whole.lessons.map((l) => [l.id, l.number]));

  const headers = [
    'number',
    'title',
    'date',
    'important',
    'sources',
    'themes',
    'reference',
    'original',
    'originalLanguage',
    'body',
    'reflection',
    'linkedLessons',
    'visibility',
    'createdAt',
  ];
  const lines = [headers.join(',')];
  for (const l of data.lessons) {
    const sources = l.sourceIds
      .map((id) => sourceById.get(id)?.name)
      .filter((n): n is string => !!n)
      .join(' / ');
    // A theme with a comma in it stands in quotation marks, so that it comes back as one.
    const themes = joinItems(l.themeIds.map((id) => themeById.get(id)?.name).filter((n): n is string => !!n), ',');
    const refTitle = l.referenceIds
      .map((id) => refById.get(id)?.title)
      .filter((t): t is string => !!t)
      .join(' / ');
    const linked = [...l.linkedLessonIds.map((id) => numberById.get(id)), ...(l.linkedElsewhere ?? [])]
      .filter((n): n is string => !!n)
      .join(', ');
    lines.push(
      [
        l.number,
        l.title ?? '',
        l.date ?? '',
        l.important ? 'yes' : 'no',
        sources,
        themes,
        refTitle,
        l.originalText ?? '',
        l.originalLanguage ?? '',
        l.body,
        l.reflection ?? '',
        linked,
        l.visibility,
        l.createdAt,
      ]
        .map(escapeCell)
        .join(','),
    );
  }
  return lines.join('\n');
}
