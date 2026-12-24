/**
 * The year as cells: what stands in one, and what copying, pasting, filling
 * and clearing a block does to the lessons behind it.
 */
import { sourcesOfTheWhole, splitSynthesis } from './fragments';
import { joinItems, lostWords, writeAside, writeDate, writeLesson, writeWho } from './lesson-text';
import { compareNumbers, insertByNumber, numberDispenser, numberKey, numberWriter, readNumber } from './numbering';
import { ensureNamed, tidyNames, updateLessons, withBody, withField, withSlots } from './ops';
import { createNewLesson } from './data';
import { knownIn, lessonOf, type ReadLesson } from './reading';
import { findColumns, isLessonNumber, lessonsFromRows, rowsFromHtml, rowsFromText, looksLikeCells, type Column as Read, type Row } from './reading/cells';
import { readWho } from './reading/names';
import { isYes, normalizeBreaks, readDate, splitMarked, western } from './reading/text';
import type { CommonplaceYear, Lesson, UUID } from '../types/commonplace';

export type ColumnId = 'number' | 'text' | 'who' | 'themes' | 'from' | 'date' | 'title' | 'reflection' | 'original';

export interface Column {
  id: ColumnId;
  label: string;
  width: number;
  /** What it can do with on a tablet held upright. */
  least: number;
}

/** In the order they stand; the first six fit a pane of 800 pixels. The number's width grows with the text: see desk.css. */
export const COLUMNS: Column[] = [
  { id: 'number', label: 'Number', width: 78, least: 78 },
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
  if (column === 'who') return [writeWho(said), writeWho({ who: said.also })].filter(Boolean).join('; ');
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
  // The note says nothing about quotes without a name at the end; here they show that one is missing.
  const quotes = Math.max(slots.length, splitSynthesis(lesson.body).length);
  return [
    Array.from({ length: quotes }, (_, i) => say(slots[i] ?? [], names.people).join(', ') || '?').join(' / '),
    ...say(lesson.sourceIds.filter((id) => !placed.has(id)), names.people),
  ].join(' · ');
}

export interface CellResult {
  data: CommonplaceYear;
  /** Why the cell was left as it was. */
  problem?: string;
}

/**
 * Writes a text into one cell, read the way the column is written. `meant`
 * says which name is meant by one he typed; pasted names are taken as they are.
 */
export function setCell(data: CommonplaceYear, id: UUID, column: ColumnId, raw: string, meant = (name: string) => name): CellResult {
  const lesson = data.lessons.find((l) => l.id === id);
  if (!lesson) return { data };
  const text = normalizeBreaks(raw).trim();
  // What stands there already changes nothing, however it would be read.
  if (text === cellText(data, lesson, column).trim()) return { data };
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
      const { data: year, problems } = setNumbers(data, [[id, text]]);
      return { data: year, ...(problems.length > 0 ? { problem: problems[0] } : {}) };
    }
    case 'themes': {
      const { data: year, ids } = ensureNamed(data, 'themes', itemsIn(data.themes.map((t) => t.name), text, ',').map((x) => x.text));
      return one((l) => ({ ...l, themeIds: ids }), year);
    }
    case 'from': {
      const { data: year, ids } = ensureNamed(data, 'references', itemsIn(data.references.map((r) => r.title), text, ';').map((x) => x.text));
      return one((l) => ({ ...l, referenceIds: ids }), year);
    }
    case 'who': {
      const quotes = splitSynthesis(lesson.body).length;
      // A name written behind the question mark of a quote without one takes its place.
      const said = text.replace(/(^|\/\s*)[?؟]\s+(?=[^\s/])/g, '$1');
      const known = keepWhole(data.sources.map((s) => s.name), said, /[;؛/\\]/, '[;؛]\\s*|\\s/\\s+');
      const read = readWho(known, quotes, () => true);
      let year = data;
      const link = (names: string[]) => {
        const made = ensureNamed(year, 'sources', names.map(meant));
        year = made.data;
        return made.ids;
      };
      if (!read.whoByQuote) {
        const all = link(read.who ?? []);
        return { ...one((l) => withSlots(l, [], all), year), ...(read.mismatch ? { problem: read.mismatch } : {}) };
      }
      const slots = read.whoByQuote.map(link);
      const also = ofTheWhole(lesson, slots, text);
      slots.push(slots.pop()!.filter((x) => !also.includes(x)));
      return one((l) => withSlots(l, slots, also), year);
    }
  }
}

