/**
 * What divides a page: dividers, the numbers of lessons, and the marks in
 * front of the items of a list.
 */
import { readDate } from './dates';
import { DIGIT, westernDigits } from './text';

const RULE = /^\s*(?:[—–―\-_=*~•·.]\s*){3,}$/;
const DECORATION = /^\s*[-–—]+\s*\d+\s*[-–—]+\s*$/;
const FENCE = /^\s*```/;
const LONE_HASH = /^\s*#+\s*$/;

export const isRule = (s: string) => RULE.test(s) || DECORATION.test(s);
export const isFence = (s: string) => FENCE.test(s);
export const isLoneHash = (s: string) => LONE_HASH.test(s);
export const isDivider = (s: string) => isRule(s) || isFence(s) || isLoneHash(s);

// ---------------------------------------------------------------
// Numbers of lessons
// ---------------------------------------------------------------

/** "24#07", "- 24#07", "## 24#7 · Title", "**24#12 ⭐ Title**", "1. 24#7", "2024.1", "٢٤#٧" */
const FULL_NUMBER = new RegExp(
  `^(\\s*)((?:[-*•●]\\s+|${DIGIT}{1,3}[.)]\\s+)?)((?:#{1,6}\\s+|\\*{1,3})?)` +
    `(?:(${DIGIT}{4}|${DIGIT}{2})\\s*#\\s*(${DIGIT}{1,4}(?:[a-z](?![a-z])|-${DIGIT}+)?)|((?:20|٢٠)${DIGIT}{2})\\.(${DIGIT}{1,3}))` +
    '(?=$|[\\s.:·)*★⭐☆])\\*{0,3}[.:)]?\\s*(?:·\\s*)?(.*?)\\*{0,3}\\s*$',
  'iu',
);
/** "#7", "Lesson 7:", "الدرس ٧:" */
const HASH_NUMBER = new RegExp(
  `^\\s*(?:\\*\\*)?(?:#\\s?(${DIGIT}{1,3})|(?:lesson|(?:ال)?درس)\\s+#?(${DIGIT}{1,3}))(?=$|[\\s.:)–—*-])[.:)–—*-]*\\s*(.*)$`,
  'iu',
);
/** "Number: 24#7" */
const NUMBER_LABEL = /^\s*[*_]*(?:number|الرقم)[*_]*\s*:[*_]*\s*(?=\S*[\d٠-٩])/i;
const ONLY_DIGITS = new RegExp(`^${DIGIT}{1,3}\\s*$`);

export interface NumberLine {
  number: string;
  /** What stands behind it on its line. */
  head: string;
  /** With its year: "24#7". Without one, "#7" is only a place in a list. */
  full: boolean;
  bulleted: boolean;
}

/** A line that starts a lesson with its number. */
export function readNumberLine(s: string): NumberLine | null {
  const label = NUMBER_LABEL.exec(s);
  const line = label ? s.slice(label[0].length) : s;
  const full = FULL_NUMBER.exec(line);
  if (full) {
    const number = full[4] ? `${full[4]}#${full[5]}` : `${full[6]}.${full[7]}`;
    return { number: westernDigits(number), head: full[8], full: true, bulleted: !!full[2] };
  }
  const hash = HASH_NUMBER.exec(line);
  if (hash) return { number: westernDigits(hash[1] ?? hash[2]), head: hash[3], full: false, bulleted: false };
  return label && ONLY_DIGITS.test(line) ? { number: westernDigits(line.trim()), head: '', full: false, bulleted: false } : null;
}

export const isNumberLine = (s: string) => readNumberLine(s) !== null;

// ---------------------------------------------------------------
// Marks of a list
// ---------------------------------------------------------------

export interface Mark {
  indent: number;
  kind: 'number' | 'bullet';
  /** Items of one list carry the same sign. */
  sign: string;
  value: number;
  text: string;
  /** "### 1. On beginning": what follows the number is a title. */
  heading: boolean;
  /** Could be something else ("2 - 3 eggs"): it counts only when the next number follows. */
  weak: boolean;
}

/** "o" and "§" are what is left of Word's bullets; a wide space follows them. */
const BULLET = /^(\s*)([-*•▪▫◦‣⁃∙·+–●○■□▶►➢➤➔✓✔☐☑✅]|[o§](?=\t|\s{2}))\s+(?:\[[ xX]\]\s+)?(\S.*)$/u;
const BOX = /^(\s*)(\[[ xX]\])\s+(\S.*)$/;
/** "1. ", "1) ", "(1) ", "1- ", "1 - ", "1/ ", "1: ", "١- ", "### 1. ", "**1. On beginning**" */
const NUMBERED = new RegExp(`^(\\s*)(#{1,6}\\s+|\\*\\*)?(\\()?(${DIGIT}{1,3})(\\s*)([.)/:–—-])(\\*\\*)?(\\s*)(\\S.*)$`, 'u');

export function readMark(s: string): Mark | null {
  const box = BULLET.exec(s) ?? BOX.exec(s);
  if (box) return { indent: box[1].length, kind: 'bullet', sign: box[2], value: 0, text: box[3], heading: false, weak: false };
  const m = NUMBERED.exec(s);
  if (!m) return null;
  const [, indent, head = '', open, digits, before, sign, , after, text] = m;
  if (open ? sign !== ')' : before.length > 1) return null;
  const arabic = /[٠-٩]/.test(digits);
  // Without a space behind it, "1.5 hours" is a number and "١-الصبر" an item; "14-May" is a day.
  if (!after && (!/^[\p{L}"“«„‘*]/u.test(text) || !(arabic || /[.)]/.test(sign)))) return null;
  if (readDate(s, 2000)) return null;
  const strong = after ? (!before && /[.)]/.test(sign)) || (!before && sign === '-') || arabic : arabic && /[.)-]/.test(sign);
  const bold = head === '**';
  const heading = !!head && (!bold || /\*\*\s*$/.test(text));
  return {
    indent: indent.length,
    kind: 'number',
    sign: `${open ? '(' : ''}${before ? ' ' : ''}${sign === '–' || sign === '—' ? '-' : sign}`,
    value: Number(westernDigits(digits)),
    text: heading && bold ? text.replace(/\s*\*\*\s*$/, '') : bold && !m[7] ? `**${text}` : text,
    heading,
    weak: !strong,
  };
}

/** A line without the sign of a list in front. */
export const withoutMark = (s: string): string => {
  const m = readMark(s);
  return m && m.kind === 'bullet' ? m.text : s;
};
