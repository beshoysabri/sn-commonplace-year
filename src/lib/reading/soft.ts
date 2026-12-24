/** Everything without a number: paragraphs and lists one after the other, below days and headings. */
import { headingText, isCommonLabel, readTopLabel } from './around';
import { isMonth } from './dates';
import { endOf } from './ends';
import type { Above, Block } from './lesson';
import { listAt, type List } from './lists';
import { groupsOf, headingOf, isEmpty, kindOf, leave, look, standsAbove, type Around, type Group, type Page } from './page';
import { paragraphs, saysFor } from './paragraphs';
import { readMark } from './marks';
import { inlineName } from './names';
import { isEscaped, isTagLine, opensQuote, readLabel, SENTENCE_END, unmark, words } from './text';
import { namesInTurn } from './turns';
import type { Line } from './types';

/** Paragraphs and lists, one after the other. */
export function soft(page: Page, lines: Line[], around: Around) {
  let groups = groupsOf(namesInTurn(page, lines)).flatMap(atHeadings).flatMap((g) => atListHeads(page, g));
  if (groups.length === 0) return;
  // "I will add the others later", between the head of a list and its numbers.
  const aside = groups.length === 1 && !look(page, groups[0]).name && !listAt(page, groups, 0);
  if (around.head && around.below && (aside || page.ours)) {
    leave(page, ...groups.flat());
    return;
  }
  let context = around.context ?? [];
  if (!around.labelled && holdsForAll(page, groups)) {
    const top = groups[0].flatMap((l) => readTopLabel(l, page.options, groups[0]) ?? []);
    const said = new Set(top.map((a) => a.line));
    leave(page, ...groups[0].filter((l) => !said.has(l)));
    context = [...top, ...context];
    groups = groups.slice(1);
  }
  const whole = groups.length;
  /** A day or a Markdown heading holds until the next one. */
  let section: Above[] = [];
  /** How many lessons each day had so far. */
  const days: number[] = [];
  let waiting: Group[] = [];
  let listed = !!around.above;
  /** Where every day had one lesson, a second one may only stand below it by chance. */
  const underDay = () => {
    const [day] = section;
    const stray = day?.gives.date && days.length > 1 && days.slice(0, -1).every((n) => n === 1) && days[days.length - 1] > 0;
    return stray ? [{ ...day, check: `Its day stands further up: ${headingText(day.line.s)}` }] : section;
  };
  const flush = (list: boolean) => {
    const here = { ...around, context: [...section, ...context], above: listed, below: list || (around.below && section.length === 0) };
    const from = page.found.length;
    paragraphs(page, waiting, here, waiting.length === whole && !around.above && !around.below);
    for (const found of page.found.slice(from)) {
      if ('block' in found) found.block.context = [...(found.block.context ?? []).filter((a) => !here.context.includes(a)), ...underDay(), ...context];
      if (days.length > 0) days[days.length - 1] += 1;
    }
    waiting = [];
  };
  const daysAbove = standsAbove(groups.map((g) => kindOf(page, g)), 'date');
  for (let i = 0; i < groups.length; ) {
    const list = listAt(page, groups, i);
    if (list) {
      const heading = headingAbove(page, list, waiting);
      flush(true);
      listItems(page, list, { ...around, context: [...heading, ...underDay(), ...context] }, heading);
      listed = true;
      i = list.next;
      continue;
    }
    const kind = kindOf(page, groups[i]);
    const [first, ...rest] = groups[i];
    // "January 2026" right above a quotation is a heading too.
    const month = kind === 'month' || (rest.length > 0 && isMonth(first.s) && opensQuote(unmark(rest[0].s.trim())));
    const heading = (kind === 'date' && daysAbove) || month || /^\s*#{1,6}\s/.test(first.s) ? headingOf(page, first) : null;
    if (heading) {
      flush(false);
      section = kind === 'date' || month ? heading.above : heading.above.map((a) => unsureName(page, a, rest[0] ?? groups[i + 1]?.[0]));
      if (section[0]?.gives.date) days.push(0);
      page.tops.push(...section);
      if (heading.left) leave(page, first);
      if (rest.length > 0) groups[i] = rest;
      else i += 1;
      continue;
    }
    waiting.push(groups[i]);
    i += 1;
  }
  flush(false);
  page.tops.push(...context.filter((a) => !around.context?.includes(a)));
}

