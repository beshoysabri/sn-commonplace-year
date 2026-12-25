/**
 * What our own text has to mark, so that the reader takes it for what it is:
 * a line of a lesson that looks like a label, a name, a date or the start of
 * another lesson gets a backslash in front.
 */
import { isAppsOwn, readMessage } from './apps';
import { YEAR_TAG } from './around';
import { beginsTable } from './cells';
import { readDate } from './dates';
import { readLessons } from './index';
import { listedItems, readBlock, readWorks, type Habits } from './lesson';
import { isDivider, readMark } from './marks';
import { isNumberLine, readDashed, readNumberLine, type OwnNumber } from './numbers';
import { inlineName, isSomebody, nameInFront, nameLine, readWho } from './names';
import { isTagLine, opensQuote, readLabel, splitThemes, tagsBehind, unmark } from './text';

/** Would be read as something else than text, wherever it stands; `listed`: among the items of a list no single word is a name. */
function isMark(line: string, listed: boolean, own?: OwnNumber): boolean {
  const s = line.trim();
  const inside = readMark(line)?.text ?? s;
  return (
    // a backslash, a dash, a quotation of Markdown, a cell, a star, a note to himself
    /^(?:\\|[—―]|>|\||★|⭐|🌟|☆|\/\/|\[!\w+\]|@(?:lesson|commonplace):)/u.test(s) ||
    line.includes('\t') ||
    (!listed && (!!nameLine(s) || (/^-\s/.test(s) && isSomebody(inside)))) ||
    !!nameLine(inside) ||
    !!readLabel(s) ||
    isNumberLine(line, own) ||
    !!readDashed(line) ||
    isDivider(line) ||
    isTagLine(s) ||
    tagsBehind(s).tags.length > 0 ||
    beginsTable(line) ||
    isAppsOwn(line) ||
    YEAR_TAG.test(line) ||
    !!readMessage(line) ||
    !!readDate(s, 2000)
  );
}

/** A paragraph that would begin another lesson: it has a quotation or a name of its own. */
function startsLesson(paragraph: string[]): boolean {
  const first = readMark(paragraph[0])?.text ?? paragraph[0].trim();
  return /^\s*#{1,6}\s/.test(paragraph[0]) || opensQuote(unmark(first)) || paragraph.some((l) => !!inlineName(unmark(l.trim())) || !!nameInFront(unmark(l.trim())));
}

/** The lines of a text, with a backslash in front of those that need one. */
export function markLines(lines: string[], own?: OwnNumber): string[] {
  // A list for the reader, whether he knows the words in it as names or not.
  const block = { lines: lines.map((s, n) => ({ s, n })) };
  const [unknown, known] = [undefined, () => true].map((isKnown) => listedItems(block, { year: 2000, isKnown }));
  return lines.map((line, i) => {
    if (!line.trim()) return line;
    if (isMark(line, unknown.has(block.lines[i]) && known.has(block.lines[i]), own)) return `\\${line}`;
    if (i === 0 || lines[i - 1].trim()) return line;
    const end = lines.findIndex((l, k) => k > i && !l.trim());
    return startsLesson(lines.slice(i, end < 0 ? undefined : end)) ? `\\${line}` : line;
  });
}

/**
 * A lesson as we wrote it, made sure to be one: a list, a link or a heading in
 * a paragraph of its own could be read as something beside it. Then each
 * paragraph gets a mark. "#7" says so little that they always do.
 */
export function inOnePiece(text: string, year: number, own?: OwnNumber): string {
  const lines = text.split('\n');
  const starts = new Set(lines.flatMap((l, i) => (i > 0 && l.trim() && !lines[i - 1].trim() && !l.startsWith('\\') ? [i] : [])));
  if (starts.size === 0) return text;
  const { lessons, leftOut } = readLessons(text, { year, ...(own ? { ownNumber: own } : {}) });
  if (lessons.length === 1 && leftOut.length === 0 && !/^#\d/.test(text)) return text;
  return lines.map((l, i) => (starts.has(i) ? `\\${l}` : l)).join('\n');
}

/** On a page with many of them the reader takes more for a name. What stands around a lesson is not known here, so all of it. */
const EVERY_HABIT: Habits = { dashed: true, bracketed: true, below: true, above: true };

/**
 * In somebody's list the reader guesses: "KEEP IN MIND - IN LIFE" may end in a
 * name, and asterisks are only print. So the words of a lesson, the lines from
 * `from` to `to`, are read as an empty note would read them. Where that is not
 * the same as with a mark on every line, those that need theirs get it.
 */
export function asItStands(text: string, [from, to]: [number, number], year: number, own?: OwnNumber): string {
  const lines = text.split('\n');
  const all = lines.flatMap((l, i) => (i >= from && i < to && l.trim() && !l.startsWith('\\') ? [i] : []));
  if (all.length === 0) return text;
  const at = readNumberLine(lines[0], own);
  const isOurs = !at || at.full;
  const read = (marked: Set<number>) => {
    const below = lines.slice(1).map((l, i) => ({ s: marked.has(i + 1) ? `\\${l.trim()}` : l, n: i + 1 }));
    return JSON.stringify(readBlock({ ...(at ? { number: at.number, head: { s: at.head, n: 0 } } : {}), lines: below, own: isOurs, keepBreaks: isOurs, habits: EVERY_HABIT }, { year }));
  };
  const marked = new Set(all);
  const right = read(marked);
  // Many lines at once: a long text needs a mark on one or two of them, if at all. One as long as a chapter is not tried to the end: a mark too many does no harm.
  let tries = 100;
  const withoutMarks = (some: number[]) => {
    if (--tries < 0) return;
    for (const i of some) marked.delete(i);
    if (read(marked) === right) return;
    for (const i of some) marked.add(i);
    if (some.length === 1) return;
    withoutMarks(some.slice(0, some.length >> 1));
    withoutMarks(some.slice(some.length >> 1));
  };
  withoutMarks(all);
  return lines.map((l, i) => (marked.has(i) ? `\\${l}` : l)).join('\n');
}

/** Whether a name comes back from behind the dash as it went there; else it needs quotation marks. */
export function isPlainName(name: string): boolean {
  if (/[;؛,،\\]|\s\/|\/\s|^["?]|^\/|\/$|(?:^|\s)#/.test(name) || nameLine(`— ${name}`) === null) return false;
  const { who = [], from, dropped } = readWho(name, 1);
  // Under two quotes "Latin/English proverb" would be shared out between them.
  return who.length === 1 && who[0] === name && from.length + dropped.length === 0 && !readWho(name, 2).whoByQuote;
}

/** The same for a theme (between commas) or a book (between semicolons). */
export function isPlainItem(item: string, sign: ',' | ';'): boolean {
  if (item.startsWith('"') || item === '?') return false;
  const back = sign === ',' ? splitThemes(item) : readWorks(item).map((w) => w.title);
  return back.length === 1 && back[0] === item;
}
