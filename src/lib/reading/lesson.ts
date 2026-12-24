/**
 * Reading the lines of one lesson.
 *
 * `strict` reads our own text format and nothing else: the exact inverse of
 * `lessonToText`. Without it the reader also understands what other people,
 * programs and years of habit put into a list, and says what it guessed.
 */
import type { ISODate } from '../../types/commonplace';
import { splitSynthesis } from '../fragments';
import { inlineName, nameInFront, nameLine, readCredit, readWho } from './names';
import {
  isYes,
  OPENS_QUOTE,
  readDate,
  readLabel,
  SENTENCE_END,
  splitItems,
  unmark,
  western,
  words,
  type Label,
} from './text';
import type { Field, Line, ReadLesson, ReadOptions, Work } from './types';

/** The lines between two dividers, before anybody looked inside. */
export interface Block {
  number?: string;
  /** What stands behind the number on its line. */
  head?: Line;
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
  /** What stands above for this lesson too: a heading, a clipping's first line. */
  context?: Pick<ReadLesson, 'who' | 'from' | 'themes' | 'date'>;
}

const STAR = /^(?:★|⭐\u{fe0f}?|☆|\*(?=\s|$))\s*/u;
const TAG = /#(\p{L}[\p{L}\p{N}_-]*)/gu;
const TAG_LINE = /^(?:#\p{L}[\p{L}\p{N}_-]*\s*)+$/u;
const TAGS_BEHIND = /^(.*[.!?…”"»])((?:\s+#\p{L}[\p{L}\p{N}_-]*)+)$/u;

const tagsIn = (s: string) => [...s.matchAll(TAG)].map((m) => m[1]);
export const isTagLine = (s: string) => TAG_LINE.test(s);

export function readBlock(block: Block, options: ReadOptions): ReadLesson | null {
  const out: ReadLesson = {
    ...(block.number ? { number: block.number } : {}),
    body: '',
    emptied: [],
    guessed: [],
    checks: block.check ? [block.check] : [],
    lines: [0, 0],
  };
  let head = block.head?.s.trim() ?? '';
  const star = STAR.exec(head);
  if (star) {
    out.important = true;
    head = head.slice(star[0].length).trim();
  }
  if (block.strict) readStrict(out, block, head, options);
  else readTolerant(out, block, head, options);

  const context = block.context;
  if (context) {
    if (!out.who && !out.whoByQuote && context.who?.length) out.who = context.who;
    if (!out.from && context.from?.length) out.from = context.from;
    if (context.themes?.length) out.themes = unique([...(out.themes ?? []), ...context.themes]);
    if (!out.date && context.date) out.date = context.date;
  }
  const used = [...(block.head ? [block.head] : []), ...block.lines.filter((l) => l.s.trim())];
  if (used.length > 0) out.lines = [used[0].n, used[used.length - 1].n];
  return out.body || out.title || out.original ? out : null;
}

const unique = <T,>(list: T[]) => [...new Set(list)];

/** Text without blank lines around it, and never more than one inside. */
const tidy = (lines: string[]) => lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
/** The same, leaving everything inside as it is. */
const trimmed = (lines: string[]) => lines.join('\n').replace(/^(?:[ \t]*\n)+/, '').replace(/\s+$/, '');

// ---------------------------------------------------------------
// Labels
// ---------------------------------------------------------------

/** Fields whose text may go on over several lines. */
type LongField = 'reflection' | 'original';

function takeLabel(
  out: ReadLesson,
  { key, value, detail }: Label,
  options: ReadOptions,
  strict: boolean,
): { long?: LongField; who?: string; other?: boolean } {
  const plain = strict ? value : unmark(value).trim();
  const empty = (field: Field) => {
    if (!plain) out.emptied.push(field);
    return !plain;
  };
  switch (key) {
    case 'title':
      if (!empty('title')) out.title = plain;
      return {};
    case 'who':
      return empty('who') ? {} : { who: plain };
    case 'also':
      out.also = splitItems(plain, ';');
      return {};
    case 'from':
      if (!empty('from')) out.from = [...(out.from ?? []), ...readWorks(value, strict)];
      return {};
    case 'themes':
      if (!empty('themes')) {
        out.themes = unique([
          ...(out.themes ?? []),
          ...splitItems(strict ? plain : western(plain), ',').map((t) =>
            strict ? t : unlink(t).replace(/^#(?=\p{L})/u, ''),
          ),
        ]);
      }
      return {};
    case 'date': {
      if (empty('date')) return {};
      const date = readDate(plain, options.year, true);
      if (date) out.date = date;
      else out.checks.push(`“${plain}” is not a date`);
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
    default:
      return { other: true };
  }
}

const unlink = (s: string) => unmark(s.replace(/\[\[([^\]]+)\]\]/g, '$1')).replace(/^_|_$/g, '').trim();

export function readWorks(value: string, strict = false): Work[] {
  const italics = [...value.matchAll(/_([^_]+)_/g)];
  if (!strict && italics.length > 0) return italics.map((m) => ({ title: m[1].trim() }));
  return splitItems(strict ? value : unlink(value), ';').map((title) => ({ title }));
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
      const took = takeLabel(out, label, options, true);
      field = took.long ?? null;
      if (took.long) long[took.long] = label.value ? [label.value] : [];
      if (took.who) names = took.who;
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
  if (names !== null) setNames(out, names, () => true, true);
}

/** Puts the names of a name line where they belong. */
function setNames(out: ReadLesson, names: string, isKnown?: (name: string) => boolean, strict = false) {
  const quotes = splitSynthesis(out.body).length;
  const read = readWho(names, quotes, isKnown, strict);
  if (read.whoByQuote) out.whoByQuote = read.whoByQuote;
  else out.who = read.who ?? [];
  if (read.from.length > 0) out.from = [...(out.from ?? []), ...read.from];
  if (read.mismatch) out.checks.push(read.mismatch);
  if (read.dropped.length > 0) out.checks.push(`Not kept: ${read.dropped.join(', ')}`);
}

// ---------------------------------------------------------------
// Everybody else's
// ---------------------------------------------------------------

function readTolerant(out: ReadLesson, block: Block, head: string, options: ReadOptions) {
  let lines = block.lines.map(({ s }, i) => {
    const quoted = s.replace(/^\s*(?:>\s?)+/, '');
    // Inside a bulleted list "- Name" is a name only below a text, and only when capitals show it.
    const isName =
      /^\s*-\s*\p{Lu}/u.test(quoted) && !!nameLine(quoted.trim()) && (!!head || block.lines.slice(0, i).some((l) => l.s.trim()));
    return (block.bulleted && !isName ? quoted.replace(/^\s*[-•]\s+(?=\S)/, '') : quoted).trim();
  });

  if (head) {
    const title = unmark(head);
    const isText = (l: string) =>
      !!l && !readLabel(l) && !TAG_LINE.test(l) && !readDate(l, options.year) && !nameLine(l);
    const reads =
      block.own ||
      (!SENTENCE_END.test(title) &&
        !/[;:,]$/.test(title) &&
        !OPENS_QUOTE.test(title) &&
        words(title).length <= 10 &&
        !inlineName(title));
    if (lines.some(isText) && reads) out.title = title;
    else lines = [head, ...lines];
  }

  // Labels, and the text that goes on under them.
  const rest: string[] = [];
  const long: Record<LongField, string[] | null> = { reflection: null, original: null };
  let field: LongField | null = null;
  let labelled: string | null = null;
  for (const line of lines) {
    const label = line.startsWith('\\') ? null : readLabel(line);
    if (label) {
      const took = takeLabel(out, label, options, false);
      field = took.long ?? null;
      if (took.long) long[took.long] = label.value ? [unmark(label.value)] : [];
      // An original above the text is one line; below it, it may be a verse.
      if (field === 'original' && label.value && !rest.some(Boolean)) field = null;
      if (took.who) labelled = took.who;
      if (took.other) out.checks.push(`Not kept: ${line}`);
    } else if (field) long[field]!.push(line.startsWith('\\') ? line.slice(1) : line);
    else rest.push(line);
  }

  // Lines of hashtags are themes; a line that is only a date is the date.
  let text = rest.filter((l) => {
    if (!TAG_LINE.test(l)) return true;
    out.themes = unique([...(out.themes ?? []), ...tagsIn(l)]);
    return false;
  });
  while (text.length > 0 && !text[0]) text.shift();
  while (text.length > 0 && !text[text.length - 1]) text.pop();
  if (text.length > 1 && !out.date) {
    const first = readDate(text[0], options.year);
    const last = readDate(text[text.length - 1], options.year);
    if (first) text.shift();
    else if (last) text.pop();
    if (first ?? last) out.date = (first ?? last) as ISODate;
  }
  const behind = text.length > 0 ? TAGS_BEHIND.exec(text[text.length - 1]) : null;
  if (behind) {
    out.themes = unique([...(out.themes ?? []), ...tagsIn(behind[2])]);
    text[text.length - 1] = behind[1];
  }
  const own = text.filter((l) => !nameLine(l));
  if (!block.keepBreaks && brokenByPage(own)) {
    text = [joinBroken(own), ...text.filter((l) => nameLine(l))];
    out.checks.push('Broken lines were joined');
  }

  const thought = readQuotes(out, text, options);
  const reflection = [long.reflection ? tidy(long.reflection) : '', tidy(thought)].filter(Boolean).join('\n\n');
  if (reflection) out.reflection = reflection;
  else if (long.reflection) out.emptied.push('reflection');
  if (long.original) {
    const original = tidy(long.original);
    if (original) out.original = original;
    else out.emptied.push('original');
  }
  if (labelled && !out.who && !out.whoByQuote) setNames(out, labelled, options.isKnown);
}

/** The quotes, each with the name that follows it; returns what is left: his own words. */
function readQuotes(out: ReadLesson, text: string[], options: ReadOptions): string[] {
  interface Quote {
    text: string[];
    credit: string | null;
  }
  const quotes: Quote[] = [];
  const thought: string[] = [];
  let quote: Quote = { text: [], credit: null };
  const next = () => {
    quotes.push(quote);
    quote = { text: [], credit: null };
  };
  for (const raw of text) {
    if (!raw) {
      (quote.credit ? thought : quote.text).push('');
      continue;
    }
    if (raw.startsWith('\\')) {
      (quote.credit ? thought : quote.text).push(raw.slice(1));
      continue;
    }
    const front = nameInFront(raw);
    if (front) {
      if (quote.credit) next();
      quote.text.push(front.text);
      quote.credit = front.name;
      continue;
    }
    const line = unmark(raw);
    const name = quote.text.some(Boolean) && !quote.credit ? nameLine(line) : null;
    if (name) {
      quote.credit = name;
      continue;
    }
    const inline = inlineName(line);
    if (quote.credit) {
      // Behind a name, another quotation is the next quote; anything else is his.
      if (OPENS_QUOTE.test(line) || inline) next();
      else {
        thought.push(line);
        continue;
      }
    }
    if (inline) {
      quote.text.push(inline.text);
      quote.credit = inline.credit;
      if (inline.rest) {
        thought.push(inline.rest);
        out.guessed.push('reflection');
      }
      if (inline.guess) {
        out.guessed.push('who', 'from', 'body');
        out.checks.push('The name is a guess');
      }
    } else quote.text.push(line);
  }
  next();

  const parts = quotes.map((q) => ({ body: tidy(q.text), credit: q.credit })).filter((q) => q.body);
  out.body = parts
    .map((p) => p.body)
    .join(' /\n')
    .replace(/(["”])[ \t]*\/[ \t]*(["“])/g, '$1 / $2');
  if (parts.length === 1 && parts[0].credit) setNames(out, parts[0].credit, options.isKnown);
  else if (parts.length > 1) {
    const from: Work[] = [];
    const slots = parts.flatMap(({ body, credit }) => {
      const count = splitSynthesis(body).length;
      if (!credit) return Array.from({ length: count }, () => [] as string[]);
      const read = readWho(credit, count, options.isKnown);
      from.push(...read.from);
      if (read.dropped.length > 0) out.checks.push(`Not kept: ${read.dropped.join(', ')}`);
      return read.whoByQuote ?? Array.from({ length: count }, () => read.who ?? []);
    });
    if (slots.some((s) => s.length > 0)) out.whoByQuote = slots;
    if (from.length > 0) out.from = [...(out.from ?? []), ...from];
  }
  if (out.from) out.from = out.from.filter((w, i, all) => all.findIndex((x) => x.title === w.title && x.author === w.author) === i);
  return thought;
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

/** Builds a context from labels that stand above the lessons. */
export function readContext(lines: string[], options: ReadOptions): { context: NonNullable<Block['context']>; used: boolean } {
  const out: ReadLesson = { body: '', emptied: [], guessed: [], checks: [], lines: [0, 0] };
  let used = false;
  for (const line of lines) {
    const label = readLabel(line);
    if (!label) continue;
    used = true;
    const took = takeLabel(out, label, options, false);
    if (took.who) {
      const read = took.who.split(';').map((x) => readCredit(unlink(x), options.isKnown));
      out.who = unique([...(out.who ?? []), ...read.flatMap((r) => r.who)]);
      const works = read.flatMap((r) => r.from);
      if (works.length > 0) out.from = [...(out.from ?? []), ...works];
    }
  }
  const { who, from, themes, date } = out;
  return { context: { ...(who ? { who } : {}), ...(from ? { from } : {}), ...(themes ? { themes } : {}), ...(date ? { date } : {}) }, used };
}
