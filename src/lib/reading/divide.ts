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
import { findClippings, messageDays, readClippings, readExcerpts, readMessage, withoutCitation, type Message } from './apps';
import { isOurHead, isTalk, readHead, readTopLabel, YEAR_TAG } from './around';
import { findTables, readRows, type Table } from './cells';
import { divideAs } from './chosen';
import { endOf, isPlain } from './ends';
import type { Above, Block } from './lesson';
import { partsOf } from './lines';
import { hasList } from './lists';
import { isFence, isLoneHash, isRule, isStarred, readMark } from './marks';
import { readDashed, type NumberLine } from './numbers';
import { add, blank, groupsOf, habitsOf, headingOf, isEmpty, kindOf, leave, numberOf, pictureBullets, text, withoutNumber, type Around, type Page } from './page';
import { soft } from './soft';
import { isEscaped, readLabel } from './text';
import type { ISODate } from '../../types/commonplace';
import type { Line, ReadOptions, Split } from './types';

/** `raw` has the same lines with the tabs at their ends, which are empty cells. */
export function divide(lines: Line[], options: ReadOptions, raw: string[] = text(lines)): Page {
  const page: Page = { options, found: [], left: [], habits: {}, tops: [], dashed: new Set([...dashedYears(lines, options.year), ...(options.dashed ?? [])]) };
  const own = withoutWrapping(lines);
  if (options.split && options.split !== 'cells') {
    const below = listHead(page, own.map(withoutTabs));
    if (!divideAs(options.split, page, below)) mixed(page, below, {});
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

/** "26-06" is a number in the year 2026, and "2024-1, 2024-2" are some in any year. "26.1" is a day, unless "26.2" is there too. */
export function dashedYears(lines: Line[], year: number): Set<string> {
  const found = new Map<string, Set<string>>();
  for (const { s } of lines) {
    const n = readDashed(s);
    if (n) found.set(n.year + n.sign, (found.get(n.year + n.sign) ?? new Set()).add(n.number));
  }
  const own = [String(year), String(year % 100).padStart(2, '0')];
  return new Set([...found].filter(([y, numbers]) => (y.endsWith('.') ? own.includes(y.slice(0, -1)) && numbers.size > 1 : own.includes(y.slice(0, -1)) || numbers.size > 1)).map(([y]) => y));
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

/** Cells and clippings are found wherever they stand; the rest is text. */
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

function listHead(page: Page, lines: Line[]): Line[] {
  const start = lines.findIndex((l) => !blank(l));
  if (start < 0) return lines;
  const head = numberOf(page, lines[start]) ? null : readHead(lines[start].s, page.options.year);
  if (head) {
    page.ours = isOurHead(lines[start].s);
    page.year = head.year;
    if (head.theme) page.theme = head.theme;
  }
  const rest = head ? lines.slice(start + 1) : lines;
  const tagged = rest.filter((l) => !isEscaped(l.s) && YEAR_TAG.test(l.s));
  if (tagged.length === 0) return rest;
  page.year ??= Number(YEAR_TAG.exec(tagged[0].s)![1]);
  return rest.map((l) => (tagged.includes(l) ? { ...l, s: l.s.replace(YEAR_TAG, '') } : l));
}

/** What begins a lesson, or divides two. */
type Start =
  | { kind: 'number'; line: Line; number: NumberLine }
  | { kind: 'message'; line: Line; message: Message }
  | { kind: 'hash' | 'rule' | 'fence'; line: Line };

interface Piece {
  start: Start | null;
  lines: Line[];
}

/** Numbers, messages, lines of dashes, and whatever stands between them. */
function mixed(page: Page, raw: Line[], around: Around) {
  const cited = readExcerpts(raw, (...lines) => leave(page, ...lines)).map((l) => ({ ...l, s: withoutCitation(l.s) }));
  const { lines, book } = readwise(page, pictureBullets(page, cited));
  page.habits = habitsOf(lines, page.options);
  page.headed = lines.some((l, i) => !readMark(l.s) && !!readMark(lines[i + 1]?.s ?? '') && !!headingOf(page, l)?.above.some((a) => a.gives.who && !a.check));
  const { pieces, top } = withoutTop(page, cut(page, lines));
  const context = [...(around.context ?? []), ...book, ...top];
  const dayOf = messageDays(pieces.flatMap((p) => (p.start?.kind === 'message' ? [p.start.message] : [])), page.options);
  const numbered = pieces.some((p) => p.start?.kind === 'number');
  const closed = closedBy(pieces);
  const open = openOnes(page, pieces);
  const odd = oddOnes(pieces);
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
      closed: odd.has(piece) ? 'perhaps' : start && next && kindOfStart(start) === kindOfStart(next) ? undefined : closed.get(kindOfStart(start ?? next)),
      open: open.has(kindOfStart(start)),
      ...(start?.kind === 'number' ? { under: start.number.full ? start.number.number : `#${start.number.number}` } : {}),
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
        ...(here.open ? { habits: { ...page.habits, thoughts: true } } : {}),
      };
      withRest(page, 'numbers', block, piece.lines, next?.kind === 'number' ? { ...here, check: withoutNumber(here.under!) } : here);
    } else if (start?.kind === 'message') {
      message(page, start.message, dayOf(start.message), start.line, piece.lines, here, next?.kind === 'message');
    } else if (start?.kind === 'hash') {
      // A lesson of ours that has no number yet.
      const star = isStarred(start.line.s) ? { start: start.line, head: { s: '★', n: start.line.n } } : {};
      withRest(page, numbered ? 'numbers' : 'rules', { ...star, lines: [], own: true, keepBreaks: true, context }, piece.lines, here);
    } else if ((start?.kind === 'rule' && divided) || (!start && next?.kind === 'rule' && divided && !numbered)) {
      section(page, piece.lines, here, numbered, !start || next?.kind !== 'rule');
    } else soft(page, piece.lines, here);
  });
}