/** A Markdown heading begins something new, with or without a blank line above it. */
function atHeadings(group: Group): Group[] {
  const starts = group.flatMap((l, i) => (i > 0 && /^\s*#{1,6}\s+\S/.test(l.s) ? [i] : []));
  return [0, ...starts].map((at, k) => group.slice(at, starts[k]));
}

/**
 * "Reading / • one / • two / Work / • three": a document puts no blank line
 * between its lists. Where the first one has a heading, a line without a mark
 * right above a marked one is the next, if it reads like the first and is not
 * the end of the item above it.
 */
function atListHeads(page: Page, group: Group): Group[] {
  const isMarked = (l: Line | undefined) => !!l && !isEscaped(l.s) && !!readMark(l.s);
  const isHead = (i: number) => /^\S/.test(group[i].s) && !isMarked(group[i]) && isMarked(group[i + 1]) && !!headingOf(page, group[i]);
  if (group.length < 4 || !isHead(0)) return [group];
  const isCapital = (l: Line) => /^[^\p{L}]*\p{Lu}/u.test(l.s);
  const isWhole = (l: Line) => SENTENCE_END.test(l.s) || !!inlineName(unmark(l.s), { isKnown: page.options.isKnown, ...page.habits });
  const starts = group.flatMap((l, i) => (i > 0 && isHead(i) && isCapital(l) === isCapital(group[0]) && (words(l.s).length < 3 || isWhole(group[i - 1])) ? [i] : []));
  return [0, ...starts].map((at, k) => group.slice(at, starts[k]));
}

/** "## Late Bloomers" above a paragraph looks like a name as well; above a quotation it is one. */
function unsureName(page: Page, above: Above, below: Line | undefined): Above {
  const who = above.gives.who?.[0];
  if (!who || above.check || page.options.isKnown?.(who) || (below && opensQuote(unmark(below.s.trim())))) return above;
  return { ...above, check: `Taken as the name: ${who}` };
}

/**
 * One group of labels on top, and nothing below has its own: it holds for all.
 * Otherwise labels above a text belong to that text.
 */
function holdsForAll(page: Page, groups: Group[]): boolean {
  if (groups.length < 3 && !(groups[1] && listAt(page, groups, 1))) return false;
  if (!groups[0].every(isCommonLabel)) return false;
  const rest = groups.slice(1).map((g) => kindOf(page, g));
  return !rest.includes('labels') || rest[rest.length - 1] === 'labels';
}

/** What stands above a list: right above it, or as the last paragraph before it. */
function headingAbove(page: Page, list: List, waiting: Group[]): Above[] {
  const { intro } = list;
  // Under somebody's name nobody else is named.
  const named = list.items.some((x) => look(page, x.lines).name);
  const read = (line: Line, _: number, beside: Line[]): Above[] => {
    const label = readLabel(line.s) || isTagLine(line.s) ? saysFor(page, line, beside) : null;
    const heading = label ? { above: [label] } : readLabel(line.s) ? null : headingOf(page, line, named);
    if (!heading || heading.left) leave(page, line);
    page.tops.push(...(heading?.above ?? []));
    return heading?.above ?? [];
  };
  if (intro.length > 0) return intro.flatMap(read);
  const above = waiting[waiting.length - 1];
  if (!above || isEscaped(above[0].s)) return [];
  const kind = kindOf(page, above);
  const alone = above.length === 1 && kind !== 'name' && kind !== 'long' && !!headingOf(page, above[0]);
  if (kind !== 'labels' && !alone) return [];
  // Labels that stand below a text belong to it.
  if (kind === 'labels' && waiting.length > 1) return [];
  waiting.pop();
  return above.flatMap(read);
}

function listItems(page: Page, list: List, around: Around, heading: Above[]) {
  let last: Block | null = null;
  // "- Quote: … / - Author: … / - Quote: …": the label on top begins each of them, when it comes again.
  const [begins, ...keys] = list.items.map((x) => readLabel(x.lines[0].s)?.key);
  const records = !!begins && keys.includes(begins);
  const isLabel = (l: Line) => !l.s.trim() || (!!readLabel(l.s) && readLabel(l.s)!.key !== 'text');
  const top = list.items[0].group;
  const together = list.items.filter((x) => x.group === top).length > 1;
  for (const { mark, lines, group } of list.items) {
    const [first, ...rest] = lines;
    // Behind a gap in a list that has none before, the heading may not hold any more.
    const context = together && group > top ? around.context?.map((a) => (heading.includes(a) ? { ...a, check: a.check ?? `Its heading stands further up: ${headingText(a.line.s)}` } : a)) : around.context;
    const label = readLabel(first.s);
    const starts = records && label?.key === begins;
    // Any other label in a bullet of its own belongs to the lesson above it, and a text to the labels that begin it.
    if (last && list.split === 'bullets' && !starts && ((label && !(label.borrowed && SENTENCE_END.test(label.value))) || (records && last.lines.every(isLabel)))) {
      last.lines.push(...lines);
      continue;
    }
    const block: Block = { ...(mark.heading ? { head: first, lines: [] } : { lines: [first] }), bulleted: list.split === 'bullets', context, split: list.split, habits: page.habits };
    const end = list.split === 'list' && !mark.heading ? endOf(page, block, rest) : rest.length;
    block.lines.push(...rest.slice(0, end));
    last = block;
    page.found.push({ block });
    if (!isEmpty(rest.slice(end))) soft(page, rest.slice(end), { ...around, above: true, below: true });
  }
}
