/**
 * A page that is being divided, and what its lines are taken for: groups of
 * lines without a blank line between them, names, labels, days, headings.
 */
import { readHead, readHeading } from './around';
import { isMonth, readDate } from './dates';
import type { Above, Block, Habits } from './lesson';
import { markPictures, readMark } from './marks';
import { IN_BRACKETS, inlineName, isNameUnder, isOnlyName, looksLikeName, nameInFront, nameLine, readCredit } from './names';
import { readDashed, readNumberLine, type NumberLine } from './numbers';
import { isArabic, isEscaped, isOpenQuotation, isQuotation, isTagLine, opensQuote, readLabel, SENTENCE_END, tagsBehind, unmark, words, type Label } from './text';
import type { Line, ReadLesson, ReadOptions, Split } from './types';

export interface Page {
  options: ReadOptions;
  /** Blocks to read, and lessons that were read already (cells), in the order of the page. */
  found: Array<{ block: Block } | { lesson: ReadLesson; split: Split }>;
  left: Line[];
  year?: number;
  theme?: string;
  /** It is a file of the plugin's own: what stands below its head is the letter of the year. */
  ours?: boolean;
  /** How this list writes its names. */
  habits: Habits;
  /** Its headings are names: one of them is known, or has a first and a last name. */
  headed?: boolean;
  /** Headings and labels on top. What no lesson took from them is part of none. */
  tops: Above[];
  /** The years of numbers that stand with a dash or a dot behind them: "2024-1" as "2024-". */
  dashed: Set<string>;
  /** Lines of it were marked as a list for the picture in front of them. */
  pictures?: boolean;
}

export const blank = (l: Line | undefined) => !l || !l.s.trim();
export const isEmpty = (lines: Line[]) => lines.every(blank);
export const text = (lines: Line[]) => lines.map((l) => l.s);
export const add = (page: Page, split: Split, ...blocks: Block[]) => page.found.push(...blocks.map((block) => ({ block: { habits: page.habits, ...block, split } })));
export const leave = (page: Page, ...lines: Line[]) => void page.left.push(...lines);

/** What stands around a stretch of text. */
export interface Around {
  /** The head of the list stands right above it. */
  head?: boolean;
  above?: boolean;
  below?: boolean;
  /** Outside a code block that holds the lessons: talk, unless it has a name or a quotation. */
  outside?: boolean;
  /** Its last line stands right above a number, without a blank line. */
  attached?: boolean;
  /** The numbers that follow are written our way: what stands above them was put there by him. */
  own?: boolean;
  /** Labels stood above a text further up, so that the next ones are for one text too. */
  labelled?: boolean;
  /**
   * The other lessons of its kind have no blank line inside: one here ends the
   * lesson, or in a text that is written our way may end it.
   */
  closed?: 'ends' | 'perhaps';
  /** Most of the others have a paragraph of his below their labels. */
  open?: boolean;
  /** The number of the lesson above. */
  under?: string;
  /** What to say about lessons that are found here. */
  check?: string;
  context?: Above[];
}

export const withoutNumber = (under: string) => `It stands below ${under} without a number`;

/** `named`: the lessons below have names of their own, so it is none. */
export const headingOf = (page: Page, line: Line, named = false) => readHeading(line, page.options, page.headed && !named);

/** Lines without a blank line between them. */
export type Group = Line[];

export function groupsOf(lines: Line[]): Group[] {
  const groups: Group[] = [];
  let open = false;
  for (const l of lines) {
    if (blank(l)) open = false;
    else if (open) groups[groups.length - 1].push(l);
    else {
      groups.push([l]);
      open = true;
    }
  }
  return groups;
}

/** What a lesson has said so far. */
export interface Said {
  text: boolean;
  name: boolean;
  /** Labels behind the text, such as "Themes:", and the last one of them. */
  labels: Set<Label['key']>;
  last?: Label['key'];
  quotation: boolean;
  open: boolean;
  colon: boolean;
}

/** What these lines say, taken as the beginning of one lesson. */
export function look(page: Page, lines: Line[]): Said {
  const seen = lookOn(page);
  lines.forEach(seen.add);
  return seen.said();
}

