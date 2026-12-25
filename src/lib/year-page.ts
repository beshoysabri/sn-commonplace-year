/**
 * The year as one page of text: every lesson below the other, as the Desk's
 * Write page shows it. While he is in the middle of changing it, the note
 * keeps that page. Lessons he left alone are not written down once more: a
 * line says that they stand there, `// = 26#1 … 26#11`. So they always read as
 * the book has them, whatever was done to them elsewhere meanwhile. For a
 * version that doesn't know this, it is a note that belongs to no lesson.
 */
import { lessonToText } from './lesson-text';
import { numberKey } from './numbering';
import { lessonOf } from './reading';
import { GAP } from './reading/marks';
import { nameLine } from './reading/names';
import { ownNumbers, readNumberLine } from './reading/numbers';
import { isTagLine, readDate, readLabel } from './reading/text';
import type { CommonplaceYear, Draft, Lesson, UUID } from '../types/commonplace';

export interface YearPage {
  /** Every lesson as text, in the order of the book. */
  texts: Map<UUID, string>;
  /** All of them, a blank line between two. */
  text: string;
}

/** The same people, books and themes, and the same way of writing dates and numbers. */
const sameNames = (a: CommonplaceYear, b: CommonplaceYear) =>
  a === b || (a.sources === b.sources && a.themes === b.themes && a.references === b.references && a.year === b.year && a.settings.numberFormat === b.settings.numberFormat);

const written = new WeakMap<Lesson, { of: CommonplaceYear; said: string; text: string }>();

/** Writing a lesson down is much work, and after a change most of them are what they were. */
function textOf(data: CommonplaceYear, lesson: Lesson): string {
  // How a year writes its numbers may depend on all of its lessons.
  if (ownNumbers(data)) return lessonToText(data, lesson);
  const known = written.get(lesson);
  if (known && lesson.linkedLessonIds.length === 0 && sameNames(known.of, data)) return known.text;
  const said = JSON.stringify([data.year, lessonOf(data, lesson.id)]);
  const text = known?.said === said ? known.text : lessonToText(data, lesson);
  written.set(lesson, { of: data, said, text });
  return text;
}

const pages = new WeakMap<Lesson[], { of: CommonplaceYear; page: YearPage }>();

export function yearPage(data: CommonplaceYear): YearPage {
  const known = pages.get(data.lessons);
  if (known && sameNames(known.of, data)) return known.page;
  const texts = new Map(data.lessons.map((l) => [l.id, textOf(data, l)]));
  const page = { texts, text: [...texts.values()].join('\n\n') };
  pages.set(data.lessons, { of: data, page });
  return page;
}

export interface Standing {
  id: UUID;
  /** Its first and its last line on the page. */
  lines: [number, number];
}

/**
 * The lessons that stand on a page word for word as the book has them, in the
 * order of the page. Two of them need no blank line between them.
 */
export function untouched(lines: string[], texts: Map<UUID, string>): Standing[] {
  const byFirst = new Map<string, Array<{ id: UUID; own: string[] }>>();
  for (const [id, text] of texts) {
    const own = text.split('\n');
    byFirst.set(own[0], [...(byFirst.get(own[0]) ?? []), { id, own }]);
  }
  const out: Standing[] = [];
  const seen = new Set<UUID>();
  const stands = (n: number) =>
    byFirst.get(lines[n])?.find(({ id, own }) => {
      if (seen.has(id) || !own.every((s, i) => s === lines[n + i])) return false;
      const below = lines[n + own.length];
      return !below?.trim() || !!byFirst.get(below)?.some((next) => next.id !== id && !seen.has(next.id) && next.own.every((s, i) => s === lines[n + own.length + i]));
    });
  for (let n = 0; n < lines.length; n++) {
    if (n > 0 && lines[n - 1].trim() && out.at(-1)?.lines[1] !== n - 1) continue;
    const here = stands(n);
    if (!here) continue;
    const last = n + here.own.length - 1;
    out.push({ id: here.id, lines: [n, last] });
    seen.add(here.id);
    n = last;
  }
  return out;
}

export interface HisPart {
  /** The page with a gap in the place of each lesson he left alone; every other line is where it was. */
  text: string;
  /** Those lessons. */
  alone: Standing[];
}

const lately = new WeakMap<YearPage, Array<{ text: string; part: HisPart }>>();

