/**
 * Names and texts in turn. Where nothing but its place shows a name, the whole
 * page has to show it: each text has one above it, or each has one below it,
 * to the end. Then the names get the label they lack, and each pair stands in
 * a paragraph of its own. Any other page stays as it is.
 */
import { isTalk } from './around';
import { readDate } from './dates';
import { readMark } from './marks';
import { isOfTheCalendar, looksLikeName, readCredit } from './names';
import { groupsOf, type Group, type Page } from './page';
import { isArabic, isEscaped, isTagLine, opensQuote, readLabel, SENTENCE_END, unmark, words } from './text';
import type { Line } from './types';

interface Turn {
  line: Line;
  /** The paragraph it stands in. */
  group: Group;
  /** A line that could be a name and nothing else, or a single word that could be anything; else a text. A label, a day and hashtags go with the line above. */
  kind: 'name' | 'word' | 'text' | 'aside';
  /** Without the mark of a list and the colon at its end. */
  said: string;
  known: boolean;
  colon: boolean;
  marked: boolean;
}

const HEADING = /^\s*#{1,6}\s/;

export function namesInTurn(page: Page, lines: Line[]): Line[] {
  // Under a heading a list of its own begins.
  const parts: Line[][] = [[]];
  for (const l of lines) {
    if (HEADING.test(l.s)) parts.push([l], []);
    else parts[parts.length - 1].push(l);
  }
  return parts.flatMap((part) => (part.length < 2 ? part : inTurn(page, part)));
}

/** Short enough for a name, and no sentence. */
const mayBeName = ({ s }: Line) => s.length < 70 && !!s.trim() && !SENTENCE_END.test(s) && words(s).length < 8;

function inTurn(page: Page, lines: Line[]): Line[] {
  const short = lines.filter(mayBeName);
  if (short.length < 2 && !short.some((l) => /[:：]\W*$/.test(l.s))) return lines;
  const groups = groupsOf(lines);
  const talk = (g: Group | undefined, where: 'before' | 'after') => !!g && isTalk(g, where) && (g.length > 1 || turnOf(page, g[0], g).kind === 'text');
  const inside = groups.slice(talk(groups[0], 'before') ? 1 : 0, talk(groups[groups.length - 1], 'after') ? -1 : undefined);
  const turns = inside.flatMap((g) => g.map((l) => turnOf(page, l, g)));
  const main = turns.filter((t) => t.kind !== 'aside');
  const label = labelFor(main);
  const said = new Map<Line, Line[]>();
  let above: Line | null = null;
  main.forEach((t, i) => {
    const [last, next] = [main[i - 1], main[i + 1]];
    if (label?.unsure) {
      // A line in a paragraph of its own says already that it may be a heading.
      if (isHead(t) && next.group === t.group) said.set(t.line, [{ ...t.line, check: `May be the name: ${t.said}` }]);
    } else if (label ? isHead(t) : t.colon && isHead(t) && next?.kind === 'text' && !next.marked && (t.known || opens(next))) {
      const written = labelled(page, t, label?.key ?? 'Who');
      const points = label ? label.above : true;
      above = points ? written : null;
      said.set(t.line, points ? [gap(t.line), written] : [written, gap(t.line)]);
    } else if (label?.above && t.marked && last) {
      // An item of the list without anything above it.
      above = null;
      said.set(t.line, [gap(t.line), { ...t.line, s: readMark(t.line.s)!.text }]);
    } else if (label?.above && above && last?.kind === 'text' && last.group !== t.group) {
      // Another paragraph below the same line may be of somebody else.
      said.set(t.line, [gap(t.line), { ...above, n: t.line.n, check: `Its heading stands further up: ${above.s.replace(/^\w+: /, '')}` }, t.line]);
    }
  });
  return said.size === 0 ? lines : lines.flatMap((l) => said.get(l) ?? [l]);
}

const gap = ({ n }: Line): Line => ({ s: '', n });
const isHead = (t: Turn) => t.kind === 'name' || t.kind === 'word';
const opens = (t: Turn) => opensQuote(t.said);

function turnOf({ options: { isKnown, year } }: Page, line: Line, group: Group): Turn {
  const mark = isEscaped(line.s) ? null : readMark(line.s);
  const whole = unmark((mark?.text ?? line.s).trim());
  const said = whole.replace(/\s*[:：]$/, '');
  const turn = { line, group, said, known: false, colon: whole !== said, marked: !!mark };
  if (isEscaped(line.s)) return { ...turn, kind: 'text' };
  if (readLabel(line.s) || isTagLine(line.s) || readDate(line.s, year)) return { ...turn, kind: 'aside' };
  if (!mayBeName(line) || opensQuote(said) || /^[—―–~-]/.test(said)) return { ...turn, kind: 'text' };
  const name = readCredit(said, isKnown).who[0] ?? '';
  const known = !!isKnown?.(name);
  if (looksLikeName(name, isKnown) && (known || words(name).length > 1)) return { ...turn, known, kind: 'name' };
  return { ...turn, kind: /^[\p{L}'’-]+$/u.test(said) && !isOfTheCalendar(said) ? 'word' : 'text' };
}

interface Reading {
  key: 'Who' | 'Themes';
  above: boolean;
  /** Nothing shows whether they are names or titles: they stay, and each lesson says so. */
  unsure?: boolean;
}

/** How the lines that stand alone are to be read, when the page shows it. */
function labelFor(main: Turn[]): Reading | null {
  const heads = main.filter(isHead);
  if (heads.length < 2 || main.some((t, i) => isHead(t) && !!main[i + 1] && isHead(main[i + 1]))) return null;
  const above = isHead(main[0]);
  if (above === isHead(main[main.length - 1])) return null;
  /** For each of them the first line of its text. */
  const texts = main.flatMap((t, i) => {
    if (!isHead(t)) return [];
    let at = above ? i + 1 : i - 1;
    while (!above && at > 0 && !isHead(main[at - 1]) && main[at - 1].group === main[at].group) at -= 1;
    return [main[at]];
  });
  const marks = [heads, texts].map((list) => list.some((t) => t.marked));
  // "Happiness … / - Aristotle" and a name over bullets are read elsewhere.
  if (above ? marks[1] && !marks[0] : marks[0] && !marks[1]) return null;
  const people = heads.some((t) => t.kind === 'name');
  if (!above && !heads.every((t) => t.known || looksLikeName(t.said) || t.kind === 'name')) return null;
  // "Karim:" above a quotation is speaking; "Patience" is what it is about.
  if (texts.every(opens)) return { key: people || !above || heads.some((t) => t.colon) ? 'Who' : 'Themes', above };
  // "Marcus Aurelius / was right about the mornings." is one sentence.
  if (!people || texts.some((t) => words(t.said).length < 4 || (above && /^\p{Ll}/u.test(t.said)))) return null;
  if (heads.some((t) => t.known)) return { key: 'Who', above };
  // Above a text such a line may be its title; below it, it needs company.
  const names = heads.every((t) => t.kind === 'name' && !t.marked);
  if (above) return names ? { key: 'Who', above, unsure: true } : null;
  return names && (heads.length > 2 || !heads.some((t) => isArabic(t.said))) ? { key: 'Who', above } : null;
}

function labelled({ options: { isTheme } }: Page, t: Turn, key: 'Who' | 'Themes'): Line {
  const known = key === 'Who' ? t.known : !!isTheme?.(t.said);
  return { ...t.line, s: `${key}: ${t.said}`, ...(known ? {} : { check: `Taken as ${key === 'Who' ? 'the name' : 'a theme'}: ${t.said}` }) };
}
