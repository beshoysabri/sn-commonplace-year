/**
 * Finding the name that goes with a quote. Marks in the text (a dash, a
 * closing quotation mark, a label) are trusted; everything else is a guess
 * and is reported as one.
 */
import { DASH, SENTENCE_END, splitMarked, unmark, western, words } from './text';
import type { Work } from './types';

/** Words that begin sentences: they end a name ("-Kabir So to focus…"). */
const STARTERS = new Set(
  ('I A An The This That These Those It He She We You They So And But Or If When While Where What Why How Who To In On At ' +
    'For From With As My Your His Her Our Their No Not Yes Now Then There Here Do Be Is Are Was Were Let Never Always Every ' +
    'All Some Still Just Only Maybe Because Someone Nobody Everybody Therefore Thus').split(' '),
);
/** Small words inside names: "Ludwig van Beethoven", "Augustine of Hippo". */
const PARTICLES = new Set('de da di du del della der den van von of the la le el al bin ibn ben y and & zu'.split(' '));
const SUFFIX = /^\s*(?:Jr|Sr|II|III|IV|PhD|MD)\b\.?/;

const isNameWord = (w: string) => /^\p{Lu}[\p{L}\p{N}'’.-]*$/u.test(w);
const isArabic = (s: string) => /^\p{Script=Arabic}/u.test(s);

/** The capitalised words a text starts with, and what comes after them. */
export function nameRun(text: string): { name: string; count: number; rest: string } {
  const list = words(text);
  let count = 0;
  for (let i = 0; i < list.length; i++) {
    const word = list[i].replace(/,$/, '');
    if (STARTERS.has(word)) {
      if (i === 0) return { name: '', count: 0, rest: text };
      break;
    }
    if (isNameWord(word)) count = i + 1;
    else if (!(PARTICLES.has(word) && i > 0 && list[i + 1] && isNameWord(list[i + 1].replace(/,$/, '')))) break;
    if (list[i].endsWith(',')) break;
  }
  return { name: list.slice(0, count).join(' '), count, rest: list.slice(count).join(' ') };
}

const onlyName = (text: string) => {
  const r = nameRun(text);
  return r.count > 0 && !r.rest;
};

export interface Credit {
  who: string[];
  from: Work[];
  /** A chapter, a page, life years: read, but with no place in a lesson. */
  dropped: string[];
}

/** One name with its work: "Marcus Aurelius, Meditations, V.16", "Walden by Henry David Thoreau". */
export function readCredit(raw: string, isKnown?: (name: string) => boolean): Credit {
  let s = unmark(raw).trim();
  const dropped: string[] = [];
  const cut = (text: string, pattern: RegExp) =>
    text.replace(pattern, (x) => {
      dropped.push(x.replace(/^[\s,]+/, '').trim());
      return '';
    });
  const quoted = /^"((?:[^"]|"")+)"$/.exec(s);
  if (quoted) return { who: [quoted[1].replace(/""/g, '"').trim()], from: [], dropped };
  if (isKnown?.(s)) return { who: [s], from: [], dropped };

  const title =
    /^\(?from ["“]?(.+?)["”]? by (.+?)\)?$/i.exec(s) ?? /^(\p{Lu}[^,]*?) by (\p{Lu}.*)$/u.exec(s);
  if (title) {
    const author = title[2].trim();
    return { who: [author], from: [{ title: title[1].trim(), author }], dropped };
  }
  s = cut(s, /\s*\(\s*(?:c\.\s*)?\d{3,4}\s*[–-]\s*\d{2,4}\s*\)/);
  let comma = -1;
  for (let i = s.indexOf(','); i >= 0; i = s.indexOf(',', i + 1)) {
    if (!SUFFIX.test(s.slice(i + 1))) {
      comma = i;
      break;
    }
  }
  if (comma < 0) return { who: s.trim() ? [s.trim()] : [], from: [], dropped };
  const author = s.slice(0, comma).trim();
  let work = s.slice(comma + 1).trim();
  let year: number | undefined;
  work = work.replace(/\s*\((\d{4})\)(.*)$/, (_, y: string, after: string) => {
    year = Number(y);
    if (after.replace(/^[\s,]+/, '')) dropped.push(after.replace(/^[\s,]+/, '').trim());
    return '';
  });
  work = work.replace(/,?\s*(\d{4})$/, (_, y: string) => {
    year = Number(y);
    return '';
  });
  work = cut(work, /,?\s*\(?\bpp?\.\s*[\d–-]+\)?.*$/i);
  work = cut(work, /,\s*(?:book|act|scene|chapter|ch\.|letter|part|canto|no\.)\s+[\divxlc]+.*$/i);
  work = cut(work, /,\s*[\dIVXLC]+(?:[.:]\d+)*(?:,.*)?$/);
  work = work.trim();
  return {
    who: author ? [author] : [],
    from: work ? [{ title: work, ...(author ? { author } : {}), ...(year ? { year } : {}) }] : [],
    dropped,
  };
}