/** What he has written on a page of the year. The rest needs no reading: it says what the book says. */
export function hisPart(text: string, data: CommonplaceYear): HisPart {
  const page = yearPage(data);
  const last = lately.get(page) ?? [];
  const known = last.find((x) => x.text === text);
  if (known) return known.part;
  const lines = text.split('\n');
  const all = untouched(lines, page.texts);
  const starts = new Set(all.map((s) => s.lines[0]));
  const own = ownNumbers(data);
  const inBook = new Set(data.lessons.map((l) => numberKey(l.number)));
  const next = (n: number) => {
    let at = n + 1;
    while (at < lines.length && !lines[at].trim()) at += 1;
    return at;
  };
  /** A number there that no lesson of the book has: a new lesson begins. */
  const isNew = (n: number) => {
    const number = starts.has(n) || !lines[n] ? null : readNumberLine(lines[n], own);
    return !!number && !inBook.has(numberKey(number.key));
  };
  // A label or a name below it, after a blank line, is meant for that lesson: then it is not left alone. So is a day
  // or a hashtag, unless a new lesson begins right below that: there it may as well be a heading.
  const goesOn = (n: number) => {
    const s = lines[n]?.trim();
    if (!s) return false;
    return !!readLabel(s) || !!nameLine(s) || ((isTagLine(s) || !!readDate(s, data.year)) && !isNew(next(n)));
  };
  const alone = all.filter(({ lines: [, to] }) => !goesOn(next(to)));
  for (const { lines: [from, to] } of alone) {
    lines.fill('', from, to + 1);
    lines[from] = GAP;
  }
  const part = { text: lines.join('\n'), alone };
  lately.set(page, [{ text, part }, ...last.slice(0, 3)]);
  return part;
}

// ---------------------------------------------------------------
// In the note
// ---------------------------------------------------------------

const MARK = /^\/\/ = (.+?)(?: … (.+))?$/;
/** A line of his that begins like ours gets one space more, and loses it again. */
const mask = (line: string) => line.replace(/^\/\/ ( *=)/, '//  $1');
const unmask = (line: string) => line.replace(/^\/\/ {2}( *=)/, '// $1');

/** The page as the note keeps it. */
export function foldPage(draft: Draft, data: CommonplaceYear): Draft {
  if (!draft.whole) return draft;
  const { loaded = [] } = draft;
  const lines = draft.text.split('\n');
  const keys = loaded.map(numberKey);
  const place = new Map(keys.map((k, i) => [k, i]));
  const numbers = new Map(data.lessons.map((l) => [l.id, numberKey(l.number)]));
  /** Where a lesson is in the page's list; not for a number that two of them have. */
  const placeOf = (id: UUID) => {
    const key = numbers.get(id)!;
    const at = place.get(key);
    return at !== undefined && keys.indexOf(key) === at ? at : undefined;
  };
  const stand = untouched(lines, yearPage(data).texts).filter((s) => placeOf(s.id) !== undefined);
  const out: string[] = [];
  let next = 0;
  for (let i = 0; i < stand.length; i++) {
    const first = i;
    const follows = (a: Standing, b: Standing | undefined) => !!b && b.lines[0] === a.lines[1] + 2 && lines[a.lines[1] + 1] === '' && placeOf(b.id) === placeOf(a.id)! + 1;
    while (follows(stand[i], stand[i + 1])) i += 1;
    const [from, to] = [first, i].map((k) => loaded[placeOf(stand[k].id)!]);
    out.push(...lines.slice(next, stand[first].lines[0]).map(mask), `// = ${from}${from === to ? '' : ` … ${to}`}`);
    next = stand[i].lines[1] + 1;
  }
  return { ...draft, text: [...out, ...lines.slice(next).map(mask)].join('\n') };
}

/** The page as he had it, with the lessons as the book has them now. */
export function unfoldPage(draft: Draft, data: CommonplaceYear): Draft {
  if (!draft.whole) return draft;
  const { loaded = [] } = draft;
  const { texts } = yearPage(data);
  const byNumber = new Map(data.lessons.map((l) => [numberKey(l.number), texts.get(l.id)!]));
  const text = draft.text
    .split('\n')
    .flatMap((line) => {
      const [, first, last = first] = MARK.exec(line) ?? [];
      const [from, to] = [first, last].map((n) => (n === undefined ? -1 : loaded.indexOf(n)));
      if (from < 0 || to < from) return [unmask(line)];
      return loaded.slice(from, to + 1).flatMap((n) => byNumber.get(numberKey(n)) ?? []).join('\n\n').split('\n');
    })
    .join('\n');
  return { ...draft, text };
}
