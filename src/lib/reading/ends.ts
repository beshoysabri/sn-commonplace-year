/** Where a lesson ends that began with a number, a line of dashes or a message. */
import { textKey, words as wordsOf } from '../similar';
import { isChatter, isTalk } from './around';
import { readDate } from './dates';
import { readsAsTitle, type Block } from './lesson';
import { belongBelow, repeats, startsAnew } from './lists';
import { inlineName, nameInFront, nameLine } from './names';
import { blank, groupsOf, kindOf, look, lookOn, type Around, type Group, type Page, type Said } from './page';
import { isEscaped, opensQuote, readLabel, tagsBehind, unmark } from './text';
import type { InBook, Line, ReadOptions } from './types';

/**
 * How many of these lines belong to the lesson. A blank line ends it when a
 * text with a name or a quotation of its own follows, and the lesson has all
 * it needs.
 */
export function endOf(page: Page, block: Block, lines: Line[], { closed, open }: Pick<Around, 'closed' | 'open'> = {}): number {
  const groups = groupsOf(lines);
  const at = (g: Group) => lines.indexOf(g[0]);
  // Words behind the number that read like a title are not the text yet.
  const head = block.head && !readsAsTitle(unmark(block.head.s).replace(/^[★⭐☆🌟*]\s*/u, ''), block.own, () => true) ? [block.head] : [];
  const before = (g: Group): Line[] => [...head, ...block.lines, ...lines.slice(0, at(g))];
  const seen = lookOn(page);
  let read = 0;
  [...head, ...block.lines].forEach(seen.add);
  const { there } = block;
  const known = there && groups.length > 0 ? wordsIn(there) : null;
  // The last paragraph that stands in the lesson of the book: until there it does not end.
  const until = known ? groups.map((g) => isFromBook(g, known)).lastIndexOf(true) : -1;
  const indented = groups.length > 0 && /^\s/.test(groups[0][0].s);
  for (let i = 0; i < groups.length; i++) {
    const group = groups[i];
    if (i === 0 && at(group) === 0) continue;
    for (; read < at(group); read++) seen.add(lines[read]);
    const said = seen.said();
    if (!said.text || said.open || isEscaped(group[0].s) || !/[\p{L}\p{N}]/u.test(group[0].s)) continue;
    if (i <= until || (known && isAboveItsName(groups.slice(i), said, known, page.options))) continue;
    // Under a bullet, what is indented belongs to it, and what is not doesn't.
    if (/^\s/.test(group[0].s) && (block.bulleted || indented)) continue;
    if (block.bulleted && indented) return at(group);
    const kind = kindOf(page, group);
    if (kind === 'long' || (kind === 'name' && !said.name)) continue;
    // Where the text stands right under its number, labels and days behind a blank line are not its own.
    const tight = !block.number || head.length > 0 || at(groups[0]) === 0;
    if ((kind === 'labels' || kind === 'date') && !repeats(group, said) && !(tight && belongBelow(page, groups, i))) continue;
    const ends = kind !== 'text' || isChatter(group) || (i === groups.length - 1 && isTalk(group, 'after')) || (!!there && isWhole(before(group), there));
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
}

function wordsIn(there: InBook): Known {
  const texts = [there.body, there.reflection ?? '', there.original ?? ''];
  return {
    lines: new Set(texts.flatMap((s) => s.split('\n')).map(letters).filter(Boolean)),
    words: new Set(texts.flatMap(wordsOf)),
    names: new Set((there.names ?? []).map((n) => textKey(n) || n)),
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

/** A paragraph that he put in above the name, the themes or the day that the lesson has in the book. */
function isAboveItsName(below: Group[], said: Said, known: Known, { isKnown, year }: ReadOptions): boolean {
  for (const { s: line } of below.flat()) {
    if (isEscaped(line)) continue;
    const s = tagsBehind(unmark(line.trim())).text;
    const label = readLabel(s);
    const name = label ? null : nameLine(s, isKnown);
    if (!label && !name) {
      if (inlineName(s, { isKnown }) || nameInFront(s, isKnown)) return false;
      continue;
    }
    const key = label?.key ?? 'who';
    if (said.labels.has(key) || (key === 'who' && said.name)) return false;
    const value = label ? label.value : name!;
    if (key === 'date') return !!known.date && readDate(value, year, true) === known.date;
    return known.lines.has(letters(value)) || value.split(/\s*[;؛,،]\s*|\s+\/\s+/).some((x) => known.names.has(textKey(x) || x));
  }
  return false;
}

/** The lesson of this number says exactly this in the book, so it ends here. */
function isWhole(lines: Line[], there: InBook): boolean {
  const said = lines.filter((l) => !blank(l)).map((l) => ({ s: l.s, label: isEscaped(l.s) ? null : readLabel(l.s) }));
  const last = said.map((x) => !!x.label).lastIndexOf(true);
  const long = last < 0 ? null : said[last].label!;
  if (long?.key === 'reflection' || long?.key === 'original') {
    const whole = there[long.key];
    return !!whole && letters([long.value, ...said.slice(last + 1).map((x) => x.s)].join('')) === letters(whole);
  }
  const body = letters(said.filter((x) => !x.label && !nameLine(x.s.trim())).map((x) => x.s).join(''));
  return body.length > 0 && body.endsWith(letters(there.body));
}
