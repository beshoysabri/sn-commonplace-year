/** Finding a list with bullets or numbers in front, with all that belongs to its items. */
import { isTalk, type Heading } from './around';
import { readDate } from './dates';
import { see } from './lines';
import { readMark, withoutMark, type Mark } from './marks';
import { inlineName, looksLikeName, nameLine, readCredit } from './names';
import { headingOf, isBareName, kindOf, look, standsAbove, type Group, type GroupKind, type Page, type Said } from './page';
import { isEscaped, opensQuote, readLabel, unmark, words } from './text';
import type { Line } from './types';

export interface List {
  split: 'list' | 'bullets';
  /** Lines right above the first item, without a blank line. */
  intro: Line[];
  items: Array<{ mark: Mark; lines: Line[]; group: number }>;
  /** The first group behind the list. */
  next: number;
}

/** Signs that stand under another one, when a page lost its indentation. */
const INNER = /^[○◦o§■▪]$/;

export function listAt(page: Page, groups: Group[], g: number): List | null {
  const group = groups[g];
  for (let at = 0; at < group.length; at++) {
    const mark = isEscaped(group[at].s) ? null : readMark(group[at].s);
    const list = mark && listFrom(page, groups, g, at, mark);
    if (list) return list;
    if (mark && !mark.weak) return null;
  }
  return null;
}

function listFrom(page: Page, groups: Group[], g: number, at: number, first: Mark): List | null {
  const group = groups[g];
  if (first.kind === 'bullet' && (namesUnderText(page, group) || nameBelow(page, groups, g))) return null;
  const list = gather(page, groups, g, at, first);
  const rich = isRich(page, list);
  if (first.weak && !inARow(list.items) && !(list.items.length === 1 && first.value === 1 && opensQuote(first.text))) return null;
  if (at === 0) return list;
  if (at === 1 && standsOver(headingOf(page, group[0]), group[0], list)) return list;
  if (rich && list.items.length > 1) return list;
  if (first.kind === 'number') return null;
  // "Before travelling: / - water the plants" among paragraphs is one lesson.
  const others = groups.some((x, i) => (i < g || i >= list.next) && !x.some((l) => readMark(l.s)));
  if (at > 1 || (others && /[:：]$/.test(group[at - 1].s.trim()))) return null;
  return list.items.length > 1 || groups.some((x) => x !== group && readMark(x[0].s)?.kind === 'bullet') ? list : null;
}

/** "الصبر مفتاح الفرج / - في القاهرة": what only may be a name is none above a single item with fewer words. */
const standsOver = (heading: Heading | null, line: Line, { items }: List) =>
  !!heading && !(heading.above[0]?.check && heading.above[0].gives.who && items.length === 1 && words(line.s).length > words(items[0].mark.text).length);

const inARow = (items: List['items']) => items.length > 1 && items.every((x, i) => i === 0 || x.mark.value === items[i - 1].mark.value + 1);
const isRich = (page: Page, list: List) => list.items.filter((x) => holds(page, x.lines)).length >= list.items.length / 2;

