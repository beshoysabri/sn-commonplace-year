/** Several lessons right below each other, without a blank line between them. */
import { readDate } from './dates';
import { brokenByPage } from './lesson';
import { readMark } from './marks';
import { inlineName, isArabicNameBeside, isOnlyName, looksLikeName, nameInFront, nameLine, readCredit } from './names';
import { type Page } from './page';
import { isEscaped, isQuotation, isTagLine, opensQuote, readLabel, SENTENCE_END, tagsBehind, unmark, type Label } from './text';
import type { Line } from './types';

interface Seen {
  line: Line;
  s: string;
  label: Label | null;
  name: boolean;
  inline: boolean;
  opens: boolean;
  /** "Seneca: “…”" */
  front: boolean;
  /** Neither a name nor a mark of any kind. */
  text: boolean;
  /** Hashtags at its end. */
  tagged: boolean;
  /** A name that stands above its quotation. */
  head?: boolean;
  /** A name without a dash between two quotations, and the last one on the page has none: it may be of either. */
  between?: boolean;
}

/** The lines of one lesson, and why they may be meant otherwise. */
interface Part {
  lines: Line[];
  check?: string;
}

const BY_LINE = 'Divided line by line';

export function partsOf(page: Page, lines: Line[], alone: boolean): { parts: Part[]; byLine: boolean } {
  const seen = lines.map((line) => see(page, line));
  findNames(page, seen);
  const list = seen.filter((x) => x.s);
  const broken = brokenByPage(list.filter((x) => !x.name).map((x) => x.s));
  if (list.length > 1 && !broken && [list.filter((x) => x.inline), list.filter((x) => x.tagged)].some((x) => x.length > 1)) return { parts: byNames(seen), byLine: true };
  if (alone && list.length > 1 && !broken && list.every((x) => x.text && SENTENCE_END.test(x.s) && !readMark(x.line.s))) {
    return { parts: list.map((x) => ({ lines: [x.line], check: BY_LINE })), byLine: true };
  }
  // A name between the lines shows that they are several lessons, however even their lengths are.
  const last = list.map((x) => x.text).lastIndexOf(true);
  return { parts: broken && !list.slice(0, last).some((x) => x.name) ? [{ lines }] : byPattern(seen), byLine: false };
}

export function see(page: Page, line: Line): Seen {
  const s = line.s.replace(/^\s*(?:>\s?)+/, '').trim();
  if (isEscaped(s)) return { line, s, label: null, name: false, inline: false, opens: false, front: false, text: true, tagged: false };
  const { text: said, tags } = tagsBehind(unmark(s));
  const { isKnown, year } = page.options;
  // A day alone is as good as "Date: …", and hashtags alone as "Themes: …".
  const label = readLabel(s) ?? (readDate(s, year) ? { key: 'date' as const, value: s } : isTagLine(s) ? { key: 'themes' as const, value: s } : null);
  const name = !label && !!nameLine(said, isKnown);
  return {
    line,
    s,
    label,
    name,
    inline: !label && !name && !!inlineName(said, { isKnown, ...page.habits }),
    opens: opensQuote(said),
    front: !label && !!nameInFront(said, isKnown),
    text: !!s && !label && !name,
    tagged: !label && !name && tags.length > 0,
  };
}

/** "“Quote.” / Socrates / “Quote.” / Solon": a line of capitals between two quotations is a name. */
function findNames(page: Page, seen: Seen[]) {
  const { isKnown } = page.options;
  const end = seen[seen.length - 1];
  const unsigned = !!end && end.opens && !end.inline;
  seen.forEach((x, i) => {
    // "Kahlil Gibran:" belongs to the quotation below it, and so does "Kahlil Gibran" in a list that writes its names there.
    const bare = unmark(x.s).replace(/\s*[:：]$/, '');
    if (x.text && !x.opens && seen[i + 1]?.opens && (bare !== unmark(x.s) || page.habits.above) && looksLikeName(readCredit(bare, isKnown).who[0] ?? '', isKnown)) {
      x.head = true;
      return;
    }
    const above = unmark(seen[i - 1]?.s ?? '');
    if (!x.text || x.opens || x.inline || SENTENCE_END.test(x.s) || !isQuotation(above)) return;
    const name = readCredit(unmark(x.s), isKnown).who[0] ?? '';
    if ((isKnown?.(name) || isOnlyName(name) || isArabicNameBeside(name, above)) && (!seen[i + 1]?.s || seen[i + 1].opens)) Object.assign(x, { name: true, text: false, between: !!seen[i + 1]?.s && unsigned });
  });
}