/** Could stand behind a dash as a name: short, no sentence. */
function couldBeCredit(text: string): boolean {
  const t = unmark(text).trim();
  if (!t || words(t).length > 14 || /[!?؟:]$/.test(t)) return false;
  if (/\.$/.test(t) && !/\b(?:\p{Lu}|Jr|Sr)\.$/u.test(t) && nameRun(t.replace(/\.$/, '')).rest) return false;
  const first = words(t)[0].replace(/,$/, '');
  return !STARTERS.has(first) || first === 'The';
}

const DASH_LINE = new RegExp(`^${DASH}\\s*(\\S.*)$`);

/** A line that is only a name behind a dash; returns what stands behind it. */
export function nameLine(line: string): string | null {
  const m = DASH_LINE.exec(line);
  if (!m || !couldBeCredit(m[1])) return null;
  if (/^[—―–~ـ]|^--/.test(line)) return m[1];
  // A hyphen is also a bullet: only a clear name counts.
  const name = readCredit(m[1]).who[0] ?? '';
  return onlyName(name) || (isArabic(name) && words(name).length <= 5 && !SENTENCE_END.test(name)) ? m[1] : null;
}

export interface Inline {
  text: string;
  credit: string;
  /** His own words, when they run on behind the name. */
  rest?: string;
  guess?: boolean;
}

