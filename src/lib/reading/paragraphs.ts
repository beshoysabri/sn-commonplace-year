/** Paragraphs with what belongs to them: a name below, labels above, the rest of an open quotation. */
import { headingText, isChatter, isTalk, readTopLabel } from './around';
import { readDate } from './dates';
import { readsAsTitle, type Above } from './lesson';
import { partsOf } from './lines';
import { readMark } from './marks';
import { isArabicNameBeside, isOnlyName, maySignArabic, nameLine, readCredit } from './names';
import { add, headingOf, kindOf, leave, look, standsAbove, text, withoutNumber, type Around, type Group, type GroupKind, type Page, type Said } from './page';
import { isArabic, isEscaped, isOpenQuotation, isTagLine, opensQuote, readLabel, SENTENCE_END, tagsBehind, tagsIn, unmark, words } from './text';
import type { Line, Split } from './types';

/**
 * Labels in a paragraph of their own belong to the text above them or below
 * it. A name can't go to a text that has one, and a title stands on top. When
 * nothing tells, they may be off by one, and each lesson says so.
 */
function whereLabelsStand(page: Page, groups: Group[], kinds: GroupKind[]): { above: boolean; unclear: boolean } {
  let above = 0;
  let below = 0;
  kinds.forEach((kind, i) => {
    if (kind !== 'labels') return;
    const [before, after] = [groups[i - 1], groups[i + 1]].map((g) => (g ? look(page, g) : null));
    const keys = groups[i].flatMap((l) => readLabel(l.s)?.key ?? []);
    const taken = (s: Said | null) => !!s && ((keys.includes('who') && s.name) || keys.some((k) => s.labels.has(k)));
    if (!before || taken(before) || keys.includes('title')) above += 1;
    if (!after || taken(after) || keys.includes('reflection')) below += 1;
  });
  if (above !== below) return { above: above > below, unclear: false };
  const order = kinds.filter((k) => k === 'labels' || k === 'text');
  const between = order.includes('labels') && order[0] === 'text' && order[order.length - 1] === 'text';
  return { above: between || standsAbove(kinds, 'labels'), unclear: between };
}

interface Unit {
  lines: Line[];
  /** Labels that stand above it, behind a blank line. */
  above: Line[];
  check?: string;
}

export function paragraphs(page: Page, groups: Group[], around: Around, alone: boolean) {
  const units = unitsOf(page, groups);
  const plain = units.map((u) => isPlain(page, u));
  /** With a mark of its own, or with the end of a sentence. */
  const whole = units.map((u, i) => !plain[i] || SENTENCE_END.test(u.lines[u.lines.length - 1].s.trim()));
  const mostly = whole.filter(Boolean).length >= units.length / 2;
  units.forEach((unit, i) => {
    const doubt = plain[i] ? doubtAbout(units, i, around, mostly && whole[i + 1]) : null;
    if (doubt === 'no lesson') {
      leave(page, ...unit.lines);
      return;
    }
    const top = titled(page, unit.lines);
    const { parts, byLine } = partsOf(page, top.lines, alone && units.length === 1);
    const split: Split = byLine ? 'lines' : alone && units.length === 1 && parts.length === 1 ? 'one' : 'paragraphs';
    const numbered = !isEscaped(unit.lines[0].s) && readMark(unit.lines[0].s)?.weak ? 'It may begin with the number of a list' : null;
    const listed = parts.length === 1 && holdsList(page, unit.lines) ? 'Its list may be lessons of their own' : null;
    const check = top.check ?? unit.check ?? around.check ?? numbered ?? listed ?? doubt;
    // Labels above a paragraph hold for each lesson it turns out to be.
    const shared = parts.length > 1 ? [...unit.above.flatMap((l) => saysFor(page, l, unit.above) ?? []), ...onTop(page, parts.map((p) => p.lines))] : [];
    parts.forEach(({ lines, check: own }, k) => {
      const above = k === 0 && unit.above.length > 0 ? [...unit.above, { s: '', n: unit.above[unit.above.length - 1].n }] : [];
      const context = k > 0 ? [...shared, ...(around.context ?? [])] : around.context;
      add(page, split, { lines: [...above, ...lines], context, ...((own ?? check) ? { check: (own ?? check)! } : {}) });
    });
  });
}