/** The Arabic comma or semicolon for ours, but not inside a name that stands in quotation marks. */
const oneSign = (text: string, arabic: string, ours: string) => text.replace(new RegExp(`"(?:[^"]|"")*"|${arabic}`, 'g'), (m) => (m === arabic ? ours : m));

/**
 * The names in a field, each for itself: a comma divides themes, a semicolon
 * people and books, ours or the Arabic one. A name that is here already stays
 * whole, also with such a sign in it, and so does one in quotation marks.
 */
export function itemsIn(names: string[], text: string, sign: ',' | ';'): Array<{ text: string; quoted: boolean }> {
  const arabic = sign === ',' ? '،' : '؛';
  const either = `[${sign}${arabic}]`;
  return splitMarked(oneSign(keepWhole(names, text, new RegExp(either), `${either}\\s*`), arabic, sign), sign);
}

/**
 * A name that is here already stays one, also with a sign in it that divides
 * names: "Latin/English proverb" is not two people. `between` is what stands
 * between two names; the longest is found first, for one may hold another.
 */
function keepWhole(names: string[], text: string, dividing: RegExp, between: string): string {
  let safe = text;
  for (const name of names.filter((n) => dividing.test(n)).sort((a, b) => b.length - a.length)) {
    const there = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[,،]/g, '[,،]').replace(/[;؛]/g, '[;؛]');
    safe = safe.replace(new RegExp(`(^|${between})${there}(?=\\s*(?:$|${between}))`, 'giu'), (_, before: string) => `${before}"${name.replace(/"/g, '""')}"`);
  }
  return safe;
}

/**
 * The people of the lesson as a whole. In the cell they stand behind the names
 * of the last quote, and correcting one of them leaves the others where they
 * were: as many as stood there last still do. Behind a `?` they are all of the
 * whole: nobody is known for the quote itself.
 */
function ofTheWhole(lesson: Lesson, slots: UUID[][], text: string): UUID[] {
  const last = slots[slots.length - 1];
  const bare = text.replace(/"(?:[^"]|"")*"/g, (m) => '_'.repeat(m.length));
  if (/^\s*\?\s*[;؛]/.test(bare.split(/\s[/\\]\s/).pop()!)) return last;
  const whole = lesson.bodyAttributions?.some((s) => s.length > 0) ? sourcesOfTheWhole(lesson) : [];
  if (whole.length === 0) return [];
  const own = lesson.bodyAttributions?.[slots.length - 1]?.length ?? 0;
  // Who is credited with another quote is not of the whole.
  const credited = slots.slice(0, -1).flat();
  return (last.length === own + whole.length ? last.slice(own) : last.filter((x) => whole.includes(x))).filter((x) => !credited.includes(x));
}

/** The number he means: 30 and ٣٠ are the thirtieth of this year, written the way its numbers are. Null for what is none. */
export function numberMeant(data: CommonplaceYear, typed: string): string | null {
  const text = western(typed).replace(/\s+/g, '').replace(/^#/, '');
  const n = readNumber(text);
  if (!n) return null;
  return n.prefix ? text : `${numberWriter(data)(n.index)}${n.suffix}`;
}

/**
 * New numbers for one lesson or for many at once. They are given out together,
 * so a whole column can move down by one. A number that another lesson keeps
 * is refused, and so is what is no number.
 */
function setNumbers(data: CommonplaceYear, wanted: Array<[UUID, string]>): { data: CommonplaceYear; problems: string[] } {
  const problems: string[] = [];
  const to = new Map<UUID, string>();
  const byId = new Map(data.lessons.map((l) => [l.id, l]));
  for (const [id, raw] of wanted) {
    const typed = raw.trim();
    const number = numberMeant(data, typed);
    if (byId.get(id)?.number === (number ?? typed)) continue;
    if (number) to.set(id, number);
    else problems.push(typed ? `“${typed}” is not a number` : 'A lesson needs a number');
  }
  // One that is refused keeps its number, which is then not free for the others.
  for (let settled = false; !settled; ) {
    const taken = new Set(data.lessons.filter((l) => !to.has(l.id)).map((l) => numberKey(l.number)));
    const clash = [...to].find(([, number]) => taken.has(numberKey(number)) || !taken.add(numberKey(number)));
    settled = !clash;
    if (!clash) continue;
    to.delete(clash[0]);
    problems.push(`${clash[1]} is another lesson`);
  }
  if (to.size === 0) return { data, problems };
  const at = new Date().toISOString();
  const moved = data.lessons
    .filter((l) => to.has(l.id))
    .map((l) => ({ ...l, number: to.get(l.id)!, updatedAt: at }))
    .sort((a, b) => compareNumbers(a.number, b.number));
  return { data: insertByNumber({ ...data, lessons: data.lessons.filter((l) => !to.has(l.id)) }, moved), problems };
}

/** Another lesson that has this number already. */
export function numberHolder(data: CommonplaceYear, id: UUID, typed: string): Lesson | undefined {
  const key = numberKey(numberMeant(data, typed) ?? typed);
  return data.lessons.find((l) => l.id !== id && numberKey(l.number) === key);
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
    if (c === 'who' || c === 'themes' || c === 'from') year = updateLessons(year, rows.slice(1), (l) => withLinksOf(first, l, c));
    else for (const id of rows.slice(1)) year = setCell(year, id, c, cellText(data, first, c)).data;
  }
  return tidyNames(data, year);
}