/** A name at the end of the line it belongs to: `“Quote.” Name`, `Quote. -Name`. */
export function inlineName(line: string): Inline | null {
  const fromBook = /^(.*["”»])\s*(\(from ["“].+["”] by .+\))$/i.exec(line);
  if (fromBook) return { text: fromBook[1], credit: fromBook[2] };

  const close = Math.max(line.lastIndexOf('"'), line.lastIndexOf('”'), line.lastIndexOf('»'));
  if (close > 0) {
    const text = line.slice(0, close + 1);
    const tail = line.slice(close + 1).trim();
    const dashed = DASH_LINE.exec(tail);
    const bracket = /^\((.+)\)$/.exec(tail);
    if (dashed) {
      const found = behind(dashed[1], true);
      if (found) return { text, ...found };
    } else if (bracket) {
      if (couldBeCredit(bracket[1]) && onlyName(readCredit(bracket[1]).who[0] ?? '')) {
        return { text, credit: bracket[1] };
      }
    } else if (tail) {
      const found = behind(tail, false);
      if (found) return { text, ...found };
    }
  }
  const sentence = new RegExp(`^(.*[.!?…؟]["”»]?)\\s*${DASH}\\s*(\\S.*)$`).exec(line);
  if (sentence) {
    const found = behind(sentence[2], true);
    if (found) return { text: sentence[1], ...found };
  }
  // No mark at all: only "First Last" or "First Last, Work" behind a full stop.
  const plain = /^(.*[.!?…])\s+(\S.*)$/.exec(line);
  if (plain && !SENTENCE_END.test(plain[2])) {
    const r = nameRun(readCredit(plain[2]).who[0] ?? '');
    if (r.count >= 2 && !r.rest) return { text: plain[1], credit: plain[2], guess: true };
  }
  return null;
}

function behind(text: string, dashed: boolean): Omit<Inline, 'text'> | null {
  if (isArabic(text)) {
    return dashed && words(text).length <= 5 && !SENTENCE_END.test(text) ? { credit: text } : null;
  }
  const r = nameRun(unmark(text));
  const lower = /^\p{Ll}/u;
  if (dashed && couldBeCredit(text) && (r.count > 0 || lower.test(text)) && (!r.rest || !SENTENCE_END.test(text))) {
    const name = readCredit(text).who[0] ?? '';
    if (onlyName(name) || lower.test(name) || /[/;(]/.test(text) || /\d/.test(name)) return { credit: text };
  }
  if (r.count === 0) return null;
  if (!r.rest) return { credit: text };
  if (words(text)[r.count - 1].endsWith(',') && !SENTENCE_END.test(text) && onlyName(readCredit(text).who[0] ?? '')) {
    return { credit: text };
  }
  if (STARTERS.has(words(r.rest)[0].replace(/,$/, ''))) return { credit: r.name, rest: r.rest, guess: true };
  return null;
}

/** `Name: "Quote"`, as chats write it. */
export function nameInFront(line: string): { name: string; text: string } | null {
  const m = /^\*\*([^*]+?):?\*\*\s*[:—–-]?\s*(["“].*)$/.exec(line) ?? /^([^:"“]{2,40}):\s*(["“].*)$/.exec(line);
  return m && onlyName(m[1]) ? { name: m[1].trim(), text: m[2] } : null;
}

export const isOnlyName = onlyName;

export interface WhoReading extends Omit<Credit, 'who'> {
  /** One list for the whole lesson, or one for each quote. */
  who?: string[];
  whoByQuote?: string[][];
  /** Several quotes and several names, but not the same number. */
  mismatch?: string;
}

/**
 * The line of names: `A / B` gives each quote its own, `A; B` are two people
 * for the same one, `?` is unknown. A single quote, or a number of names that
 * doesn't match, makes them names of the whole lesson.
 */
export function readWho(
  raw: string,
  quotes: number,
  isKnown?: (name: string) => boolean,
  /** Only our own ` / ` divides: "Latin/English proverb" stays whole. */
  strict = false,
): WhoReading {
  const text = strict ? raw.trim() : western(raw).trim();
  const spaced = splitSlots(text, strict ? /\s+\/\s+/ : /\s+[/\\]\s+/);
  const bare = strict ? spaced : splitSlots(text, /\s*[/\\]\s*/);
  const slots =
    quotes > 1 && spaced.length !== quotes && (bare.length === quotes || spaced.length === 1) ? bare : spaced;
  const parts = (slots.length === 1 && !slots[0] ? [] : slots).map((slot) => {
    const all = readPeople(slot, isKnown);
    return {
      who: unique(all.flatMap((c) => c.who)),
      from: all.flatMap((c) => c.from),
      dropped: all.flatMap((c) => c.dropped),
    };
  });
  const from = parts.flatMap((p) => p.from);
  const dropped = parts.flatMap((p) => p.dropped);
  if (quotes > 1 && parts.length === quotes) return { whoByQuote: parts.map((p) => p.who), from, dropped };
  // "Latin/English proverb" is one name when it has no quotes to be shared among.
  const whole = !strict && quotes > 1 && spaced.length === 1 ? readWhole(text, isKnown) : null;
  const who = whole ? whole.who : unique(parts.flatMap((p) => p.who));
  return {
    who,
    from: whole ? whole.from : from,
    dropped: whole ? whole.dropped : dropped,
    ...(quotes > 1 && who.length > 1 ? { mismatch: `${quotes} quotes, ${who.length} names` } : {}),
  };
}

/** Divides a name line; names in quotation marks are kept whole. */
function splitSlots(text: string, at: RegExp): string[] {
  const held: string[] = [];
  const safe = text.replace(/(^|;\s*|\s[/\\]\s+)("(?:[^"]|"")*")(?=\s*(?:;|$|\s[/\\]\s))/g, (_, before: string, name: string) => {
    held.push(name);
    return `${before}\u{e000}${held.length - 1}\u{e001}`;
  });
  return safe.split(at).map((s) => s.replace(/\u{e000}(\d+)\u{e001}/gu, (_, i: string) => held[Number(i)]).trim());
}

/** `Kabir; "Martin Luther King; the elder"; ?` */
function readPeople(text: string, isKnown?: (name: string) => boolean): Credit[] {
  return splitMarked(text, ';')
    .filter((x) => x.quoted || x.text !== '?')
    .map((x) => (x.quoted ? { who: [x.text], from: [], dropped: [] } : readCredit(x.text, isKnown)));
}

function readWhole(text: string, isKnown?: (name: string) => boolean): Credit {
  const all = readPeople(text, isKnown);
  return { who: unique(all.flatMap((c) => c.who)), from: all.flatMap((c) => c.from), dropped: all.flatMap((c) => c.dropped) };
}

function unique(list: string[]): string[] {
  return [...new Set(list)];
}
