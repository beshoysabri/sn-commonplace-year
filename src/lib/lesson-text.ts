/**
 * A lesson as text a person would write, and read back without a change:
 *
 *   24#76 ★ The path is a verb
 *   "Traveller, there is no road; the road is made by walking." /
 *   The journey of a thousand li commenced with a single step.
 *   — Antonio Machado / Lao Tzu
 *   Themes: path, method
 *   From: Campos de Castilla; Tao Te Ching
 *   Date: 12 Mar
 *   Reflection: I keep waiting for a map.
 *
 * Only what a lesson has is written. A line of the text itself that looks like
 * one of these marks gets a backslash in front. A line behind `//` is a note to
 * himself on the page: it belongs to no lesson and never goes into the book.
 */
import { splitSynthesis } from './fragments';
import { MONTHS_SHORT } from './dates';
import { lessonOf, readLessons } from './reading';
import { YEAR_TAG } from './reading/around';
import { readBlock, readsAsTitle } from './reading/lesson';
import { ownNumbers, readNumberLine, type OwnNumber } from './reading/numbers';
import { asItStands, inOnePiece, isPlainItem, isPlainName, markLines } from './reading/own';
import { cleanLines, unmark } from './reading/text';
import type { Reading, ReadLesson } from './reading/types';
import type { CommonplaceYear, ISODate, Lesson, UUID } from '../types/commonplace';

/** "12 Mar" inside the note's year, the full date outside it. */
export function writeDate(date: ISODate, year: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m || Number(m[1]) !== year) return date;
  return `${Number(m[3])} ${MONTHS_SHORT[Number(m[2]) - 1]}`;
}

/** Joins names so that `splitItems` finds the same ones again. */
export function joinItems(items: string[], sign: ',' | ';'): string {
  return items
    .map((s) => s.replace(/\s*[\r\n]+\s*/g, ' ').trim())
    .map((s) => (isPlainItem(s, sign) ? s : `"${s.replace(/"/g, '""')}"`))
    .join(`${sign} `);
}

/** A name that would not come back from the name line as it is, is put in quotation marks. */
function writeName(name: string): string {
  const s = name.replace(/\s*[\r\n]+\s*/g, ' ').trim();
  return isPlainName(s) ? s : `"${s.replace(/"/g, '""')}"`;
}

/** "Antonio Machado / Lao Tzu", or "Kabir; Rumi" for the lesson as a whole. */
export function writeWho(lesson: Pick<ReadLesson, 'who' | 'whoByQuote'>): string {
  if (lesson.whoByQuote) {
    return lesson.whoByQuote.map((slot) => (slot.length > 0 ? slot.map(writeName).join('; ') : '?')).join(' / ');
  }
  return (lesson.who ?? []).map(writeName).join('; ');
}

/** A place for the names of every quote. The note leaves the empty ones at the end out. */
export function slotsOf({ body, whoByQuote = [] }: Pick<ReadLesson, 'body' | 'whoByQuote'>): string[][] {
  const missing = splitSynthesis(body).length - whoByQuote.length;
  return missing > 0 ? [...whoByQuote, ...Array.from({ length: missing }, (): string[] => [])] : whoByQuote;
}

const ASIDE = /^\s*\/\/(?:\s+|$)/;

/** A line that belongs to no lesson, and says so itself. */
export const isAside = (line: string) => ASIDE.test(line);
export const readAside = (line: string) => line.replace(ASIDE, '').trim();
export const writeAside = (text: string) => `// ${text.trim()}`;

/** What the reader could not use, in its own sentences: “31 Apr” is not a date. */
export const lostWords = (l: ReadLesson): string[] => l.checks.filter((c) => /^Not kept\b|“[^”]+”/.test(c));

/**
 * The one lesson that a pasted text holds, when all of it has found its place:
 * a name, themes, a date. Null when it is just a text, when something in it is
 * a guess, or when a word would be left over: then it goes in as it stands.
 */
export function wholeLesson({ lessons, leftOut }: Reading): ReadLesson | null {
  const [one] = lessons;
  if (lessons.length !== 1 || leftOut.length > 0 || one.guessed.length > 0 || lostWords(one).length > 0) return null;
  return one.who || one.whoByQuote || one.reflection || one.themes ? one : null;
}

/** Lines that would be read as something else than text get a backslash in front. */
function writeText(text: string, own?: OwnNumber): string[] {
  return markLines(cleanLines(text).map((l) => l.s), own);
}