/** The very same people, themes or books: they are not looked up by their names, which may be written alike. */
function withLinksOf(first: Lesson, lesson: Lesson, column: 'who' | 'themes' | 'from'): Lesson {
  if (column === 'themes') return { ...lesson, themeIds: first.themeIds };
  if (column === 'from') return { ...lesson, referenceIds: first.referenceIds };
  // Names stand by their quotes where both have as many of them; else they are for the lesson as a whole.
  const slots = first.bodyAttributions?.length === splitSynthesis(lesson.body).length ? first.bodyAttributions : [];
  return withSlots(lesson, slots, slots.length > 0 ? sourcesOfTheWhole(first) : first.sourceIds);
}

// ---------------------------------------------------------------
// Copying
// ---------------------------------------------------------------

export interface Copied {
  text: string;
  html: string;
}

/** Without this Excel makes a row of its own out of every line in a cell. */
const ONE_CELL = '<style>br { mso-data-placement: same-cell; }</style>';

/**
 * Cells for the clipboard: with tabs for text, as a table for spreadsheets. The
 * table says which columns it holds, for when it comes back. A single cell is
 * its words as they stand: he may want them in a letter.
 */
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
  const ours = `data-commonplace-columns="${columns.join()}"`;
  if (cells.length === 1 && columns.length === 1) return { text: cells[0][0], html: `<span ${ours}>${safe(cells[0][0])}</span>` };
  return {
    text: cells.map((r) => r.map(wrap).join('\t')).join('\n'),
    html: `${ONE_CELL}<table ${ours}>${cells.map((r) => `<tr>${r.map((c) => `<td>${safe(c)}</td>`).join('')}</tr>`).join('')}</table>`,
  };
}

// ---------------------------------------------------------------
// Pasting
// ---------------------------------------------------------------

const LIST_MARK = /^\s*(?:\d{1,3}[.)]|[-*•▪·o◦●])\s+(?=\S)/;

/**
 * What the clipboard holds, as rows. A tab makes cells only where rows of them
 * stand under each other: behind a bullet or in front of a verse it is part of
 * the text, and the text goes whole into one cell. Names come one to a line.
 * With `prose` it is known to be a text, whatever tabs are in it.
 */
export function readClipboard(text: string, table: string[][] | null, column: ColumnId, prose = false): string[][] {
  if (table) return table;
  const rows = !prose && text.includes('\t') ? rowsFromText(text.replace(/\n$/, '')) : [];
  if (looksLikeCells(rows)) return rows.map((r) => r.cells);
  const plain = normalizeBreaks(text).replace(/\n+$/, '');
  if (LONG.has(column)) return [[plain]];
  // Between paragraphs stands an empty line. That is no cell, and empties none.
  const paragraphs = prose || !/\S[^\n]*\n[^\n]*\S/.test(plain);
  return plain.split('\n').filter((l) => !paragraphs || l.trim()).map((l) => [l.replace(LIST_MARK, '')]);
}

/**
 * A sheet puts a cell with a line break in quotation marks, and doubles those
 * inside. Marks that are his own, around a verse he copied, stay.
 */
export function bareCell(text: string, html: string): string {
  const m = /^"((?:[^"]|"")*)"\s*$/.exec(normalizeBreaks(text));
  if (!m || !/[\n\t]/.test(m[1])) return text;
  const fromSheet = /data-sheets|google-sheets|office:excel|Excel\.Sheet|LibreOffice/i.test(html);
  return fromSheet || m[1].includes('""') ? m[1].replace(/""/g, '"') : text;
}