/** The same, line by line, for asking again after some more of them. */
export function lookOn(page: Page): { add: (line: Line) => void; said: () => Said } {
  const { isKnown } = page.options;
  const found: Pick<Said, 'name' | 'labels' | 'last'> = { name: false, labels: new Set() };
  const body: string[] = [];
  const add = ({ s: line }: Line) => {
    const s = line.replace(/^\s*(?:>\s?)+/, '').trim();
    // A star alone says nothing yet.
    if (!s || /^[★⭐☆🌟]\u{fe0f}?$/u.test(s)) return;
    const label = isEscaped(s) ? null : readLabel(s);
    if (label && label.key !== 'text') {
      if (body.length > 0) {
        found.labels.add(label.key);
        found.last = label.key;
      }
      if (label.key === 'who' && label.value) found.name = true;
      return;
    }
    const mark = readMark(s);
    const bullet = mark?.kind === 'bullet' ? mark.text : null;
    const bare = unmark(bullet ?? s);
    const above = body[body.length - 1];
    if (!isEscaped(s) && above) {
      // A hyphen is the mark of a list too, a longer dash hardly ever is.
      const item = bullet && mark!.sign !== '–';
      if (nameLine(tagsBehind(item ? bare : unmark(s)).text, isKnown) || (bullet && isBareName(page, bullet, above))) {
        found.name = true;
        return;
      }
    }
    if (isTagLine(s) || (body.length === 0 && readDate(s, page.options.year))) return;
    if (!isEscaped(s) && (inlineName(bare, { isKnown, ...page.habits }) || nameInFront(bare, isKnown))) found.name = true;
    body.push(bare);
  };
  const said = (): Said => {
    const [first = '', last = ''] = [body[0], body[body.length - 1]];
    // Only a text that begins with a quotation mark can be a quotation, or one that is still open.
    const all = opensQuote(first) ? body.join('\n') : '';
    return { ...found, text: body.length > 0, quotation: isQuotation(all), open: isOpenQuotation(all) || /\s\/$/.test(`\n${last}`), colon: /[:：]$/.test(last) };
  };
  return { add, said };
}

/** Marks that belong to the lesson above them: a name, themes, a date, a reflection. */
export type GroupKind = 'name' | 'labels' | 'long' | 'date' | 'month' | 'year' | 'url' | 'heading' | 'text';

