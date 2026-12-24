/**
 * The plugin's own Markdown file (export-md.ts), read back line by line. The
 * reader of other people's lists would have to guess at it: a title without a
 * text, a second quote without a name, a list inside a reflection. Here every
 * line says what it is, and whatever was changed in between is still found.
 */
import { splitSynthesis } from '../fragments';
import { isOurHead } from './around';
import { splitItems } from './text';
import type { Line, ReadLesson, Reading } from './types';

const HEAD = /^#\s+The Commonplace Book of (\d{4})(?:\s+—\s+(.+))?$/;
const LESSON = /^##\s+(.+?)(\s+★)?(?:\s+·\s+(.*))?$/;
const DATE = /^_(\d{4}-\d\d-\d\d)_$/;
const WHOLE = /^(—|Also)\s+\*(.+)\*$/;
const CREDIT = /^(.*?)\s+—\s+\*([^*]+)\*$/;
const THEMES = /^Themes:\s+(_.+_)$/;
const FROM = /^From:\s+(_.+)$/;
const ORIGINAL = /^Original(?:\s+\(([^)]*)\))?:\s?(.*)$/;
const REFLECTION = /^\*\*Reflection:\*\*\s?(.*)$/;

const namesIn = (s: string) => splitItems(s, ';');
/** The backslash in front of a line that would have been a mark of the file. */
const plain = (lines: string[]) => lines.map((l) => l.replace(/^\\(?=\\*(?:-{3,}\s*$|#{1,6}\s|\*\*Reflection:|Original\b))/, '')).join('\n').trim();

/** Null for anything but such a file from its first line on. */
export function readReadable(lines: Line[]): Reading | null {
  const first = lines.findIndex((l) => l.s.trim());
  if (first < 0 || !isOurHead(lines[first].s)) return null;
  const head = HEAD.exec(lines[first].s.trim());
  const starts = lines.flatMap((l, i) => (i > first && LESSON.test(l.s) ? [i] : []));
  if (!head || starts.length === 0) return null;
  const left: Line[] = [];
  const lessons = starts.map((from, k) => readOne(lines.slice(from, starts[k + 1] ?? lines.length), left));
  const letter = lines.slice(first + 1, starts[0]).filter((l) => l.s.trim());
  return {
    year: Number(head[1]),
    ...(head[2] ? { theme: head[2].trim() } : {}),
    lessons,
    leftOut: [...letter, ...left],
    split: 'numbers',
    splits: ['numbers'],
  };
}

interface Quote {
  text: string[];
  names: string[];
}

/**
 * The quotes of one block. A name ends one; the file of version 0.1 had all of
 * a lesson's in one block, an empty line between them: a name in the middle of
 * it gives that away.
 */
function quotesIn(text: string[]): Quote[] {
  const inside = text.slice(0, -1).some((l, i) => CREDIT.test(l) && !text[i + 1].trim());
  const parts: string[][] = [[]];
  for (const l of text) {
    if (inside && !l.trim()) parts.push([]);
    else parts[parts.length - 1].push(l);
  }
  return parts.filter((p) => p.length > 0).map((lines) => {
    const credit = CREDIT.exec(lines[lines.length - 1]);
    return { text: credit ? [...lines.slice(0, -1), credit[1]] : lines, names: credit ? namesIn(credit[2]) : [] };
  });
}

function readOne(lines: Line[], left: Line[]): ReadLesson {
  const [, number, star, title] = LESSON.exec(lines[0].s)!;
  const lesson: ReadLesson = {
    number: number.trim(),
    ...(title?.trim() ? { title: title.trim() } : {}),
    important: !!star,
    body: '',
    emptied: [],
    guessed: [],
    checks: [],
    lines: [lines[0].n, lines[lines.length - 1].n],
  };
  // The line of dashes that ends it is the last one; in its texts such a line has a backslash.
  const end = lines.findIndex((l) => /^-{3,}\s*$/.test(l.s));
  const own = lines.slice(1, end < 0 ? undefined : end);
  if (end >= 0) left.push(...lines.slice(end + 1).filter((l) => l.s.trim()));

  const quotes: Quote[] = [];
  for (let i = 0; i < own.length; i++) {
    const s = own[i].s.trim();
    if (!s) continue;
    if (s.startsWith('>')) {
      const from = i;
      while (i + 1 < own.length && own[i + 1].s.trim().startsWith('>')) i += 1;
      quotes.push(...quotesIn(own.slice(from, i + 1).map((l) => l.s.trimStart().replace(/^> ?/, ''))));
      continue;
    }
    // These two go on to the next mark.
    const original = ORIGINAL.exec(s);
    const reflection = REFLECTION.exec(s);
    if (original || reflection) {
      const from = i;
      while (i + 1 < own.length && !REFLECTION.test(own[i + 1].s)) i += 1;
      const text = plain([(original ? original[2] : reflection![1]).trimEnd(), ...own.slice(from + 1, i + 1).map((l) => l.s)]);
      if (reflection) lesson.reflection = text;
      else Object.assign(lesson, { original: text }, original![1] ? { language: original![1] } : {});
      continue;
    }
    const date = DATE.exec(s);
    const whole = WHOLE.exec(s);
    const themes = THEMES.exec(s);
    const works = FROM.exec(s);
    if (date) lesson.date = date[1];
    else if (whole) Object.assign(lesson, whole[1] === 'Also' ? { also: namesIn(whole[2]) } : { who: namesIn(whole[2]) });
    else if (themes) lesson.themes = themes[1].slice(1, -1).split(/_,\s*_/);
    else if (works) lesson.from = works[1].split(/\s·\s(?=_)/).map((w) => { const [, name, author] = /^_(.+?)_(?:,\s(.+))?$/.exec(w) ?? ['', w]; return { title: name, ...(author ? { author } : {}) }; });
    else left.push(own[i]);
  }
  lesson.body = quotes.map((q) => q.text.join('\n').trimEnd()).join(' /\n');
  if (quotes.some((q) => q.names.length > 0)) {
    // One quote with a name is a lesson with that name.
    if (splitSynthesis(lesson.body).length < 2) lesson.who = [...quotes.flatMap((q) => q.names), ...(lesson.also ?? [])];
    else lesson.whoByQuote = quotes.map((q) => q.names);
  }
  return lesson;
}