/** What a paste brings: one text for one cell, or cells, and what stands above them. */
export interface Clip {
  text?: string;
  cells?: string[][];
  /** The names of the columns, when the cells bring them. */
  heading?: string[];
  /** The columns as we have them: where one of ours is not there, null. */
  columns?: Array<ColumnId | null>;
}

const OURS: Partial<Record<Read, ColumnId>> = { number: 'number', body: 'text', who: 'who', themes: 'themes', from: 'from', date: 'date', title: 'title', reflection: 'reflection', original: 'original' };

/** Reads a paste into the table. A page with a table in it is a text; only a table and nothing else is cells. */
export function readPaste(plain: string, html: string, column: ColumnId, data: CommonplaceYear): Clip {
  const doc = html.includes('<') ? new DOMParser().parseFromString(html, 'text/html') : null;
  const own = doc?.querySelector('[data-commonplace-columns]');
  if (own && !own.matches('table')) return { text: plain };
  const table = doc && isOnlyTable(doc) ? rowsFromHtml(html) : null;
  // A picture, or nothing: that empties no cell.
  if (!plain.trim() && (!table || doc!.querySelector('img'))) return {};
  // Word and web pages say what they copy: without a table in it, a tab only stands between two halves of a verse.
  const prose = !!doc && !doc.querySelector('table, pre, code') && !/monospace/i.test(html);
  const cells = readClipboard(bareCell(plain, html), table, column, prose);
  if (cells.length === 0) return {};
  if (cells.length === 1 && cells[0].length === 1) return { text: cells[0][0] };
  if (own) {
    const columns = own.getAttribute('data-commonplace-columns')!.split(',') as ColumnId[];
    const labels = columns.map((c) => COLUMNS.find((x) => x.id === c)?.label ?? '');
    // A column alone goes where it is dropped, like any other.
    if (columns.length > 1) return { cells: cells[0].join() === labels.join() ? cells.slice(1) : cells, heading: labels, columns };
  }
  const { header, columns } = findColumns(cells, knownIn(data));
  if (!header || columns.filter(Boolean).length < 2) return { cells };
  return { cells: cells.slice(1), heading: cells[0], columns: columns.map((c) => (c && OURS[c]) ?? null) };
}

function isOnlyTable(doc: Document): boolean {
  if (doc.querySelectorAll('table').length !== 1) return false;
  const rest = doc.body.cloneNode(true) as HTMLElement;
  rest.querySelectorAll('table, style, script, title').forEach((el) => el.remove());
  return !rest.textContent?.trim();
}

/** A cell that says exactly what the lesson's own says means the same: "A / B; C" leaves open who said the last one. */
function withOwnNames(read: ReadLesson, lesson: Lesson, cells: string[], data: CommonplaceYear): ReadLesson {
  const own = lessonOf(data, lesson.id);
  if (!own.also || !cells.some((c) => c.trim() === cellText(data, lesson, 'who').trim())) return read;
  const { who, whoByQuote, also, ...rest } = read;
  void [who, whoByQuote, also];
  return { ...rest, ...(own.who ? { who: own.who } : {}), ...(own.whoByQuote ? { whoByQuote: own.whoByQuote } : {}), also: own.also };
}

/** Rows that carry lesson numbers are matched by them, never by where they are dropped. */
export function hasNumbers(rows: string[][], data: CommonplaceYear): boolean {
  if (rows.length === 0 || Math.max(...rows.map((r) => r.length)) < 2) return false;
  const known = knownIn(data);
  const { columns, header } = findColumns(rows, known);
  if (header) return columns.includes('number');
  const at = columns.indexOf('number');
  return at >= 0 && rows.every((r) => isLessonNumber(r[at] ?? '', known));
}

export interface Pasted {
  data: CommonplaceYear;
  /** Cells that were written. */
  cells: number;
  added: UUID[];
  /** Rows past the end that brought no text and so made no lesson. */
  homeless: number;
  /** Cells with something in them, but no column here to put it in. */
  noPlace: number;
  /** Cells that were left as they were, and why. */
  refused: number;
  problems: string[];
  /** Columns that were filled and are not shown. */
  unseen: ColumnId[];
}

