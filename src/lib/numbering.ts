/**
 * Lesson numbers: "24#7". They are typed by hand, come from old lists
 * ("24#07", "2024.7", "24#07-2") and follow the year's own style: new
 * numbers look like the ones already there, else like the number format.
 */
import type { CommonplaceYear, Lesson } from '../types/commonplace';
import { western } from './reading/text';

export interface NumberParts {
  /** What stands before the index: "24#", "2024.", "L-24-". */
  prefix: string;
  /** Two-digit year, when there is one. */
  yy: number | null;
  index: number;
  /** Digits as written: 2 for "07". */
  width: number;
  /** "-2" or "a". */
  suffix: string;
}

const NUMBER = /^(.*?(\d{4}|\d{2})\D+?)?(\d+)([a-z]|-\d+)?$/i;

export function readNumber(raw: string): NumberParts | null {
  const text = raw.trim();
  const m = NUMBER.exec(text);
  if (!m) return null;
  return {
    prefix: m[1] ?? '',
    yy: m[2] ? Number(m[2]) % 100 : null,
    index: Number(m[3]),
    width: m[3].length,
    suffix: (m[4] ?? '').toLowerCase(),
  };
}

/** The same key for "24#7", "24#07" and "2024.7". */
export function numberKey(raw: string): string {
  const n = readNumber(raw);
  return n ? `${n.yy ?? ''}#${n.index}${n.suffix}` : raw.trim().toLowerCase();
}

export function compareNumbers(a: string, b: string): number {
  const x = readNumber(a);
  const y = readNumber(b);
  if (!x || !y) return x ? -1 : y ? 1 : a.localeCompare(b);
  return (
    (x.yy ?? 0) - (y.yy ?? 0) ||
    x.index - y.index ||
    x.suffix.localeCompare(y.suffix, undefined, { numeric: true })
  );
}

type Numbered = Pick<CommonplaceYear, 'year' | 'settings'> & { lessons: Pick<Lesson, 'number'>[] };

/** Writes an index the way this year writes its numbers. */
export function numberWriter(data: Numbered): (index: number) => string {
  const yy = data.year % 100;
  const own = data.lessons
    .map((l) => readNumber(l.number))
    .filter((n): n is NumberParts => n !== null && n.yy === yy && n.prefix !== '');
  if (own.length > 0) {
    const last = own[own.length - 1];
    const padded = own.filter((n) => n.width > String(n.index).length);
    const width = Math.max(0, ...padded.map((n) => n.width));
    return (index) => `${last.prefix}${String(index).padStart(width, '0')}`;
  }
  const format = (/N/.test(data.settings.numberFormat) ? data.settings.numberFormat : 'YY#N').replace(/YYYY/g, String(data.year)).replace(/YY/g, String(yy).padStart(2, '0'));
  const [at, digits] = countIn(format);
  return (index) => format.slice(0, at) + String(index).padStart(digits, '0') + format.slice(at + digits);
}

/** Where a format counts: in "No. N" that is the last one, not the first letter of a word. */
function countIn(format: string): [at: number, digits: number] {
  const all = [...format.matchAll(/N+/g)].map((m): [number, number] => [m.index, m[0].length]);
  const alone = all.filter(([at, n]) => !/\p{L}/u.test(format[at - 1] ?? '') && !/\p{L}/u.test(format[at + n] ?? ''));
  return (alone.length > 0 ? alone : all).at(-1)!;
}

/** The highest index this year uses, 0 when it has no lessons. */
export function lastIndex(data: Numbered): number {
  const yy = data.year % 100;
  let max = 0;
  for (const l of data.lessons) {
    const n = readNumber(l.number);
    if (n && (n.yy === yy || n.yy === null) && n.index > max) max = n.index;
  }
  return max;
}

/** Hands out free numbers, one after the other. */
export function numberDispenser(data: Numbered): { next: () => string; take: (number: string) => void; isTaken: (number: string) => boolean } {
  const write = numberWriter(data);
  const taken = new Set(data.lessons.map((l) => numberKey(l.number)));
  let index = lastIndex(data);
  return {
    next() {
      let number: string;
      do {
        index += 1;
        number = write(index);
      } while (taken.has(numberKey(number)));
      taken.add(numberKey(number));
      return number;
    },
    take(number) {
      taken.add(numberKey(number));
    },
    isTaken: (number) => taken.has(numberKey(number)),
  };
}

export function nextNumber(data: Numbered): string {
  return numberDispenser(data).next();
}

/** A number as he types it: “7” and “٧” are the seventh of this year. Null for what holds none. */
export function typedNumber(data: Numbered, text: string): string | null {
  const number = western(text).trim();
  if (/^#?\d+$/.test(number)) return numberWriter(data)(Number(number.replace('#', '')));
  return readNumber(number) ? number : null;
}

/** New lessons take their place by number; the others stay where they are. */
export function insertByNumber(data: CommonplaceYear, added: Lesson[]): CommonplaceYear {
  const lessons = [...data.lessons];
  for (const l of added) {
    let at = lessons.length;
    while (at > 0 && compareNumbers(lessons[at - 1].number, l.number) > 0) at -= 1;
    lessons.splice(at, 0, l);
  }
  return { ...data, lessons };
}
