/**
 * Cells copied from Excel or Google Sheets, as text with tabs or as an HTML
 * table, and tables with bars from a chat.
 */
import { splitSynthesis } from '../fragments';
import { readWho } from './names';
import { isYes, normalizeBreaks, readDate, splitItems, western } from './text';
import type { Field, ReadLesson, ReadOptions } from './types';

export interface Row {
  cells: string[];
  /** First and last line of the text it came from. */
  lines: [number, number];
}

/**
 * Text with tabs as rows. A spreadsheet puts quotation marks around a cell
 * only when it holds a line break or a tab; any other marks are the text's own.
 */
export function rowsFromText(text: string): Row[] {
  const s = normalizeBreaks(text);
  const rows: Row[] = [];
  let cells: string[] = [];
  let line = 0;
  let first = 0;
  let i = 0;
  const end = () => {
    rows.push({ cells, lines: [first, line] });
    cells = [];
  };
  for (;;) {
    const wrapped = s[i] === '"' ? /^"((?:[^"]|"")*)"(?=\t|\n|$)/.exec(s.slice(i)) : null;
    if (wrapped && /[\t\n]/.test(wrapped[1])) {
      cells.push(wrapped[1].replace(/""/g, '"'));
      line += wrapped[1].split('\n').length - 1;
      i += wrapped[0].length;
    } else {
      const stop = s.slice(i).search(/[\t\n]/);
      const next = stop < 0 ? s.length : i + stop;
      cells.push(s.slice(i, next));
      i = next;
    }
    if (i >= s.length) {
      end();
      break;
    }
    if (s[i] === '\n') {
      end();
      line += 1;
      first = line;
    }
    i += 1;
  }
  return rows.filter((r) => r.cells.some((c) => c.trim()));
}

/** The first table of copied HTML, or null when it holds none. */
export function rowsFromHtml(html: string): string[][] | null {
  if (!/<table/i.test(html)) return null;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const table = doc.querySelector('table');
  if (!table) return null;
  const rows = [...table.querySelectorAll('tr')].map((tr) =>
    [...tr.querySelectorAll('td, th')].map((cell) => {
      cell.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
      return (cell.textContent ?? '').replace(/[\u{a0}]/gu, ' ').trim();
    }),
  );
  return rows.some((r) => r.length > 0) ? rows : null;
}

const BAR_ROW = /^\s*\|(.*)\|\s*$/;
const BAR_RULE = /^\s*\|[\s:|-]+\|\s*$/;

/** A table drawn with bars. */
export function rowsFromBars(lines: string[]): Row[] | null {
  if (!lines.some((l) => BAR_RULE.test(l))) return null;
  return lines.flatMap((l, n) => {
    const m = BAR_RULE.test(l) ? null : BAR_ROW.exec(l);
    return m ? [{ cells: m[1].split('|').map((c) => c.trim()), lines: [n, n] as [number, number] }] : [];
  });
}

/** Tabs that only indent, or follow a bullet or a number, make no table. */
export function looksLikeCells(rows: Row[]): boolean {
  const filled = (r: Row) =>
    r.cells.filter((c, i) => c.trim() && !(i === 0 && /^\s*(?:\d{1,3}[.)]|[-*•▪·o])\s*$/.test(c))).length;
  return rows.length > 0 && rows.filter((r) => filled(r) >= 2).length >= rows.length * 0.8;
}

export type Column = 'number' | 'language' | Exclude<Field, 'body'> | 'body';