/**
 * Writes rows by position. One value fills every selected cell, one row every
 * selected row; anything larger is written once from the first cell over the
 * rows as they are shown. Rows past the last one become lessons if they bring
 * a text. Cells that come with the names of their columns (`named`) go there,
 * whatever stands under them.
 */
export function pasteBlock(
  data: CommonplaceYear,
  values: string[][],
  selected: Block,
  shown: { rows: UUID[]; columns: ColumnId[] },
  named: Array<ColumnId | null> | null = null,
): Pasted {
  const single = !named && values.length === 1 && values[0].length === 1;
  const row = shown.rows.indexOf(selected.rows[0]);
  const first = shown.columns.indexOf(selected.columns[0]);
  const columnAt = (i: number) => (named ? named[i] : shown.columns[first + i]) ?? null;
  const problems: string[] = [];
  const numbers: Array<[UUID, string]> = [];
  const unseen = new Set<ColumnId>();
  let year = data;
  let [cells, refused, noPlace, homeless] = [0, 0, 0, 0];
  const write = (id: UUID, c: ColumnId | null, value: string) => {
    if (!c) {
      if (value.trim()) noPlace += 1;
      return;
    }
    if (c === 'number') {
      numbers.push([id, value]);
      return;
    }
    const result = setCell(year, id, c, value);
    if (result.problem) problems.push(result.problem);
    if (result.problem && result.data === year) refused += 1;
    else cells += 1;
    if (value.trim() && !shown.columns.includes(c)) unseen.add(c);
    year = result.data;
  };
  const writeRow = (id: UUID, v: string[]) => {
    // The text before the names: they are shared out among its quotes.
    const isText = (i: number) => Number(columnAt(i) === 'text');
    for (const i of v.map((_, k) => k).sort((a, b) => isText(b) - isText(a))) write(id, columnAt(i), v[i]);
  };
  const added: UUID[] = [];
  if (single) for (const id of selected.rows) for (const c of selected.columns) write(id, c, values[0][0]);
  else if (values.length === 1 && selected.rows.length > 0) for (const id of selected.rows) writeRow(id, values[0]);
  else {
    const text = named ? named.indexOf('text') : shown.columns.indexOf('text') - first;
    values.forEach((v, i) => {
      const id = row < 0 ? undefined : shown.rows[row + i];
      if (id) writeRow(id, v);
      else if (!(v[text] ?? '').trim()) homeless += 1;
      else {
        const lesson = createNewLesson(numberDispenser(year).next());
        year = { ...year, lessons: [...year.lessons, lesson] };
        added.push(lesson.id);
        writeRow(lesson.id, v);
      }
    });
  }
  if (numbers.length > 0) {
    const result = setNumbers(year, numbers);
    year = result.data;
    problems.push(...result.problems);
    refused += result.problems.length;
    cells += numbers.length - result.problems.length;
  }
  return { data: tidyNames(data, year), cells, added, homeless, noPlace, refused, problems: [...new Set(problems)], unseen: [...unseen] };
}

/**
 * Cells as lessons in our own text, for the Write page: a readable line can
 * be corrected, a row of tabs can't. An empty cell under a column that is
 * there empties the field, if the lesson has one. `sure`: these are cells, also
 * when most of them are empty.
 */
export function cellsToText(rows: string[][], data: CommonplaceYear, sure = false): string | null {
  const list: Row[] = rows.map((cells, i) => ({ cells, lines: [i, i] }));
  if (!sure && !looksLikeCells(list)) return null;
  const known = new Map(data.lessons.map((l) => [numberKey(l.number), l]));
  const lessons = lessonsFromRows(list, knownIn(data));
  if (lessons.length === 0) return null;
  const LABEL = { who: 'Who', from: 'From', themes: 'Themes', date: 'Date', title: 'Title', reflection: 'Reflection', original: 'Original' } as const;
  return lessons
    .map((read) => {
      const lesson = read.number ? known.get(numberKey(read.number)) : undefined;
      const l = lesson ? withOwnNames(read, lesson, rows[read.lines[0]], data) : read;
      const emptied = lesson
        ? (Object.keys(LABEL) as Array<keyof typeof LABEL>).filter(
            (f) => l.emptied.includes(f) && cellText(data, lesson, f === 'original' ? 'original' : f),
          )
        : [];
      // What could not be read is said on the page, under its lesson.
      return [writeLesson(l, data.year), ...emptied.map((f) => `${LABEL[f]}:`), ...lostWords(l).map(writeAside)].join('\n');
    })
    .join('\n\n');
}

export { isYes };
