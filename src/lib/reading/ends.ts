/** Where a lesson ends that began with a number, a line of dashes or a message. */
import { isChatter, isEscaped, isTalk } from './around';
import { readsAsTitle, type Block } from './lesson';
import { belongBelow, repeats, startsAnew } from './lists';
import { nameLine } from './names';
import { blank, groupsOf, kindOf, lookOn, type Around, type Group, type Page } from './page';
import { readLabel, unmark } from './text';
import type { InBook, Line } from './types';

/**
 * How many of these lines belong to the lesson. A blank line ends it when a
 * text with a name or a quotation of its own follows, and the lesson has all
 * it needs.
 */
export function endOf(page: Page, block: Block, lines: Line[], closed?: Around['closed']): number {
  const groups = groupsOf(lines);
  const at = (g: Group) => lines.indexOf(g[0]);
  // Words behind the number that read like a title are not the text yet.
  const head = block.head && !readsAsTitle(unmark(block.head.s).replace(/^[★⭐☆🌟*]\s*/u, ''), block.own, () => true) ? [block.head] : [];
  const before = (g: Group): Line[] => [...head, ...block.lines, ...lines.slice(0, at(g))];
  const seen = lookOn(page);
  let read = 0;
  [...head, ...block.lines].forEach(seen.add);
  const { there } = block;
  const indented = groups.length > 0 && /^\s/.test(groups[0][0].s);
  for (let i = 0; i < groups.length; i++) {
    const group = groups[i];
    if (i === 0 && at(group) === 0) continue;
    for (; read < at(group); read++) seen.add(lines[read]);
    const said = seen.said();
    if (!said.text || said.open || isEscaped(group[0].s) || !/[\p{L}\p{N}]/u.test(group[0].s)) continue;
    // Under a bullet, what is indented belongs to it, and what is not doesn't.
    if (/^\s/.test(group[0].s) && (block.bulleted || indented)) continue;
    if (block.bulleted && indented) return at(group);
    const kind = kindOf(page, group);
    if (kind === 'long' || (kind === 'name' && !said.name)) continue;
    // Where the text stands right under its number, labels and days behind a blank line are not its own.
    const tight = !block.number || head.length > 0 || at(groups[0]) === 0;
    if ((kind === 'labels' || kind === 'date') && !repeats(group, said) && !(tight && belongBelow(page, groups, i))) continue;
    const ends = kind !== 'text' || isChatter(group) || (i === groups.length - 1 && isTalk(group, 'after')) || (!!there && isWhole(before(group), there));
    const stanza = group.length > 1 && (groups[i - 1]?.length ?? 0) > 1;
    if (ends || (closed === 'ends' && !stanza) || startsAnew(page, groups, i, said)) return at(group);
  }
  return lines.length;
}

/** The lesson of this number says exactly this in the book, so it ends here. */
function isWhole(lines: Line[], there: InBook): boolean {
  const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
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

