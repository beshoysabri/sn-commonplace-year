/** What other apps leave when text is copied out of them. */
import { readDate, writesMonthFirst } from './dates';
import type { ISODate } from '../../types/commonplace';
import type { Above, Block } from './lesson';
import { western } from './text';
import type { Line, ReadOptions } from './types';

const blank = (l: Line | undefined) => !l || !l.s.trim();

// ---------------------------------------------------------------
// Kindle's "My Clippings.txt"
// ---------------------------------------------------------------

const CLIPPING = /^={6,}$/;
/** "- Your Highlight on page 47 | Location 712-714 | Added on Thursday, March 14, 2024 10:41:10 PM" */
const CLIPPED = /^\s*-\s.*\|.*\d|^\s*-\s+(?:your|la|le|votre|ihre|su|mi)\s.*\d/i;
const IS_NOTE = /\b(?:note|notiz|nota|notitie)\b|ملاحظة/i;

/** Where the clippings stand on the page: each from its title to its line of signs. Such a line elsewhere only divides. */
export function findClippings(lines: Line[]): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  lines.forEach((l, about) => {
    if (about === 0 || !CLIPPED.test(l.s) || blank(lines[about - 1]) || CLIPPING.test(lines[about - 1].s)) return;
    let end = lines.findIndex((x, i) => i > about && CLIPPING.test(x.s));
    if (end < 0) end = lines.length - 1;
    const last = out[out.length - 1];
    if (last && about - 1 < last[1]) return;
    if (!lines.some((x) => CLIPPING.test(x.s))) return;
    if (last && lines.slice(last[1], about - 1).every(blank)) last[1] = end + 1;
    else out.push([about - 1, end + 1]);
  });
  return out;
}

interface Clipping {
  title: string;
  author?: string;
  about: string;
  /** Place in the book, for finding the highlight of a note. */
  place: [number, number] | null;
  block: Block;
}

export function readClippings(lines: Line[], options: ReadOptions, leave: (...lines: Line[]) => void): Block[] {
  const parts: Line[][] = [[]];
  for (const l of lines) {
    if (CLIPPING.test(l.s)) parts.push([]);
    else parts[parts.length - 1].push(l);
  }
  const all = parts.flatMap((part) => readClipping(part, options, leave));
  const notes = all.filter((c) => IS_NOTE.test(c.about));
  const taken = new Set<Clipping>();
  for (const note of notes) {
    const of = all.filter((c) => !notes.includes(c) && c.title === note.title && overlap(c.place, note.place));
    // The one above it, when there are two.
    const best = of.filter((c) => all.indexOf(c) < all.indexOf(note)).pop() ?? of[0];
    if (!best) continue;
    best.block.lines.push(...asReflection(note.block.lines));
    taken.add(note);
  }
  return all.filter((c) => !taken.has(c)).map((c) => c.block);
}

const overlap = (a: Clipping['place'], b: Clipping['place']) => !!a && !!b && a[0] <= b[1] && b[0] <= a[1];

/** His note goes on over several lines, like a "Reflection:". */
function asReflection(lines: Line[]): Line[] {
  const at = lines.findIndex((l) => !blank(l));
  return lines.slice(Math.max(0, at)).map((l, i) => (i === 0 ? { ...l, s: `Reflection: ${l.s.trim()}` } : l));
}

function readClipping(part: Line[], options: ReadOptions, leave: (...lines: Line[]) => void): Clipping[] {
  const at = part.findIndex((l) => !blank(l));
  if (at < 0) return [];
  const about = part[at + 1]?.s ?? '';
  const text = part.slice(at + 2);
  // A bookmark holds no words.
  if (text.every(blank)) {
    leave(part[at], ...(blank(part[at + 1]) ? [] : [part[at + 1]]));
    return [];
  }
  const work = /^(.*?)\s*\(([^()]+)\)$/.exec(part[at].s);
  const title = work?.[1] ?? part[at].s.trim();
  const who = work ? work[2].split(';').map(personName) : [];
  const added = /(\d{1,2}) (\p{L}+) (\d{4})|(\p{L}+) (\d{1,2}), (\d{4})/u.exec(about);
  const date = added ? readDate(added[0], options.year) : null;
  const note = IS_NOTE.test(about);
  const gives: Above['gives'] = {
    // His own words in the margin are not the author's.
    ...(work && !note ? { who } : {}),
    ...(work ? { from: [{ title, author: who.join(', ') }] } : {}),
    ...(date ? { date } : {}),
  };
  const range = /(?:location|loc\.|position|posición|posizione|emplacement)\s*(\d+)(?:\s*[-–]\s*(\d+))?/i.exec(about) ?? /(?:page|seite|página|pagina)\s*(\d+)(?:\s*[-–]\s*(\d+))?/i.exec(about);
  return [{
    title,
    about,
    place: range ? [Number(range[1]), wholeEnd(range[1], range[2])] : null,
    block: { lines: text, context: [{ line: part[at], gives, used: true, own: true }], ...(note ? { check: 'A note without its highlight' } : {}) },
  }];
}

