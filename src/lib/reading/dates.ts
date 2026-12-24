/**
 * Dates as people, spreadsheets and chats write them. A text is a date only
 * when it is nothing else: "12 March" is one, "12 marbles" is not.
 */
import type { ISODate } from '../../types/commonplace';
import { unmark, western } from './text';

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
/** Egypt's names, without the hamza that is written in three ways. */
const MONTHS_AR = [
  ['يناير'], ['فبراير'], ['مارس'], ['ابريل'], ['مايو'], ['يونيو', 'يونيه', 'يونية'],
  ['يوليو', 'يوليه', 'يولية'], ['اغسطس'], ['سبتمبر'], ['اكتوبر'], ['نوفمبر'], ['ديسمبر'],
];
const WEEKDAY =
  /^(?:(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?|(?:يوم\s+)?(?:الأحد|الاحد|الاثنين|الإثنين|الثلاثاء|الأربعاء|الاربعاء|الخميس|الجمعة|السبت))\.?,?\s+/i;

function month(name: string): number {
  const n = name.toLowerCase();
  if (n === 'sept') return 9;
  const at = n.length < 3 ? -1 : MONTHS.findIndex((m) => m.startsWith(n));
  return (at >= 0 ? at : MONTHS_AR.findIndex((list) => list.includes(n.replace(/[أإآ]/g, 'ا')))) + 1;
}

function iso(y: number, m: number, d: number): ISODate | null {
  const date = new Date(y, m - 1, d);
  if (m < 1 || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  const two = (n: number) => String(n).padStart(2, '0');
  return `${y}-${two(m)}-${two(d)}`;
}

/** The words of a date, without the day of the week and the time of day. */
const bare = (text: string) =>
  western(unmark(text))
    .replace(/^_|_$/g, '')
    .trim()
    .replace(/(\d)(?:T|,?\s+(?:at\s+)?)\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?\s*(?:[ap]\.?m\.?|z)?$/i, '$1')
    .replace(WEEKDAY, '')
    .trim();

/**
 * A text that is nothing but a date: "12 Mar", "March 12, 2024", "14-Mar-26",
 * "2024-02-29", "5/4/2024". Of two numbers the first is the day, unless the
 * second can't be a month, or `monthFirst` says that the list writes it so.
 * With `loose`, "12 3" too, for a field that holds dates only.
 */
export function readDate(text: string, year: number, loose = false, monthFirst = false): ISODate | null {
  // Every line is asked; hardly any has a digit and is that short.
  if (text.length > 80 || !/[\d٠-٩]/.test(text)) return null;
  const t = bare(text);
  const full = (y: string | undefined) => (y ? (y.length === 2 ? 2000 + Number(y) : Number(y)) : year);
  let m = /^(\d{4})([-/.])(\d{1,2})\2(\d{1,2})$/.exec(t);
  if (m) return iso(Number(m[1]), Number(m[3]), Number(m[4]));
  m = /^(\d{1,2})[/.](\d{1,2})(?:[/.](\d{4}|\d{2}))?$/.exec(t) ?? /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(t);
  if (!m && loose) m = /^(\d{1,2})[\s-](\d{1,2})(?:[\s-](\d{4}|\d{2}))?$/.exec(t);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    const [day, mon] = b > 12 || (monthFirst && a <= 12) ? [b, a] : [a, b];
    return iso(full(m[3]), mon, day);
  }
  m = /^(\d{1,2})(?:st|nd|rd|th)?(?:\s+of)?[\s./-]*(\p{L}{3,9})\.?(?:[\s,./-]+(\d{4}|\d{2}))?$/iu.exec(t);
  if (m && month(m[2])) return iso(full(m[3]), month(m[2]), Number(m[1]));
  m = /^(\p{L}{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4})|,\s*(\d{2}))?$/iu.exec(t);
  if (m && month(m[1])) return iso(full(m[3] ?? m[4]), month(m[1]), Number(m[2]));
  return null;
}

/** "March", "Mar 2026", "مارس": it names no day. */
export function isMonth(text: string): boolean {
  const m = /^(\p{L}{3,9})\.?(?:,?\s+(?:\d{4}|\d{2}))?$/u.exec(bare(text));
  return !!m && month(m[1]) > 0;
}

/** Whether a list writes the month first: one of its dates can't be read otherwise, and none denies it. */
export function writesMonthFirst(texts: string[]): boolean {
  const pairs = texts.flatMap((t) => {
    const m = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](?:\d{4}|\d{2}))?$/.exec(bare(t));
    return m ? [[Number(m[1]), Number(m[2])]] : [];
  });
  return pairs.some(([, b]) => b > 12) && !pairs.some(([a]) => a > 12);
}
