/**
 * How alike two texts are, for recognising a lesson that comes back edited
 * and a name that is written in two ways. Works on words in any script;
 * Chinese and Japanese, which have no spaces, are compared by character.
 */

/** The signs of C++, C# and A+ are part of the word: they are other names than C and A. */
const WORD =
  /\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}|(?:(?!\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana})[\p{L}\p{N}])+(?:[+#]+(?![\p{L}\p{N}]))?/gu;

const LETTERS: Record<string, string> = { ø: 'o', æ: 'ae', œ: 'oe', ß: 'ss', đ: 'd', ł: 'l', ı: 'i' };

/** Marks that nobody sees, as web pages put them into words: where to break one, which way it runs. */
const UNSEEN = /[\u{ad}\u{61c}\u{200b}\u{200e}\u{200f}\u{202a}-\u{202e}\u{2060}\u{2066}-\u{2069}\u{feff}]/gu;
/** These two hold letters and signs together or apart, so they stay in a name; they make no other word. */
const JOINERS = /[\u{200c}\u{200d}]/gu;

/** A name as it is kept: on one line, without what nobody sees. */
export const cleanName = (raw: string): string => raw.replace(UNSEEN, '').replace(/\s+/g, ' ').trim();

/**
 * Text as it is searched: lower case, without accents, vowel marks and
 * stretched letters, one kind of quotation mark and of alef, yeh and heh.
 */
export function fold(text: string): string {
  return text
    .replace(UNSEEN, '')
    .replace(JOINERS, '')
    .normalize('NFKD')
    .replace(/[\p{M}ـ]+/gu, '')
    .toLowerCase()
    .replace(/[øæœßđłı]/g, (c) => LETTERS[c])
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[’‘ʼ`]/g, "'")
    .replace(/[“”„«»]/g, '"');
}

/** The words of a text, without quotes or punctuation. */
export function words(text: string): string[] {
  return fold(text).replace(/'/g, '').match(WORD) ?? [];
}

/** Two texts with the same key say the same thing. */
export function textKey(text: string): string {
  return words(text).join(' ');
}

export interface Fingerprint {
  key: string;
  size: number;
  counts: Map<string, number>;
}

export function fingerprint(text: string): Fingerprint {
  const list = words(text);
  const counts = new Map<string, number>();
  for (const w of list) counts.set(w, (counts.get(w) ?? 0) + 1);
  return { key: list.join(' '), size: list.length, counts };
}

/** 0 (nothing in common) to 1 (the same words). */
export function likeness(a: Fingerprint, b: Fingerprint): number {
  if (a.size === 0 || b.size === 0) return a.size === b.size ? 1 : 0;
  if (a.key === b.key) return 1;
  return (2 * shared(a, b)) / (a.size + b.size);
}

/** How much of the shorter text the longer one holds: 1 where words were only added, or only cut. */
export function holding(a: Fingerprint, b: Fingerprint): number {
  const least = Math.min(a.size, b.size);
  return least === 0 ? 0 : shared(a, b) / least;
}

function shared(a: Fingerprint, b: Fingerprint): number {
  const [small, large] = a.counts.size <= b.counts.size ? [a, b] : [b, a];
  let n = 0;
  for (const [w, times] of small.counts) n += Math.min(times, large.counts.get(w) ?? 0);
  return n;
}

/** Letters to change to get from one word to the other, up to `max` + 1. */
export function editDistance(a: string, b: string, max = 3): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(
        prev[j] + 1,
        row[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    prev = row;
  }
  return Math.min(prev[b.length], max + 1);
}

const TITLES = new Set(['dr', 'mr', 'mrs', 'ms', 'prof', 'professor', 'sir', 'st', 'saint', 'abba', 'fr', 'father', 'lord', 'pope']);
const withoutTitle = (list: string[]) => (list.length > 1 && TITLES.has(list[0]) ? list.slice(1) : list);

/**
 * Whether two names are probably one: "Jung" and "Carl Jung", "C. G. Jung" and
 * "Carl Jung", "Epictitus" and "Epictetus". A guess to ask about, never to act on.
 */
export function probablySameName(a: string, b: string): boolean {
  const x = withoutTitle(words(a));
  const y = withoutTitle(words(b));
  if (x.length === 0 || y.length === 0) return false;
  if (x.join(' ') === y.join(' ')) return true;
  const joinedX = x.join('');
  const joinedY = y.join('');
  const longest = Math.max(joinedX.length, joinedY.length);
  if (longest >= 6 && editDistance(joinedX, joinedY, 2) <= (longest >= 12 ? 2 : 1)) return true;
  if (x[x.length - 1] !== y[y.length - 1] || x[x.length - 1].length < 3) return false;
  // Same last name: the first names must not contradict each other.
  const firstX = x.slice(0, -1);
  const firstY = y.slice(0, -1);
  if (firstX.length === 0 || firstY.length === 0) return true;
  const p = firstX[0];
  const q = firstY[0];
  return p === q || ((p.length === 1 || q.length === 1) && p[0] === q[0]);
}

/** One letter for two, or two for one: "Allan" and "Alan". */
const undoubled = (word: string) => word.replace(/(.)\1+/gu, '$1');

/**
 * Whether one name is the other, spelled right: other capitals, accents or
 * signs, or one slip in one word of several. Then what was written about the
 * one goes over to the other without a question, so this must be sure. "Emma
 * Jung" is not a way to write "Jung", and "Joan Smith" not one for "John Smith".
 */
export function isRespelled(a: string, b: string): boolean {
  const x = words(a);
  const y = words(b);
  if (x.length === 0 || x.length !== y.length) return false;
  const other = x.flatMap((w, i) => (w === y[i] ? [] : [i]));
  if (other.length === 0) return true;
  if (other.length > 1 || x.length < 2) return false;
  const [v, w] = [x[other[0]], y[other[0]]];
  if (/\p{N}/u.test(v + w)) return false;
  return undoubled(v) === undoubled(w) || (Math.min(v.length, w.length) >= 6 && editDistance(v, w, 1) === 1);
}
