/** Several lessons right below each other, without a blank line between them. */
import { isEscaped } from './around';
import { readDate } from './dates';
import { brokenByPage } from './lesson';
import { readMark } from './marks';
import { inlineName, isOnlyName, nameInFront, nameLine, readCredit } from './names';
import { type Page } from './page';
import { isQuotation, isTagLine, opensQuote, readLabel, SENTENCE_END, tagsBehind, unmark, type Label } from './text';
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
}

export function partsOf(page: Page, lines: Line[], alone: boolean): { parts: Line[][]; byLine: boolean; guess?: string } {
  const seen = lines.map((line) => see(page, line));
  findNames(page, seen);
  const list = seen.filter((x) => x.s);
  const broken = brokenByPage(list.filter((x) => !x.name).map((x) => x.s));
  if (list.length > 1 && !broken && list.filter((x) => x.inline).length > 1) return { parts: byNames(seen), byLine: true };
  if (alone && list.length > 1 && !broken && list.every((x) => x.text && SENTENCE_END.test(x.s) && !readMark(x.line.s))) {
    return { parts: list.map((x) => [x.line]), byLine: true, guess: 'Divided line by line' };
  }
  // A name between the lines shows that they are several lessons, however even their lengths are.
  const last = list.map((x) => x.text).lastIndexOf(true);
  return { parts: broken && !list.slice(0, last).some((x) => x.name) ? [lines] : byPattern(seen), byLine: false };
}

export function see(page: Page, line: Line): Seen {
  const s = line.s.replace(/^\s*(?:>\s?)+/, '').trim();
  if (isEscaped(s)) return { line, s, label: null, name: false, inline: false, opens: false, front: false, text: true };
  const { text: said } = tagsBehind(unmark(s));
  const { isKnown, year } = page.options;
  const label = readLabel(s);
  const name = !!nameLine(said, isKnown);
  return {
    line,
    s,
    label,
    name,
    inline: !label && !name && !!inlineName(said, { isKnown, ...page.habits }),
    opens: opensQuote(said),
    front: !label && !!nameInFront(said, isKnown),
    text: !!s && !label && !name && !isTagLine(s) && !readDate(s, year),
  };
}

/** "“Quote.” / Socrates / “Quote.” / Solon": a line of capitals between two quotations is a name. */
function findNames(page: Page, seen: Seen[]) {
  const { isKnown } = page.options;
  seen.forEach((x, i) => {
    if (!x.text || x.opens || x.inline || SENTENCE_END.test(x.s) || !isQuotation(unmark(seen[i - 1]?.s ?? ''))) return;
    const name = readCredit(unmark(x.s), isKnown).who[0] ?? '';
    if ((isKnown?.(name) || isOnlyName(name)) && (!seen[i + 1]?.s || seen[i + 1].opens)) Object.assign(x, { name: true, text: false });
  });
}

/** Each line that ends with a name ends a lesson; a verse goes on until its last line. */
function byNames(seen: Seen[]): Line[][] {
  const parts: Line[][] = [];
  let open = false;
  for (const x of seen) {
    if (!x.s) continue;
    const before = parts[parts.length - 1];
    if (before && (!x.text || (open && !x.opens))) before.push(x.line);
    else parts.push([x.line]);
    open = x.text && !x.inline && !SENTENCE_END.test(x.s);
  }
  return parts;
}

/** Text and name, text and name; or labels above each text, or below each. */
function byPattern(seen: Seen[]): Line[][] {
  const parts: Line[][] = [];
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
  const again = (x: Seen) => !!x.label && has.labels.has(x.label.key);
  const starts = (x: Seen, i: number): boolean => {
    if (!has.text) return false;
    if (x.label) return (labelsFirst || x.label.key === 'text') && again(x) && (textAhead(i) || x.label.key === 'text');
    if (!x.text) return false;
    if (x.front) return true;
    const own = x.opens || x.inline || nameAhead(i);
    if (has.name) return own;
    if (has.labels.size === 0 || has.long || labelsFirst) return false;
    return own || seen.slice(i + 1).some(again);
  };
  seen.forEach((x, i) => {
    if (parts.length === 0 || starts(x, i)) {
      parts.push([]);
      has = { text: false, name: false, labels: new Set(), long: false };
    }
    parts[parts.length - 1].push(x.line);
    if (x.label) {
      has.labels.add(x.label.key);
      has.long = has.text && (x.label.key === 'reflection' || x.label.key === 'original');
      if (x.label.key === 'text') has.text = true;
    }
    if (x.name || x.inline || x.front) has.name = true;
    if (x.text) has.text = true;
  });
  return parts;
}
