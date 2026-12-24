/**
 * What our own text has to mark, so that the reader takes it for what it is:
 * a line of a lesson that looks like a label, a name, a date or the start of
 * another lesson gets a backslash in front.
 */
import { readMessage } from './apps';
import { readDate } from './dates';
import { readWorks } from './lesson';
import { isDivider, readMark } from './marks';
import { isNumberLine, readDashed, type OwnNumber } from './numbers';
import { inlineName, isHomely, nameLine, readWho } from './names';
import { isTagLine, opensQuote, readLabel, splitThemes, tagsBehind, unmark } from './text';

/** Would be read as something else than text, wherever it stands. */
function isMark(line: string, own?: OwnNumber): boolean {
  const s = line.trim();
  const inside = readMark(line)?.text ?? s;
  return (
    // a backslash, a dash, a quotation of Markdown, a cell, a star, a note to himself
    /^(?:\\|[—―]|>|\||★|⭐|🌟|☆|\/\/|\[!\w+\]|@(?:lesson|commonplace):)/u.test(s) ||
    line.includes('\t') ||
    !!nameLine(s) ||
    !!nameLine(inside) ||
    (/^-\s/.test(s) && isHomely(inside)) ||
    !!readLabel(s) ||
    isNumberLine(line, own) ||
    !!readDashed(line) ||
    isDivider(line) ||
    isTagLine(s) ||
    tagsBehind(s).tags.length > 0 ||
    !!readMessage(line) ||
    !!readDate(s, 2000)
  );
}

/** A paragraph that would begin another lesson: it has a quotation or a name of its own. */
function startsLesson(paragraph: string[]): boolean {
  const first = readMark(paragraph[0])?.text ?? paragraph[0].trim();
  return /^#{1,6}\s/.test(first) || opensQuote(unmark(first)) || paragraph.some((l) => !!inlineName(unmark(l.trim())));
}

/** The lines of a text, with a backslash in front of those that need one. */
export function markLines(lines: string[], own?: OwnNumber): string[] {
  return lines.map((line, i) => {
    if (!line.trim()) return line;
    if (isMark(line, own)) return `\\${line}`;
    if (i === 0 || lines[i - 1].trim()) return line;
    const end = lines.findIndex((l, k) => k > i && !l.trim());
    return startsLesson(lines.slice(i, end < 0 ? undefined : end)) ? `\\${line}` : line;
  });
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
