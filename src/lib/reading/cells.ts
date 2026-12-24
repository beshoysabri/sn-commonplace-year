/**
 * Cells copied from Excel or Google Sheets, as text with tabs or as an HTML
 * table, and tables with bars from a chat.
 */
import { splitSynthesis } from '../fragments';
import { readDate, writesMonthFirst } from './dates';
import { quotesOf } from './lesson';
import { inlineName, isArabicName, isHomely, isOnlyName, readWho } from './names';
import { readNumberLine } from './numbers';
import { isArabic, isEscaped, isYes, normalizeBreaks, SENTENCE_END, splitItems, splitThemes, unmark, western, words } from './text';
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

// ---------------------------------------------------------------
// Copied HTML
// ---------------------------------------------------------------

/**
 * The cells of copied HTML, or null when the piece holds anything besides one
 * table: a page with a table in it is a text, and its plain text has all of it.
 */
export function rowsFromHtml(html: string): string[][] | null {
  if (!/<table/i.test(html)) return null;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('style, script, title, noscript, template').forEach((el) => el.remove());
  const tables = doc.querySelectorAll('table');
  if (tables.length !== 1) return null;
  const table = tables[0];
  const rows = cellsOf(table);
  table.querySelectorAll('tr').forEach((tr) => tr.remove());
  if (/[^\s\u{a0}\u{200b}\u{feff}]/u.test(doc.body.textContent ?? '')) return null;
  // Pages with poems draw the two halves of a line as cells; what comes out of a sheet, or was copied here, is cells.
  if (!FROM_A_SHEET.test(html) && isPoem(rows.map((cells, i) => ({ cells, lines: [i, i] })))) return null;
  return rows.some((r) => r.length > 0) ? rows : null;
}
const FROM_A_SHEET = /data-commonplace-columns|google-sheets|data-sheets|office:excel|Excel\.Sheet/i;

/** Rows of a table. A merged cell takes up the places it covers, and says for every row beside it what it says. */
function cellsOf(table: HTMLTableElement): string[][] {
  // What we copied ourselves is written exactly; elsewhere white space is only white space.
  const exact = table.hasAttribute('data-commonplace-columns');
  const trs = [...table.rows].filter((tr) => !/display:\s*none/i.test(tr.getAttribute('style') ?? ''));
  const grid: string[][] = trs.map(() => []);
  trs.forEach((tr, r) => {
    let c = 0;
    for (const cell of tr.cells) {
      while (grid[r][c] !== undefined) c += 1;
      const text = textOf(cell, exact);
      const down = Math.min(cell.rowSpan || trs.length, trs.length - r);
      for (let i = 0; i < down; i++) {
        for (let k = 0; k < cell.colSpan; k++) grid[r + i][c + k] = k === 0 ? text : '';
      }
      c += cell.colSpan;
    }
  });
  return grid.map((row) => Array.from(row, (cell) => cell ?? ''));
}

const STARTS_LINE = /^(?:P|DIV|LI|UL|OL|DL|DT|DD|H[1-6]|BLOCKQUOTE|PRE|SECTION|ARTICLE|TR)$/;

/**
 * The text of a cell as a browser shows it: a line end in the source is a
 * space (Excel breaks its source at 80 characters), `<br>` and a paragraph
 * start a line.
 */
function textOf(cell: Element, exact: boolean): string {
  const lines = [''];
  const write = (s: string) => {
    if (lines[lines.length - 1] || s.trim() || /\u{a0}/u.test(s)) lines[lines.length - 1] += lines[lines.length - 1] ? s : s.replace(/^ +/, '');
  };
  const startLine = () => {
    if (lines[lines.length - 1]) lines.push('');
  };
  const walk = (node: Node, kept: boolean) => {
    node.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        const s = child.nodeValue ?? '';
        if (exact) lines[lines.length - 1] += s;
        else if (kept) s.split('\n').forEach((part, i) => {
          if (i > 0) lines.push('');
          lines[lines.length - 1] += part;
        });
        else write(s.replace(/[ \t\r\n\f]+/g, ' '));
      } else if (child.nodeName === 'BR') lines.push('');
      else if (STARTS_LINE.test(child.nodeName)) {
        startLine();
        walk(child, kept || child.nodeName === 'PRE');
        startLine();
      } else walk(child, kept);
    });
  };
  walk(cell, false);
  return lines.map((l) => l.replace(/\u{a0}/gu, ' ').trimEnd()).join('\n').trim();
}