/** Text behind a label. On the label's own line it needs no mark; an indented verse starts below, and so does a line that would lose its asterisks or a year's tag. */
function writeLong(label: string, text: string, own?: OwnNumber, older = false): string[] {
  const lines = writeText(text.replace(/^(?:[ \t]*\n)+/, ''), own);
  const [{ s: first }] = cleanLines(text.trimStart());
  if (/^\s/.test(lines[0]) || (!older && (unmark(first) !== first || YEAR_TAG.test(first)))) return [`${label}:`, ...lines];
  return [`${label}: ${first}`, ...lines.slice(1)];
}

/** Digits alone would be a text, except in a year that numbers its lessons so. */
export const writeNumber = (number: string, own?: OwnNumber) => (/^\d+$/.test(number) && !own?.(number) ? `#${number}` : number);

/** `older`: as it was written once, when the reader was not asked what he makes of it (see `olderText`). */
export function writeLesson(l: ReadLesson, year: number, own?: OwnNumber, older = false): string {
  const out: string[] = [];
  const body = l.body.trim() ? writeText(l.body, own) : [];
  const number = `${l.number ? writeNumber(l.number, own) : '#'}${l.important ? ' ★' : ''}`;
  // Words behind a number are its title only when a text follows, and only when they don't read like one.
  const inHead =
    !!l.title && body.length > 0 && !/^(?:[★⭐☆🌟*#]|[.:)·])/u.test(l.title) && readsAsTitle(l.title, true, () => true) && readNumberLine(`${number} ${l.title}`, own)?.head === (l.important ? `★ ${l.title}` : l.title);
  out.push(`${number}${inHead ? ` ${l.title}` : ''}`);
  if (l.title && !inHead) out.push(`Title: ${l.title}`);
  const words: [number, number] = [out.length, out.length + body.length];
  out.push(...body);
  const who = writeWho(l.whoByQuote ? { whoByQuote: slotsOf(l) } : l);
  // Without a text above it, a line behind a dash would be the text.
  if (who && !/^[?\s/]+$/.test(who)) out.push(body.length > 0 ? `— ${who}` : `Who: ${who}`);
  if (l.also?.length) out.push(`Also: ${joinItems(l.also, ';')}`);
  if (l.themes?.length) out.push(`Themes: ${joinItems(l.themes, ',')}`);
  if (l.from?.length) out.push(`From: ${joinItems(l.from.map((w) => w.title), ';')}`);
  if (l.date) out.push(`Date: ${writeDate(l.date, year)}`);
  if (l.original) out.push(...writeLong(`Original${l.language ? ` (${l.language.replace(/[()]/g, '')})` : ''}`, l.original, own, older));
  if (l.reflection) out.push(...writeLong('Reflection', l.reflection, own, older));
  if (l.links?.length) out.push(`See also: ${joinItems(l.links, ',')}`);
  if (l.shareable) out.push('Shareable: yes');
  const text = out.join('\n');
  return inOnePiece(older ? text : asItStands(text, words, year, own), year, own);
}

export function lessonToText(data: CommonplaceYear, lesson: Lesson): string {
  return writeLesson(lessonOf(data, lesson.id), data.year, ownNumbers(data));
}

/** Lessons as one text, a blank line between them. */
export function lessonsToText(data: CommonplaceYear, ids: Iterable<UUID> | null = null): string {
  const wanted = ids === null ? null : new Set(ids);
  return data.lessons
    .filter((l) => !wanted || wanted.has(l.id))
    .map((l) => lessonToText(data, l))
    .join('\n\n');
}

/** Reads the text of one lesson that we wrote ourselves. */
export function readOwn(text: string, year: number, own?: OwnNumber): ReadLesson | null {
  const lines = cleanLines(text);
  const head = lines.findIndex((l) => l.s.trim());
  if (head < 0) return null;
  const first = lines[head].s.trim();
  const written = own?.(first);
  const [, number, behind = ''] = written ? ['', written.key, written.head] : /^(\S+)(?:\s+(.*))?$/.exec(first)!;
  return readBlock(
    {
      ...(number === '#' ? {} : { number }),
      head: { s: behind, n: lines[head].n },
      lines: lines.slice(head + 1),
      strict: true,
    },
    { year },
  );
}

/** A text of ours in the form it had once, with fewer lines marked. Pages and copies from then still have it, and those where he took a mark away. */
export function olderText(text: string, year: number, own?: OwnNumber): string {
  const l = /^\\|:$/m.test(text) ? readOwn(text, year, own) : null;
  return l ? writeLesson(l, year, own, true) : text;
}

export { readLessons };
