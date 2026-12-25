/**
 * Reading the lines of one lesson.
 *
 * `strict` reads our own text format and nothing else: the exact inverse of
 * `lessonToText`. Without it the reader also understands what other people,
 * programs and years of habit put into a list, and says what it guessed.
 */
import type { ISODate } from '../../types/commonplace';
import { splitSynthesis } from '../fragments';
import { isMonth, readDate } from './dates';
import { readMark } from './marks';
import { inlineName, isArabicName, isArabicNameBeside, isClearArabic, isHomely, isOfTheCalendar, isOnlyName, isRemarkInArabic, isSomebody, looksLikeName, maySignArabic, nameInFront, nameLine, readCredit, readWho, type Inline } from './names';
import {
  isArabic,
  isBookSource,
  isOpenQuotation,
  isQuotation,
  isTagLine,
  isYes,
  opensQuote,
  readLabel,
  SENTENCE_END,
  splitItems,
  splitThemes,
  tagsBehind,
  tagsIn,
  unlink,
  unmark,
  western,
  words,
  type Label,
} from './text';
import type { Field, InBook, Line, ReadLesson, ReadOptions, Split, Work } from './types';

export { isTagLine } from './text';

/** Something that stands above several lessons and holds for each: a heading, labels on top. */
export interface Above {
  line: Line;
  gives: Pick<ReadLesson, 'who' | 'from' | 'themes' | 'date'>;
  /** Why it is a guess. */
  check?: string;
  /** Some lesson took it. Else the line is not part of any. */
  used?: boolean;
  /** Those that did. */
  by?: ReadLesson[];
  /** It belongs to this lesson alone: the day of a message, the book of a clipping. */
  own?: boolean;
}

/** The lines between two dividers, before anybody looked inside. */
export interface Block {
  number?: string;
  /** What the lesson of this number says in the book. */
  there?: InBook;
  /** What stands behind the number on its line. */
  head?: Line;
  /** The whole line with the number. */
  start?: Line;
  lines: Line[];
  /** Read only our own marks. */
  strict?: boolean;
  /** The number stood alone at the start of its line, as we write it. */
  own?: boolean;
  /** Bullets inside belong to the list, not to the text. */
  bulleted?: boolean;
  /** Line breaks are as typed, never a page's. */
  keepBreaks?: boolean;
  /** Why the division itself is a guess. */
  check?: string;
  context?: Above[];
  /** In this list names stand behind a dash or in brackets at the end, or alone on the last line or the first. */
  habits?: Habits;
  split?: Split;
}

export interface Habits {
  dashed?: boolean;
  bracketed?: boolean;
  below?: boolean;
  /** The other way round: a name, and right below it the quotation. */
  above?: boolean;
  /** Below the name of most of its lessons stands a thought of his. */
  thoughts?: boolean;
}

const STAR = /^(?:★|⭐\u{fe0f}?|🌟|☆|\*(?=\s|$))\s*/u;
/** At the start of a text a "*" is a bullet, and only the pictures are a star. */
const STAR_LINE = /^(?:★|⭐\u{fe0f}?|🌟|☆)\s*/u;

export function readBlock(block: Block, options: ReadOptions): ReadLesson | null {
  const out: ReadLesson = {
    ...(block.number ? { number: block.number } : {}),
    body: '',
    emptied: [],
    guessed: [],
    checks: [...(block.check ? [block.check] : []), ...block.lines.flatMap((l) => l.check ?? [])],
    lines: [0, 0],
  };
  let head = block.head?.s.trim() ?? '';
  const star = STAR.exec(head);
  if (star) {
    out.important = true;
    head = head.slice(star[0].length).trim();
  }
  if (block.strict) readStrict(out, block, head, options);
  else {
    readTolerant(out, block, head, options);
    bookBelow(out, [head, ...block.lines.map((l) => l.s)].filter((s) => s.trim()), options);
  }
  if (!saysSomething(out)) return null;

  for (const above of block.context ?? []) takeFromAbove(out, above);
  out.checks = unique(out.checks);
  out.guessed = unique(out.guessed);
  const used = [...(block.start ?? block.head ? [(block.start ?? block.head)!] : []), ...block.lines.filter((l) => l.s.trim())];
  if (used.length > 0) out.lines = [used[0].n, used[used.length - 1].n];
  return out;
}

/** A text, or a number with something to change in the lesson that has it. */
function saysSomething(out: ReadLesson): boolean {
  if (out.body || out.title || out.original) return true;
  const fields = out.who?.length || out.whoByQuote || out.also || out.from || out.themes || out.date || out.reflection || out.links;
  return !!out.number && (!!fields || out.important !== undefined || out.shareable !== undefined || out.emptied.length > 0 || out.checks.length > 0);
}

/** "Marcus Aurelius / “You have power over your mind.” / — Meditations": with the person above, a title behind the dash below is the book. */
function bookBelow(out: ReadLesson, lines: string[], { isKnown, isWork }: ReadOptions) {
  if (out.who?.length !== 2 || out.whoByQuote || out.from || lines.length < 3) return;
  // `namesInTurn` has written the line above as a label.
  const [first, last] = [lines[0].replace(/^Who: /, ''), lines[lines.length - 1]].map((s) => unmark(s).trim());
  const title = last.replace(/^[—–―-]\s*/, '');
  const isTitle = isWork?.(title) || words(title).length === 1 || /\s\p{Ll}/u.test(title);
  if (title === last || title === first || !out.who.includes(first) || !out.who.includes(title) || isKnown?.(title) || !isTitle) return;
  out.who = [first];
  out.from = [{ title }];
  if (isWork?.(title)) return;
  out.checks.push(`Taken as the book: ${title}`);
  out.guessed.push('who', 'from');
}