// ---------------------------------------------------------------
// Tables in a text
// ---------------------------------------------------------------

/** Only the mark of a list: "1.", "•", "o". What follows it behind a tab is its item, not a cell. */
const ONLY_MARK = /^\s*(?:[([]?[\d٠-٩]{1,3}[.)\]:/-]|[-*•▪▫◦‣⁃·+–●○■□►➢✓o§])\s*$/;
const filled = (r: Row) => {
  const cells = r.cells.filter((c) => c.trim());
  // A Mac puts a tab in front of the mark as well.
  return ONLY_MARK.test(cells[0] ?? '') ? cells.length - 1 : cells.length;
};

/**
 * A poem copied from a page has a tab between the halves of its lines: "على
 * قدر أهل العزم تأتي العزائم ⇥ وتأتي على قدر الكرام المكارم". Beside a text, a
 * column of names is shorter, and it holds names.
 */
function isPoem(rows: Row[]): boolean {
  const halves = rows.map((r) => r.cells.map((c) => c.trim()).filter(Boolean));
  const isHalf = (s: string) => isArabic(s) && words(s).length > 2 && words(s).length < 10 && !SENTENCE_END.test(s);
  if (halves.length === 0 || !halves.every((h) => h.length === 2 && h.every(isHalf))) return false;
  const lengths = halves.flat().map((s) => s.length);
  return Math.min(...lengths) * 2.5 >= Math.max(...lengths) && halves.filter((h) => h.some(isArabicName)).length <= halves.length / 3;
}

/** Tabs that only indent, follow a bullet or a number, or divide the lines of a poem make no table. */
export function looksLikeCells(rows: Row[]): boolean {
  return rows.length > 0 && rows.filter((r) => filled(r) >= 2).length >= rows.length * 0.8 && !isPoem(rows);
}

export interface Table {
  rows: Row[];
  /** Its lines on the page: from the first to the one behind the last. */
  from: number;
  to: number;
}

/** The tables on a page, drawn with bars or with tabs, between whatever else stands there. */
export function findTables(lines: string[], options: ReadOptions): Table[] {
  if (options.split === 'cells') {
    const rows = rowsFromText(lines.join('\n'));
    if (looksLikeCells(rows)) return [{ rows, from: 0, to: lines.length }];
  }
  return [...commaTables(lines, options), ...barTables(lines, options), ...tabTables(lines, options)].sort((a, b) => a.from - b.from);
}

