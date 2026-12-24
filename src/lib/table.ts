/**
 * The year as cells: what stands in one, and what copying, pasting, filling
 * and clearing a block does to the lessons behind it.
 */
import { splitSynthesis } from './fragments';
import { joinItems, writeDate, writeLesson, writeWho } from './lesson-text';
import { numberKey } from './numbering';
import { ensureNamed, insertByNumber, tidyNames, updateLessons, withBody, withField, withSlots } from './ops';
import { createNewLesson } from './data';
import { numberDispenser } from './numbering';
import { lessonOf } from './reading';
import { findColumns, lessonsFromRows, LESSON_NUMBER, rowsFromText, looksLikeCells, type Row } from './reading/cells';
import { readWorks } from './reading/lesson';
import { readWho } from './reading/names';
import { isYes, normalizeBreaks, readDate, splitItems, western } from './reading/text';
import type { CommonplaceYear, Lesson, UUID } from '../types/commonplace';

export type ColumnId = 'number' | 'text' | 'who' | 'themes' | 'from' | 'date' | 'title' | 'reflection' | 'original';

export interface Column {
  id: ColumnId;
  label: string;
  width: number;
  /** What it can do with on a tablet held upright. */
  least: number;
}

/** In the order they stand; the first six fit a pane of 800 pixels. */
export const COLUMNS: Column[] = [
  { id: 'number', label: 'Number', width: 84, least: 78 },
  { id: 'text', label: 'Text', width: 280, least: 226 },
  { id: 'who', label: 'Who', width: 150, least: 108 },
  { id: 'themes', label: 'Themes', width: 130, least: 96 },
  { id: 'from', label: 'From', width: 140, least: 104 },
  { id: 'date', label: 'Date', width: 72, least: 64 },
  { id: 'title', label: 'Title', width: 200, least: 140 },
  { id: 'reflection', label: 'Reflection', width: 260, least: 190 },
  { id: 'original', label: 'Original', width: 220, least: 150 },
];
export const DEFAULT_COLUMNS: ColumnId[] = ['number', 'text', 'who', 'themes', 'from', 'date'];

/** Columns where a line break belongs to the cell. */
const LONG = new Set<ColumnId>(['text', 'title', 'reflection', 'original']);

export function cellText(data: CommonplaceYear, lesson: Lesson, column: ColumnId): string {
  if (column === 'number') return lesson.number;
  if (column === 'text') return lesson.body;
  if (column === 'title') return lesson.title ?? '';
  if (column === 'reflection') return lesson.reflection ?? '';
  if (column === 'original') return lesson.originalText ?? '';
  if (column === 'date') return lesson.date ? writeDate(lesson.date, data.year) : '';
  const said = lessonOf(data, lesson.id);
  if (column === 'who') return [writeWho(said), joinItems(said.also ?? [], ';')].filter(Boolean).join('; ');
  if (column === 'themes') return joinItems(said.themes ?? [], ',');
  return joinItems((said.from ?? []).map((w) => w.title), ';');
}

/** Names by id, for drawing many cells. */
export interface Names {
  year: number;
  people: Map<UUID, string>;
  themes: Map<UUID, string>;
  works: Map<UUID, string>;
}

export function namesIn(data: Pick<CommonplaceYear, 'year' | 'sources' | 'themes' | 'references'>): Names {
  return {
    year: data.year,
    people: new Map(data.sources.map((s) => [s.id, s.name])),
    themes: new Map(data.themes.map((t) => [t.id, t.name])),
    works: new Map(data.references.map((r) => [r.id, r.title])),
  };
}

/** A lesson's names, themes or books in one line, to be read rather than edited. */
export function showLinks(lesson: Lesson, column: 'who' | 'themes' | 'from', names: Names): string {
  const say = (ids: UUID[], from: Map<UUID, string>) => ids.flatMap((id) => from.get(id) ?? []);
  if (column === 'themes') return say(lesson.themeIds, names.themes).join(', ');
  if (column === 'from') return say(lesson.referenceIds, names.works).join(' · ');
  const slots = lesson.bodyAttributions;
  if (!slots?.some((s) => s.length > 0)) return say(lesson.sourceIds, names.people).join(', ');
  const placed = new Set(slots.flat());
  return [
    slots.map((s) => say(s, names.people).join(', ') || '?').join(' / '),
    ...say(lesson.sourceIds.filter((id) => !placed.has(id)), names.people),
  ].join(' · ');
}

export interface CellResult {
  data: CommonplaceYear;
  /** Why the cell was left as it was. */
  problem?: string;
}