/** "1712-14" ends at 1714. */
const wholeEnd = (from: string, to: string | undefined) =>
  to === undefined ? Number(from) : to.length < from.length ? Number(from.slice(0, from.length - to.length) + to) : Number(to);

/** "Thoreau, Henry David" is Henry David Thoreau. */
const personName = (s: string) => s.trim().replace(/^([^,]+),\s*([^,]+)$/, '$2 $1');

const CITATION = /^([^,.]+),\s*([^.]+)\.\s+(.+?)\s*\(pp?\.\s*[\d–-]+\)\..*Kindle Edition\.?\s*$/;

/** "Thoreau, Henry David. Walden (p. 62). Kindle Edition." is a line with a name and a book. */
export const withoutCitation = (s: string) => (/^\s*(?:\\|\p{L}+\s*:)/u.test(s) ? s : s.replace(CITATION, '— $2 $1, *$3*'));

// ---------------------------------------------------------------
// Apple Books
// ---------------------------------------------------------------

const EXCERPT = /^\s*(?:excerpt from|مقتطف من)\s*:?\s*(.*)$/i;
/** "Kahlil Gibran. “The Prophet.” Apple Books. https://…", as older versions write it. */
const EXCERPT_LINE = /^(.+?)\.\s*[“"]([^”"]+?)\.?[”"](?:\.?\s*(?:apple books|ibooks)\.?)?\s*(?:https?:\S+)?$/i;
/** Lines that say something about the line above them, or are taken apart: in a text of his they need a mark. */
export const isAppsOwn = (s: string) => EXCERPT.test(s) || withoutCitation(s) !== s;

const PUBLISHERS_WORD = /^\s*(?:https?:\S+|this material may be protected by copyright\.?|قد تكون هذه المواد محمية.*)\s*$/i;

/**
 * "Excerpt From / The Prophet / Kahlil Gibran" below a highlight says who and
 * from which book. The address and the publisher's word below it are no lesson.
 */
export function readExcerpts(lines: Line[], leave: (...lines: Line[]) => void): Line[] {
  const out: Line[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = EXCERPT.exec(lines[i].s);
    const older = m?.[1] ? EXCERPT_LINE.exec(m[1]) : null;
    const said = m && !m[1] ? lines.slice(i + 1, i + 3).filter((l) => !blank(l) && !PUBLISHERS_WORD.test(l.s)).map((l) => l.s.trim()) : [];
    if (!older && said.length === 0) {
      out.push(lines[i]);
      continue;
    }
    const [title, author] = older ? [older[2], older[1]] : said;
    out.push({ ...lines[i], s: author ? `— ${author}, *${title}*` : `From: ${title}`, with: older ? [] : lines.slice(i + 1, i + 1 + said.length) });
    if (!older) i += said.length;
    while (PUBLISHERS_WORD.test(lines[i + 1]?.s ?? '')) leave(lines[++i]);
  }
  return out;
}

// ---------------------------------------------------------------
// Messages
// ---------------------------------------------------------------

const TIME = '\\d{1,2}[:.]\\d{2}(?:[:.]\\d{2})?(?:\\s*(?:[ap]\\.?\\s?m\\.?|ص|م))?';
const DAY = '(\\d{1,4}[/.-]\\d{1,2}(?:[/.-]\\d{2,4})?)';
const MESSAGES = [
  // WhatsApp on an iPhone, and several messages copied on Android
  new RegExp(`^\\s*\\[${DAY},?\\s+${TIME}\\]\\s*(.*)$`, 'i'),
  // WhatsApp in a browser
  new RegExp(`^\\s*\\[${TIME},\\s*${DAY}\\]\\s*(.*)$`, 'i'),
  // An exported chat
  new RegExp(`^\\s*${DAY},?\\s+${TIME}\\s+[-–]\\s+(.*)$`, 'i'),
];
/** What a chat writes itself. */
const NOTHING_SAID =
  /^(?:<[^<>]*(?:omitted|excluded|الوسائط)[^<>]*>|(?:image|video|audio|sticker|gif|document|contact card) omitted|(?:this message was|you) deleted.*|تم حذف هذه الرسالة\.?|null)$/i;

export interface Message {
  day: string;
  text: string;
  /** Nobody said it: somebody was added, a picture was left out. */
  empty: boolean;
}

/** The first line of a message, with its day; time and sender are the chat's, not the lesson's. */
export function readMessage(s: string): Message | null {
  if (!/^\s*[[\d٠-٩]/.test(s)) return null;
  // The same length as before, so the text can be cut from the line as it was written.
  const line = western(s);
  for (const pattern of MESSAGES) {
    const m = pattern.exec(line);
    if (!m) continue;
    const rest = s.slice(s.length - m[2].length);
    const said = /^([^:]{1,60}):\s*(.*)$/.exec(rest);
    return { day: m[1], text: said ? said[2] : rest, empty: !said || NOTHING_SAID.test(said[2].trim()) };
  }
  return null;
}

/** The days of messages. A chat writes all of them the same way round. */
export function messageDays(all: Message[], options: ReadOptions): (message: Message) => ISODate | null {
  const monthFirst = writesMonthFirst(all.map((m) => m.day));
  return (message) => readDate(message.day, options.year, true, monthFirst);
}