export function kindOf(page: Page, group: Group): GroupKind {
  const { isKnown, year } = page.options;
  const lines = group.map((l) => l.s.replace(/^\s*(?:>\s?)+/, '').trim());
  const [first] = lines;
  if (isEscaped(first)) return 'text';
  if (lines.length === 1) {
    if (nameLine(tagsBehind(unmark(first)).text, isKnown) || isKnown?.(unmark(first))) return 'name';
    if (readDate(first.replace(/^#+\s*/, ''), year)) return 'date';
    if (isMonth(first.replace(/^#+\s*/, '').replace(/[:：]$/, ''))) return 'month';
    if (readHead(first, year)) return 'year';
    if (/https?:\/\/\S+$/.test(first) && words(first).length <= 8 && !readLabel(first) && !opensQuote(first)) return 'url';
    if (/^#{1,6}\s+\S/.test(first)) return 'heading';
  }
  const label = readLabel(first);
  const isMark = (s: string) => (readLabel(s) ? readLabel(s)!.key !== 'text' : isTagLine(s) || !!nameLine(tagsBehind(unmark(s)).text, isKnown));
  if (lines.every(isMark)) return 'labels';
  if (label && (label.key === 'reflection' || label.key === 'original') && !look(page, group.slice(1)).name && lines.slice(1).every((s) => !readLabel(s))) return 'long';
  return 'text';
}

/** What each line says that stands alone in a paragraph, without a dash or another mark: whose something is, or of what. Else null. */
export const loneLines = (page: Page, groups: Group[]): Array<Above['gives'] | null> =>
  groups.map((g) => {
    const line = unmark(g[0].s.trim());
    const marked = isEscaped(g[0].s) || /^[—―–~-]/.test(line) || /^\s*#{1,6}\s/.test(g[0].s) || !!readLabel(line);
    const alone = g.length === 1 && !marked && words(line).length <= 5 && ['text', 'name'].includes(kindOf(page, g));
    return alone ? (headingOf(page, g[0])?.above[0]?.gives ?? null) : null;
  });

/** "- Aristotle" under a text: a name and nothing else behind the bullet. */
export const isBareName = (page: Page, name: string, above: string): boolean => isNameUnder(tagsBehind(unmark(name)).text, above, page.options);

/** The number at the start of a line. */
export function numberOf(page: Page, line: Line): NumberLine | null {
  if (isEscaped(line.s)) return null;
  const dashed = readDashed(line.s);
  return readNumberLine(line.s, page.options.ownNumber) ?? (dashed && page.dashed.has(dashed.year + dashed.sign) ? dashed : null);
}

/** Whether marks of this kind stand above their texts or below them, seen from where the page begins and ends. */
export function standsAbove(kinds: GroupKind[], kind: 'labels' | 'date' | 'name'): boolean {
  const order = kinds.filter((k) => k === kind || k === 'text');
  if (order[0] === kind) return true;
  if (order[order.length - 1] === kind) return false;
  // Text at both ends: a day begins what follows it, a label or a name ends what came before.
  return kind === 'date' && order.includes(kind);
}

/** The same small picture in front of lines below each other is a bullet, where no numbers divide the page. */
export function pictureBullets(page: Page, lines: Line[]): Line[] {
  if (lines.some((l) => numberOf(page, l))) return lines;
  const marked = markPictures(lines.map((l) => l.s));
  if (lines.every((l, i) => marked[i] === l.s)) return lines;
  page.pictures = true;
  return lines.map((l, i) => ({ ...l, s: marked[i] }));
}

/** The items of a list and the paragraphs around it, each with its lines. */
const itemsOf = (lines: Line[]): Group[] =>
  groupsOf(lines).flatMap((g) => {
    const kind = readMark(g[0].s)?.kind ?? 'number';
    const items: Group[] = [];
    g.forEach((l, i) => (i === 0 || readMark(l.s)?.kind === kind ? items.push([l]) : items[items.length - 1].push(l)));
    return items;
  });

/** Names behind a dash or in brackets at the end of a line, alone on the last one or above a quotation, are trusted when the list does it again and again. */
export function habitsOf(lines: Line[], options: ReadOptions): Habits {
  const { isKnown } = options;
  const nameIn = (s: string) => readCredit(s, isKnown).who[0] ?? '';
  const long = lines.filter((l) => words(l.s).length > 3 && !readLabel(l.s) && !isEscaped(l.s));
  const dashed = long.filter((l) => {
    const m = /^(.*\S)\s+(?:[—–―]+|--|-)\s+(\S.*)$/.exec(unmark(l.s));
    return m && words(m[1]).length > 1 && words(m[2]).length <= 5 && !SENTENCE_END.test(m[2]);
  });
  const inBrackets = long.map((l) => nameIn(IN_BRACKETS.exec(unmark(l.s))?.[2] ?? '')).filter((name) => looksLikeName(name, isKnown));
  const items = itemsOf(lines);
  const groups = items.filter((g) => words(g[0].s).length > 3);
  const below = groups.filter((g) => {
    if (g.length < 2) return false;
    const last = unmark(g[g.length - 1].s.trim());
    const short = isArabic(last) && !SENTENCE_END.test(last) && words(last).length <= 3 && words(last).length * 2 <= words(g[g.length - 2].s).length;
    return short || isOnlyName(nameIn(last));
  });
  const headOf = (g: Group, i: number) => (g[i + 1] && opensQuote(unmark(g[i + 1].s.trim())) && !readLabel(g[i].s) ? nameIn(unmark(readMark(g[i].s)?.text ?? g[i].s).trim().replace(/\s*[:：]$/, '')) : '');
  const heads = items.flatMap((g) => g.map((_, i) => headOf(g, i))).filter((name) => looksLikeName(name, isKnown));
  const headed = items.filter((g) => looksLikeName(headOf(g, 0), isKnown));
  /** One of them shows that they are people, and no words to start with. */
  const some = (names: string[]) => names.length > 1 && names.some((name) => isKnown?.(name) || words(name).length > 1);
  return {
    ...(dashed.length > 1 && dashed.length >= long.length * 0.6 ? { dashed: true } : {}),
    ...(some(inBrackets) && inBrackets.length >= long.length * 0.6 ? { bracketed: true } : {}),
    ...(below.length > 1 && below.length >= groups.length * 0.6 ? { below: true } : {}),
    ...(some(heads) && headed.length >= items.length * 0.6 ? { above: true } : {}),
  };
}