/** Writes a text into one cell, read the way the column is written. */
export function setCell(data: CommonplaceYear, id: UUID, column: ColumnId, raw: string): CellResult {
  const lesson = data.lessons.find((l) => l.id === id);
  if (!lesson) return { data };
  const text = normalizeBreaks(raw).trim();
  const one = (update: (l: Lesson) => Lesson, year = data): CellResult => ({ data: updateLessons(year, [id], update) });
  switch (column) {
    case 'text':
      return one((l) => withBody(l, text));
    case 'title':
      return one((l) => withField(l, 'title', text.replace(/\s*\n\s*/g, ' ')));
    case 'reflection':
      return one((l) => withField(l, 'reflection', text));
    case 'original':
      return one((l) => withField(l, 'originalText', text));
    case 'date': {
      const date = text ? readDate(text, data.year, true) : undefined;
      if (date === null) return { data, problem: `“${text}” is not a date` };
      return one((l) => withField(l, 'date', date));
    }
    case 'number': {
      if (!text) return { data, problem: 'A lesson needs a number' };
      if (text === lesson.number) return { data };
      const holder = numberHolder(data, id, text);
      if (holder) return { data, problem: `${text} is another lesson` };
      const next = one((l) => ({ ...l, number: text })).data;
      const moved = next.lessons.find((l) => l.id === id)!;
      return { data: insertByNumber({ ...next, lessons: next.lessons.filter((l) => l.id !== id) }, [moved]) };
    }
    case 'themes': {
      const { data: year, ids } = ensureNamed(data, 'themes', splitItems(western(text), ','));
      return one((l) => ({ ...l, themeIds: ids }), year);
    }
    case 'from': {
      const { data: year, ids } = ensureNamed(data, 'references', readWorks(text, true).map((w) => w.title));
      return one((l) => ({ ...l, referenceIds: ids }), year);
    }
    case 'who': {
      const quotes = splitSynthesis(lesson.body).length;
      const read = readWho(text, quotes, () => true);
      let year = data;
      const link = (names: string[]) => {
        const made = ensureNamed(year, 'sources', names);
        year = made.data;
        return made.ids;
      };
      const slots = read.whoByQuote?.map(link);
      const all = slots ? [] : link(read.who ?? []);
      return { ...one((l) => withSlots(l, slots ?? [], all), year), ...(read.mismatch ? { problem: read.mismatch } : {}) };
    }
  }
}

/** Another lesson that has this number already. */
export function numberHolder(data: CommonplaceYear, id: UUID, typed: string): Lesson | undefined {
  return data.lessons.find((l) => l.id !== id && numberKey(l.number) === numberKey(typed));
}

/** Two lessons exchange their numbers, and their places. */
export function swapNumbers(data: CommonplaceYear, a: UUID, b: UUID): CommonplaceYear {
  const x = data.lessons.find((l) => l.id === a);
  const y = data.lessons.find((l) => l.id === b);
  if (!x || !y) return data;
  const at = new Date().toISOString();
  return {
    ...data,
    lessons: data.lessons.map((l) =>
      l === x ? { ...y, number: x.number, updatedAt: at } : l === y ? { ...x, number: y.number, updatedAt: at } : l,
    ),
  };
}

export interface Block {
  rows: UUID[];
  columns: ColumnId[];
}

export function clearBlock(data: CommonplaceYear, { rows, columns }: Block): CommonplaceYear {
  let year = data;
  for (const id of rows) for (const c of columns) if (c !== 'number') year = setCell(year, id, c, '').data;
  return tidyNames(data, year);
}

/** The first row's cells into all rows below; numbers count on. */
export function fillDown(data: CommonplaceYear, { rows, columns }: Block): CommonplaceYear {
  const first = data.lessons.find((l) => l.id === rows[0]);
  if (!first) return data;
  let year = data;
  for (const c of columns) {
    if (c === 'number') continue;
    const text = cellText(data, first, c);
    for (const id of rows.slice(1)) year = setCell(year, id, c, text).data;
  }
  return tidyNames(data, year);
}

// ---------------------------------------------------------------
// Copying
// ---------------------------------------------------------------

export interface Copied {
  text: string;
  html: string;
}