/** What a label, a day or hashtags give to the lessons they stand above. */
export function saysFor({ options }: Page, line: Line, beside: Line[]): Above | null {
  if (isEscaped(line.s)) return null;
  if (isTagLine(line.s)) return { line, gives: { themes: tagsIn(line.s) } };
  const date = readDate(line.s, options.year);
  return date ? { line, gives: { date } } : readTopLabel(line, options, beside);
}

/** Such lines right above the first of several lessons, and nothing like them further down: they hold for all. */
function onTop(page: Page, [first, ...others]: Line[][]): Above[] {
  const says = first.map((l) => saysFor(page, l, first));
  const until = says.indexOf(null);
  return until < 1 || others.flat().some((l) => !!saysFor(page, l, []) || !!readLabel(l.s)) ? [] : says.slice(0, until).flatMap((x) => x ?? []);
}

/** "What Father used to say / (in the hospital) / - Ask the second question. / - …" */
function holdsList(page: Page, lines: Line[]): boolean {
  const items = lines.flatMap((l, i) => (!isEscaped(l.s) && readMark(l.s) && !look(page, lines.slice(0, i + 1)).name ? [i] : []));
  return items.length > 1 && items[0] > 0 && !/[:：]$/.test(lines[items[0] - 1].s.trim());
}

/** Neither a name nor a label nor a quotation: nothing shows that it is a lesson. */
const isPlain = (page: Page, u: Unit) =>
  u.above.length === 0 && !look(page, u.lines).name && !opensQuote(unmark(u.lines[0].s.trim())) && !u.lines.some((l) => readLabel(l.s) || tagsBehind(l.s.trim()).tags.length > 0);

/**
 * What a plain paragraph may be besides a lesson: the talk around a list, or
 * a heading. In doubt it stays a lesson that says so, and his words are kept.
 */
function doubtAbout(units: Unit[], i: number, around: Around, aboveLesson: boolean): string | null {
  const unit = units[i];
  const [first, last] = [i === 0, i === units.length - 1];
  // Nothing else on the page: it is what he wants to write down.
  if (units.length === 1 && !around.above && !around.below && !around.outside) return null;
  const where = first && last ? (around.above && around.below ? 'around' : around.below ? 'before' : around.above ? 'after' : null) : first ? 'before' : last ? 'after' : null;
  if (around.outside || isChatter(unit.lines) || (where && isTalk(unit.lines, where))) return 'no lesson';
  const line = unit.lines.length === 1 && !isEscaped(unit.lines[0].s) ? unmark(unit.lines[0].s.trim()) : '';
  const open = !!line && !SENTENCE_END.test(line);
  if (units.length === 1) {
    const heading = around.below && !around.above && !around.own && (open || around.attached);
    return heading ? 'no lesson' : around.under ? withoutNumber(around.under) : 'It stands outside the list';
  }
  const short = open && words(line).length <= (isArabic(line) ? 2 : 6);
  return short && aboveLesson ? 'It may be a heading' : null;
}

