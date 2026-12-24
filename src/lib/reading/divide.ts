/**
 * Dividing a page into lessons.
 *
 * A page may hold several kinds of lists one after another: lessons brought
 * in with their numbers, a list with bullets pasted below, cells, loose
 * paragraphs. So it is divided stretch by stretch, and each stretch by the
 * strongest mark it has: numbers, then lines of dashes, then the marks of a
 * list, then blank lines. What belongs to no lesson is never dropped, it is
 * listed; and where two divisions are possible, the lesson says so.
 *
 * It was worked out on the texts in reading.corpus.json; change it only with
 * them passing.
 */
import { headingText, isChatter, isCommonLabel, isEscaped, isTalk, readHead, readHeading, readTopLabel } from './around';
import { findClippings, messageDay, readClippings, readMessage, withoutCitation, type Message } from './apps';
import { findTables, readRows, type Table } from './cells';
import { isMonth, readDate } from './dates';
import { brokenByPage, readsAsTitle, type Above, type Block, type Habits } from './lesson';
import { isFence, isLoneHash, isRule, markPictures, readMark, withoutMark, type Mark } from './marks';
import { inlineName, isHomely, isOnlyName, nameInFront, nameLine, readCredit } from './names';
import { readDashed, readNumberLine, type NumberLine } from './numbers';
import { isArabic, isOpenQuotation, isQuotation, isTagLine, opensQuote, readLabel, SENTENCE_END, tagsBehind, unmark, words, type Label } from './text';
import type { InBook, Line, ReadLesson, ReadOptions, Split } from './types';

export interface Page {
  options: ReadOptions;
  /** Blocks to read, and lessons that were read already (cells), in the order of the page. */
  found: Array<{ block: Block } | { lesson: ReadLesson; split: Split }>;
  left: Line[];
  year?: number;
  theme?: string;
  /** How this list writes its names. */
  habits: Habits;
  /** Its headings are names: one of them is known, or has a first and a last name. */
  headed?: boolean;
  /** Headings and labels on top. What no lesson took from them is part of none. */
  tops: Above[];
  /** The years of numbers that stand with a dash behind them: "2024-1", "26-06". */
  dashed: Set<string>;
}

const blank = (l: Line | undefined) => !l || !l.s.trim();
const isEmpty = (lines: Line[]) => lines.every(blank);
const text = (lines: Line[]) => lines.map((l) => l.s);

const add = (page: Page, split: Split, ...blocks: Block[]) => page.found.push(...blocks.map((block) => ({ block: { habits: page.habits, ...block, split } })));
const leave = (page: Page, ...lines: Line[]) => void page.left.push(...lines);

/** `raw` has the same lines with the tabs at their ends, which are empty cells. */
export function divide(lines: Line[], options: ReadOptions, raw: string[] = text(lines)): Page {
  const page: Page = { options, found: [], left: [], habits: {}, tops: [], dashed: dashedYears(lines, options.year) };
  const own = withoutWrapping(lines);
  if (options.split && options.split !== 'cells') {
    divideAs(options.split, page, listHead(page, own.map(withoutTabs)));
    return page;
  }
  const stretches = findStretches(own, options, raw);
  stretches.forEach((stretch, i) => {
    if (stretch.kind === 'cells') cells(page, stretch.table);
    else if (stretch.kind === 'clippings') add(page, 'app', ...readClippings(stretch.lines, options, (...left) => leave(page, ...left)));
    else {
      const top = i === 0 ? listHead(page, stretch.lines.map(withoutTabs)) : stretch.lines.map(withoutTabs);
      mixed(page, top, { head: top.length < stretch.lines.length && page.year !== undefined, above: i > 0, below: i < stretches.length - 1 });
    }
  });
  return page;
}

/** The number at the start of a line. */
function numberOf(page: Page, line: Line): NumberLine | null {
  if (isEscaped(line.s)) return null;
  const dashed = readDashed(line.s);
  return readNumberLine(line.s, page.options.ownNumber) ?? (dashed && page.dashed.has(dashed.year) ? dashed : null);
}

/** "26-06" is a number in the year 2026, and "2024-1, 2024-2" are some in any year. */
function dashedYears(lines: Line[], year: number): Set<string> {
  const found = new Map<string, Set<string>>();
  for (const { s } of lines) {
    const n = readDashed(s);
    if (n) found.set(n.year, (found.get(n.year) ?? new Set()).add(n.number));
  }
  const own = [String(year), String(year % 100).padStart(2, '0')];
  return new Set([...found].filter(([y, numbers]) => own.includes(y) || numbers.size > 1).map(([y]) => y));
}

/** A page that was copied as a quotation (">" in front of each line), or with Markdown's "\\" at the end of each. */
function withoutWrapping(lines: Line[]): Line[] {
  const own = lines.every((l) => blank(l) || /^\s*>/.test(l.s)) ? lines.map((l) => ({ ...l, s: l.s.replace(/^\s*> ?/, '') })) : lines;
  const inside = own.filter((l, i) => !blank(l) && !blank(own[i + 1]));
  const broken = inside.filter((l) => /[^\\]\\$/.test(l.s));
  return broken.length > 2 && broken.length > inside.length * 0.6 ? own.map((l) => ({ ...l, s: l.s.replace(/([^\\])\\$/, '$1') })) : own;
}

/** Tabs in front of a line are indentation; inside it they are his. */
const withoutTabs = (l: Line): Line => ({ ...l, s: l.s.replace(/^\s+/, (x) => x.replace(/\t/g, '  ')) });

// ---------------------------------------------------------------
// Cells and clippings, wherever they stand on the page
// ---------------------------------------------------------------

type Stretch = { kind: 'text'; lines: Line[] } | { kind: 'clippings'; lines: Line[] } | { kind: 'cells'; table: Table; lines: Line[] };

function findStretches(lines: Line[], options: ReadOptions, raw: string[]): Stretch[] {
  const out: Stretch[] = [];
  const marks: Array<{ from: number; to: number; table?: Table }> = [
    ...findClippings(lines).map(([from, to]) => ({ from, to })),
    ...findTables(raw, options).map((table) => ({ from: table.from, to: table.to, table })),
  ].sort((a, b) => a.from - b.from);
  let at = 0;
  for (const m of marks) {
    if (m.from < at) continue;
    if (!isEmpty(lines.slice(at, m.from))) out.push({ kind: 'text', lines: lines.slice(at, m.from) });
    const inside = lines.slice(m.from, m.to);
    out.push(m.table ? { kind: 'cells', table: m.table, lines: inside } : { kind: 'clippings', lines: inside });
    at = m.to;
  }
  if (!isEmpty(lines.slice(at))) out.push({ kind: 'text', lines: lines.slice(at) });
  return out;
}

function cells(page: Page, table: Table) {
  const { lessons, rest } = readRows(table.rows, page.options);
  page.found.push(...lessons.map((lesson) => ({ lesson, split: 'cells' as const })));
  for (const row of rest) leave(page, { n: row.lines[0], s: row.cells.filter((c) => c.trim()).join('  ') });
}

// ---------------------------------------------------------------
// The head of the list
// ---------------------------------------------------------------

const YEAR_TAG = /(?:^|\s)#(20\d\d)\s?_?lessons?\b/i;

function listHead(page: Page, lines: Line[]): Line[] {
  const start = lines.findIndex((l) => !blank(l));
  const head = numberOf(page, lines[start]) ? null : readHead(lines[start].s, page.options.year);
  if (head) {
    page.year = head.year;
    if (head.theme) page.theme = head.theme;
  }
  const rest = head ? lines.slice(start + 1) : lines;
  const tag = rest.map((l) => YEAR_TAG.exec(l.s)).find(Boolean);
  if (!tag) return rest;
  page.year ??= Number(tag[1]);
  return rest.map((l) => ({ ...l, s: l.s.replace(YEAR_TAG, '') }));
}

