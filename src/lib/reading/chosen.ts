/** The page divided the way he chose: one lesson for each of something. */
import { isEscaped } from './around';
import type { Block } from './lesson';
import { see } from './lines';
import { isFence, isLoneHash, isRule, readMark } from './marks';
import { add, blank, groupsOf, habitsOf, kindOf, leave, numberOf, pictureBullets, type Page } from './page';
import type { Line, Split } from './types';

/**
 * One lesson for each of something. A line that is only a number stays the
 * number of what follows. False when the page has none of these: then it is
 * divided as if nothing had been chosen.
 */
export function divideAs(split: Split, page: Page, raw: Line[]): boolean {
  if (split === 'numbers' || split === 'app') return false;
  const lines = pictureBullets(page, raw);
  page.habits = habitsOf(lines, page.options);
  const alone = (part: Line[], as: Split = split) => {
    const at = part.findIndex((l) => !blank(l));
    if (at < 0) return;
    const number = numberOf(page, part[at]);
    const rest = part.slice(at + 1).filter((l) => {
      // A second number has no place in one lesson.
      const more = numberOf(page, l);
      if (more && !more.head) leave(page, l);
      return !(more && !more.head);
    });
    add(page, as, number ? { number: number.number, there: number.full ? page.options.inBook?.(number.key) : undefined, start: part[at], head: { s: number.head, n: part[at].n }, lines: rest, own: number.full && !number.bulleted, bulleted: number.bulleted, keepBreaks: number.full } : { lines: [part[at], ...rest] });
  };
  if (split === 'one') alone(lines);
  else if (split === 'lines') linesAlone(page, lines).forEach((part) => alone(part));
  else if (split === 'paragraphs') paragraphsAlone(page, lines).forEach((part) => alone(part));
  else if (split === 'rules') {
    const parts: Line[][] = [[]];
    for (const l of lines) {
      if (isRule(l.s) || isFence(l.s) || isLoneHash(l.s)) parts.push([]);
      else parts[parts.length - 1].push(l);
    }
    parts.forEach((part) => alone(part));
  } else if (split === 'list' || split === 'bullets') return marksAlone(page, lines, split);
  return true;
}

/** A name, a label and hashtags are no lesson of their own, and neither is a number. */
function linesAlone(page: Page, lines: Line[]): Line[][] {
  const parts: Line[][] = [];
  let open = false;
  for (const line of lines) {
    if (blank(line) || isRule(line.s) || isFence(line.s) || isLoneHash(line.s)) continue;
    const x = see(page, line);
    const number = numberOf(page, line);
    if (parts.length > 0 && (open || (!number && !x.text && !x.inline))) parts[parts.length - 1].push(line);
    else parts.push([line]);
    open = !!number && !number.head;
  }
  return parts;
}

function paragraphsAlone(page: Page, lines: Line[]): Line[][] {
  const parts: Line[][] = [];
  let open = false;
  for (const group of groupsOf(lines.filter((l) => !isRule(l.s) && !isFence(l.s)))) {
    const kind = kindOf(page, group);
    const number = numberOf(page, group[0]);
    if (kind === 'year') leave(page, ...group);
    else if (parts.length > 0 && !number && (open || kind === 'name' || kind === 'labels')) parts[parts.length - 1].push(...group);
    else parts.push([...group]);
    open = group.length === 1 && !!number && !number.head;
  }
  return parts;
}

/** Every item of a list, wherever it stands; what is before the first one is no part of it. */
function marksAlone(page: Page, lines: Line[], split: 'list' | 'bullets'): boolean {
  const kind = split === 'list' ? 'number' : 'bullet';
  const marks = lines.map((l) => {
    const m = isEscaped(l.s) ? null : readMark(l.s);
    return m?.kind === kind ? m : null;
  });
  if (!marks.some(Boolean)) return false;
  const outer = Math.min(...marks.flatMap((m) => (m ? [m.indent] : [])));
  let last: Block | null = null;
  lines.forEach((line, i) => {
    const mark = marks[i];
    if (mark && mark.indent <= outer + 1) {
      last = { lines: [{ s: mark.text, n: line.n }], bulleted: kind === 'bullet', split, habits: page.habits };
      page.found.push({ block: last });
    } else if (last) last.lines.push(line);
    else leave(page, line);
  });
  return true;
}