/** Labels right above the first number hold for all of them. */
function withoutTop(page: Page, pieces: Piece[]): { pieces: Piece[]; top: Above[] } {
  const lines = pieces.length > 1 && !pieces[0].start ? pieces[0].lines.filter((l) => !blank(l)) : [];
  if (lines.length === 0 || groupsOf(pieces[0].lines).length > 1 || kindOf(page, lines) !== 'labels') return { pieces, top: [] };
  const read = lines.map((line) => ({ line, above: readTopLabel(line, page.options, lines) }));
  leave(page, ...read.filter((x) => !x.above).map((x) => x.line));
  const top = read.flatMap((x) => x.above ?? []);
  page.tops.push(...top);
  return { pieces: pieces.slice(1), top };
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

/** The kinds of numbered lessons that mostly have a paragraph below their own: a thought of his, in each of them. */
function openOnes(page: Page, pieces: Piece[]): Set<ReturnType<typeof kindOfStart>> {
  return new Set((['number', 'place'] as const).filter((kind) => {
    const all = pieces.filter((p) => kindOfStart(p.start) === kind);
    const more = all.filter((p) => groupsOf(p.lines).slice(1).some((g) => kindOf(page, g) === 'text' && isPlain(page, g)));
    return more.length > 1 && more.length >= all.length * 0.6;
  }));
}

/** Of three lessons or more of one kind the only one with a blank line inside: something else may have got in there. */
function oddOnes(pieces: Piece[]): Set<Piece> {
  const odd = new Set<Piece>();
  for (const kind of ['number', 'place', 'hash'] as const) {
    const inside = pieces.filter((p, i) => kindOfStart(p.start) === kind && kindOfStart(pieces[i + 1]?.start) === kind);
    const more = inside.filter((p) => groupsOf(p.lines).length > 1);
    if (inside.length > 2 && more.length === 1) odd.add(more[0]);
  }
  return odd;
}

/** Readwise: a head with the author and the title, then "## Highlights". Nothing but headings, labels and a picture stands in it. */
function readwise(page: Page, lines: Line[]): { lines: Line[]; book: Above[] } {
  const at = lines.findIndex((l) => /^##\s+highlights\s*$/i.test(l.s));
  const isHead = ({ s }: Line) => !s.trim() || /^\s*(?:#{1,2}\s|!\[)/.test(s) || !!readLabel(s);
  if (at < 0 || !lines.slice(0, at).every(isHead)) return { lines, book: [] };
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
  const end = endOf(page, block, lines, around);
  const own = lines.slice(0, end);
  const more = !block.check && around.closed && hasMore(page, block, own);
  add(page, split, { ...block, lines: [...block.lines, ...own], ...(more ? { check: 'Its last lines may be a lesson of their own' } : {}) });
  if (isEmpty(lines.slice(end))) return;
  const labelled = groupsOf(own).some((g) => kindOf(page, g) === 'labels');
  soft(page, lines.slice(end), { ...around, above: true, labelled });
}

/** Paragraphs that nothing shows to be of this lesson, in a list where no other lesson has any. */
function hasMore(page: Page, block: Block, lines: Line[]): boolean {
  const begun = [...(block.head ? [block.head] : []), ...block.lines].some((l) => !blank(l));
  const groups = groupsOf(lines).slice(begun && blank(lines[0]) ? 0 : 1);
  const more = groups.filter((g) => kindOf(page, g) === 'text').length;
  const { there } = block;
  const known = there ? [there.body, there.reflection ?? ''].flatMap((s) => s.split(/\n\s*\n/)).filter((s) => s.trim()).length - 1 : 0;
  return more > known;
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

function message(page: Page, m: Message, date: ISODate | null, line: Line, lines: Line[], around: Around, inside: boolean) {
  if (m.empty) {
    leave(page, line);
    if (!isEmpty(lines)) soft(page, lines, around);
    return;
  }
  const day: Above[] = date ? [{ line, gives: { date }, used: true, own: true }] : [];
  const context = around.context ?? [];
  const block: Block = { start: { s: line.s, n: line.n }, lines: [{ s: m.text, n: line.n }], context: [...day, ...context] };
  // Up to the next message all was sent that day; what stands below the last one may be from anywhere.
  const rest = inside ? [...day.map((a) => ({ ...a, own: false, check: 'Its day is that of the message above it' })), ...context] : context;
  withRest(page, 'app', block, lines, { ...around, context: rest });
}