// ---------------------------------------------------------------
// Numbers, messages and lines of dashes
// ---------------------------------------------------------------

/** What stands around a stretch of text. */
interface Around {
  /** The head of the list stands right above it. */
  head?: boolean;
  above?: boolean;
  below?: boolean;
  /** Outside a code block that holds the lessons: talk, unless it has a name or a quotation. */
  outside?: boolean;
  /** Its last line stands right above a number, without a blank line. */
  attached?: boolean;
  /** The numbers that follow are written our way: what stands above them was put there by him. */
  own?: boolean;
  /** Labels stood above a text further up, so that the next ones are for one text too. */
  labelled?: boolean;
  /**
   * The other lessons of its kind have no blank line inside: one here ends the
   * lesson, or in a text that is written our way may end it.
   */
  closed?: 'ends' | 'perhaps';
  /** What to say about lessons that are found here. */
  check?: string;
  context?: Above[];
}

type Start =
  | { kind: 'number'; line: Line; number: NumberLine }
  | { kind: 'message'; line: Line; message: Message }
  | { kind: 'hash' | 'rule' | 'fence'; line: Line };

interface Piece {
  start: Start | null;
  lines: Line[];
}

function mixed(page: Page, raw: Line[], around: Around) {
  const { lines, book } = readwise(page, pictureBullets(page, raw.map((l) => ({ ...l, s: withoutCitation(l.s) }))));
  page.habits = habitsOf(lines, page.options);
  page.headed = lines.some((l, i) => !readMark(l.s) && !!readMark(lines[i + 1]?.s ?? '') && !!headingOf(page, l)?.above.some((a) => a.gives.who && !a.check));
  let pieces = cut(page, lines);
  const context = [...(around.context ?? []), ...book];
  // Labels right above the numbers hold for all of them.
  const top = pieces.length > 1 && !pieces[0].start ? pieces[0].lines.filter((l) => !blank(l)) : [];
  if (top.length > 0 && groupsOf(top).length === 1 && kindOf(page, top) === 'labels') {
    const read = top.map((l) => ({ line: l, above: readTopLabel(l, page.options, top) }));
    leave(page, ...read.filter((x) => !x.above).map((x) => x.line));
    const common = read.flatMap((x) => x.above ?? []);
    page.tops.push(...common);
    context.push(...common);
    pieces = pieces.slice(1);
  }
  const messages = pieces.flatMap((p) => (p.start?.kind === 'message' ? [p.start.message] : []));
  const numbered = pieces.some((p) => p.start?.kind === 'number');
  const closed = closedBy(pieces);
  const divided = numbered || rulesDivide(page, pieces);
  let fences = 0;

  pieces.forEach((piece, i) => {
    const { start } = piece;
    const next = pieces[i + 1]?.start;
    if (start?.kind === 'fence') fences += 1;
    const here: Around = {
      context,
      head: !start && around.head,
      above: i > 0 || around.above,
      below: i < pieces.length - 1 || around.below,
      outside: fences > 0 && fences % 2 === 0,
      attached: next?.kind === 'number' && !blank(piece.lines[piece.lines.length - 1]),
      own: next?.kind === 'number' && next.number.full && !next.number.bulleted,
      closed: start && next && kindOfStart(start) === kindOfStart(next) ? undefined : closed.get(kindOfStart(start ?? next)),
    };
    if (start?.kind === 'number') {
      const { number } = start;
      const block: Block = {
        number: number.number,
        there: number.full ? page.options.inBook?.(number.key) : undefined,
        start: start.line,
        head: { s: number.head, n: start.line.n },
        lines: [],
        own: number.full && !number.bulleted,
        bulleted: number.full && number.bulleted,
        keepBreaks: number.full,
        context,
      };
      withRest(page, 'numbers', block, piece.lines, next?.kind === 'number' ? { ...here, check: `It stood below ${number.number} without a number` } : here);
    } else if (start?.kind === 'message') {
      message(page, start.message, start.line, piece.lines, messages, here, next?.kind === 'message');
    } else if (start?.kind === 'hash' || (start?.kind === 'rule' && divided) || (!start && next?.kind === 'rule' && divided && !numbered)) {
      section(page, piece.lines, here, numbered, start?.kind !== 'hash' && (!start || next?.kind !== 'rule'));
    } else soft(page, piece.lines, here);
  });
}

/** "24#7" and "#7" are two kinds of numbers. */
const kindOfStart = (start: Start | null | undefined) => (start?.kind === 'number' && !start.number.full ? 'place' : start?.kind);

/** The kinds of lessons on this page that have no blank line inside, seen from those between two of their kind. */
function closedBy(pieces: Piece[]): Map<ReturnType<typeof kindOfStart>, Around['closed']> {
  const closed = new Map<ReturnType<typeof kindOfStart>, Around['closed']>();
  for (const kind of ['number', 'place', 'hash', 'message', 'rule'] as const) {
    const inside = pieces.filter((p, i) => kindOfStart(p.start) === kind && kindOfStart(pieces[i + 1]?.start) === kind);
    if (inside.length === 0 || inside.some((p) => groupsOf(p.lines).length > 1)) continue;
    // Our own lessons may have paragraphs, and between lines of dashes there is room for them.
    closed.set(kind, kind === 'message' || (kind === 'place' && inside.length > 1) ? 'ends' : 'perhaps');
  }
  return closed;
}

/** Readwise: a head with the author and the title, then "## Highlights". */
function readwise(page: Page, lines: Line[]): { lines: Line[]; book: Above[] } {
  const at = lines.findIndex((l) => /^##\s+highlights\s*$/i.test(l.s));
  if (at < 0) return { lines, book: [] };
  const read = lines.slice(0, at).flatMap((l) => readTopLabel(l, page.options) ?? []);
  const who = read.flatMap((a) => a.gives.who ?? []);
  const book = read
    .map((a) => (a.gives.from ? { ...a, gives: { from: a.gives.from.slice(0, 1).map((w) => ({ ...w, ...(who[0] ? { author: who[0] } : {}) })) } } : a))
    .map((a) => ({ ...a, used: true }));
  return { lines: lines.slice(at + 1).map((l) => ({ ...l, s: l.s.replace(/\s*\(\[Location [^\]]*\]\([^)]*\)\)\s*$/i, '') })), book };
}

/**
 * Between two dividers stands one lesson, unless it is a list of its own.
 * Above the first line of dashes and below the last one (`edge`) other lists
 * may stand.
 */
function section(page: Page, lines: Line[], around: Around, numbered: boolean, edge: boolean) {
  const groups = groupsOf(lines);
  if (groups.length === 0) return;
  const parts = partsOf(page, groups[0], false).parts.length;
  const many = around.closed && groups.filter((g) => kindOf(page, g) === 'text').length > 2;
  if (hasList(page, groups) || (groups.length === 1 && isTalk(groups[0], 'around'))) soft(page, lines, around);
  else if (edge && (parts > 1 || many)) soft(page, lines, { ...around, check: 'It stands outside the lines of dashes' });
  else {
    const check = parts > 1 ? { check: `It has ${parts} names and may be more than one lesson` } : {};
    withRest(page, numbered ? 'numbers' : 'rules', { lines: [], keepBreaks: numbered, context: around.context, ...check }, lines, around);
  }
}

/** The lines of a lesson up to where something else begins, and then the rest. */
function withRest(page: Page, split: Split, block: Block, lines: Line[], around: Around) {
  const end = endOf(page, block, lines, around.closed);
  const own = lines.slice(0, end);
  const more = !block.check && around.closed && hasMore(page, block, own);
  add(page, split, { ...block, lines: [...block.lines, ...own], ...(more ? { check: 'Its last lines may be a lesson of their own' } : {}) });
  if (isEmpty(lines.slice(end))) return;
  const labelled = groupsOf(own).some((g) => kindOf(page, g) === 'labels');
  soft(page, lines.slice(end), { ...around, above: true, labelled });
}