/** A list item that holds a quotation or a name is a lesson, wherever its list stands. */
const holds = (page: Page, lines: Line[]) =>
  lines.some((l, i) => /["“”»]/.test(l.s) || !!inlineName(unmark(l.s), { isKnown: page.options.isKnown, ...page.habits }) || (i > 0 && !!nameLine(withoutMark(l.s).trim(), page.options.isKnown)));

function gather(page: Page, groups: Group[], g: number, at: number, first: Mark): List {
  const items: List['items'] = [];
  const same = (m: Mark | null): m is Mark => {
    if (!m || m.kind !== first.kind) return false;
    if (first.kind === 'bullet') return !(INNER.test(m.sign) && m.sign !== first.sign);
    return m.sign === first.sign && m.heading === first.heading;
  };
  const outer = outerIndent(groups, g, at, same, first);
  const isItem = (m: Mark | null): m is Mark => same(m) && m.indent <= outer + 1;
  const take = (lines: Line[], group: number) => {
    for (const l of lines) {
      const mark = isEscaped(l.s) ? null : readMark(l.s);
      // The first one may stand further in than the rest: a piece out of the middle of a list.
      if (mark && (isItem(mark) || items.length === 0)) items.push({ mark, lines: [{ s: mark.text, n: l.n }], group });
      else items[items.length - 1].lines.push(...(group > g && l === lines[0] ? [{ s: '', n: l.n - 1 }] : []), l);
    }
  };
  take(groups[g].slice(at), g);
  let next = g + 1;
  let above: boolean | undefined;
  const labelsAbove = () => (above ??= standsAbove(groups.map((x) => kindOf(page, x)), 'labels'));
  let below: boolean | undefined;
  const daysBelow = () => (below ??= belowEach(groups.map((x) => kindOf(page, x))));
  while (next < groups.length && goesOn(page, groups, next, { first, isItem, outer, last: items[items.length - 1], labelsAbove, daysBelow })) {
    take(groups[next], next);
    next += 1;
  }
  return { split: first.kind === 'number' ? 'list' : 'bullets', intro: groups[g].slice(0, at), items, next };
}

const belowEach = (kinds: GroupKind[]) => kinds.filter((k) => k === 'date').length > 1 && !standsAbove(kinds, 'date');

/** The smallest indentation among the bullets that follow each other. */
function outerIndent(groups: Group[], g: number, at: number, same: (m: Mark | null) => m is Mark, first: Mark): number {
  if (first.kind === 'number') return first.indent;
  let least = first.indent;
  for (let i = g; i < groups.length; i++) {
    const lines = i === g ? groups[g].slice(at) : groups[i];
    if (i > g && !readMark(lines[0].s) && !/^\s/.test(lines[0].s)) break;
    for (const l of lines) {
      const m = readMark(l.s);
      if (same(m)) least = Math.min(least, m.indent);
    }
  }
  return least;
}

interface Running {
  first: Mark;
  isItem: (m: Mark | null) => m is Mark;
  outer: number;
  last: List['items'][number];
  /** Paragraphs of labels stand above what they belong to. */
  labelsAbove: () => boolean;
  /** A day stands below more than one of them; a single one at the end may be for the whole list. */
  daysBelow: () => boolean;
}

/** Whether a group behind a blank line is still part of the list. */
function goesOn(page: Page, groups: Group[], i: number, { first, isItem, outer, last, labelsAbove, daysBelow }: Running): boolean {
  const group = groups[i];
  const mark = isEscaped(group[0].s) ? null : readMark(group[0].s);
  // Behind a blank line another sign begins another list.
  if (isItem(mark)) return first.kind === 'bullet' ? mark.sign === last.mark.sign || mark.sign === first.sign : mark.value > last.mark.value || (mark.value === 1 && last.mark.value === 1);
  if (/^\s/.test(group[0].s) && /^\s*/.exec(group[0].s)![0].length > outer) return true;
  const kind = kindOf(page, group);
  const said = look(page, last.lines);
  const below = groups[i + 1];
  if (kind === 'name') return !said.name;
  if (kind === 'labels') {
    const heading = below && readMark(below[0].s) && first.kind === 'bullet' && labelsAbove();
    return !repeats(group, said) && !heading && !belongBelow(page, groups, i);
  }
  if (kind === 'long') return true;
  if (kind === 'date' && daysBelow() && !said.labels.has('date')) return true;
  if (first.kind !== 'number') return false;
  // Between two numbers, and under a number that is a heading, all belongs to the item above.
  const more = groups.slice(i + 1).some((x) => {
    const m = readMark(x[0].s);
    return isItem(m) && m.value === last.mark.value + 1;
  });
  if (!more && !first.heading) return false;
  if (!more && isTalk(group, 'after')) return false;
  return !startsAnew(page, groups, i, said) || (first.heading && !said.name);
}

/** "Happiness depends upon ourselves / - Aristotle": every bullet is a bare name under a text. */
function namesUnderText(page: Page, group: Group): boolean {
  const at = group.flatMap((l, i) => (readMark(l.s)?.kind === 'bullet' ? [i] : []));
  if (at.length === 0 || at[0] === 0) return false;
  // What goes on under its bullet, further in, is a text.
  const goesOn = (i: number) => i + 1 < group.length && !readMark(group[i + 1].s) && /^\s*/.exec(group[i + 1].s)![0].length > readMark(group[i].s)!.indent;
  return at.every((i) => readMark(group[i - 1].s)?.kind !== 'bullet' && !goesOn(i) && isBareName(page, readMark(group[i].s)!.text, group[i - 1].s));
}

/** The same with a blank line between the text and its name. */
function nameBelow(page: Page, groups: Group[], g: number): boolean {
  const [line, more] = groups[g];
  const above = groups[g - 1];
  if (more || !above || above.some((l) => readMark(l.s)) || readMark(groups[g + 1]?.[0].s ?? '')?.kind === 'bullet') return false;
  // Where the page begins with such a bullet, they stand above their texts.
  const top = groups[0].length === 1 ? readMark(groups[0][0].s) : null;
  if (top?.kind === 'bullet' && looksLikeName(readCredit(unmark(top.text), page.options.isKnown).who[0] ?? '', page.options.isKnown)) return false;
  return !look(page, above).name && isBareName(page, readMark(line.s)!.text, above[above.length - 1].s);
}

export const hasList = (page: Page, groups: Group[]) => groups.some((_, i) => listAt(page, groups, i) !== null);

/** Labels between a lesson and a text: labels above a text belong to that text, unless it has its own, or labels come last. */
export function belongBelow(page: Page, groups: Group[], i: number): boolean {
  const isText = (g: Group | undefined) => !!g && kindOf(page, g) === 'text' && !readMark(g[0].s);
  if (!isText(groups[i + 1])) return false;
  const after = look(page, groups[i + 1]);
  const keys = groups[i].flatMap((l) => readLabel(l.s)?.key ?? []);
  if (keys.includes('reflection') || (keys.includes('who') && after.name) || keys.some((k) => after.labels.has(k))) return false;
  let end = i;
  while (groups[end + 1] && kindOf(page, groups[end]) === kindOf(page, groups[i]) && isText(groups[end + 1])) end += 2;
  return !(groups[end] && kindOf(page, groups[end]) === kindOf(page, groups[i]));
}

/** Labels that the lesson above has already belong to the text below them. */
export const repeats = (group: Group, said: Said) =>
  (said.labels.has('date') && !readLabel(group[0].s)) ||
  group.some((l) => {
    const label = readLabel(l.s);
    return !!label && (said.labels.has(label.key) || (label.key === 'who' && said.name)) && label.key !== 'reflection';
  });

/** Whether a group of lines behind a blank line begins another lesson, after one that has `said` this much. */
export function startsAnew(page: Page, groups: Group[], i: number, said: Said): boolean {
  const group = groups[i];
  const own = look(page, group);
  const first = group[0].s.replace(/^\s*(?:>\s?)+/, '').trim();
  const label = readLabel(first);
  // Labels above a text belong to that text.
  if (label && own.text && label.key !== 'reflection' && label.key !== 'original') return true;
  if (/^(?:\[!\w+\]|#{1,6}\s|[★⭐☆🌟])/u.test(first) || (own.text && !!readDate(first, page.options.year))) return true;
  const whole = said.name || said.labels.size > 0;
  const list = listAt(page, groups, i);
  if (list) return whole || (list.intro.length === 1 && !!headingOf(page, list.intro[0])) || (list.items.length > 1 && isRich(page, list));
  // Below "Themes: …" a reflection has its label; a text without one is another lesson.
  if (said.last && said.last !== 'reflection' && said.last !== 'original') return true;
  const quotation = opensQuote(unmark(first));
  const named = own.name || (groups[i + 1] && kindOf(page, groups[i + 1]) === 'name');
  if (whole) return quotation || named;
  // Without a name the text above may go on here, and the name below may be for all of it: but not two names.
  if (said.colon) return false;
  if (group.map((l) => see(page, l)).filter((x) => x.name || x.inline || x.front).length > 1) return true;
  return (quotation && (named || said.quotation)) || (named && groups.slice(i + 1).some((g) => look(page, g).name && !readMark(g[0].s)));
}