/** What a lesson says itself goes before what stands above it; themes add up. */
function takeFromAbove(out: ReadLesson, above: Above) {
  const { who, from, themes, date } = above.gives;
  const took: NonNullable<ReadLesson['inherited']> = {};
  if (who?.length && !out.who?.length && !out.whoByQuote) took.who = out.who = who;
  if (from?.length && !out.from) took.from = out.from = from;
  if (themes?.length) {
    const more = themes.filter((t) => !out.themes?.includes(t));
    out.themes = [...(out.themes ?? []), ...more];
    took.themes = more;
  }
  if (date && !out.date) took.date = out.date = date;
  if (Object.keys(took).length === 0) return;
  above.used = true;
  above.by = [...(above.by ?? []), out];
  if (!above.own) out.inherited = { ...out.inherited, ...took, ...(out.inherited?.themes ? { themes: [...out.inherited.themes, ...(took.themes ?? [])] } : {}) };
  if (!above.check) return;
  out.checks.push(above.check);
  out.guessed.push(...(['who', 'from', 'themes', 'date'] as const).filter((f) => above.gives[f]));
}

const unique = <T,>(list: T[]) => [...new Set(list)];

/** Text without blank lines around it, and never more than one inside. */
const tidy = (lines: string[]) => lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
/** The same, leaving everything inside as it is. */
const trimmed = (lines: string[]) => lines.join('\n').replace(/^(?:[ \t]*\n)+/, '').replace(/\s+$/, '');

/** Nothing goes without a word. */
const drop = (out: ReadLesson, what: string) => void out.checks.push(`Not kept: ${what}`);

// ---------------------------------------------------------------
// Labels
// ---------------------------------------------------------------

/** Fields whose text may go on over several lines. */
type LongField = 'reflection' | 'original';

interface Took {
  long?: LongField;
  who?: string;
  text?: string;
}