/** Column names: ours, those of the plugin's exports, and other people's. */
const COLUMN_NAMES: Array<[Column, RegExp]> = [
  ['number', /^(#|no\.?|nr\.?|number)$/i],
  ['title', /^title$/i],
  ['date', /^(date|day)$/i],
  ['important', /^(important|star|starred|★)$/i],
  ['who', /^(who|authors?|sources?|name|said by|book author)$/i],
  ['themes', /^(themes?|tags?)$/i],
  ['from', /^(from|books?|work|references?|book title)$/i],
  ['original', /^original$/i],
  ['language', /^(language|original ?language)$/i],
  ['body', /^(text|quote|body|highlight|lesson)$/i],
  ['reflection', /^(reflection|notes?|thoughts?)$/i],
  ['links', /^(see also|linked ?lessons)$/i],
  ['shareable', /^(shareable|visibility)$/i],
];

export function columnNamed(name: string): Column | null {
  return COLUMN_NAMES.find(([, pattern]) => pattern.test(name.trim()))?.[0] ?? null;
}

export const LESSON_NUMBER = /^(?:\d{4}|\d{2})\s*[#.]\s*\d{1,4}(?:[a-z]|-\d+)?$/i;

/** What each column holds: from its name, else from what stands in it. */
export function findColumns(rows: string[][], options: ReadOptions): { columns: Array<Column | null>; header: boolean } {
  const named = rows[0].map(columnNamed);
  if (named.includes('body') || (named.includes('number') && named.filter(Boolean).length >= 2)) {
    return { columns: named, header: true };
  }
  const width = Math.max(...rows.map((r) => r.length));
  const values = (c: number) => rows.map((r) => (r[c] ?? '').trim()).filter(Boolean);
  const mostly = (c: number, test: (v: string) => boolean) => {
    const v = values(c);
    return v.length > 0 && v.filter(test).length >= v.length * 0.6;
  };
  const columns: Array<Column | null> = Array.from({ length: width }, (_, c) =>
    mostly(c, (v) => LESSON_NUMBER.test(v)) ? 'number' : mostly(c, (v) => !!readDate(v, options.year)) ? 'date' : null,
  );
  const size = (c: number) => values(c).reduce((sum, v) => sum + v.length, 0);
  const free = columns.map((_, c) => c).filter((c) => !columns[c] && values(c).length > 0);
  const longest = [...free].sort((a, b) => size(b) - size(a))[0];
  if (longest !== undefined) columns[longest] = 'body';
  for (const c of free.filter((x) => x !== longest)) {
    const role = (['who', 'from', 'themes'] as const).find((r) => !columns.includes(r));
    if (role) columns[c] = role;
  }
  return { columns, header: false };
}

/** Rows as lessons. An empty cell under a column that is there means "empty". */
export function lessonsFromRows(rows: Row[], options: ReadOptions): ReadLesson[] {
  if (rows.length === 0) return [];
  const { columns, header } = findColumns(rows.map((r) => r.cells), options);
  return rows.slice(header ? 1 : 0).flatMap((row) => {
    const lesson = lessonFromCells(row.cells, columns, header, options);
    return lesson ? [{ ...lesson, lines: row.lines }] : [];
  });
}

function lessonFromCells(
  cells: string[],
  columns: Array<Column | null>,
  header: boolean,
  options: ReadOptions,
): ReadLesson | null {
  const out: ReadLesson = { body: '', emptied: [], guessed: [], checks: [], lines: [0, 0] };
  const value = (column: Column) => {
    const at = columns.indexOf(column);
    return at < 0 ? null : (cells[at] ?? '').trim();
  };
  out.body = (value('body') ?? '').split('\n').map((l) => l.trim()).join('\n').trim();
  const number = value('number');
  if (number) out.number = number;
  const take = (field: Field, set: (text: string) => void) => {
    const text = value(field as Column);
    if (text === null) return;
    if (text) set(text);
    else if (header) out.emptied.push(field);
  };
  take('title', (t) => (out.title = t));
  take('important', (t) => (out.important = isYes(t)));
  take('who', (t) => {
    // With a column for the work, a comma belongs to the name.
    const known = columns.includes('from') ? () => true : options.isKnown;
    const read = readWho(t, splitSynthesis(out.body).length, known);
    if (read.whoByQuote) out.whoByQuote = read.whoByQuote;
    else out.who = read.who;
    if (read.from.length > 0) out.from = read.from;
    if (read.mismatch) out.checks.push(read.mismatch);
  });
  take('from', (t) => (out.from = t.split(/\s+\/\s+/).flatMap((x) => splitItems(x, ';')).map((title) => ({ title }))));
  take('themes', (t) => (out.themes = splitItems(western(t), ',')));
  take('date', (t) => {
    const date = readDate(t.replace(/T.*$/, ''), options.year, true);
    if (date) out.date = date;
    else out.checks.push(`“${t}” is not a date`);
  });
  take('reflection', (t) => (out.reflection = t));
  take('original', (t) => (out.original = t));
  take('links', (t) => (out.links = splitItems(western(t), ',')));
  take('shareable', (t) => (out.shareable = isYes(t)));
  const language = value('language');
  if (language && out.original) out.language = language;
  return out.body || out.title || out.original || (out.number && header) ? out : null;
}