/** Each line that ends with a name ends a lesson; a verse goes on until its last line. */
function byNames(seen: Seen[]): Part[] {
  const parts: Part[] = [];
  let open = false;
  const list = seen.filter((x) => x.s);
  // A day or a label on top, and none at the end: they stand above their texts.
  const isAside = (x: Seen) => !x.text && !x.name;
  const above = isAside(list[0]) && !isAside(list[list.length - 1]);
  let waiting = false;
  for (const x of list) {
    const before = parts[parts.length - 1];
    const starts = above && isAside(x) && !waiting;
    if (before && !starts && (!x.text || waiting || (open && !x.opens))) before.lines.push(x.line);
    else parts.push({ lines: [x.line], check: BY_LINE });
    waiting = above && isAside(x);
    // One without a name may just as well be his word on the one above.
    if (x.name || x.inline || x.front) delete parts[parts.length - 1].check;
    open = x.text && !x.inline && !x.tagged && !SENTENCE_END.test(x.s);
  }
  return parts;
}

/** Text and name, text and name; or labels above each text, or below each. */
function byPattern(seen: Seen[]): Part[] {
  const parts: Part[] = [];
  /** Those with a name, those with words below it, and those whose first line is a sentence with another one below. */
  const [named, thought, long] = [new Set<Part>(), new Set<Part>(), new Set<Part>()];
  let has = { text: false, name: false, labels: new Set<Label['key']>(), long: false };
  const labelsFirst = !!seen.find((x) => x.s)?.label;
  const nameAhead = (i: number) => {
    for (const x of seen.slice(i + 1)) {
      if (x.name) return true;
      if (!x.text || x.opens || x.inline) return false;
    }
    return false;
  };
  const textAhead = (i: number) => seen.slice(i + 1).some((x) => x.text || x.label?.key === 'text');
  /** "“Quote.” / Note: … / “Quote.” / Note: …": between two notes stands another text, not more of the first one. */
  const nextNote = (i: number) => {
    const next = seen.findIndex((x, k) => k > i && !!x.label && has.labels.has(x.label.key));
    return next > 0 && !!seen[i - 1].label && (seen[i].opens || next === i + 1);
  };
  const again = (x: Seen) => !!x.label && has.labels.has(x.label.key);
  const starts = (x: Seen, i: number): boolean => {
    if (!has.text) return false;
    if (x.label) return (labelsFirst || x.label.key === 'text') && again(x) && (textAhead(i) || x.label.key === 'text');
    if (!x.text) return false;
    if (x.front || x.head) return true;
    const own = x.opens || x.inline || nameAhead(i);
    if (has.name) return own;
    if (has.long) return nextNote(i);
    if (has.labels.size === 0 || labelsFirst) return false;
    return own || seen.slice(i + 1).some(again);
  };
  seen.forEach((x, i) => {
    if (parts.length === 0 || starts(x, i)) {
      parts.push({ lines: [] });
      has = { text: false, name: false, labels: new Set(), long: false };
    }
    const part = parts[parts.length - 1];
    part.lines.push(x.line);
    if (x.text && has.name && has.labels.size === 0) thought.add(part);
    if (x.text && has.text && !has.name && !x.opens && SENTENCE_END.test(part.lines[0].s.trim())) long.add(part);
    if (x.label) {
      has.labels.add(x.label.key);
      has.long = has.text && (x.label.key === 'reflection' || x.label.key === 'original');
      if (x.label.key === 'text') has.text = true;
    }
    if (x.name || x.inline || x.front) {
      has.name = true;
      named.add(part);
      if (x.between) part.check ??= 'Its name stands between two texts';
    }
    if (x.text) has.text = true;
  });
  // Where only some have words below the name, they may be a lesson of their own.
  if (named.size > thought.size) thought.forEach((part) => (part.check = 'The words below the name are taken as the reflection'));
  // "— Virgil / On the bus. / Simplify, simplify. / — Thoreau"
  parts.forEach((part, k) => {
    if (long.has(part) && named.has(part) && k > 0 && named.has(parts[k - 1])) part.check ??= 'Its first line may belong to the lesson above';
  });
  return parts;
}