/** Paragraphs that nothing shows to be of this lesson, in a list where no other lesson has any. */
function hasMore(page: Page, block: Block, lines: Line[]): boolean {
  const texts = (groups: Group[]) => groups.filter((g) => kindOf(page, g) === 'text').length;
  const { there } = block;
  const known = there ? there.body.split(/\n\s*\n/).length + (there.reflection ?? '').split(/\n\s*\n/).length : 1;
  const begun = [...(block.head?.s ? [block.head] : []), ...block.lines].some((l) => !blank(l));
  return texts(groupsOf(lines)) + (begun ? 1 : 0) > known && groupsOf(lines).length > (begun ? 0 : 1);
}

function cut(page: Page, all: Line[]): Piece[] {
  const rules = all.some((l) => isRule(l.s) && !/\d/.test(l.s));
  // "- 20 -" alone is a page number that was copied along.
  const lines = rules ? all : all.filter((l) => !isRule(l.s));
  const pieces: Piece[] = [{ start: null, lines: [] }];
  let full = false;
  lines.forEach((line, i) => {
    const start = startAt(page, line, blank(lines[i - 1]), full);
    if (!start) {
      pieces[pieces.length - 1].lines.push(line);
      return;
    }
    if (start.kind === 'number') full = start.number.full;
    else if (start.kind !== 'message') full = false;
    pieces.push({ start, lines: [] });
  });
  return isEmpty(pieces[0].lines) ? pieces.slice(1) : pieces;
}

function startAt(page: Page, line: Line, blankAbove: boolean, inFull: boolean): Start | null {
  if (isEscaped(line.s)) return null;
  const message = readMessage(line.s);
  if (message) return { kind: 'message', line, message };
  const number = numberOf(page, line);
  // "#1 rule: …" inside a lesson with a full number is text; "#41" alone is a number everywhere.
  if (number && (number.full || !inFull || blankAbove || !number.head)) return { kind: 'number', line, number };
  if (isFence(line.s)) return { kind: 'fence', line };
  if (isLoneHash(line.s)) return { kind: 'hash', line };
  return isRule(line.s) ? { kind: 'rule', line } : null;
}

/** Lines of dashes stand between lessons, or only between the parts of a page. */
function rulesDivide(page: Page, pieces: Piece[]): boolean {
  const parts = pieces.filter((p) => !p.start || p.start.kind === 'rule').map((p) => groupsOf(p.lines)).filter((g) => g.length > 0);
  const plain = parts.filter((groups) => !hasList(page, groups) && !(groups.length === 1 && isTalk(groups[0], 'around')));
  const rules = pieces.filter((p) => p.start?.kind === 'rule').length;
  return plain.length > 1 && (rules > 1 || plain.every((groups) => groups.length < 3));
}

function message(page: Page, m: Message, line: Line, lines: Line[], all: Message[], around: Around, inside: boolean) {
  if (m.empty) {
    leave(page, line);
    if (!isEmpty(lines)) soft(page, lines, around);
    return;
  }
  const date = messageDay(m, all, page.options);
  const day: Above[] = date ? [{ line, gives: { date }, used: true, own: true }] : [];
  const context = around.context ?? [];
  const block: Block = { start: { s: line.s, n: line.n }, lines: [{ s: m.text, n: line.n }], context: [...day, ...context] };
  // Up to the next message all was sent that day; what stands below the last one may be from anywhere.
  const rest = inside ? [...day.map((a) => ({ ...a, own: false, check: 'Its day is that of the message above it' })), ...context] : context;
  withRest(page, 'app', block, lines, { ...around, context: rest });
}

/** `named`: the lessons below have names of their own, so it is none. */
const headingOf = (page: Page, line: Line, named = false) => readHeading(line, page.options, page.headed && !named);

/** The same small picture in front of lines below each other is a bullet, where no numbers divide the page. */
function pictureBullets(page: Page, lines: Line[]): Line[] {
  if (lines.some((l) => numberOf(page, l))) return lines;
  const marked = markPictures(lines.map((l) => l.s));
  return lines.map((l, i) => ({ ...l, s: marked[i] }));
}

/** Names behind a dash at the end of a line, or alone on the last one, are trusted when the list does it again and again. */
function habitsOf(lines: Line[], options: ReadOptions): Habits {
  const long = lines.filter((l) => words(l.s).length > 3 && !readLabel(l.s) && !isEscaped(l.s));
  const dashed = long.filter((l) => {
    const m = /^(.*\S)\s+(?:[—–―]+|--|-)\s+(\S.*)$/.exec(unmark(l.s));
    return m && words(m[1]).length > 1 && words(m[2]).length <= 5 && !SENTENCE_END.test(m[2]);
  });
  const groups = groupsOf(lines).filter((g) => words(g[0].s).length > 3);
  const below = groups.filter((g) => {
    if (g.length < 2) return false;
    const last = unmark(g[g.length - 1].s.trim());
    const short = isArabic(last) && !SENTENCE_END.test(last) && words(last).length <= 3 && words(last).length * 2 <= words(g[g.length - 2].s).length;
    return short || isOnlyName(readCredit(last, options.isKnown).who[0] ?? '');
  });
  return {
    ...(dashed.length > 1 && dashed.length >= long.length * 0.6 ? { dashed: true } : {}),
    ...(below.length > 1 && below.length >= groups.length * 0.6 ? { below: true } : {}),
  };
}

// ---------------------------------------------------------------
// Where a lesson ends
// ---------------------------------------------------------------

/** Lines without a blank line between them. */
type Group = Line[];

function groupsOf(lines: Line[]): Group[] {
  const groups: Group[] = [];
  let open = false;
  for (const l of lines) {
    if (blank(l)) open = false;
    else if (open) groups[groups.length - 1].push(l);
    else {
      groups.push([l]);
      open = true;
    }
  }
  return groups;
}

/** What a lesson has said so far. */
interface Said {
  text: boolean;
  name: boolean;
  /** Labels behind the text, such as "Themes:", and the last one of them. */
  labels: Set<Label['key']>;
  last?: Label['key'];
  quotation: boolean;
  open: boolean;
  colon: boolean;
}

function look(page: Page, lines: Line[]): Said {
  const { isKnown } = page.options;
  const said: Said = { text: false, name: false, labels: new Set(), quotation: false, open: false, colon: false };
  const body: string[] = [];
  for (const l of lines) {
    const s = l.s.replace(/^\s*(?:>\s?)+/, '').trim();
    // A star alone says nothing yet.
    if (!s || /^[★⭐☆🌟]\u{fe0f}?$/u.test(s)) continue;
    const label = isEscaped(s) ? null : readLabel(s);
    if (label && label.key !== 'text') {
      if (body.length > 0) {
        said.labels.add(label.key);
        said.last = label.key;
      }
      if (label.key === 'who' && label.value) said.name = true;
      continue;
    }
    const bullet = readMark(s)?.kind === 'bullet' ? readMark(s)!.text : null;
    const bare = unmark(bullet ?? s);
    const above = body[body.length - 1];
    const named = nameLine(tagsBehind(bare).text, isKnown) || nameLine(tagsBehind(unmark(s)).text, isKnown) || (bullet && above && isBareName(page, bullet, above));
    if (!isEscaped(s) && above && named) said.name = true;
    else if (!isTagLine(s) && !(body.length === 0 && readDate(s, page.options.year))) {
      if (!isEscaped(s) && (inlineName(bare, { isKnown, ...page.habits }) || nameInFront(bare, isKnown))) said.name = true;
      body.push(bare);
    }
  }
  const all = body.join('\n');
  return { ...said, text: body.length > 0, quotation: isQuotation(all), open: isOpenQuotation(all) || /\s\/$/.test(all), colon: /[:：]$/.test(all) };
}

