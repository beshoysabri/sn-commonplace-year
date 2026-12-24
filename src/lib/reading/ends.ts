/** Where a lesson ends that began with a number, a line of dashes or a message. */
import { textKey, words as wordsOf } from '../similar';
import { isChatter, isTalk } from './around';
import { readDate } from './dates';
import { readsAsTitle, type Block } from './lesson';
import { belongBelow, repeats, startsAnew } from './lists';
import { inlineName, nameInFront, nameLine } from './names';
import { groupsOf, kindOf, look, lookOn, type Around, type Group, type Page, type Said } from './page';
import { isEscaped, opensQuote, readLabel, tagsBehind, unmark, type Label } from './text';
import type { InBook, Line, ReadOptions } from './types';

/**
 * How many of these lines belong to the lesson. A blank line ends it when a
 * text with a name or a quotation of its own follows, and the lesson has all
 * it needs.
 */
export function endOf(page: Page, block: Block, lines: Line[], { closed, open }: Pick<Around, 'closed' | 'open'> = {}): number {
  const groups = groupsOf(lines);
  const at = (g: Group) => lines.indexOf(g[0]);
  if (groups.length === 0 || (groups.length === 1 && at(groups[0]) === 0)) return lines.length;
  // Words behind the number that read like a title are not the text yet.
  const head = block.head && !readsAsTitle(unmark(block.head.s).replace(/^[★⭐☆🌟*]\s*/u, ''), block.own, () => true) ? [block.head] : [];
  const before = (g: Group): Line[] => [...head, ...block.lines, ...lines.slice(0, at(g))];
  const seen = lookOn(page);
  let read = 0;
  [...head, ...block.lines].forEach(seen.add);
  const known = block.there ? wordsIn(block.there) : null;
  // The last paragraph that stands in the lesson of the book: until there it does not end.
  const until = known ? groups.map((g) => isFromBook(g, known)).lastIndexOf(true) : -1;
  const marks = known ? firstMarks(groups, page.options) : [];
  const indented = /^\s/.test(groups[0][0].s);
  for (let i = 0; i < groups.length; i++) {
    const group = groups[i];
    if (i === 0 && at(group) === 0) continue;
    for (; read < at(group); read++) seen.add(lines[read]);
    const said = seen.said();
    if (!said.text || said.open || isEscaped(group[0].s) || !/[\p{L}\p{N}]/u.test(group[0].s)) continue;
    if (i <= until || (known && isAboveItsName(marks[i], said, known, page.options))) continue;
    // Under a bullet, what is indented belongs to it, and what is not doesn't.
    if (/^\s/.test(group[0].s) && (block.bulleted || indented)) continue;
    if (block.bulleted && indented) return at(group);
    const kind = kindOf(page, group);
    if (kind === 'long' || (kind === 'name' && !said.name)) continue;
    // Where the text stands right under its number, labels and days behind a blank line are not its own.
    const tight = !block.number || head.length > 0 || at(groups[0]) === 0;
    if ((kind === 'labels' || kind === 'date') && !repeats(group, said) && !(tight && belongBelow(page, groups, i))) continue;
    const ends = kind !== 'text' || isChatter(group) || (i === groups.length - 1 && isTalk(group, 'after')) || (!!known && isWhole(before(group), said, known));
    // In a list whose lessons have a thought of his below their labels, this is one too.
    if (!ends && open && isPlain(page, group)) continue;
    const stanza = group.length > 1 && (groups[i - 1]?.length ?? 0) > 1;
    if (ends || (closed === 'ends' && !stanza) || startsAnew(page, groups, i, said)) return at(group);
  }
  return lines.length;
}