function takeLabel(out: ReadLesson, { key, value, detail }: Label, line: string, options: ReadOptions, strict: boolean): Took {
  const plain = strict ? value : unmark(value).trim();
  const empty = (field: Field) => {
    if (!plain) out.emptied.push(field);
    return !plain;
  };
  const again = (there: unknown) => {
    if (there) drop(out, withoutBullet(line));
    return !!there;
  };
  switch (key) {
    case 'title':
      if (!empty('title') && !again(out.title && out.title !== plain)) out.title = plain;
      return {};
    case 'who':
      return empty('who') ? {} : { who: strict ? plain : value };
    case 'also':
      out.also = [...(out.also ?? []), ...splitItems(plain, strict ? ';' : ';؛')];
      return {};
    case 'from':
      if (!empty('from')) out.from = [...(out.from ?? []), ...readWorks(value, strict)];
      return {};
    case 'themes': {
      // "tags: books, soul	112k likes": behind a tab stands something of the page it was copied from.
      const [said, ...rest] = strict ? [plain] : value.split(/\t+/);
      if (!empty('themes')) out.themes = unique([...(out.themes ?? []), ...(strict ? splitItems(said, ',') : splitThemes(said))]);
      if (rest.length > 0) drop(out, rest.join(' '));
      return {};
    }
    case 'date': {
      if (empty('date')) return {};
      const date = readDate(plain, options.year, true);
      if (!date) out.checks.push(`“${plain}” is not a date`);
      else if (!again(out.date && out.date !== date)) out.date = date;
      return {};
    }
    case 'links':
      if (!empty('links')) out.links = splitItems(western(plain), ',');
      return {};
    case 'star':
      out.important = isYes(plain);
      return {};
    case 'shareable':
      out.shareable = isYes(plain);
      return {};
    case 'original':
    case 'reflection':
      if (detail && key === 'original') out.language = detail;
      return { long: key };
    case 'text':
      return { text: value };
    case 'number':
      if (!out.number && /^[\d٠-٩]/.test(plain)) out.number = western(plain).replace(/^#/, '');
      else if (plain) drop(out, withoutBullet(line));
      return {};
    default:
      if (plain) drop(out, withoutBullet(line));
      return {};
  }
}

const withoutBullet = (line: string) => unmark(line.replace(/^\s*[-*•●◦○▪‣·+]\s+/, '')).trim();

/** Titles behind "From:"; an export writes them in italics, with the author behind a comma. */
export function readWorks(value: string, strict = false): Work[] {
  if (strict) return splitItems(value, ';').map((title) => ({ title }));
  const italics = [...value.matchAll(/(?:^|[\s(·;,])_([^_]+)_(?:,\s*([^_·;]+))?/g)];
  if (italics.length > 0) return italics.map((m) => ({ title: m[1].trim(), ...(m[2]?.trim() ? { author: m[2].trim() } : {}) }));
  return splitItems(unmark(unlink(value)).replace(/^_|_$/g, ''), ';؛').map((title) => ({ title }));
}

// ---------------------------------------------------------------
// Our own format
// ---------------------------------------------------------------

function readStrict(out: ReadLesson, block: Block, head: string, options: ReadOptions) {
  const body: string[] = [];
  const long: Record<LongField, string[] | null> = { reflection: null, original: null };
  let field: LongField | null = null;
  let names: string | null = null;
  for (const { s } of block.lines) {
    const escaped = s.startsWith('\\');
    const label = escaped ? null : readLabel(s);
    const dash: RegExpExecArray | null =
      !escaped && !label && !field && names === null ? /^—\s*(\S.*)$/.exec(s) : null;
    if (label) {
      const took = takeLabel(out, label, s, options, true);
      field = took.long ?? null;
      if (took.long) long[took.long] = label.value ? [label.value] : [];
      if (took.who) names = took.who;
      if (took.text) body.push(took.text);
    } else if (dash) {
      names = dash[1];
    } else if (field) {
      long[field]!.push(escaped ? s.slice(1) : s);
    } else if (names !== null && s.trim()) {
      // Words behind the names, without a label: his own.
      field = 'reflection';
      long.reflection = [...(long.reflection ?? []), escaped ? s.slice(1) : s];
    } else if (names === null) {
      body.push(escaped ? s.slice(1) : s);
    }
  }
  out.body = trimmed(body);
  if (head) {
    if (out.body && !out.title) out.title = head;
    else out.body = out.body ? `${head}\n${out.body}` : head;
  }
  for (const f of ['reflection', 'original'] as const) {
    if (long[f] === null) continue;
    const text = trimmed(long[f]);
    if (text) out[f] = text;
    else out.emptied.push(f);
  }
  if (names !== null) setNames(out, names, { ...options, isKnown: () => true }, true);
}

/** How many quotes the names are for. Without a text, "Seneca / Rumi" are those of a lesson with two. */
export const quotesOf = (body: string, names: string): number => splitSynthesis(body).length || names.split(/\s\/\s/).length;

/** Puts the names of a name line where they belong. */
function setNames(out: ReadLesson, names: string, options: ReadOptions, strict = false) {
  const read = readWho(names, quotesOf(out.body, names), options.isKnown, strict, options.isWork);
  if (read.whoByQuote) out.whoByQuote = read.whoByQuote;
  else out.who = read.who ?? [];
  takeCredit(out, read);
  if (read.mismatch) out.checks.push(read.mismatch);
}

/** The books that came with a name, and what came with it and has no place. */
function takeCredit(out: ReadLesson, { from, dropped, unsure }: { from: Work[]; dropped: string[]; unsure: string[] }) {
  if (from.length > 0) out.from = [...(out.from ?? []), ...from];
  if (dropped.length > 0) drop(out, dropped.join(', '));
  for (const title of unsure) out.checks.push(`Taken as the book: ${title}`);
}

// ---------------------------------------------------------------
// Everybody else's
// ---------------------------------------------------------------

/** One line of a lesson, looked at once. */
interface Piece {
  s: string;
  n: number;
  /** A backslash in front: text, whatever it looks like. */
  escaped: boolean;
  /** It began an item of a list inside the lesson. */
  item: boolean;
  indented: boolean;
  /** Behind a ">", in a lesson whose other lines have none: a quotation, whatever stands above it. */
  quoted: boolean;
  label: Label | null;
  /** What stands behind the dash, on a line that is only a name. */
  name: string | null;
  /** Behind a bullet under a bullet, in Arabic: nothing but its place shows the name. */
  unsure?: boolean;
  tags: string[];
  /** The line as he wrote it, for when its name turns out to be text. */
  written: string;
}

/** "24 Dec", "24/12/2026"; not "24/7" and "9/11", which are days only where nothing else can stand. */
const isDay = (s: string) => !!readDate(s, 2000) && !/^\D*\d{1,2}\D\d{1,2}\D*$/.test(western(s));

/** Whether a line behind a number is the lesson's title, and not already its text, or its day. */
export function readsAsTitle(title: string, own = false, isKnown?: ReadOptions['isKnown']): boolean {
  if (!title || SENTENCE_END.test(title) || opensQuote(title) || /^[—―]/.test(title) || isDay(title)) return false;
  const name = inlineName(title, { isKnown });
  if (name && (!name.guess || isKnown?.(readCredit(name.credit, isKnown).who[0] ?? ''))) return false;
  return own || (!name && !/[;:,]$/.test(title) && words(title).length <= 10);
}

function readTolerant(out: ReadLesson, block: Block, head: string, options: ReadOptions) {
  const { pieces: found, titles } = lookAt(block, !!head, options);
  let pieces = found;
  const [callout, ...others] = titles;
  for (const title of others) drop(out, title);
  const isText = (p: Piece) => !!p.s && (p.escaped || (!p.label && !p.name && !isTagLine(p.s) && !readDate(p.s, options.year))) || p.label?.key === 'text';

  if (callout) {
    // "[!quote] Seneca" says who, "[!quote] On patience" what it is about.
    if (options.isKnown?.(callout) && !pieces.some((p) => p.name)) out.who = [callout];
    else out.title = callout;
  }
  const dashed = /^[—―]+\s*(\S.*)$/.exec(head)?.[1];
  if (dashed && (pieces.some(isText) || !nameLine(unmark(head), options.isKnown))) {
    // "26#40 — Marcus Aurelius" above a text says who said it; "26#40 — On waiting" is its title.
    const name = readCredit(dashed, options.isKnown).who[0] ?? '';
    const free = !pieces.some((p) => p.name || p.label?.key === 'who');
    if (free && options.isKnown?.(name)) pieces = [look({ s: `Who: ${dashed}`, n: block.head!.n }, block, options), ...pieces];
    else if (free && words(name).length > 1 && looksLikeName(name)) out.checks.push(`May be the name: ${dashed}`);
    head = free && options.isKnown?.(name) ? '' : dashed;
  }
  if (head) {
    const title = unmark(head);
    // A dash and a name behind the words make a text of them, unless another text with its own name stands below.
    const named = pieces.some((p) => p.name || opensQuote(p.s) || inlineName(unmark(p.s), { isKnown: options.isKnown }));
    if (pieces.some(isText) && !out.title && readsAsTitle(title, block.own, named ? options.isKnown : () => true)) out.title = title;
    else {
      if (block.own && /[?؟]$/.test(title) && words(title).length <= 10 && pieces.some(isText)) out.checks.push(`May be the title: ${title}`);
      pieces = [look({ s: head, n: block.head!.n }, block, options), ...pieces];
    }
  }
  pieces = starInFront(out, pieces, isText);
  if (!pieces.some(isText)) labelAsText(pieces, block, options);

  const { text, long, labelled } = takeLabels(out, pieces, isText, block, options);
  takeTags(out, text, options, block);
  takeDate(out, text, options);
  let rest = text;
  const own = rest.filter((p) => !p.name).map((p) => p.s);
  // A printed page has its name at the end, not between its lines.
  const inside = rest.some((p, i) => p.name && rest.slice(i + 1).some((x) => x.s && !x.name));
  if (!block.keepBreaks && !inside && brokenByPage(own)) {
    rest = [look({ s: joinBroken(own), n: rest[0].n }, block, options), ...rest.filter((p) => p.name)];
    out.checks.push('Broken lines were joined');
  }
  const thought = readQuotes(out, rest, block, options);
  const reflection = [long.reflection ? tidy(long.reflection) : '', tidy(thought)].filter(Boolean).join('\n\n');
  if (reflection) out.reflection = reflection;
  else if (long.reflection) out.emptied.push('reflection');
  if (long.original) {
    const original = tidy(long.original);
    if (original) out.original = original;
    else out.emptied.push('original');
  }
  if (labelled.length > 0) takeLabelled(out, labelled, options);
  if (out.from) out.from = out.from.filter((w, i, all) => all.findIndex((x) => x.title === w.title && x.author === w.author) === i);
}

/** Names behind "Who:". Beside a name that stands with its quote they are more people of the lesson. */
function takeLabelled(out: ReadLesson, labelled: string[], options: ReadOptions) {
  const names = labelled.join('; ');
  if (!out.who?.length && !out.whoByQuote) {
    setNames(out, names, options);
    return;
  }
  const there = new Set([...(out.who ?? []), ...(out.whoByQuote?.flat() ?? []), ...(out.also ?? [])]);
  const read = readWho(names, 1, options.isKnown, false, options.isWork);
  const more = (read.who ?? []).filter((n) => !there.has(n));
  takeCredit(out, read);
  if (more.length === 0) return;
  if (out.whoByQuote) out.also = [...(out.also ?? []), ...more];
  else out.who = [...(out.who ?? []), ...more];
}

/** The lines of a lesson without the signs that belong to the list or the quotation around them. */
function lookAt(block: Block, below: boolean, options: ReadOptions): { pieces: Piece[]; titles: string[] } {
  const titles: string[] = [];
  const pieces: Piece[] = [];
  const inQuotation = (s: string) => /^\s*>/.test(s);
  const some = block.lines.some((l) => inQuotation(l.s)) && block.lines.some((l) => l.s.trim() && !inQuotation(l.s));
  const listed = listedItems(block, options);
  for (const line of block.lines) {
    const quoted = line.s.replace(/^\s*(?:>\s?)+/, '');
    const callout = /^\s*\[!\w+\][+-]?\s*(.*)$/.exec(quoted);
    if (callout && !pieces.some((p) => p.s)) {
      if (callout[1]) titles.push(unmark(callout[1]).trim());
      continue;
    }
    const mark = quoted.trimStart().startsWith('\\') ? null : readMark(quoted);
    const above = below || pieces.some((p) => p.s);
    const written = block.bulleted && mark?.kind === 'bullet' ? mark.text : quoted.trim();
    const bare = listed.has(line) ? written : mark?.kind === 'bullet' ? unbulleted(quoted, mark.text, above, pieces, block, options) : quoted;
    // What was tried as a name and is none stays as he wrote it.
    const s = /^—/.test(bare) && !/^\s*—/.test(quoted) && !look({ s: bare, n: line.n }, block, options).name ? written : bare;
    const piece = look({ s, n: line.n }, block, options);
    pieces.push({
      ...piece,
      ...(listed.has(line) ? { name: null, tags: [] } : {}),
      ...(piece.name ? { written, unsure: !!block.bulleted && mark?.kind === 'bullet' && !/^[—―–~]/.test(mark.text) && isUnsure(piece.name, pieces, options) } : {}),
      item: !!mark && s !== quoted,
      indented: /^\s/.test(line.s),
      quoted: some && inQuotation(line.s),
    });
  }
  return { pieces, titles };
}

/**
 * "Places I love: / - Cairo / - Aswan": what stands behind bullets below each
 * other looks like names, and is a list of his. Only the first of them, right
 * under a finished text, may say who said it.
 */
export function listedItems(block: Pick<Block, 'head' | 'lines'>, options: ReadOptions): Set<Line> {
  const listed = new Set<Line>();
  let above = block.head?.s.trim() ?? '';
  let run: Line[] = [];
  const close = () => {
    const [first, ...others] = run;
    run = [];
    if (!first) return;
    const name = nameBehind(first)!;
    const announced = /[:：]$/.test(above);
    const finished = isQuotation(unmark(above)) || (SENTENCE_END.test(above) && (words(name).length > 1 || !!options.isKnown?.(name)));
    if (announced || (others.length > 0 && !finished)) listed.add(first);
    for (const line of others) listed.add(line);
  };
  /** What stands behind the bullet, when it could be somebody and nothing else shows that it is not. */
  const nameBehind = (line: Line) => {
    const mark = readMark(line.s.replace(/^\s*(?:>\s?)+/, ''));
    if (mark?.kind !== 'bullet' || /^[—―–~]/.test(mark.text) || readLabel(mark.text)) return null;
    const name = tagsBehind(unmark(mark.text)).text;
    return isOnlyName(readCredit(name, options.isKnown).who[0] ?? '') || nameLine(`- ${name}`, options.isKnown) ? name : null;
  };
  for (const line of block.lines) {
    if (!line.s.trim()) continue;
    if (nameBehind(line)) run.push(line);
    else {
      close();
      if (!readLabel(line.s)) above = line.s.trim();
    }
  }
  close();
  return listed;
}

/** In Arabic nothing but its place under a text shows a name; a quotation above it says more. */
const isUnsure = (name: string, pieces: Piece[], { isKnown }: ReadOptions) => isArabic(name) && !isKnown?.(name) && !isQuotation([...pieces].reverse().find((p) => p.s)?.s ?? '');

/** A line without its bullet; "- Name" under a text stays a line with a name. */
function unbulleted(line: string, text: string, above: boolean, pieces: Piece[], block: Block, options: ReadOptions): string {
  if (nameLine(text, options.isKnown) && /^[—―–~]/.test(text)) return text;
  if (above && !readLabel(text)) {
    const credit = tagsBehind(text).text;
    const { who, from } = readCredit(credit, options.isKnown);
    const [name = ''] = who;
    const last = [...pieces].reverse().find((p) => p.s);
    const quote = !!last && isQuotation(last.s);
    const finished = quote || (!!last && !block.bulleted && SENTENCE_END.test(last.s));
    const somebody = isOnlyName(name) ? !SENTENCE_END.test(credit) : isArabic(name) ? (quote && isClearArabic(name)) || (block.bulleted && isArabicNameBeside(name, last?.s ?? '')) : name ? finished && isSomebody(credit) : from.length > 0;
    if (options.isKnown?.(name) || somebody) return `— ${text}`;
  }
  return block.bulleted || readLabel(line) ? text : line;
}

function look({ s, n }: Line, block: Block, options: ReadOptions): Piece {
  const t = s.trim();
  const escaped = t.startsWith('\\');
  const { text, tags } = escaped ? { text: t, tags: [] } : tagsBehind(t);
  const name = escaped ? null : nameLine(unmark(text), options.isKnown, block.own);
  return {
    s: escaped ? t.slice(1) : name ? text : t,
    n,
    escaped,
    item: false,
    indented: false,
    quoted: false,
    label: escaped ? null : readLabel(t),
    name,
    tags: name ? tags : [],
    written: escaped ? t.slice(1) : t,
  };
}

/** "★ On beginning" above a text is its title; "★ Festina lente." is a starred text. */
function starInFront(out: ReadLesson, pieces: Piece[], isText: (p: Piece) => boolean): Piece[] {
  const at = pieces.findIndex((p) => p.s);
  const star = at < 0 || pieces[at].escaped ? null : STAR_LINE.exec(pieces[at].s);
  if (!star) return pieces;
  out.important = true;
  const s = pieces[at].s.slice(star[0].length).trim();
  const below = pieces.slice(at + 1);
  if (s && !out.title && below.some(isText) && readsAsTitle(unmark(s))) {
    if (!isVerseOf(unmark(s), below.find((p) => p.s)!)) {
      out.title = unmark(s);
      return below;
    }
    out.checks.push(`May be the title: ${unmark(s)}`);
  }
  return s ? [...pieces.slice(0, at), { ...pieces[at], s }, ...below] : below;
}

/** Two lines much alike, neither with a full stop, are a verse and no title with its text. */
function isVerseOf(first: string, second: Piece): boolean {
  const next = inlineName(unmark(second.s))?.text ?? unmark(second.s);
  const [a, b] = [first.length, next.length];
  return words(first).length > 5 && !SENTENCE_END.test(next) && !opensQuote(next) && Math.min(a, b) >= Math.max(a, b) * 0.6;
}

/** "Note: buy less, choose well." is the text when there is no other. */
function labelAsText(pieces: Piece[], block: Block, options: ReadOptions) {
  const named = pieces.some((p) => p.name);
  // Under the number of a lesson of the book, "Note: …" is what to change in it.
  const known = !!block.there;
  const p = pieces.find(({ label: l }) => {
    if (!l?.value) return false;
    if (l.key === 'date') return !readDate(l.value, options.year, true);
    if (!l.borrowed || (known && !named)) return false;
    return l.key === 'reflection' || SENTENCE_END.test(l.value) || (/^\p{Ll}/u.test(l.value) && words(l.value).length > 1) || (named && l.key !== 'other');
  });
  if (p) p.label = null;
}

/** Labels, and the text that goes on under them. */
function takeLabels(out: ReadLesson, pieces: Piece[], isText: (p: Piece) => boolean, block: Block, options: ReadOptions) {
  const text: Piece[] = [];
  const long: Record<LongField, string[] | null> = { reflection: null, original: null };
  const labelled: string[] = [];
  let field: LongField | null = null;
  /** The label stands above the text: it ends with its own line or paragraph. */
  let short = false;
  const { isKnown } = options;
  // The name may also stand on the line of the quote.
  const inLine = (p: Piece) => !p.label && !p.escaped && (inlineName(unmark(p.s), { isKnown, ...block.habits }) || nameInFront(p.s, isKnown));
  const named = pieces.some((p) => p.name || (p.label?.key === 'who' && !p.label.source)) || (pieces.some((p) => p.label?.source) && pieces.some(inLine));
  /** Words of his stand above, without a label. */
  let begun = false;
  pieces.forEach((p, i) => {
    if (p.label && isSentence(p.label, begun, isKnown)) p.label = null;
    begun ||= !p.label && !!p.s;
    if (p.label) {
      const book = isBookSource(p.label, named, options.isKnown, options.isWork);
      if (book && !options.isWork?.(p.label.value)) out.checks.push(`Taken as the book: ${p.label.value}`);
      const took = takeLabel(out, book ? { ...p.label, key: 'from' } : p.label, p.s, options, false);
      field = took.long ?? null;
      if (took.long) {
        long[took.long] = [...(long[took.long] ?? []), ...(p.label.value ? [unmark(p.label.value)] : [])];
        short = !text.some((x) => x.s) && pieces.slice(i + 1).some(isText) && !goesOn(block, pieces.slice(i + 1), isText);
        if (short && p.label.value) field = null;
      }
      if (took.who) labelled.push(...tagged(out, took.who));
      if (took.text) text.push({ ...look({ s: took.text, n: p.n }, { lines: [] }, options), item: p.item });
    } else if (field && !(short && !p.s)) long[field]!.push(p.name ? p.written : p.s);
    else {
      field = null;
      text.push(p);
    }
  });
  while (text.length > 0 && !text[0].s) text.shift();
  while (text.length > 0 && !text[text.length - 1].s) text.pop();
  return { text, long, labelled };
}

/** "Also: remember to walk." below a text goes on with it, and so does "Text: come." */
const isSentence = ({ key, value }: Label, begun: boolean, isKnown: ReadOptions['isKnown']) =>
  begun && ((key === 'also' && !!value && nameLine(`— ${value}`, isKnown) === null) || key === 'text');

const tagged = (out: ReadLesson, value: string): string[] => {
  const { text, tags } = tagsBehind(value);
  if (tags.length > 0) out.themes = unique([...(out.themes ?? []), ...tags]);
  return [text];
};

/**
 * "24#07 / Reflection: … / (a second paragraph)" of a lesson of the book: the
 * paragraph is its text only when it reads like the text the lesson has.
 */
function goesOn(block: Block, below: Piece[], isText: (p: Piece) => boolean): boolean {
  const there = block.there?.body;
  if (there === undefined || below.some((p) => p.name)) return false;
  const known = new Set(words(there.toLowerCase()));
  const said = words(below.filter(isText).map((p) => p.s).join(' ').toLowerCase());
  return said.filter((w) => known.has(w)).length < said.length / 2;
}

/** Lines of hashtags are themes, and so are hashtags at the end of a text or a name. */
function takeTags(out: ReadLesson, text: Piece[], options: ReadOptions, block: Block) {
  const add = (tags: string[]) => {
    if (tags.length > 0) out.themes = unique([...(out.themes ?? []), ...tags]);
  };
  for (let i = text.length - 1; i >= 0; i--) {
    const p = text[i];
    if (p.escaped || !p.s) continue;
    if (isTagLine(p.s)) {
      add(tagsIn(p.s));
      text.splice(i, 1);
      continue;
    }
    add(p.tags);
    const { text: s, tags } = tagsBehind(p.s);
    const next = text[i + 1];
    if (tags.length > 0 && (!next?.s || next.name || opensQuote(next.s) || inlineName(unmark(s), { isKnown: options.isKnown, ...block.habits }))) {
      add(tags);
      p.s = s;
    }
  }
  while (text.length > 0 && !text[0].s) text.shift();
  while (text.length > 0 && !text[text.length - 1].s) text.pop();
}

/** A line that is only a date is the date. */
function takeDate(out: ReadLesson, text: Piece[], options: ReadOptions) {
  if (text.length < 2 || out.date) return;
  const read = (p: Piece) => (p.escaped ? null : readDate(p.s.replace(/^[—–-]\s*/, ''), options.year));
  const first = read(text[0]);
  const last = read(text[text.length - 1]);
  if (first) text.shift();
  else if (last) text.pop();
  if (first ?? last) out.date = (first ?? last) as ISODate;
}

// ---------------------------------------------------------------
// The quotes and their names
// ---------------------------------------------------------------

interface Quote {
  text: string[];
  credit: string | null;
  /** A name that stood above it: "Seneca:" */
  above?: string;
}

/** The quotes, each with the name that follows it; returns what is left: his own words. */
function readQuotes(out: ReadLesson, pieces: Piece[], block: Block, options: ReadOptions): string[] {
  const { isKnown } = options;
  const quotes: Quote[] = [];
  const thought: string[] = [];
  let quote: Quote = { text: [], credit: null };
  const next = () => {
    quotes.push(quote);
    quote = { text: [], credit: null };
  };
  const guess = (check: string, ...fields: Field[]) => {
    out.guessed.push(...fields);
    out.checks.push(check);
  };
  const inlineOf = (p: Piece) => (p.escaped || !p.s ? null : inlineName(unmark(p.s), { isKnown, ...block.habits }));
  // "24#17 / — my father": only the name of that lesson.
  if (pieces.every((p) => !p.s || p.name)) {
    const names = pieces.flatMap((p) => p.name ?? []);
    if (names.length > 0) setNames(out, names.join('; '), options);
    return [];
  }

  /** A quotation that began behind its name goes on until its closing mark. */
  let open = false;
  pieces.forEach((p, i) => {
    if (open) {
      quote.text.push(p.s);
      open = isOpenQuotation(quote.text.join(' '));
      return;
    }
    if (!p.s || p.escaped) {
      (quote.credit ? thought : quote.text).push(p.s);
      return;
    }
    const front = nameInFront(p.s, isKnown);
    if (front) {
      if (quote.credit) next();
      quote.text.push(unmark(front.text));
      quote.credit = front.name;
      open = isOpenQuotation(front.text) && isOpenUntil(pieces, i + 1);
      if (front.guess) guess(`Taken as the name: ${front.name}`, 'who', 'body');
      return;
    }
    const line = unmark(p.s);
    if (p.name && quote.text.some(Boolean) && !quote.credit && !isDialogue(pieces, i)) {
      quote.credit = p.name;
      if (p.unsure) guess(`Taken as the name: ${p.name}`, 'who', 'body');
      return;
    }
    const inline = inlineOf(p);
    if (quote.credit) {
      // Behind a name, a quotation or a text with its own name is the next quote; anything else is his.
      if (opensQuote(line) || inline || p.quoted || (!p.name && nameAhead(pieces, i, inlineOf))) next();
      else {
        thought.push(p.name ? p.written : line);
        return;
      }
    }
    if (inline) {
      takeInline(out, quote, inline, thought, guess);
      return;
    }
    const alone = nameAlone(quote, pieces, i, block, options);
    if (alone === 'above') {
      quote.above = line.replace(/\s*[:：]$/, '');
      if ((isArabic(line) || quote.above === line) && !isKnown?.(quote.above)) guess(`Taken as the name: ${quote.above}`, 'who', 'body');
    } else if (alone === 'below') {
      quote.credit = line;
      if (!isKnown?.(line)) guess(`Taken as the name: ${line}`, 'who', 'body');
    } else {
      if (alone === 'perhaps') out.checks.push(`May be the name: ${line}`);
      quote.text.push(p.name ? p.written : line);
    }
  });
  next();
  // Among quotes with their names, a paragraph without one may be a quote of nobody.
  if (quotes.length > 1 && pieces.some((p) => p.quoted) && quotes.some((q) => q.credit && /\S\n\n+\S/.test(q.text.join('\n')))) {
    guess('Its paragraphs may be quotes of their own', 'who');
  }
  if (!block.habits?.thoughts && thought.some(Boolean) && standsApart(pieces, thought)) {
    // Where the lesson has none in the book yet, nothing is lost by it.
    guess('The words below the name are taken as the reflection', ...(block.there && !block.there.reflection ? [] : ['reflection' as const]));
  }
  writeQuotes(out, quotes, new Set(pieces.flatMap((p) => (p.escaped ? [p.s.trim()] : []))), options);
  return thought;
}

function takeInline(out: ReadLesson, quote: Quote, inline: Inline, thought: string[], guess: (check: string, ...fields: Field[]) => void) {
  quote.text.push(inline.text);
  quote.credit = inline.credit;
  if (inline.rest) {
    thought.push(inline.rest);
    out.guessed.push('reflection');
  }
  if (inline.guess) guess('The name is a guess', 'who', 'from', 'body');
}

/** The closing mark is still to come. */
const isOpenUntil = (pieces: Piece[], from: number) => pieces.slice(from).some((p) => /["”»]\s*$/.test(p.s));

/** The lines from here on are the text of a name that stands alone below them. */
function nameAhead(pieces: Piece[], from: number, inlineOf: (p: Piece) => Inline | null): boolean {
  for (let k = from + 1; k < pieces.length; k++) {
    const p = pieces[k];
    if (p.name) return true;
    if (!p.s || p.escaped || p.item || opensQuote(p.s) || inlineOf(p)) return false;
  }
  return false;
}

/** The same sign in front of both lines; "- a bullet" above "— Kabir" is no talk. */
const sameDash = (a: Piece, b: Piece) => [/^[—–―]/, /^-/].some((sign) => sign.test(a.written) && sign.test(b.written));

/** "— Are you lost? / — No, I am early.": the dash of a talk, not of a name. */
function isDialogue(pieces: Piece[], at: number): boolean {
  const last = pieces.slice(0, at).reverse().find((p) => p.s);
  if (!last || last.escaped || !sameDash(last, pieces[at])) return false;
  return SENTENCE_END.test(pieces[at].name ?? '') || pieces.slice(at + 1).some((p) => p.s);
}

/**
 * A name without a dash: "Seneca:" above a quotation, or "Seneca" right under
 * one. Anywhere else a line of capitals may just as well be text.
 */
function nameAlone(quote: Quote, pieces: Piece[], at: number, block: Block, { isKnown }: ReadOptions): 'above' | 'below' | 'perhaps' | null {
  const line = unmark(pieces[at].s);
  const after = pieces[at + 1];
  // Behind a hyphen it would have been taken already.
  if (isMonth(line) || readMark(line)?.kind === 'bullet') return null;
  if (!quote.text.some(Boolean)) {
    if (!after?.s || !opensQuote(after.s) || quote.above) return null;
    const colon = /[:：]$/.test(line);
    const name = readCredit(line.replace(/\s*[:：]$/, ''), isKnown).who[0] ?? '';
    const looks = (isOnlyName(name) && !isOfTheCalendar(name)) || isArabicNameBeside(name, after.s);
    if (isKnown?.(name) || (colon && looks) || (block.habits?.above && looksLikeName(name))) return 'above';
    return looks && !pieces.some((p) => p.name) ? 'perhaps' : null;
  }
  if (SENTENCE_END.test(line) || (after?.s && !opensQuote(after.s) && !after.item)) return null;
  const name = readCredit(line, isKnown).who[0] ?? '';
  if (isKnown?.(name)) return 'below';
  // "One, two, three" and "Monday" are none.
  if (/[,،]\s*\p{Ll}/u.test(line) || isOfTheCalendar(name)) return null;
  const text = quote.text.join('\n').trim();
  const quotation = isQuotation(text);
  const lastLine = text.slice(text.lastIndexOf('\n') + 1);
  const arabic = isArabic(name) && isArabicName(name) && words(name).length < words(lastLine).length;
  if (/^(?:by|بقلم|تأليف)[\s:：]/iu.test(line) && looksLikeName(name)) return 'below';
  if (!quotation && !SENTENCE_END.test(text)) return block.habits?.below && (isOnlyName(name) || arabic) ? 'below' : null;
  if (quotation && pieces[at - 1].s && (isArabicNameBeside(name, text) || (block.habits?.below && maySignArabic(name)))) return 'below';
  if (isOnlyName(name) && words(name).length <= 5) return quotation || block.habits?.below ? 'below' : 'perhaps';
  return quotation && words(line).length <= 4 && (isArabic(line) ? !isRemarkInArabic(line) : isHomely(line)) ? 'perhaps' : null;
}

/** Some of his words stand below a blank line, and nothing but their place says that they are his. */
function standsApart(pieces: Piece[], thought: string[]): boolean {
  const first = pieces.findIndex((p) => p.s && unmark(p.s) === thought.find(Boolean));
  return first > 0 && pieces.some((p, i) => i >= first && p.s && !p.indented && !pieces[i - 1].s);
}

/** Between two quotations on one line belongs " / ". Only a line with a backslash, one of `asWritten`, stays as it is. */
function writeQuotes(out: ReadLesson, quotes: Quote[], asWritten: Set<string>, options: ReadOptions) {
  const parts = quotes.map((q) => ({ body: tidy(q.text), credit: q.credit ?? q.above ?? null })).filter((q) => q.body);
  const spaced = (line: string) => (asWritten.has(line.trim()) ? line : line.replace(/(["”])[ \t]*\/[ \t]*(["“])/g, '$1 / $2'));
  out.body = parts.map((p) => p.body.split('\n').map(spaced).join('\n')).join(' /\n');
  if (parts.length < 2) {
    if (parts[0]?.credit) setNames(out, parts[0].credit, options);
    return;
  }
  const slots = parts.flatMap(({ body, credit }) => {
    const count = splitSynthesis(body).length;
    if (!credit) return Array.from({ length: count }, () => [] as string[]);
    const read = readWho(credit, count, options.isKnown, false, options.isWork);
    takeCredit(out, read);
    return read.whoByQuote ?? Array.from({ length: count }, () => read.who ?? []);
  });
  if (slots.some((s) => s.length > 0)) out.whoByQuote = slots;
}

/** Three or more lines of nearly the same length that go on in lower case: a printed page. */
export function brokenByPage(lines: string[]): boolean {
  const list = lines.filter(Boolean);
  if (list.length < 3) return false;
  const longest = Math.max(...list.map((l) => l.length));
  const inside = list.slice(0, -1);
  return (
    longest >= 45 &&
    inside.every((l) => l.length >= longest * 0.7) &&
    inside.some((l, i) => !SENTENCE_END.test(l) && /^[\p{Ll}\p{N}]/u.test(list[i + 1]))
  );
}

function joinBroken(lines: string[]): string {
  return lines.join('\n').replace(/(\p{Ll})-\n(\p{Ll})/gu, '$1$2').replace(/\n+/g, ' ');
}