/** Groups of lines with what belongs to them: a name below, labels above, the rest of an open quotation. */
export function unitsOf(page: Page, groups: Group[]): Unit[] {
  const kinds = groups.map((g) => kindOf(page, g));
  const labels = whereLabelsStand(page, groups, kinds);
  const namesAbove = kinds.find((k) => k === 'name' || k === 'text') === 'name' && standsAbove(kinds, 'name') && kinds[kinds.length - 1] === 'text';
  const signs = new Set(signedInArabic(page, groups));
  const unsigned = kinds[kinds.length - 1] === 'text' && !look(page, groups[groups.length - 1]).name;
  const units: Unit[] = [];
  let waiting: Line[] = [];
  groups.forEach((group, i) => {
    const kind = kinds[i];
    const last = units[units.length - 1];
    const below = () => void last.lines.push(...group);
    // Without a dash, and with a text of nobody at the end of the page, it may be the name of the next one.
    const between = () => {
      below();
      if (unsigned && kinds[i + 1] === 'text' && !/^\s*[—―–~-]/.test(group[0].s)) last.check ??= 'Its name stands between two texts';
    };
    if (last && waiting.length === 0 && isOpenQuotation(text(last.lines).join(' '))) {
      last.lines.push({ s: '', n: group[0].n - 1 }, ...group);
    } else if (kind === 'name') {
      if (namesAbove) waiting.push({ s: `Who: ${nameLine(unmark(group[0].s.trim()), page.options.isKnown) ?? unmark(group[0].s.trim())}`, n: group[0].n });
      else if (last && waiting.length === 0 && !look(page, last.lines).name) between();
      else leave(page, ...group);
    } else if (kind === 'labels' && !labels.above && last) below();
    else if (kind === 'labels') waiting.push(...group);
    else if (kind === 'long' && last) below();
    else if (kind === 'date' && last) below();
    else if (kind === 'year' || (kind === 'url' && last)) leave(page, ...group);
    else if (kind === 'heading') {
      const until = kinds.findIndex((k, x) => x > i && k === 'heading');
      const texts = kinds.slice(i + 1, until < 0 ? undefined : until).filter((k) => k === 'text').length;
      if (texts === 1 && readsAsTitle(headingText(group[0].s))) waiting.push({ s: `Title: ${headingText(group[0].s)}`, n: group[0].n });
      else leave(page, ...group);
    } else if (last && waiting.length === 0 && signs.has(group)) {
      const name = unmark(group[0].s.trim());
      last.lines.push({ s: `Who: ${name}`, n: group[0].n });
      if (!page.options.isKnown?.(readCredit(name, page.options.isKnown).who[0] ?? '')) last.check ??= `Taken as the name: ${name}`;
    } else if (last && waiting.length === 0 && loneName(page, group, groups[i + 1], last)) between();
    else {
      const doubt = waiting.length > 0 && labels.unclear;
      units.push({ lines: [...group], above: waiting, ...(doubt ? { check: 'Its labels stand between two texts' } : {}) });
      waiting = [];
    }
  });
  // "Note: buy less, choose well." where nothing else is said.
  if (waiting.length > 0) units.push({ lines: waiting, above: [] });
  return units;
}

/** "“Quote.”", a blank line, "Socrates": a name behind a blank line, under a quotation that has none. */
function loneName(page: Page, group: Group, next: Group | undefined, last: Unit): boolean {
  if (group.length > 1) return false;
  const line = unmark(group[0].s.trim());
  const name = readCredit(line, page.options.isKnown).who[0] ?? '';
  if (SENTENCE_END.test(line) || !(page.options.isKnown?.(name) || (isOnlyName(name) && words(name).length <= 5))) return false;
  const said = look(page, last.lines);
  return said.quotation && !said.name && (!next || opensQuote(unmark(next[0].s.trim())));
}

/** The same in Arabic, where nothing shows that a short line is a name, except that one stands below most of the quotations. */
function signedInArabic(page: Page, groups: Group[]): Group[] {
  const quotations = groups.map((g) => look(page, g)).map((said) => said.quotation && !said.name);
  const signs = groups.flatMap((g, i) => {
    const [line, next] = [unmark(g[0].s.trim()), groups[i + 1]];
    if (g.length > 1 || !quotations[i - 1] || SENTENCE_END.test(line) || (next && !opensQuote(unmark(next[0].s.trim())))) return [];
    const name = readCredit(line, page.options.isKnown).who[0] ?? '';
    return maySignArabic(name) ? [{ g, sure: isArabicNameBeside(name, text(groups[i - 1]).join(' ')) }] : [];
  });
  return signs.some((x) => x.sure) && signs.length >= quotations.filter(Boolean).length * 0.6 ? signs.map((x) => x.g) : [];
}

/** "## On patience" or "**On patience**" above a text is its title, or says who, or when. */
function titled(page: Page, lines: Line[]): { lines: Line[]; check?: string } {
  const [first, ...rest] = lines;
  const s = first.s.trim();
  const marked = /^#{1,6}\s+\S/.test(s) || /^(?:\*\*[^*]+\*\*|__[^_]+__)$/.test(s);
  if (!marked || rest.length === 0 || !look(page, rest).text) return { lines };
  const t = headingText(s);
  if (readDate(t, page.options.year)) return { lines: [{ ...first, s: t }, ...rest] };
  const who = headingOf(page, first)?.above[0]?.gives.who?.[0];
  if (who && !look(page, rest).name) {
    // "Late Bloomers" looks like a name as well.
    const sure = page.options.isKnown?.(who) || opensQuote(unmark(rest[0].s.trim()));
    return { lines: [{ ...first, s: `Who: ${t}` }, ...rest], ...(sure ? {} : { check: `Taken as the name: ${t}` }) };
  }
  return { lines: readsAsTitle(t) ? [{ ...first, s: `Title: ${t}` }, ...rest] : lines };
}