/** Marks that belong to the lesson above them: a name, themes, a date, a reflection. */
type GroupKind = 'name' | 'labels' | 'long' | 'date' | 'month' | 'year' | 'url' | 'heading' | 'text';

function kindOf(page: Page, group: Group): GroupKind {
  const { isKnown, year } = page.options;
  const lines = group.map((l) => l.s.replace(/^\s*(?:>\s?)+/, '').trim());
  const [first] = lines;
  if (isEscaped(first)) return 'text';
  if (lines.length === 1) {
    if (nameLine(tagsBehind(unmark(first)).text, isKnown) || isKnown?.(unmark(first))) return 'name';
    if (readDate(first.replace(/^#+\s*/, ''), year)) return 'date';
    if (isMonth(first.replace(/^#+\s*/, '').replace(/[:：]$/, ''))) return 'month';
    if (readHead(first, year)) return 'year';
    if (/https?:\/\/\S+$/.test(first) && words(first).length <= 8 && !readLabel(first) && !opensQuote(first)) return 'url';
    if (/^#{1,6}\s+\S/.test(first)) return 'heading';
  }
  const label = readLabel(first);
  const isMark = (s: string) => (readLabel(s) ? readLabel(s)!.key !== 'text' : isTagLine(s) || !!nameLine(tagsBehind(unmark(s)).text, isKnown));
  if (lines.every(isMark)) return 'labels';
  if (label && (label.key === 'reflection' || label.key === 'original') && !look(page, group.slice(1)).name && lines.slice(1).every((s) => !readLabel(s))) return 'long';
  return 'text';
}

/**
 * How many of these lines belong to the lesson. A blank line ends it when a
 * text with a name or a quotation of its own follows, and the lesson has all
 * it needs.
 */
function endOf(page: Page, block: Block, lines: Line[], closed?: Around['closed']): number {
  const groups = groupsOf(lines);
  const at = (g: Group) => lines.indexOf(g[0]);
  // Words behind the number that read like a title are not the text yet.
  const head = block.head && !readsAsTitle(unmark(block.head.s).replace(/^[★⭐☆🌟*]\s*/u, ''), block.own, () => true) ? [block.head] : [];
  const before = (g: Group): Line[] => [...head, ...block.lines, ...lines.slice(0, at(g))];
  const { there } = block;
  const indented = groups.length > 0 && /^\s/.test(groups[0][0].s);
  for (let i = 0; i < groups.length; i++) {
    const group = groups[i];
    if (i === 0 && at(group) === 0) continue;
    const said = look(page, before(group));
    if (!said.text || said.open || isEscaped(group[0].s) || !/[\p{L}\p{N}]/u.test(group[0].s)) continue;
    // Under a bullet, what is indented belongs to it, and what is not doesn't.
    if (/^\s/.test(group[0].s) && (block.bulleted || indented)) continue;
    if (block.bulleted && indented) return at(group);
    const kind = kindOf(page, group);
    if (kind === 'long' || (kind === 'name' && !said.name)) continue;
    // Where the text stands right under its number, labels and days behind a blank line are not its own.
    const tight = !block.number || head.length > 0 || at(groups[0]) === 0;
    if ((kind === 'labels' || kind === 'date') && !repeats(group, said) && !(tight && belongBelow(page, groups, i))) continue;
    const ends = kind !== 'text' || isChatter(group) || (i === groups.length - 1 && isTalk(group, 'after')) || (!!there && isWhole(before(group), there));
    const stanza = group.length > 1 && (groups[i - 1]?.length ?? 0) > 1;
    if (ends || (closed === 'ends' && !stanza) || startsAnew(page, groups, i, said)) return at(group);
  }
  return lines.length;
}

/** Labels between a lesson and a text: labels above a text belong to that text, unless it has its own, or labels come last. */
function belongBelow(page: Page, groups: Group[], i: number): boolean {
  const isText = (g: Group | undefined) => !!g && kindOf(page, g) === 'text' && !readMark(g[0].s);
  if (!isText(groups[i + 1])) return false;
  const after = look(page, groups[i + 1]);
  const keys = groups[i].flatMap((l) => readLabel(l.s)?.key ?? []);
  if (keys.includes('reflection') || (keys.includes('who') && after.name) || keys.some((k) => after.labels.has(k))) return false;
  let end = i;
  while (groups[end + 1] && kindOf(page, groups[end]) === kindOf(page, groups[i]) && isText(groups[end + 1])) end += 2;
  return !(groups[end] && kindOf(page, groups[end]) === kindOf(page, groups[i]));
}

/** Labels that the lesson above has already belong to the text below them. */
const repeats = (group: Group, said: Said) =>
  (said.labels.has('date') && !readLabel(group[0].s)) ||
  group.some((l) => {
    const label = readLabel(l.s);
    return !!label && (said.labels.has(label.key) || (label.key === 'who' && said.name)) && label.key !== 'reflection';
  });

/** The lesson of this number says exactly this in the book, so it ends here. */
function isWhole(lines: Line[], there: InBook): boolean {
  const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const said = lines.filter((l) => !blank(l)).map((l) => ({ s: l.s, label: isEscaped(l.s) ? null : readLabel(l.s) }));
  const last = said.map((x) => !!x.label).lastIndexOf(true);
  const long = last < 0 ? null : said[last].label!;
  if (long?.key === 'reflection' || long?.key === 'original') {
    const whole = there[long.key];
    return !!whole && letters([long.value, ...said.slice(last + 1).map((x) => x.s)].join('')) === letters(whole);
  }
  const body = letters(said.filter((x) => !x.label && !nameLine(x.s.trim())).map((x) => x.s).join(''));
  return body.length > 0 && body.endsWith(letters(there.body));
}

function startsAnew(page: Page, groups: Group[], i: number, said: Said): boolean {
  const group = groups[i];
  const own = look(page, group);
  const first = group[0].s.replace(/^\s*(?:>\s?)+/, '').trim();
  const label = readLabel(first);
  // Labels above a text belong to that text.
  if (label && own.text && label.key !== 'reflection' && label.key !== 'original') return true;
  if (/^(?:\[!\w+\]|#{1,6}\s|[★⭐☆🌟])/u.test(first) || (own.text && !!readDate(first, page.options.year))) return true;
  const whole = said.name || said.labels.size > 0;
  const list = listAt(page, groups, i);
  if (list) return whole || (list.intro.length === 1 && !!headingOf(page, list.intro[0])) || (list.items.length > 1 && isRich(page, list));
  // Below "Themes: …" a reflection has its label; a text without one is another lesson.
  if (said.last && said.last !== 'reflection' && said.last !== 'original') return true;
  const quotation = opensQuote(unmark(first));
  const named = own.name || (groups[i + 1] && kindOf(page, groups[i + 1]) === 'name');
  if (whole) return quotation || named;
  // Without a name the text above may go on here, and the name below may be for all of it: but not two names.
  if (said.colon) return false;
  if (group.map((l) => see(page, l)).filter((x) => x.name || x.inline || x.front).length > 1) return true;
  return (quotation && (named || said.quotation)) || (named && groups.slice(i + 1).some((g) => look(page, g).name && !readMark(g[0].s)));
}

// ---------------------------------------------------------------
// Lists, with headings above them
// ---------------------------------------------------------------

interface List {
  split: 'list' | 'bullets';
  /** Lines right above the first item, without a blank line. */
  intro: Line[];
  items: Array<{ mark: Mark; lines: Line[]; group: number }>;
  /** The first group behind the list. */
  next: number;
}

/** Signs that stand under another one, when a page lost its indentation. */
const INNER = /^[○◦o§■▪]$/;

function listAt(page: Page, groups: Group[], g: number): List | null {
  const group = groups[g];
  for (let at = 0; at < group.length; at++) {
    const mark = isEscaped(group[at].s) ? null : readMark(group[at].s);
    const list = mark && listFrom(page, groups, g, at, mark);
    if (list) return list;
    if (mark && !mark.weak) return null;
  }
  return null;
}

function listFrom(page: Page, groups: Group[], g: number, at: number, first: Mark): List | null {
  const group = groups[g];
  if (first.kind === 'bullet' && (namesUnderText(page, group) || nameBelow(page, groups, g))) return null;
  const list = gather(page, groups, g, at, first);
  const rich = isRich(page, list);
  if (first.weak && !inARow(list.items) && !(list.items.length === 1 && first.value === 1 && opensQuote(first.text))) return null;
  if (at === 0) return list;
  if (at === 1 && headingOf(page, group[0])) return list;
  if (rich && list.items.length > 1) return list;
  if (first.kind === 'number') return null;
  // "Before travelling: / - water the plants" among paragraphs is one lesson.
  const others = groups.some((x, i) => (i < g || i >= list.next) && !x.some((l) => readMark(l.s)));
  if (at > 1 || (others && /[:：]$/.test(group[at - 1].s.trim()))) return null;
  return list.items.length > 1 || groups.some((x) => x !== group && readMark(x[0].s)?.kind === 'bullet') ? list : null;
}

const inARow = (items: List['items']) => items.length > 1 && items.every((x, i) => i === 0 || x.mark.value === items[i - 1].mark.value + 1);

const isRich = (page: Page, list: List) => list.items.filter((x) => holds(page, x.lines)).length >= list.items.length / 2;

/** A list item that holds a quotation or a name is a lesson, wherever its list stands. */
const holds = (page: Page, lines: Line[]) =>
  lines.some((l, i) => /["“”»]/.test(l.s) || !!inlineName(unmark(l.s), { isKnown: page.options.isKnown, ...page.habits }) || (i > 0 && !!nameLine(withoutMark(l.s).trim(), page.options.isKnown)));

function gather(page: Page, groups: Group[], g: number, at: number, first: Mark): List {
  const items: List['items'] = [];
  const same = (m: Mark | null): m is Mark => {
    if (!m || m.kind !== first.kind) return false;
    if (first.kind === 'bullet') return !(INNER.test(m.sign) && m.sign !== first.sign);
    return m.sign === first.sign && m.heading === first.heading;
  };
  const outer = outerIndent(groups, g, at, same, first);
  const isItem = (m: Mark | null): m is Mark => same(m) && m.indent <= outer + 1;
  const take = (lines: Line[], group: number) => {
    for (const l of lines) {
      const mark = isEscaped(l.s) ? null : readMark(l.s);
      if (isItem(mark)) items.push({ mark, lines: [{ s: mark.text, n: l.n }], group });
      else items[items.length - 1].lines.push(...(group > g && l === lines[0] ? [{ s: '', n: l.n - 1 }] : []), l);
    }
  };
  take(groups[g].slice(at), g);
  let next = g + 1;
  while (next < groups.length && goesOn(page, groups, next, { first, isItem, outer, last: items[items.length - 1] })) {
    take(groups[next], next);
    next += 1;
  }
  return { split: first.kind === 'number' ? 'list' : 'bullets', intro: groups[g].slice(0, at), items, next };
}

/** The smallest indentation among the bullets that follow each other. */
function outerIndent(groups: Group[], g: number, at: number, same: (m: Mark | null) => m is Mark, first: Mark): number {
  if (first.kind === 'number') return first.indent;
  let least = first.indent;
  for (let i = g; i < groups.length; i++) {
    const lines = i === g ? groups[g].slice(at) : groups[i];
    if (i > g && !readMark(lines[0].s) && !/^\s/.test(lines[0].s)) break;
    for (const l of lines) {
      const m = readMark(l.s);
      if (same(m)) least = Math.min(least, m.indent);
    }
  }
  return least;
}

interface Running {
  first: Mark;
  isItem: (m: Mark | null) => m is Mark;
  outer: number;
  last: List['items'][number];
}

/** Whether a group behind a blank line is still part of the list. */
function goesOn(page: Page, groups: Group[], i: number, { first, isItem, outer, last }: Running): boolean {
  const group = groups[i];
  const mark = isEscaped(group[0].s) ? null : readMark(group[0].s);
  // Behind a blank line another sign begins another list.
  if (isItem(mark)) return first.kind === 'bullet' ? mark.sign === last.mark.sign || mark.sign === first.sign : mark.value > last.mark.value || (mark.value === 1 && last.mark.value === 1);
  if (/^\s/.test(group[0].s) && /^\s*/.exec(group[0].s)![0].length > outer) return true;
  const kind = kindOf(page, group);
  const said = look(page, last.lines);
  const below = groups[i + 1];
  if (kind === 'name') return !said.name;
  if (kind === 'labels') {
    const heading = below && readMark(below[0].s) && first.kind === 'bullet' && standsAbove(groups.map((x) => kindOf(page, x)), 'labels');
    return !repeats(group, said) && !heading && !belongBelow(page, groups, i);
  }
  if (kind === 'long') return true;
  if (first.kind !== 'number') return false;
  // Between two numbers, and under a number that is a heading, all belongs to the item above.
  const more = groups.slice(i + 1).some((x) => {
    const m = readMark(x[0].s);
    return isItem(m) && m.value === last.mark.value + 1;
  });
  if (!more && !first.heading) return false;
  if (!more && isTalk(group, 'after')) return false;
  return !startsAnew(page, groups, i, said) || (first.heading && !said.name);
}

/** "Happiness depends upon ourselves / - Aristotle": every bullet is a bare name under a text. */
function namesUnderText(page: Page, group: Group): boolean {
  const at = group.flatMap((l, i) => (readMark(l.s)?.kind === 'bullet' ? [i] : []));
  if (at.length === 0 || at[0] === 0) return false;
  // What goes on under its bullet, further in, is a text.
  const goesOn = (i: number) => i + 1 < group.length && !readMark(group[i + 1].s) && /^\s*/.exec(group[i + 1].s)![0].length > readMark(group[i].s)!.indent;
  return at.every((i) => readMark(group[i - 1].s)?.kind !== 'bullet' && !goesOn(i) && isBareName(page, readMark(group[i].s)!.text, group[i - 1].s));
}

/** The same with a blank line between the text and its name. */
function nameBelow(page: Page, groups: Group[], g: number): boolean {
  const [line, more] = groups[g];
  const above = groups[g - 1];
  if (more || !above || above.some((l) => readMark(l.s)) || readMark(groups[g + 1]?.[0].s ?? '')?.kind === 'bullet') return false;
  return !look(page, above).name && isBareName(page, readMark(line.s)!.text, above[above.length - 1].s);
}

function isBareName(page: Page, name: string, above: string): boolean {
  const { isKnown } = page.options;
  const said = tagsBehind(unmark(name)).text;
  const finished = SENTENCE_END.test(above.trim()) || isQuotation(above);
  if (isHomely(said)) return finished;
  if (!nameLine(`- ${said}`, isKnown)) return false;
  // Arabic shows no names: the shorter line of the two is one.
  return finished || !isArabic(said) || !!isKnown?.(said) || words(said).length < words(above).length;
}

// ---------------------------------------------------------------
// Everything without a number
// ---------------------------------------------------------------

const hasList = (page: Page, groups: Group[]) => groups.some((_, i) => listAt(page, groups, i) !== null);

/** Paragraphs and lists, one after the other. */
function soft(page: Page, lines: Line[], around: Around) {
  let groups = groupsOf(lines);
  if (groups.length === 0) return;
  if (around.head && around.below && groups.length === 1 && !look(page, groups[0]).name && !listAt(page, groups, 0)) {
    // "I will add the others later", between the head of a list and its numbers.
    leave(page, ...groups[0]);
    return;
  }
  let context = around.context ?? [];
  if (!around.labelled && holdsForAll(page, groups)) {
    const top = groups[0].flatMap((l) => readTopLabel(l, page.options, groups[0]) ?? []);
    const said = new Set(top.map((a) => a.line));
    leave(page, ...groups[0].filter((l) => !said.has(l)));
    context = [...top, ...context];
    groups = groups.slice(1);
  }
  const whole = groups.length;
  /** A day or a Markdown heading holds until the next one. */
  let section: Above[] = [];
  /** How many lessons each day had so far. */
  const days: number[] = [];
  let waiting: Group[] = [];
  let listed = !!around.above;
  /** Where every day had one lesson, a second one may only stand below it by chance. */
  const underDay = () => {
    const [day] = section;
    const stray = day?.gives.date && days.length > 1 && days.slice(0, -1).every((n) => n === 1) && days[days.length - 1] > 0;
    return stray ? [{ ...day, check: `Its day stands further up: ${headingText(day.line.s)}` }] : section;
  };
  const flush = (list: boolean) => {
    const here = { ...around, context: [...section, ...context], above: listed, below: list || (around.below && section.length === 0) };
    const from = page.found.length;
    paragraphs(page, waiting, here, waiting.length === whole && !around.above && !around.below);
    for (const found of page.found.slice(from)) {
      if ('block' in found) found.block.context = [...underDay(), ...context];
      if (days.length > 0) days[days.length - 1] += 1;
    }
    waiting = [];
  };
  const daysAbove = standsAbove(groups.map((g) => kindOf(page, g)), 'date');
  for (let i = 0; i < groups.length; ) {
    const list = listAt(page, groups, i);
    if (list) {
      const heading = headingAbove(page, list, waiting);
      flush(true);
      listItems(page, list, { ...around, context: [...heading, ...underDay(), ...context] }, heading);
      listed = true;
      i = list.next;
      continue;
    }
    const kind = kindOf(page, groups[i]);
    const [first, ...rest] = groups[i];
    const heading = (kind === 'date' && daysAbove) || kind === 'month' || /^\s*#{1,6}\s/.test(first.s) ? headingOf(page, first) : null;
    if (heading && (kind === 'date' || kind === 'month' || /^\s*#/.test(first.s))) {
      flush(false);
      section = heading.above;
      if (section[0]?.gives.date) days.push(0);
      page.tops.push(...section);
      if (heading.left) leave(page, first);
      if (rest.length > 0) groups[i] = rest;
      else i += 1;
      continue;
    }
    waiting.push(groups[i]);
    i += 1;
  }
  flush(false);
  page.tops.push(...context.filter((a) => !around.context?.includes(a)));
}

/**
 * One group of labels on top, and nothing below has its own: it holds for all.
 * Otherwise labels above a text belong to that text.
 */
function holdsForAll(page: Page, groups: Group[]): boolean {
  if (groups.length < 3 && !(groups[1] && listAt(page, groups, 1))) return false;
  if (!groups[0].every(isCommonLabel)) return false;
  const rest = groups.slice(1).map((g) => kindOf(page, g));
  return !rest.includes('labels') || rest[rest.length - 1] === 'labels';
}

/** Whether marks of this kind stand above their texts or below them, seen from where the page begins and ends. */
function standsAbove(kinds: GroupKind[], kind: 'labels' | 'date' | 'name'): boolean {
  const order = kinds.filter((k) => k === kind || k === 'text');
  if (order[0] === kind) return true;
  if (order[order.length - 1] === kind) return false;
  // Text at both ends: a day begins what follows it, a label or a name ends what came before.
  return kind === 'date' && order.includes(kind);
}

/**
 * Labels in a paragraph of their own belong to the text above them or below
 * it. A name can't go to a text that has one, and a title stands on top. When
 * nothing tells, they may be off by one, and each lesson says so.
 */
function whereLabelsStand(page: Page, groups: Group[], kinds: GroupKind[]): { above: boolean; unclear: boolean } {
  let above = 0;
  let below = 0;
  kinds.forEach((kind, i) => {
    if (kind !== 'labels') return;
    const [before, after] = [groups[i - 1], groups[i + 1]].map((g) => (g ? look(page, g) : null));
    const keys = groups[i].flatMap((l) => readLabel(l.s)?.key ?? []);
    const taken = (s: Said | null) => !!s && ((keys.includes('who') && s.name) || keys.some((k) => s.labels.has(k)));
    if (!before || taken(before) || keys.includes('title')) above += 1;
    if (!after || taken(after) || keys.includes('reflection')) below += 1;
  });
  if (above !== below) return { above: above > below, unclear: false };
  const order = kinds.filter((k) => k === 'labels' || k === 'text');
  const between = order.includes('labels') && order[0] === 'text' && order[order.length - 1] === 'text';
  return { above: between || standsAbove(kinds, 'labels'), unclear: between };
}

/** What stands above a list: right above it, or as the last paragraph before it. */
function headingAbove(page: Page, list: List, waiting: Group[]): Above[] {
  const { intro } = list;
  const named = list.items.every((x) => look(page, x.lines).name);
  const read = (line: Line): Above[] => {
    const label = readLabel(line.s) ? readTopLabel(line, page.options) : null;
    const heading = label ? { above: [label] } : readLabel(line.s) ? null : headingOf(page, line, named);
    if (!heading || heading.left) leave(page, line);
    page.tops.push(...(heading?.above ?? []));
    return heading?.above ?? [];
  };
  if (intro.length > 0) return intro.flatMap(read);
  const above = waiting[waiting.length - 1];
  if (!above || isEscaped(above[0].s)) return [];
  const kind = kindOf(page, above);
  const alone = above.length === 1 && kind !== 'name' && kind !== 'long' && !!headingOf(page, above[0]);
  if (kind !== 'labels' && !alone) return [];
  // Labels that stand below a text belong to it.
  if (kind === 'labels' && waiting.length > 1) return [];
  waiting.pop();
  return above.flatMap(read);
}

function listItems(page: Page, list: List, around: Around, heading: Above[]) {
  let last: Block | null = null;
  const top = list.items[0].group;
  const together = list.items.filter((x) => x.group === top).length > 1;
  for (const { mark, lines, group } of list.items) {
    const [first, ...rest] = lines;
    // Behind a gap in a list that has none before, the heading may not hold any more.
    const context = together && group > top ? around.context?.map((a) => (heading.includes(a) ? { ...a, check: a.check ?? `Its heading stands further up: ${headingText(a.line.s)}` } : a)) : around.context;
    const label = readLabel(first.s);
    // A label in a bullet of its own belongs to the lesson above it.
    if (last && list.split === 'bullets' && label && !(label.borrowed && SENTENCE_END.test(label.value))) {
      last.lines.push(...lines);
      continue;
    }
    const block: Block = { ...(mark.heading ? { head: first, lines: [] } : { lines: [first] }), bulleted: list.split === 'bullets', context, split: list.split, habits: page.habits };
    const end = list.split === 'list' && !mark.heading ? endOf(page, block, rest) : rest.length;
    block.lines.push(...rest.slice(0, end));
    last = block;
    page.found.push({ block });
    if (!isEmpty(rest.slice(end))) soft(page, rest.slice(end), { ...around, above: true, below: true });
  }
}

// ---------------------------------------------------------------
// Paragraphs
// ---------------------------------------------------------------

interface Unit {
  lines: Line[];
  /** Labels that stand above it, behind a blank line. */
  above: Line[];
  check?: string;
}

function paragraphs(page: Page, groups: Group[], around: Around, alone: boolean) {
  const units = unitsOf(page, groups);
  units.forEach((unit, i) => {
    const doubt = isPlain(page, unit) ? doubtAbout(page, units, i, around) : null;
    if (doubt === 'no lesson') {
      leave(page, ...unit.lines);
      return;
    }
    const { parts, byLine, guess } = partsOf(page, titled(page, unit.lines), alone && units.length === 1);
    const split: Split = byLine ? 'lines' : alone && units.length === 1 && parts.length === 1 ? 'one' : 'paragraphs';
    const numbered = !isEscaped(unit.lines[0].s) && readMark(unit.lines[0].s)?.weak ? 'It may begin with the number of a list' : null;
    const listed = parts.length === 1 && holdsList(page, unit.lines) ? 'Its list may be lessons of their own' : null;
    const check = guess ?? unit.check ?? around.check ?? numbered ?? listed ?? doubt;
    parts.forEach((lines, k) => {
      const above = k === 0 && unit.above.length > 0 ? [...unit.above, { s: '', n: unit.above[unit.above.length - 1].n }] : [];
      add(page, split, { lines: [...above, ...lines], context: around.context, ...(check ? { check } : {}) });
    });
  });
}

/** "What Father used to say / (in the hospital) / - Ask the second question. / - …" */
function holdsList(page: Page, lines: Line[]): boolean {
  const items = lines.flatMap((l, i) => (!isEscaped(l.s) && readMark(l.s) && !look(page, lines.slice(0, i + 1)).name ? [i] : []));
  return items.length > 1 && items[0] > 0 && !/[:：]$/.test(lines[items[0] - 1].s.trim());
}

/** Neither a name nor a label nor a quotation: nothing shows that it is a lesson. */
const isPlain = (page: Page, u: Unit) =>
  u.above.length === 0 && !look(page, u.lines).name && !opensQuote(unmark(u.lines[0].s.trim())) && !u.lines.some((l) => readLabel(l.s) || tagsBehind(l.s.trim()).tags.length > 0);

/**
 * What a plain paragraph may be besides a lesson: the talk around a list, or
 * a heading. In doubt it stays a lesson that says so, and his words are kept.
 */
function doubtAbout(page: Page, units: Unit[], i: number, around: Around): string | null {
  const unit = units[i];
  const [first, last] = [i === 0, i === units.length - 1];
  const where = first && last ? (around.above && around.below ? 'around' : around.below ? 'before' : around.above ? 'after' : null) : first ? 'before' : last ? 'after' : null;
  if (around.outside || isChatter(unit.lines) || (where && isTalk(unit.lines, where))) return 'no lesson';
  const line = unit.lines.length === 1 && !isEscaped(unit.lines[0].s) ? unmark(unit.lines[0].s.trim()) : '';
  const open = !!line && !SENTENCE_END.test(line);
  if (units.length === 1) {
    if (!around.above && !around.below) return null;
    const heading = around.below && !around.above && !around.own && (open || around.attached);
    return heading ? 'no lesson' : 'It stands outside the list';
  }
  const next = units[i + 1];
  const whole = units.filter((u) => !isPlain(page, u) || SENTENCE_END.test(u.lines[u.lines.length - 1].s.trim())).length >= units.length / 2;
  const short = open && words(line).length <= (isArabic(line) ? 2 : 6);
  return short && whole && next && (!isPlain(page, next) || SENTENCE_END.test(next.lines[next.lines.length - 1].s.trim())) ? 'It may be a heading' : null;
}

/** Groups of lines with what belongs to them: a name below, labels above, the rest of an open quotation. */
function unitsOf(page: Page, groups: Group[]): Unit[] {
  const kinds = groups.map((g) => kindOf(page, g));
  const labels = whereLabelsStand(page, groups, kinds);
  const namesAbove = kinds.find((k) => k === 'name' || k === 'text') === 'name' && standsAbove(kinds, 'name') && kinds[kinds.length - 1] === 'text';
  const units: Unit[] = [];
  let waiting: Line[] = [];
  groups.forEach((group, i) => {
    const kind = kinds[i];
    const last = units[units.length - 1];
    const below = () => void last.lines.push(...group);
    if (last && waiting.length === 0 && isOpenQuotation(text(last.lines).join(' '))) {
      last.lines.push({ s: '', n: group[0].n - 1 }, ...group);
    } else if (kind === 'name') {
      if (namesAbove) waiting.push({ s: `Who: ${nameLine(unmark(group[0].s.trim()), page.options.isKnown) ?? unmark(group[0].s.trim())}`, n: group[0].n });
      else if (last && waiting.length === 0 && !look(page, last.lines).name) below();
      else leave(page, ...group);
    } else if (kind === 'labels' && !labels.above && last) below();
    else if (kind === 'labels') waiting.push(...group);
    else if (kind === 'long' && last) below();
    else if (kind === 'date' && last) below();
    else if (kind === 'year' || (kind === 'url' && last)) leave(page, ...group);
    else if (kind === 'heading') {
      const until = kinds.findIndex((k, x) => x > i && k === 'heading');
      const texts = kinds.slice(i + 1, until < 0 ? undefined : until).filter((k) => k === 'text').length;
      if (texts === 1 && readsAsTitle(headingText(group[0].s))) waiting.push({ s: `Title: ${headingText(group[0].s)}`, n: group[0].n });
      else leave(page, ...group);
    } else if (last && waiting.length === 0 && loneName(page, group, groups[i + 1], last)) below();
    else {
      const doubt = waiting.length > 0 && labels.unclear;
      units.push({ lines: [...group], above: waiting, ...(doubt ? { check: 'Its labels stand between two texts' } : {}) });
      waiting = [];
    }
  });
  // "Note: buy less, choose well." where nothing else is said.
  if (waiting.length > 0) units.push({ lines: waiting, above: [] });
  return units;
}

/** "“Quote.”", a blank line, "Socrates": a name behind a blank line, under a quotation that has none. */
function loneName(page: Page, group: Group, next: Group | undefined, last: Unit): boolean {
  if (group.length > 1) return false;
  const line = unmark(group[0].s.trim());
  const name = readCredit(line, page.options.isKnown).who[0] ?? '';
  if (SENTENCE_END.test(line) || !(page.options.isKnown?.(name) || (isOnlyName(name) && words(name).length <= 5))) return false;
  const said = look(page, last.lines);
  return said.quotation && !said.name && (!next || opensQuote(unmark(next[0].s.trim())));
}

/** "## On patience" or "**On patience**" above a text is its title, or says who, or when. */
function titled(page: Page, lines: Line[]): Line[] {
  const [first, ...rest] = lines;
  const s = first.s.trim();
  const marked = /^#{1,6}\s+\S/.test(s) || /^(?:\*\*[^*]+\*\*|__[^_]+__)$/.test(s);
  if (!marked || rest.length === 0 || !look(page, rest).text) return lines;
  const t = headingText(s);
  if (readDate(t, page.options.year)) return [{ ...first, s: t }, ...rest];
  const heading = headingOf(page, first);
  if (heading?.above[0]?.gives.who && !look(page, rest).name) return [{ ...first, s: `Who: ${t}` }, ...rest];
  return readsAsTitle(t) ? [{ ...first, s: `Title: ${t}` }, ...rest] : lines;
}

// ---------------------------------------------------------------
// Several lessons without a blank line between them
// ---------------------------------------------------------------

interface Seen {
  line: Line;
  s: string;
  label: Label | null;
  name: boolean;
  inline: boolean;
  opens: boolean;
  /** "Seneca: “…”" */
  front: boolean;
  /** Neither a name nor a mark of any kind. */
  text: boolean;
}

function partsOf(page: Page, lines: Line[], alone: boolean): { parts: Line[][]; byLine: boolean; guess?: string } {
  const seen = lines.map((line) => see(page, line));
  findNames(page, seen);
  const list = seen.filter((x) => x.s);
  const broken = brokenByPage(list.filter((x) => !x.name).map((x) => x.s));
  if (list.length > 1 && !broken && list.filter((x) => x.inline).length > 1) return { parts: byNames(seen), byLine: true };
  if (alone && list.length > 1 && !broken && list.every((x) => x.text && SENTENCE_END.test(x.s) && !readMark(x.line.s))) {
    return { parts: list.map((x) => [x.line]), byLine: true, guess: 'Divided line by line' };
  }
  // A name between the lines shows that they are several lessons, however even their lengths are.
  const last = list.map((x) => x.text).lastIndexOf(true);
  return { parts: broken && !list.slice(0, last).some((x) => x.name) ? [lines] : byPattern(seen), byLine: false };
}

function see(page: Page, line: Line): Seen {
  const s = line.s.replace(/^\s*(?:>\s?)+/, '').trim();
  if (isEscaped(s)) return { line, s, label: null, name: false, inline: false, opens: false, front: false, text: true };
  const { text: said } = tagsBehind(unmark(s));
  const { isKnown, year } = page.options;
  const label = readLabel(s);
  const name = !!nameLine(said, isKnown);
  return {
    line,
    s,
    label,
    name,
    inline: !label && !name && !!inlineName(said, { isKnown, ...page.habits }),
    opens: opensQuote(said),
    front: !label && !!nameInFront(said, isKnown),
    text: !!s && !label && !name && !isTagLine(s) && !readDate(s, year),
  };
}

/** "“Quote.” / Socrates / “Quote.” / Solon": a line of capitals between two quotations is a name. */
function findNames(page: Page, seen: Seen[]) {
  const { isKnown } = page.options;
  seen.forEach((x, i) => {
    if (!x.text || x.opens || x.inline || SENTENCE_END.test(x.s) || !isQuotation(unmark(seen[i - 1]?.s ?? ''))) return;
    const name = readCredit(unmark(x.s), isKnown).who[0] ?? '';
    if ((isKnown?.(name) || isOnlyName(name)) && (!seen[i + 1]?.s || seen[i + 1].opens)) Object.assign(x, { name: true, text: false });
  });
}

/** Each line that ends with a name ends a lesson; a verse goes on until its last line. */
function byNames(seen: Seen[]): Line[][] {
  const parts: Line[][] = [];
  let open = false;
  for (const x of seen) {
    if (!x.s) continue;
    const before = parts[parts.length - 1];
    if (before && (!x.text || (open && !x.opens))) before.push(x.line);
    else parts.push([x.line]);
    open = x.text && !x.inline && !SENTENCE_END.test(x.s);
  }
  return parts;
}

/** Text and name, text and name; or labels above each text, or below each. */
function byPattern(seen: Seen[]): Line[][] {
  const parts: Line[][] = [];
  let has = { text: false, name: false, labels: new Set<Label['key']>(), long: false };
  const labelsFirst = !!seen.find((x) => x.s)?.label;
  const nameAhead = (i: number) => {
    for (const x of seen.slice(i + 1)) {
      if (x.name) return true;
      if (!x.text || x.opens || x.inline) return false;
    }
    return false;
  };
  const textAhead = (i: number) => seen.slice(i + 1).some((x) => x.text || x.label?.key === 'text');
  const again = (x: Seen) => !!x.label && has.labels.has(x.label.key);
  const starts = (x: Seen, i: number): boolean => {
    if (!has.text) return false;
    if (x.label) return (labelsFirst || x.label.key === 'text') && again(x) && (textAhead(i) || x.label.key === 'text');
    if (!x.text) return false;
    if (x.front) return true;
    const own = x.opens || x.inline || nameAhead(i);
    if (has.name) return own;
    if (has.labels.size === 0 || has.long || labelsFirst) return false;
    return own || seen.slice(i + 1).some(again);
  };
  seen.forEach((x, i) => {
    if (parts.length === 0 || starts(x, i)) {
      parts.push([]);
      has = { text: false, name: false, labels: new Set(), long: false };
    }
    parts[parts.length - 1].push(x.line);
    if (x.label) {
      has.labels.add(x.label.key);
      has.long = has.text && (x.label.key === 'reflection' || x.label.key === 'original');
      if (x.label.key === 'text') has.text = true;
    }
    if (x.name || x.inline || x.front) has.name = true;
    if (x.text) has.text = true;
  });
  return parts;
}

// ---------------------------------------------------------------
// Divided the way he chose
// ---------------------------------------------------------------

/** One lesson for each of something. A line that is only a number stays the number of what follows. */
function divideAs(split: Split, page: Page, raw: Line[]) {
  const lines = pictureBullets(page, raw);
  page.habits = habitsOf(lines, page.options);
  const alone = (part: Line[], as: Split = split) => {
    const at = part.findIndex((l) => !blank(l));
    if (at < 0) return;
    const number = numberOf(page, part[at]);
    const rest = part.slice(at + 1).filter((l) => {
      // A second number has no place in one lesson.
      const more = numberOf(page, l);
      if (more && !more.head) leave(page, l);
      return !(more && !more.head);
    });
    add(page, as, number ? { number: number.number, there: number.full ? page.options.inBook?.(number.key) : undefined, start: part[at], head: { s: number.head, n: part[at].n }, lines: rest, own: number.full && !number.bulleted, bulleted: number.bulleted, keepBreaks: number.full } : { lines: [part[at], ...rest] });
  };
  if (split === 'one') alone(lines);
  else if (split === 'lines') linesAlone(page, lines).forEach((part) => alone(part));
  else if (split === 'paragraphs') paragraphsAlone(page, lines).forEach((part) => alone(part));
  else if (split === 'rules') {
    const parts: Line[][] = [[]];
    for (const l of lines) {
      if (isRule(l.s) || isFence(l.s) || isLoneHash(l.s)) parts.push([]);
      else parts[parts.length - 1].push(l);
    }
    parts.forEach((part) => alone(part));
  } else if (split === 'list' || split === 'bullets') marksAlone(page, lines, split);
  else mixed(page, lines, {});
}

/** A name, a label and hashtags are no lesson of their own, and neither is a number. */
function linesAlone(page: Page, lines: Line[]): Line[][] {
  const parts: Line[][] = [];
  let open = false;
  for (const line of lines) {
    if (blank(line) || isRule(line.s) || isFence(line.s) || isLoneHash(line.s)) continue;
    const x = see(page, line);
    const number = numberOf(page, line);
    if (parts.length > 0 && (open || (!number && !x.text && !x.inline))) parts[parts.length - 1].push(line);
    else parts.push([line]);
    open = !!number && !number.head;
  }
  return parts;
}

function paragraphsAlone(page: Page, lines: Line[]): Line[][] {
  const parts: Line[][] = [];
  let open = false;
  for (const group of groupsOf(lines.filter((l) => !isRule(l.s) && !isFence(l.s)))) {
    const kind = kindOf(page, group);
    const number = numberOf(page, group[0]);
    if (kind === 'year') leave(page, ...group);
    else if (parts.length > 0 && !number && (open || kind === 'name' || kind === 'labels')) parts[parts.length - 1].push(...group);
    else parts.push([...group]);
    open = group.length === 1 && !!number && !number.head;
  }
  return parts;
}

/** Every item of a list, wherever it stands; what is before the first one is no part of it. */
function marksAlone(page: Page, lines: Line[], split: 'list' | 'bullets') {
  const kind = split === 'list' ? 'number' : 'bullet';
  const marks = lines.map((l) => {
    const m = isEscaped(l.s) ? null : readMark(l.s);
    return m?.kind === kind ? m : null;
  });
  const outer = Math.min(...marks.flatMap((m) => (m ? [m.indent] : [])));
  let last: Block | null = null;
  lines.forEach((line, i) => {
    const mark = marks[i];
    if (mark && mark.indent <= outer + 1) {
      last = { lines: [{ s: mark.text, n: line.n }], bulleted: kind === 'bullet', split, habits: page.habits };
      page.found.push({ block: last });
    } else if (last) last.lines.push(line);
    else leave(page, line);
  });
  if (!last) {
    page.left = [];
    mixed(page, lines, {});
  }
}
