/**
 * The number of a lesson at the start of a line: the ways everybody writes
 * it, and the way this year writes its own ("26-1", "1/26", "Lesson 1", "1").
 */
import { numberWriter, readNumber } from '../numbering';
import { DIGIT, westernDigits } from './text';
import type { CommonplaceYear } from '../../types/commonplace';

export interface NumberLine {
  /** As written: "24#07"; only its place in the list for "#7" and "Lesson 7". */
  number: string;
  /** What stands behind it on its line. */
  head: string;
  /** With its year, or the way this year writes them. Without that, "#7" is only a place in a list. */
  full: boolean;
  bulleted: boolean;
  /** The whole of it, for finding the lesson in the book. */
  key: string;
}

/** Finds a number that is written the way a year writes its own. */
export type OwnNumber = (line: string) => NumberLine | null;

/** In front of a number: a bullet or its place in a list, the sign of a heading, bold print. */
const FRONT = `^\\s*((?:[-*•●]\\s+|${DIGIT}{1,3}[.)]\\s+)?)(?:#{1,6}\\s+|\\*{1,3})?`;
/** Behind it: nothing, a star, a title. The hyphen of "24#7 - Leave early." is only a sign between them. */
const BEHIND = '(?=$|[\\s.:·)*★⭐☆])\\*{0,3}[.:)]?\\s*(?:·\\s*|[–-]\\s+)?(.*?)\\*{0,3}\\s*$';
/** "07", "07-2", "7a" */
const INDEX = `${DIGIT}{1,4}(?:[a-z](?![a-z])|-${DIGIT}+)?`;

/** "24#07", "- 24#07", "## 24#7 · Title", "**24#12 ⭐ Title**", "1. 24#7", "2024.1", "٢٤#٧" */
const FULL_NUMBER = new RegExp(`${FRONT}(?:(${DIGIT}{4}|${DIGIT}{2})\\s*#\\s*(${INDEX})|((?:20|٢٠)${DIGIT}{2})\\.(${DIGIT}{1,3}))${BEHIND}`, 'iu');
/** "#7", "Lesson 7:", "الدرس ٧:" */
const HASH_NUMBER = new RegExp(`^\\s*(?:\\*\\*)?(?:#\\s?(${DIGIT}{1,3})|(?:lesson|(?:ال)?درس)\\s+#?(${DIGIT}{1,3}))(?=$|[\\s.:)–—*-])[.:)–—*-]*\\s*(?:[–-]\\s+)?(.*)$`, 'iu');
/** "Number: 24#7" */
const NUMBER_LABEL = /^\s*[*_]*(?:number|الرقم)[*_]*\s*:[*_]*\s*(?=\S*[\d٠-٩])/i;
const ONLY_DIGITS = new RegExp(`^${DIGIT}{1,3}\\s*$`);
/** "26-06", "2024-1", with nothing behind it but a star: "24-7 is a lie" is a sentence. "26.1" too, when others follow. */
const DASHED = new RegExp(`^\\s*(?:[-*•●]\\s+)?(?:#{1,6}\\s+|\\*{1,3})?((?:20|٢٠)?${DIGIT}{2})([-.])(${DIGIT}{1,3})\\*{0,3}[.:)]?\\s*((?:[★⭐☆🌟].*?)?)\\*{0,3}\\s*$`, 'u');

/** A star in front of the number says what one behind it says. */
const STAR_IN_FRONT = /^\s*([★⭐☆🌟]\u{fe0f}?)\s*(?=\S)/u;

