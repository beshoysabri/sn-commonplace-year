/** The page divided the way he chose: one lesson for each of something. */
import { isCommonLabel, readTopLabel } from './around';
import type { Above, Block } from './lesson';
import { see } from './lines';
import { isFence, isLoneHash, isRule, readMark } from './marks';
import { add, blank, groupsOf, habitsOf, headingOf, isBareName, kindOf, leave, numberOf, pictureBullets, type Page } from './page';
import { unitsOf } from './paragraphs';
import { isEscaped, readLabel } from './text';
import type { Line, Split } from './types';

/**
 * One lesson for each of something. A line that is only a number stays the
 * number of what follows. False when the page has none of these: then it is
 * divided as if nothing had been chosen.
 */
export function divideAs(split: Split, page: Page, raw: Line[]): boolean {
  if (split === 'numbers' || split === 'app' || split === 'cells') return false;
  const all = pictureBullets(page, raw);
  page.habits = habitsOf(all, page.options);
  if ((split === 'list' || split === 'bullets') && !marksIn(all, split).some(Boolean)) return false;
  // Labels on top hold for each of them.
  const { lines, context } = split === 'one' ? { lines: all, context: [] } : withoutTop(page, all);
  const alone = (part: Line[]) => {
    const at = part.findIndex((l) => !blank(l));
    if (at < 0) return;
    const number = numberOf(page, part[at]);
    const rest = part.slice(at + 1).filter((l) => {
      // A second number has no place in one lesson.
      const more = numberOf(page, l);
      if (more && !more.head) leave(page, l);
      return !(more && !more.head);
    });
    const own = number ? { number: number.number, there: number.full ? page.options.inBook?.(number.key) : undefined, start: part[at], head: { s: number.head, n: part[at].n }, lines: rest, own: number.full && !number.bulleted, bulleted: number.bulleted, keepBreaks: number.full } : { lines: [part[at], ...rest] };
    add(page, split, { ...own, context });
  };
  if (split === 'one') alone(lines);
  else if (split === 'lines') linesAlone(page, lines).forEach(alone);
  else if (split === 'paragraphs') paragraphsAlone(page, lines).forEach(alone);
  else if (split === 'rules') {
    const parts: Line[][] = [[]];
    for (const l of lines) {
      if (isDivision(l)) parts.push([]);
      else parts[parts.length - 1].push(l);
    }
    parts.forEach(alone);
  } else marksAlone(page, lines, split, context);
  return true;
}

const isDivision = ({ s }: Line) => isRule(s) || isFence(s) || isLoneHash(s);

/** "Who: Kabir / Themes: love" in a paragraph of its own on top, when nothing below has labels of its own. */
function withoutTop(page: Page, lines: Line[]): { lines: Line[]; context: Above[] } {
  const [top, ...rest] = groupsOf(lines);
  if (rest.length === 0 || !top.every(isCommonLabel) || rest.some((g) => kindOf(page, g) === 'labels')) return { lines, context: [] };
  const context = top.flatMap((l) => readTopLabel(l, page.options, top) ?? []);
  const said = new Set(context.map((a) => a.line));
  leave(page, ...top.filter((l) => !said.has(l)));
  page.tops.push(...context);
  return { lines: lines.filter((l) => !top.includes(l)), context };
}

/** A name, a label and hashtags are no lesson of their own, and neither is a number. */
function linesAlone(page: Page, lines: Line[]): Line[][] {
  const parts: Line[][] = [];
  let open = false;
  // One line for each bullet: the bullets are no part of the texts.
  const listed = lines.filter((l) => readMark(l.s)?.kind === 'bullet').length > 1;
  for (const raw of lines) {
    if (blank(raw) || isDivision(raw)) continue;
    const above = parts[parts.length - 1];
    const mark = isEscaped(raw.s) ? null : readMark(raw.s);
    const isItem = mark?.kind === 'bullet' && !readLabel(raw.s) && !(above && isBareName(page, mark.text, above[above.length - 1].s));
    const line = isItem && listed ? { ...raw, s: mark.text } : raw;
    const x = see(page, line);
    const number = numberOf(page, line);
    if (above && (open || (!isItem && !number && !x.text && !x.inline))) above.push(line);
    else parts.push([line]);
    open = !!number && !number.head;
  }
  return parts;
}

/** Paragraphs with the names and labels that belong to them; a line of dashes ends one like a blank line. */
function paragraphsAlone(page: Page, lines: Line[]): Line[][] {
  const groups: Line[][] = [];
  let open = false;
  for (const group of groupsOf(lines.map((l) => (isRule(l.s) || isFence(l.s) ? { ...l, s: '' } : l)))) {
    // A number in a paragraph of its own belongs to the next one.
    if (open) groups[groups.length - 1].push(...group);
    else groups.push([...group]);
    const number = numberOf(page, group[0]);
    open = group.length === 1 && !!number && !number.head;
  }
  return unitsOf(page, groups).map((u) => (u.above.length > 0 ? [...u.above, { s: '', n: u.lines[0].n - 1 }, ...u.lines] : u.lines));
}

const marksIn = (lines: Line[], split: 'list' | 'bullets') =>
  lines.map((l) => {
    const m = isEscaped(l.s) ? null : readMark(l.s);
    return m?.kind === (split === 'list' ? 'number' : 'bullet') ? m : null;
  });

/** Every item of a list, wherever it stands. A line above some of them may say who or when; anything else there is no part of it. */
function marksAlone(page: Page, lines: Line[], split: 'list' | 'bullets', top: Above[]) {
  const marks = marksIn(lines, split);
  const outer = Math.min(...marks.flatMap((m) => (m ? [m.indent] : [])));
  const starts = (i: number) => !!marks[i] && marks[i].indent <= outer + 1;
  let last: Block | null = null;
  let context = top;
  lines.forEach((line, i) => {
    const mark = marks[i];
    if (mark && starts(i)) {
      last = { lines: [{ s: mark.text, n: line.n }], bulleted: split === 'bullets', context };
      add(page, split, last);
      last = (page.found[page.found.length - 1] as { block: Block }).block;
      return;
    }
    // A line of its own right above the next item, below a blank line or on top.
    const heads = starts(i + 1) && !/^\s/.test(line.s) && !blank(line) && (!last || blank(lines[i - 1]));
    const heading = heads ? headingOf(page, line) : null;
    if (heading) {
      page.tops.push(...heading.above);
      context = [...heading.above, ...top];
      if (heading.left) leave(page, line);
    } else if (last) last.lines.push(line);
    else leave(page, line);
  });
}