/** "Quote,Author,Book" */
function isTop(line: string, sign: ',' | ';'): boolean {
  const names = line.includes(sign) ? fieldsOf(line, sign) : [];
  return names.length > 1 && isHeader(names) && names.every((c) => /^[\p{L}\p{N} _#-]{1,30}$/u.test(c));
}

/** A sheet saved as text: a first line of names of columns, commas or semicolons between them, and rows with as many. */
function commaTables(lines: string[], options: ReadOptions): Table[] {
  for (const sign of [',', ';'] as const) {
    const from = lines.findIndex((l) => isTop(l, sign) && !isHead(l, options));
    if (from < 0) continue;
    const rows: Row[] = [];
    let to = from;
    while (lines[to]?.trim()) {
      // A line break inside quotation marks belongs to its field.
      let end = to;
      let text = lines[to];
      while ((text.match(/"/g) ?? []).length % 2 === 1 && end + 1 < lines.length) text += `\n${lines[++end]}`;
      const cells = fieldsOf(text, sign);
      if (rows.length > 0 && cells.length !== rows[0].cells.length) break;
      rows.push({ cells, lines: [to, end] });
      to = end + 1;
    }
    if (rows.length > 1) return [{ from, to, rows }];
  }
  return [];
}

/** `"Festina lente, always.",Augustus,`: quotation marks hold a field together. */
function fieldsOf(line: string, sign: ',' | ';'): string[] {
  const out: string[] = [];
  const field = new RegExp(`\\s*(?:"((?:[^"]|"")*)"\\s*(?=${sign}|$)|([^${sign}]*))(${sign}|$)`, 'y');
  while (field.lastIndex <= line.length) {
    const m = field.exec(line);
    if (!m) break;
    out.push((m[1]?.replace(/""/g, '"') ?? m[2]).trim());
    if (!m[3]) break;
  }
  return out;
}

/** A line of a text that would be taken for the first one of a table. */
export const beginsTable = (line: string) => /\s\|\s/.test(line) || ([',', ';'] as const).some((sign) => isTop(line, sign));

const BAR_ROW = /^\s*\|(.*)\|\s*$/;
const BAR_RULE = /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?\s*$|^\s*\|\s*:?-{2,}:?\s*\|\s*$/;
const isBar = (s: string) => BAR_ROW.test(s) || BAR_RULE.test(s);

function barTables(lines: string[], options: ReadOptions): Table[] {
  const out: Table[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (isEscaped(lines[i])) continue;
    // Without bars at its ends, only the line of dashes tells a table from a text,
    // and so do several lines with as many bars each. Under the number of a lesson they are its text.
    const bars = (s: string | undefined) => (s && !BAR_RULE.test(s) && !isEscaped(s) ? s.split(/\s\|\s/).length : 0);
    const alike = bars(lines[i]) > 1 && bars(lines[i + 1]) === bars(lines[i]) && !isBar(lines[i]) && !insideLesson(lines, i, options);
    const open = !isBar(lines[i]) && lines[i].includes('|') && (alike || BAR_RULE.test(lines[i + 1] ?? ''));
    if (!open && !isBar(lines[i])) continue;
    let to = i;
    while (to < lines.length && (isBar(lines[to]) || (open && lines[to].includes('|')))) to += 1;
    const block = lines.slice(i, to);
    const rows = block.flatMap((l, k) => (BAR_RULE.test(l) ? [] : [{ cells: barCells(l), lines: [i + k, i + k] as [number, number] }]));
    const table = block.some((l) => BAR_RULE.test(l)) || (rows.length > 1 && rows.every((r) => r.cells.length === rows[0].cells.length && r.cells.length > 1));
    if (table && rows.length > 0) out.push({ rows, from: i, to });
    i = Math.max(i, to - 1);
  }
  return out;
}

/** Stands for "\|", a bar inside a cell, while the others are looked for. */
const INNER_BAR = '\u{e002}';
const barCells = (line: string) =>
  line
    .trim()
    .replace(/\\\|/g, INNER_BAR)
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((c) => unmark(c.split(INNER_BAR).join('|').split(/<br\s*\/?>/i).map((s) => s.trim()).join('\n').trim()));

function tabTables(lines: string[], options: ReadOptions): Table[] {
  if (!lines.some((l) => l.includes('\t'))) return [];
  const rows = rowsFromText(lines.join('\n'));
  const isRow = (r: Row | undefined) => !!r && r.cells.length > 1 && !isEscaped(r.cells[0]) && filled(r) >= 2 && !isHead(r.cells.join('\t'), options);
  const follows = (a: Row, b: Row | undefined) => !!b && b.lines[0] === a.lines[1] + 1;
  // Below a row, one with empty cells is a row too; below a header even one that lost them, unless it has a name of its own.
  const goesOn = (r: Row, headed: boolean) => (r.cells.length > 1 && !!r.cells[0].trim() && !ONLY_MARK.test(r.cells[0])) || (headed && r.cells.length === 1 && !inlineName(r.cells[0]));
  const runs: Row[][] = [];
  for (let i = 0; i < rows.length; i++) {
    if (!isRow(rows[i])) continue;
    const run = [rows[i]];
    // A row with one cell belongs to the table when it stands between two others.
    const headed = isHeader(rows[i].cells);
    while (follows(rows[i], rows[i + 1]) && (isRow(rows[i + 1]) || goesOn(rows[i + 1], headed) || (follows(rows[i + 1], rows[i + 2]) && isRow(rows[i + 2])))) {
      i += 1;
      run.push(rows[i]);
    }
    if (run.length === 1 && !headed && !saysWhat(run[0].cells, options)) continue;
    const last = runs[runs.length - 1];
    const between = last ? lines.slice(last[last.length - 1].lines[1] + 1, run[0].lines[0]) : [];
    // An empty row in the middle of a table does not begin another one.
    if (last && between.every((l) => !l.trim()) && !isHeader(run[0].cells) && widest(last) === widest(run)) last.push(...run);
    else runs.push(run);
  }
  return runs
    .filter((run) => {
      const [from, to] = [run[0].lines[0], run[run.length - 1].lines[1]];
      if (isHeader(run[0].cells) && run.length > 1) return true;
      if (insideLesson(lines, from, options) || isPoem(run)) return false;
      return run.length > 1 || (!lines[from - 1]?.trim() && !lines[to + 1]?.trim());
    })
    .map((run) => ({ rows: run, from: run[0].lines[0], to: run[run.length - 1].lines[1] + 1 }));
}

const widest = (rows: Row[]) => Math.max(...rows.map((r) => r.cells.length));

/** One line with a tab in it is a row when one of its cells is a number, a day, or could be a name or a theme beside a text. */
function saysWhat(row: string[], options: ReadOptions): boolean {
  const cells = row.map((c) => c.trim()).filter(Boolean);
  const long = Math.max(...cells.map((c) => words(c).length));
  return cells.length > 2 || cells.some((c) => isLessonNumber(c, options) || readDate(c, options.year) !== null || isOnlyName(c) || isHomely(c) || !!options.isKnown?.(c) || !!options.isTheme?.(c) || !!options.isWork?.(c) || (isArabic(c) && words(c).length < 4 && long > words(c).length));
}

/** The first line of a lesson: its number, alone or with a title, which may hold a tab. A number alone in a cell begins a row. */
function isHead(line: string, { ownNumber }: ReadOptions): boolean {
  const number = readNumberLine(line.split('\t')[0], ownNumber);
  return !!number && (!line.includes('\t') || !!number.head);
}

/** Right under the number of a lesson, without a blank line between, stands its text. */
function insideLesson(lines: string[], from: number, options: ReadOptions): boolean {
  for (let i = from; i >= 0 && lines[i].trim(); i--) if (isHead(lines[i], options)) return true;
  return false;
}

// ---------------------------------------------------------------
// Columns
// ---------------------------------------------------------------

export type Column = 'number' | 'language' | Exclude<Field, 'body'> | 'body';

/** Column names: ours, those of the plugin's exports, and other people's. */
const COLUMN_NAMES: Array<[Column, RegExp]> = [
  ['number', /^(#|no\.?|nr\.?|numbers?|الرقم|م)$/i],
  ['title', /^(titles?|heading|العنوان)$/i],
  ['date', /^(dates?|day|added|highlighted at|التاريخ|اليوم)$/i],
  ['important', /^(important|stars?|starred|★|favou?rite)$/i],
  ['who', /^(who|authors?|sources?|names?|said by|by|person|people|speaker|book author|القائل|المؤلف|الكاتب|الاسم)$/i],
  ['themes', /^(themes?|tags?|topics?|subjects?|keywords?|الموضوع|المواضيع|الوسوم)$/i],
  ['from', /^(from|books?|works?|references?|book title|الكتاب|المصدر|المرجع)$/i],
  ['original', /^(original|original text|الأصل|النص الأصلي)$/i],
  ['language', /^(language|original ?language|اللغة)$/i],
  ['body', /^(texts?|quotes?|quotations?|body|highlights?|lessons?|sayings?|النص|الاقتباس|المقولة|القول|الدرس)$/i],
  ['reflection', /^((?:my )?(?:reflections?|notes?|thoughts?|comments?)|annotation|ملاحظات|ملاحظة|تأمل|خواطر|تعليق)$/i],
  ['links', /^(see also|linked ?lessons)$/i],
  ['shareable', /^(shareable|visibility)$/i],
];
/** What our own file says for itself. */
const OURS = /^(created ?at|updated ?at)$/i;
/** "Arabic" beside "Quote" is the text it came in. */
const LANGUAGE =
  /^(arabic|latin|greek|hebrew|aramaic|coptic|persian|turkish|french|german|spanish|italian|portuguese|dutch|russian|chinese|japanese|english|عربي|العربية|الإنجليزية)(?: (?:text|original|version))?$/i;

function columnNamed(name: string): Column | null {
  return COLUMN_NAMES.find(([, pattern]) => pattern.test(name.trim()))?.[0] ?? null;
}

const LESSON_NUMBER = /^(?:(?:\d{4}|\d{2})\s*#|20\d\d\s*\.)\s*\d{1,4}(?:[a-z]|-\d+)?$/i;
/** A cell with nothing but the number of a lesson, in the common ways or as this year writes its own. */
export function isLessonNumber(cell: string, { ownNumber }: ReadOptions): boolean {
  const s = cell.trim();
  return LESSON_NUMBER.test(western(s)) || ownNumber?.(s)?.head === '';
}

export interface Columns {
  columns: Array<Column | null>;
  header: boolean;
  /** Columns that were recognised by nothing but their looks. */
  guessed: Column[];
}

/** Only a lesson has these: its number, or the moment it was written down. */
const VALUE = /^\d{4}-\d\d-\d\dT\d\d:\d\d/;

/** A row that holds nothing but names of columns. */
function isHeader(row: string[]): boolean {
  const cells = row.map((c) => c.trim()).filter(Boolean);
  // "26#25 … no … shareable" is a short lesson, though two of its cells could name a column.
  if (cells.some((c) => LESSON_NUMBER.test(western(c)) || VALUE.test(c))) return false;
  const named = cells.map((c) => columnNamed(c) ?? (LANGUAGE.test(c) ? 'original' : null));
  const known = named.filter(Boolean).length;
  if (named.includes('body') && known > 1) return true;
  if (named.includes('body') && cells.every((c) => words(c).length <= 3)) return true;
  return known >= 2 && (named.includes('number') || known >= cells.length * 0.6) && cells.every((c) => words(c).length <= 4);
}

/** What each column holds: from its name, else from what stands in it. */
export function findColumns(rows: string[][], options: ReadOptions): Columns {
  if (isHeader(rows[0])) return { columns: fromNames(rows[0]), header: true, guessed: [] };
  const width = Math.max(...rows.map((r) => r.length));
  const values = Array.from({ length: width }, (_, c) => rows.map((r) => (r[c] ?? '').trim()).filter(Boolean));
  const mostly = (c: number, test: (v: string) => boolean) => values[c].length > 0 && values[c].filter(test).length >= values[c].length * 0.6;
  const columns: Array<Column | null> = values.map((v, c) => {
    // Digits alone may be anything; only in front do they number the rows.
    if (mostly(c, (x) => isLessonNumber(x, options) && (c === 0 || /\D/.test(x))) || isYearNumber(v, options.year)) return 'number';
    if (mostly(c, (x) => readDate(x, options.year, false) !== null)) return 'date';
    return c === 0 && counts(v) ? 'number' : null;
  });
  const free = columns.map((_, c) => c).filter((c) => !columns[c] && values[c].length > 0);
  const size = (c: number) => values[c].reduce((sum, v) => sum + v.length, 0);
  const longest = [...free].sort((a, b) => size(b) - size(a))[0];
  // Under numbers a column of single words fills in lessons; it is not their text.
  const texts = longest !== undefined && (!columns.includes('number') || mostly(longest, isText));
  if (texts) columns[longest] = 'body';
  const rest = free.filter((c) => !texts || c !== longest);
  const guessed = giveRoles(columns, rest, values, options, ourOwnOrder(columns, width));
  return { columns, header: false, guessed };
}

/** "26.01, 26.02, 26.03" and "26-1, 26-2" in the year 2026 are numbers; "12.03, 14.04" are days. */
function isYearNumber(values: string[], year: number): boolean {
  const own = new RegExp(`^${String(year % 100).padStart(2, '0')}[.-]\\d{1,3}$`);
  return values.length > 1 && values.every((v) => own.test(western(v)));
}

/** 1, 2, 3: the rows are counted. */
function counts(values: string[]): boolean {
  const numbers = values.map((v) => /^#?(\d{1,3})[.)]?$/.exec(western(v))?.[1]).map(Number);
  return values.length > 1 && numbers.every((n, i) => n > 0 && (i === 0 || n > numbers[i - 1]));
}

const isText = (v: string) =>
  SENTENCE_END.test(v) || /["“”»\n]/.test(v) || words(v).length > (isArabic(v) ? 3 : 5) || (words(v).length === 5 && !/[,،;]/.test(v) && !isOnlyName(v));

function fromNames(row: string[]): Array<Column | null> {
  const named = row.map((c) => columnNamed(c));
  // Beside "Author", "Source" is the book.
  const source = row.findIndex((c) => /^(sources?|المصدر)$/i.test(c.trim()));
  if (source >= 0 && !named.includes('from') && named.some((c, i) => c === 'who' && i !== source)) named[source] = 'from';
  const spoken = row.flatMap((c, i) => (!named[i] && LANGUAGE.test(c.trim()) ? [i] : []));
  // Two languages and no "Quote": English is what he reads, the other is where it comes from.
  if (!named.includes('body') && spoken.length > 0) {
    const body = spoken.find((i) => /^(english|الإنجليزية)/i.test(row[i].trim())) ?? spoken[0];
    named[body] = 'body';
  }
  if (!named.includes('original')) {
    const other = spoken.find((i) => !named[i]);
    if (other !== undefined) named[other] = 'original';
  }
  return named;
}

type Role = 'who' | 'themes' | 'from';
const ROLES: Role[] = ['who', 'themes', 'from'];
/** The order of our own table; copied without its header, it comes back from a spreadsheet like this. */
const OUR_ORDER: Column[] = ['number', 'body', 'who', 'themes', 'from', 'date', 'title', 'reflection', 'original'];

function ourOwnOrder(columns: Array<Column | null>, width: number): boolean {
  if (width !== 6 && width !== OUR_ORDER.length) return false;
  return columns.every((c, i) => c === null || c === OUR_ORDER[i]) && columns[0] === 'number' && columns[1] === 'body';
}

/** Who, themes and book: by what the year knows, by how they look, then by the order of our own table. */
function giveRoles(columns: Array<Column | null>, free: number[], values: string[][], options: ReadOptions, ours: boolean): Column[] {
  const parts = (c: number) => values[c].flatMap((v) => v.split(/\s*[;؛,،]\s*|\s+\/\s+/)).filter(Boolean);
  const share = (list: string[], test: (v: string) => boolean) => (list.length === 0 ? 0 : list.filter(test).length / list.length);
  const knows = { who: options.isKnown, themes: options.isTheme, from: options.isWork };
  const known = (c: number, role: Role) => Math.max(share(values[c], (v) => !!knows[role]?.(v)), share(parts(c), (v) => !!knows[role]?.(v)));
  const looks = (c: number, role: Role) => {
    if (role === 'themes') return share(parts(c), (v) => /^\p{Ll}/u.test(v) && words(v).length <= 3 && !isHomely(v));
    // One capitalised word may be either; two are rather somebody, and small words between them a title.
    if (role === 'who') return share(values[c], (v) => isHomely(v) || isOnlyName(v)) - 0.25 * share(values[c], (v) => words(v).length === 1);
    return share(values[c], (v) => /^\p{Lu}/u.test(v) && !isOnlyName(v)) + 0.7 * share(values[c], (v) => isOnlyName(v) && words(v).length === 1);
  };
  const wanted = ours ? free.map((c) => OUR_ORDER[c]) : null;
  if (wanted && !free.some((c) => ROLES.some((r) => r !== OUR_ORDER[c] && known(c, r) > 0.5 && known(c, OUR_ORDER[c] as Role) < 0.5))) {
    free.forEach((c, i) => (columns[c] = wanted[i]));
    return [];
  }
  // The best way to share the roles out; at equal marks, in our own order.
  let best: { score: number; roles: Role[] } = { score: -1, roles: [] };
  const list = free.slice(0, ROLES.length);
  const tryOut = (roles: Role[], score: number) => {
    if (roles.length === list.length) {
      const order = roles.every((r, i) => i === 0 || ROLES.indexOf(r) > ROLES.indexOf(roles[i - 1]));
      const total = score + (order ? 0.6 : 0) + (roles.includes('who') ? 0.3 : 0) + (roles.includes('themes') ? 0.1 : 0);
      if (total > best.score) best = { score: total, roles };
      return;
    }
    const c = list[roles.length];
    for (const r of ROLES) if (!roles.includes(r)) tryOut([...roles, r], score + 10 * known(c, r) + 2 * looks(c, r));
  };
  tryOut([], 0);
  list.forEach((c, i) => (columns[c] = best.roles[i]));
  return list.flatMap((c, i) => (known(c, best.roles[i]) < 0.5 ? [best.roles[i]] : []));
}

// ---------------------------------------------------------------
// Rows as lessons
// ---------------------------------------------------------------

const WORDS: Partial<Record<Column, string>> = { who: 'Who', themes: 'Themes', from: 'From' };

/** Rows as lessons. An empty cell under a column that is there means "empty". A second header begins a second table. */
export function lessonsFromRows(rows: Row[], options: ReadOptions): ReadLesson[] {
  const starts = rows.flatMap((r, i) => (i === 0 || isHeader(r.cells) ? [i] : []));
  return starts.flatMap((from, k) => {
    const part = rows.slice(from, starts[k + 1] ?? rows.length);
    const found = findColumns(part.map((r) => r.cells), options);
    const table = tableOf(part, found);
    const lessons = part.slice(found.header ? 1 : 0).map((row) => ({ ...lessonFromCells(row.cells, table, options), lines: row.lines }));
    // Said once for the whole table, with what stands in its first row.
    const says = found.guessed.flatMap((c) => {
      const value = part.map((r) => (r.cells[found.columns.indexOf(c)] ?? '').trim()).find(Boolean);
      return value ? [`“${value}” as ${WORDS[c]}`] : [];
    });
    if (says.length > 0) lessons[0].checks.push(`The columns are a guess: ${says.join(', ')}`);
    return lessons;
  });
}

/** "Born 1803 / Died 1882": the small table beside an article holds no lessons. */
const isFacts = (rows: Row[], year: number) =>
  rows.every((r) => {
    const [name, value, more] = r.cells.map((c) => c.trim()).filter(Boolean);
    return !more && !!value && words(name).length <= 3 && /\p{L}/u.test(name) && /^[\d٠-٩][\d٠-٩\s.,:%–-]*$/.test(value) && !readDate(value, year);
  });

/** Rows as lessons, and the rows that say nothing about any: no text, and no number to find one by. */
export function readRows(rows: Row[], options: ReadOptions): { lessons: ReadLesson[]; rest: Row[] } {
  if (isFacts(rows, options.year)) return { lessons: [], rest: rows };
  const all = lessonsFromRows(rows, options);
  const lessons = all.filter((l) => l.body || l.title || l.original || l.number);
  const there = new Set(lessons.map((l) => l.lines[0]));
  const headers = rows.length === 1 && isHeader(rows[0].cells) ? rows : [];
  return { lessons, rest: [...headers, ...rows.filter((r) => !isHeader(r.cells) && !there.has(r.lines[0]))] };
}

interface TableOf {
  columns: Array<Column | null>;
  /** The names in the header, for speaking of cells that have no place. */
  names: string[] | null;
  /** From a column that is called "Arabic". */
  language?: string;
  monthFirst: boolean;
}

function tableOf(rows: Row[], { columns, header }: Columns): TableOf {
  const names = header ? rows[0].cells.map((c) => c.trim()) : null;
  const at = columns.indexOf('original');
  const date = columns.indexOf('date');
  const spoken = at >= 0 && names ? LANGUAGE.exec(names[at] ?? '') : null;
  return {
    columns,
    names,
    ...(spoken ? { language: spoken[1].toLowerCase() } : {}),
    monthFirst: date >= 0 && writesMonthFirst(rows.map((r) => (r.cells[date] ?? '').trim())),
  };
}

const drop = (out: ReadLesson, what: string) => void out.checks.push(`Not kept: ${what}`);

/** Columns that may stand there twice ("Tags" and "Topic"): what they say is put together. */
const JOINED: Partial<Record<Column, string>> = { who: '; ', themes: ', ', from: '; ', reflection: '\n\n' };

function lessonFromCells(cells: string[], table: TableOf, options: ReadOptions): ReadLesson {
  const { columns, names } = table;
  const header = names !== null;
  const out: ReadLesson = { body: '', emptied: [], guessed: [], checks: [], lines: [0, 0] };
  const cell = (i: number) => (cells[i] ?? '').trim();
  const value = (column: Column) => {
    const at = columns.flatMap((c, i) => (c === column ? [i] : []));
    if (at.length === 0) return null;
    return JOINED[column] ? at.map(cell).filter(Boolean).join(JOINED[column]) : cell(at[0]);
  };
  const take = (field: Field, set: (text: string) => void) => {
    const text = value(field as Column);
    if (text === null) return;
    if (text) set(text);
    else if (header) out.emptied.push(field);
  };
  out.body = (value('body') ?? '').split('\n').map((l) => l.trim()).join('\n').trim();
  const number = value('number');
  if (number) out.number = options.ownNumber?.(number)?.number ?? western(number).replace(/[.)]$/, '');
  take('title', (t) => (out.title = t));
  take('important', (t) => (out.important = isYes(t)));
  take('who', (t) => takeWho(out, t, columns, options));
  if (!columns.includes('who')) takeInline(out, options);
  take('from', (t) => (out.from = booksOf(t, splitSynthesis(out.body).length, options).map((title) => ({ title }))));
  take('themes', (t) => (out.themes = [...new Set(splitThemes(t))]));
  take('date', (t) => {
    const date = readDate(t, options.year, true, table.monthFirst);
    if (date) out.date = date;
    else out.checks.push(`“${t}” is not a date`);
  });
  take('reflection', (t) => (out.reflection = t));
  take('original', (t) => (out.original = t));
  take('links', (t) => (out.links = splitItems(western(t), ',')));
  take('shareable', (t) => (out.shareable = isYes(t)));
  const language = value('language') || table.language;
  if (language && out.original) out.language = language;
  dropRest(out, cells, table);
  return out;
}

/** "Walden / Faust" beside two quotes are their two books; "Work / Life" is one. */
function booksOf(text: string, quotes: number, { isWork }: ReadOptions): string[] {
  const whole = splitItems(text, ';؛');
  const parts = text.split(/\s+\/\s+/);
  const each = parts.length > 1 && !whole.every((t) => isWork?.(t)) && (parts.length === quotes || parts.every((t) => isWork?.(t)));
  return each ? parts.flatMap((x) => splitItems(x, ';؛')) : whole;
}

function takeWho(out: ReadLesson, text: string, columns: Array<Column | null>, options: ReadOptions) {
  // With a column for the work, a comma belongs to the name.
  const known = columns.includes('from') ? () => true : options.isKnown;
  const read = readWho(text, quotesOf(out.body, text), known, false, options.isWork);
  if (read.whoByQuote) out.whoByQuote = read.whoByQuote;
  else out.who = read.who;
  if (read.from.length > 0) out.from = read.from;
  if (read.mismatch) out.checks.push(read.mismatch);
  if (read.dropped.length > 0) drop(out, read.dropped.join(', '));
  for (const title of read.unsure) out.checks.push(`Taken as the book: ${title}`);
}

/** Where no column is for names, they stand in the text. */
function takeInline(out: ReadLesson, options: ReadOptions) {
  const found = out.body.includes('\n') ? null : inlineName(out.body, { isKnown: options.isKnown });
  if (!found || found.guess) return;
  out.body = found.text;
  takeWho(out, found.credit, [], options);
}

/** Cells without a column of ours are named: nothing goes without a word. */
function dropRest(out: ReadLesson, cells: string[], { columns, names }: TableOf) {
  const seen = new Set<Column>();
  cells.forEach((raw, i) => {
    const text = raw.trim().replace(/\s*\n\s*/g, ' ');
    const column = columns[i] ?? null;
    const again = column && seen.has(column) && !JOINED[column];
    if (column) seen.add(column);
    if (!text || (column && !again) || OURS.test(names?.[i] ?? '')) return;
    drop(out, names?.[i] ? `${names[i]} ${text}` : text);
  });
}