/** A line that starts a lesson with its number. */
export function readNumberLine(s: string, own?: OwnNumber): NumberLine | null {
  const star = STAR_IN_FRONT.exec(s);
  if (star) {
    const line = readNumberLine(s.slice(star[0].length), own);
    return line && { ...line, head: `${star[1]} ${line.head}`.trimEnd() };
  }
  const label = NUMBER_LABEL.exec(s);
  const line = label ? s.slice(label[0].length) : s;
  const mine = own?.(line);
  if (mine) return mine;
  const full = FULL_NUMBER.exec(line);
  if (full) {
    const number = westernDigits(full[2] ? `${full[2]}#${full[3]}` : `${full[4]}.${full[5]}`);
    return { number, key: number, head: full[6], full: true, bulleted: !!full[1] };
  }
  const hash = HASH_NUMBER.exec(line);
  const short = hash ? (hash[1] ?? hash[2]) : label && ONLY_DIGITS.test(line) ? line.trim() : null;
  if (!short) return null;
  return { number: westernDigits(short), key: westernDigits(short), head: hash?.[3] ?? '', full: false, bulleted: false };
}

/**
 * "26-06": the number of a lesson where the page or the year shows that 26 is
 * one. It is 26#06, as everywhere else in the plugin.
 */
export function readDashed(s: string): (NumberLine & { year: string; sign: string }) | null {
  const m = DASHED.exec(s);
  if (!m) return null;
  const number = westernDigits(`${m[1].slice(-2)}#${m[3]}`);
  return { number, key: number, head: m[4], full: true, bulleted: /^\s*[-*•●]\s/.test(s), year: westernDigits(m[1]), sign: m[2] };
}

export const isNumberLine = (s: string, own?: OwnNumber) => readNumberLine(s, own) !== null;

// ---------------------------------------------------------------
// The way a year writes its own
// ---------------------------------------------------------------

const SAMPLE = '987654';

/** The signs of a number in a pattern; its digits may be Arabic ones on the page. */
const literally = (s: string) =>
  s.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&').replace(/\s+/g, '\\s+').replace(/\d/g, (d) => `[${d}${'٠١٢٣٤٥٦٧٨٩'[Number(d)]}]`);

const found = new WeakMap<CommonplaceYear, OwnNumber | undefined>();

/**
 * How the numbers of a year look, from its format and from those it has.
 * Nothing when they are the common ones, which any list may have.
 */
export function ownNumbers(data: CommonplaceYear): OwnNumber | undefined {
  if (!found.has(data)) found.set(data, findStyles(data));
  return found.get(data);
}

function findStyles(data: CommonplaceYear): OwnNumber | undefined {
  const [before, behind = ''] = numberWriter(data)(Number(SAMPLE)).split(SAMPLE);
  const styles = new Map<string, [string, string]>();
  const add = (front: string, back: string) => styles.set(`${front}N${back}`, [front, back]);
  add(before, behind);
  for (const { number } of data.lessons) {
    const n = readNumber(number);
    if (n) add(n.prefix, '');
  }
  const patterns = [...styles.values()]
    .filter(([front, back]) => readNumberLine(`${front}7${back}`)?.number !== `${front}7${back}`)
    .map(([front, back]) => {
      // Digits alone may be a text, or an item of a list: only a star may stand behind them.
      const bare = !/\D/.test(front + back);
      const number = `(${literally(front)})(${INDEX})(${literally(back)})`;
      return bare
        ? new RegExp(`^\\s*()(?:#{1,6}\\s+|\\*{1,3})?${number}\\*{0,3}[.:)]?\\s*((?:[★⭐☆🌟].*?)?)\\*{0,3}\\s*$`, 'iu')
        : new RegExp(`${FRONT}${number}${BEHIND}`, 'iu');
    });
  if (patterns.length === 0) return undefined;
  return (line) => {
    for (const pattern of patterns) {
      const m = pattern.exec(line);
      if (!m) continue;
      const key = westernDigits(`${m[2]}${m[3]}${m[4]}`);
      // "Lesson 7" says nothing of a year: its place is enough, and it is written this way again.
      const number = (readNumber(key)?.yy ?? null) === null ? westernDigits(m[3]) : key;
      return { number, key, head: m[5], full: true, bulleted: !!m[1] };
    }
    return null;
  };
}