/** Cells for the clipboard: with tabs for text, as a table for spreadsheets. */
export function copyBlock(data: CommonplaceYear, { rows, columns }: Block, header: boolean): Copied {
  const byId = new Map(data.lessons.map((l) => [l.id, l]));
  const cells = rows.flatMap((id) => {
    const l = byId.get(id);
    return l ? [columns.map((c) => cellText(data, l, c))] : [];
  });
  if (header) cells.unshift(columns.map((c) => COLUMNS.find((x) => x.id === c)!.label));
  const wrap = (s: string) => (/[\t\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const safe = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>');
  return {
    text: cells.map((r) => r.map(wrap).join('\t')).join('\n'),
    html: `<table>${cells.map((r) => `<tr>${r.map((c) => `<td>${safe(c)}</td>`).join('')}</tr>`).join('')}</table>`,
  };
}

// ---------------------------------------------------------------
// Pasting
// ---------------------------------------------------------------

/** What the clipboard holds, as rows. */
export function readClipboard(text: string, table: string[][] | null, column: ColumnId): string[][] {
  if (table) return table;
  if (text.includes('\t')) return rowsFromText(text.replace(/\n$/, '')).map((r) => r.cells);
  const plain = normalizeBreaks(text).replace(/\n$/, '');
  return LONG.has(column) ? [[plain]] : plain.split('\n').map((l) => [l]);
}

/** Rows that carry lesson numbers are matched by them, never by where they are dropped. */
export function hasNumbers(rows: string[][], data: CommonplaceYear): boolean {
  if (rows.length === 0 || Math.max(...rows.map((r) => r.length)) < 2) return false;
  const { columns, header } = findColumns(rows, { year: data.year });
  if (header) return columns.includes('number');
  const at = columns.indexOf('number');
  return at >= 0 && rows.every((r) => LESSON_NUMBER.test((r[at] ?? '').trim()));
}

export interface Pasted {
  data: CommonplaceYear;
  cells: number;
  added: UUID[];
  /** Rows past the end that brought no text and so made no lesson. */
  homeless: number;
  problems: string[];
}

/**
 * Writes rows by position. One value fills every selected cell, one row every
 * selected row; anything larger is written once from the first cell over the
 * rows as they are shown. Rows past the last one become lessons if they bring
 * a text.
 */
export function pasteBlock(
  data: CommonplaceYear,
  values: string[][],
  selected: Block,
  shown: { rows: UUID[]; columns: ColumnId[] },
): Pasted {
  const single = values.length === 1 && values[0].length === 1;
  const row = shown.rows.indexOf(selected.rows[0]);
  const column = shown.columns.indexOf(selected.columns[0]);
  const problems = new Set<string>();
  let year = data;
  let cells = 0;
  const write = (id: UUID, c: ColumnId | undefined, value: string) => {
    if (!c) return;
    const result = setCell(year, id, c, value);
    if (result.problem) problems.add(result.problem);
    year = result.data;
    cells += 1;
  };
  if (single) {
    for (const id of selected.rows) for (const c of selected.columns) write(id, c, values[0][0]);
    return { data: tidyNames(data, year), cells, added: [], homeless: 0, problems: [...problems] };
  }
  const targets = values.length === 1 ? selected.rows.map((id) => [id, values[0]] as const) : [];
  const beyond: string[][] = [];
  if (targets.length === 0) {
    values.forEach((v, i) => {
      const id = row < 0 ? undefined : shown.rows[row + i];
      if (id) targets.push([id, v]);
      else beyond.push(v);
    });
  }
  for (const [id, v] of targets) v.forEach((value, i) => write(id, shown.columns[column + i], value));

  const text = shown.columns.indexOf('text');
  const added: UUID[] = [];
  let homeless = 0;
  for (const v of beyond) {
    if (!(v[text - column] ?? '').trim()) {
      homeless += 1;
      continue;
    }
    const lesson = createNewLesson(numberDispenser(year).next());
    year = { ...year, lessons: [...year.lessons, lesson] };
    added.push(lesson.id);
    v.forEach((value, i) => write(lesson.id, shown.columns[column + i], value));
  }
  return { data: tidyNames(data, year), cells, added, homeless, problems: [...problems] };
}

/**
 * Cells as lessons in our own text, for the Write page: a readable line can
 * be corrected, a row of tabs can't. An empty cell under a column that is
 * there empties the field, if the lesson has one.
 */
export function cellsToText(rows: string[][], data: CommonplaceYear): string | null {
  const list: Row[] = rows.map((cells, i) => ({ cells, lines: [i, i] }));
  if (!looksLikeCells(list)) return null;
  const known = new Map(data.lessons.map((l) => [numberKey(l.number), l]));
  const lessons = lessonsFromRows(list, { year: data.year });
  if (lessons.length === 0) return null;
  const LABEL = { who: 'Who', from: 'From', themes: 'Themes', date: 'Date', title: 'Title', reflection: 'Reflection', original: 'Original' } as const;
  return lessons
    .map((l) => {
      const lesson = l.number ? known.get(numberKey(l.number)) : undefined;
      const emptied = lesson
        ? (Object.keys(LABEL) as Array<keyof typeof LABEL>).filter(
            (f) => l.emptied.includes(f) && cellText(data, lesson, f === 'original' ? 'original' : f),
          )
        : [];
      return [writeLesson(l, data.year), ...emptied.map((f) => `${LABEL[f]}:`)].join('\n');
    })
    .join('\n\n');
}

export { isYes };