/** No quotation, no name, no label and no heading: nothing but words. */
export const isPlain = (page: Page, group: Group): boolean =>
  !look(page, group).name && !opensQuote(unmark(group[0].s.trim())) && !group.some((l) => !isEscaped(l.s) && (!!readLabel(l.s) || /^\s*(?:#{1,6}\s|[★⭐☆🌟])/u.test(l.s) || !!readDate(l.s.trim(), page.options.year)));

// ---------------------------------------------------------------
// A lesson that is in the book
// ---------------------------------------------------------------

const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

interface Known {
  lines: Set<string>;
  words: Set<string>;
  names: Set<string>;
  date?: string;
  /** Its texts, letter by letter. */
  whole: Record<'body' | 'reflection' | 'original', string>;
}

function wordsIn(there: InBook): Known {
  const texts = [there.body, there.reflection ?? '', there.original ?? ''];
  return {
    lines: new Set(texts.flatMap((s) => s.split('\n')).map(letters).filter(Boolean)),
    words: new Set(texts.flatMap(wordsOf)),
    names: new Set((there.names ?? []).map((n) => textKey(n) || n)),
    whole: { body: letters(there.body), reflection: letters(there.reflection ?? ''), original: letters(there.original ?? '') },
    ...(there.date ? { date: there.date } : {}),
  };
}

/** Most lines of this paragraph stand in the lesson already, as they are or with a word changed. */
function isFromBook(group: Group, known: Known): boolean {
  const texts = group.filter(({ s }) => letters(s) && (isEscaped(s) || (!readLabel(s) && !nameLine(unmark(s.trim())))));
  const same = texts.filter(({ s }) => {
    if (known.lines.has(letters(s))) return true;
    const list = wordsOf(s);
    return list.length > 3 && list.filter((w) => known.words.has(w)).length >= list.length * 0.7;
  });
  return same.length > 0 && same.length >= texts.length / 2;
}

/** The first name or label from a paragraph on; `null` when a quote with a name of its own comes first, or nothing. */
type Mark = { key: Label['key']; value: string } | null;

function firstMarks(groups: Group[], { isKnown }: ReadOptions): Mark[] {
  const inside = (group: Group): Mark | undefined => {
    for (const { s: line } of group) {
      if (isEscaped(line)) continue;
      const s = tagsBehind(unmark(line.trim())).text;
      const label = readLabel(s);
      if (label) return { key: label.key, value: label.value };
      const name = nameLine(s, isKnown);
      if (name) return { key: 'who', value: name };
      if (inlineName(s, { isKnown }) || nameInFront(s, isKnown)) return null;
    }
    return undefined;
  };
  const marks: Mark[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const mark = inside(groups[i]);
    marks[i] = mark === undefined ? (marks[i + 1] ?? null) : mark;
  }
  return marks;
}

/** A paragraph that he put in above the name, the themes or the day that the lesson has in the book. */
function isAboveItsName(mark: Mark, said: Said, known: Known, { year }: ReadOptions): boolean {
  if (!mark || said.labels.has(mark.key) || (mark.key === 'who' && said.name)) return false;
  const { key, value } = mark;
  if (key === 'date') return !!known.date && readDate(value, year, true) === known.date;
  return known.lines.has(letters(value)) || value.split(/\s*[;؛,،]\s*|\s+\/\s+/).some((x) => known.names.has(textKey(x) || x));
}

/** The lesson of this number says exactly this in the book, so it ends here. */
function isWhole(before: Line[], { last }: Said, { whole }: Known): boolean {
  const long = last === 'reflection' || last === 'original' ? last : null;
  const want = whole[long ?? 'body'];
  if (!want) return false;
  // From its end, as far as the book's text goes.
  let got = '';
  for (let i = before.length - 1; i >= 0; i--) {
    const { s } = before[i];
    if (!s.trim()) continue;
    const label = isEscaped(s) ? null : readLabel(s);
    if (long && label) return label.key === long && letters(label.value) + got === want;
    if (label || nameLine(s.trim())) continue;
    got = letters(s) + got;
    if (!long && got.length >= want.length) return got.endsWith(want);
    if (long && got.length > want.length) return false;
  }
  return false;
}
