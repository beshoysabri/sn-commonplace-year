/** What divides a page: lines of dashes and the like, and the marks in front of the items of a list. */
import { readDate } from './dates';
import { DIGIT, westernDigits } from './text';

const RULE = /^\s*(?:[—–―\-_=*~•·.]\s*){3,}$/;
const DECORATION = /^\s*[-–—]+\s*\d+\s*[-–—]+\s*$/;
const FENCE = /^\s*```/;
/** "#", "# ★" and "★ #": a lesson that has no number yet. */
const LONE_HASH = /^\s*([★⭐☆🌟]\u{fe0f}?)?\s*#+\s*([★⭐☆🌟]\u{fe0f}?)?\s*$/u;

export const isRule = (s: string) => RULE.test(s) || DECORATION.test(s);
export const isFence = (s: string) => FENCE.test(s);
export const isLoneHash = (s: string) => LONE_HASH.test(s);
export const isStarred = (s: string) => !!LONE_HASH.exec(s)?.slice(1).some(Boolean);
export const isDivider = (s: string) => isRule(s) || isFence(s) || isLoneHash(s);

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

/**
 * Stands on a page in the place of a lesson that needs no reading. What is above
 * it and what is below it are two texts; it is never seen on the page itself.
 */
export const GAP = '\u{e011}';

/** Stands in front of a line that begins with the same picture as its neighbours; never seen outside the reader. */
const PICTURE = '\u{e010}';
/** Pictures that chats use for nothing but this. Any other is his, and stays in the text. */
const ONLY_BULLETS = '🔹🔸🔷🔶▪▫◾◽◼◻➡👉✔❇✳📌🔵🔴🟢🟡🟠🟣🟤⚫⚪🔘⭕💠';
/** "o" and "§" are what is left of Word's bullets; a wide space follows them. */
const BULLET = new RegExp(
  `^(\\s*)([-*•▪▫◦‣⁃∙·+–●○■□▶►➢➤➔✓✔☐☑✅]|[o§](?=\\t|\\s{2})|${PICTURE}(?:[${ONLY_BULLETS}]\u{fe0f}?)?)\\s+(?:\\[[ xX]\\]\\s+)?(\\S.*)$`,
  'u',
);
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

const STARTS_WITH_PICTURE = /^\s*(?![★⭐☆🌟])(\p{Extended_Pictographic})\u{fe0f}?\s+\S/u;

/** Lines right below each other that begin with the same picture are a list. */
export function markPictures(lines: string[]): string[] {
  const pictures = lines.map((s) => (readMark(s) ? undefined : STARTS_WITH_PICTURE.exec(s)?.[1]));
  return lines.map((s, i) => {
    const picture = pictures[i];
    if (!picture || (pictures[i - 1] !== picture && pictures[i + 1] !== picture)) return s;
    return s.replace(/^\s*/, (space) => `${space}${PICTURE}${ONLY_BULLETS.includes(picture) ? '' : ' '}`);
  });
}

/** The same line as he wrote it. */
export const withoutPictureMarks = (s: string) => s.replace(new RegExp(`${PICTURE} ?`, 'gu'), '');

/** A line without the sign of a list in front. */
export const withoutMark = (s: string): string => {
  const m = readMark(s);
  return m && m.kind === 'bullet' ? m.text : s;
};
