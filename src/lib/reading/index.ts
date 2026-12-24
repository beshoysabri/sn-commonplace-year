/**
 * Turning any list of lessons into lessons.
 *
 * Old lists mix their ways of dividing (numbers, then lone "#", then lines of
 * dashes), so there is no single setting: the first rule that fits the text
 * decides, and the order of the rules is what makes it work. It was worked
 * out on the texts in reading.corpus.json; change it only with them passing.
 */
import { parseMarkdown } from '../markdown';
import type { CommonplaceYear } from '../../types/commonplace';
import { looksLikeCells, lessonsFromRows, rowsFromBars, rowsFromText } from './cells';
import { brokenByPage, isTagLine, readBlock, readContext, type Block } from './lesson';
import { inlineName, isOnlyName, nameLine } from './names';
import { cleanLines, OPENS_QUOTE, readDate, readLabel, SENTENCE_END, unmark, words } from './text';
import type { Line, ReadLesson, ReadOptions, Reading, Split } from './types';

export type { Field, Line, ReadLesson, ReadOptions, Reading, Split, Work } from './types';

const RULE = /^\s*(?:[—–―\-_=*~•·.]\s*){3,}$/;
const DECORATION = /^\s*[-–—]+\s*\d+\s*[-–—]+\s*$/;
const FENCE = /^\s*```/;
const LONE_HASH = /^\s*#+\s*$/;
/** "24#07", "- 24#07", "## 24#7 · Title", "**24#12 ⭐ Title**", "2024.1" */
const FULL_NUMBER =
  /^(\s*)((?:[-*•]\s+)?)((?:#{1,6}\s+|\*{1,3})?)(?:(\d{4}|\d{2})\s*#\s*(\d{1,4}(?:[a-z](?![a-z])|-\d+)?)|(20\d\d)\.(\d{1,3}))(?=$|[\s.:·)*★⭐☆])\*{0,3}[.:)]?\s*(?:·\s*)?(.*?)\*{0,3}\s*$/iu;
/** "#7", "Lesson 7:" */
const HASH_NUMBER = /^\s*(?:\*\*)?(?:#\s?(\d{1,3})|lesson\s+#?(\d{1,3}))(?=$|[\s.:)–—*-])[.:)–—*-]*\s*(.*)$/i;
/** "1. ", "1) ", "1- ", "١- ", "### 1. " */
const LIST_NUMBER = /^(\s*)(#{1,6}\s+)?(?:\d{1,3}[.)]|\d{1,3}-(?=\s)|[٠-٩]{1,3}\s*[.)–-])\s+(\S.*)$/u;
const BULLET = /^(\s*)(?:[-*•▪◦‣·+–]|☐|☑)\s+(\S.*)$/;

export const isDivider = (s: string) => RULE.test(s) || DECORATION.test(s) || FENCE.test(s) || LONE_HASH.test(s);

/** A line that starts a lesson in our own format. */
export const isNumberLine = (s: string) => FULL_NUMBER.test(s) || HASH_NUMBER.test(s);

const isListYear = (y: number) => y >= 2000 && y <= new Date().getFullYear() + 1;

/** The head of a list: "2024|CODE", "Lessons 2017", "2018 Lessons:". */
function readHead(line: string): { year: number; theme?: string } | null {
  const t = unmark(line).trim();
  let m = /^#+\s*the commonplace book of (\d{4})(?:\s+—\s+(.+))?$/i.exec(t);
  m ??= /^(?:#+\s*)?(\d{4})(?:\s*[|·:–—-]\s*(\S.*))?$/.exec(t);
  if (m && words(m[2] ?? '').length <= 4 && isListYear(Number(m[1]))) {
    return { year: Number(m[1]), ...(m[2] ? { theme: m[2].trim() } : {}) };
  }
  m = /^(?:#+\s*)?(?:my\s+)?(?:(\d{4})\s*_?lessons?|lessons?(?:\s+(?:of|from|in))?\s*[:–-]?\s*(\d{4}))\s*:?$/i.exec(t);
  const year = m ? Number(m[1] ?? m[2]) : 0;
  return year && isListYear(year) ? { year } : null;
}
const YEAR_TAG = /(?:^|\s)#(20\d\d)\s?_?lessons?\b/i;

const blank = (l: Line | undefined) => !l || !l.s.trim();
const text = (lines: Line[]) => lines.map((l) => l.s);

export function readLessons(raw: string, options: ReadOptions): Reading {
  let lines = cleanLines(raw);
  const reading: Reading = { lessons: [], leftOut: [], split: 'one' };
  if (lines.every(blank)) return reading;
  const leave = (...list: Line[]) => reading.leftOut.push(...list);

  /** Reads the blocks and closes the account of the lines. */
  const finish = (split: Split, blocks: Block[]): Reading => {
    reading.split = split;
    for (const block of blocks) {
      const lesson = readBlock(block, options);
      if (lesson) reading.lessons.push(lesson);
      else leave(...block.lines, ...(block.head ? [block.head] : []));
    }
    reading.leftOut = reading.leftOut
      .filter((l) => l.s.trim() && !isDivider(l.s))
      .sort((a, b) => a.n - b.n);
    return reading;
  };

  // 1. Text of a saved note.
  if (lines.some((l) => /^@(?:lesson|commonplace):/.test(l.s))) return fromNote(raw, lines, reading);

  // 2. Cells.
  const forced = options.split;
  const bars = rowsFromBars(text(lines));
  if (bars) {
    reading.split = 'cells';
    reading.lessons = lessonsFromRows(bars, options);
    leave(...lines.filter((l) => l.s.trim() && !/^\s*\|/.test(l.s)));
    return reading;
  }
  if (!forced || forced === 'cells') {
    const rows = rowsFromText(text(lines).join('\n'));
    if (looksLikeCells(rows)) {
      reading.split = 'cells';
      reading.lessons = lessonsFromRows(rows, options);
      return reading;
    }
  }
  lines = lines.map((l) => ({ ...l, s: l.s.replace(/\t/g, '  ') }));

  // 3. What other apps leave when text is copied out of them.
  const app = fromApps(lines, options);
  if (app) return finish('app', app);
  lines = kindleCitations(lines);

  // 4. The head of the list, and labels above the first lesson.
  const start = lines.findIndex((l) => l.s.trim());
  const head = readHead(lines[start].s);
  if (head) {
    reading.year = head.year;
    if (head.theme) reading.theme = head.theme;
    lines = lines.slice(start + 1);
  }
  const tag = lines.map((l) => YEAR_TAG.exec(l.s)).find(Boolean);
  if (tag) {
    reading.year ??= Number(tag[1]);
    lines = lines.map((l) => ({ ...l, s: l.s.replace(YEAR_TAG, '') }));
  }
  lines = pictureBullets(lines);
  const context = commonLabels(lines, options);
  lines = context.lines;
  const withContext = (b: Block): Block => {
    const own = b.context ?? {};
    return {
      ...b,
      context: { ...context.common, ...own, themes: [...(own.themes ?? []), ...(context.common.themes ?? [])] },
    };
  };

  // 5 and 6. Numbers of lessons. Lines of dashes and lone "#" also end one.
  const numbered = (pattern: RegExp): Block[] => {
    const blocks: Block[] = [];
    let block: Block | null = null;
    let open = false;
    const begin = (b: Block) => {
      blocks.push(b);
      block = b;
      open = true;
    };
    for (const line of lines) {
      const m = pattern.exec(line.s);
      if (m && pattern === FULL_NUMBER) {
        const bulleted = !!m[2];
        begin({
          number: m[4] ? `${m[4]}#${m[5]}` : `${m[6]}.${m[7]}`,
          head: { s: m[8], n: line.n },
          lines: [],
          own: !bulleted,
          bulleted,
          keepBreaks: true,
        });
      } else if (m) begin({ number: m[1] ?? m[2], head: { s: m[3], n: line.n }, lines: [] });
      else if (FENCE.test(line.s)) {
        block = null;
        open = false;
      } else if (LONE_HASH.test(line.s)) begin({ lines: [], keepBreaks: pattern === FULL_NUMBER });
      else if (RULE.test(line.s) || DECORATION.test(line.s)) {
        if (open) begin({ lines: [] });
        else block = null;
      } else if (block) (block as Block).lines.push(line);
      else leave(line);
    }
    return blocks;
  };
  const byNumber = (!forced || forced === 'numbers') && [FULL_NUMBER, HASH_NUMBER].find((p) => lines.some((l) => p.test(l.s)));
  if (byNumber) return finish('numbers', numbered(byNumber).map(withContext));

  // 7. A numbered list whose items hold quotations or names goes before lines of dashes…
  const listed = lines.flatMap((l, i) => (LIST_NUMBER.test(l.s) ? [i] : []));
  const holds = (s: string) => /["“”»]/.test(s) || !!inlineName(unmark(s));
  const rich = listed.length > 1 && listed.filter((i) => holds(lines[i].s)).length >= listed.length / 2;

  // 8. …which go before any other list.
  const rules = lines.some((l) => RULE.test(l.s)) || lines.filter((l) => LONE_HASH.test(l.s)).length > 1;
  if (forced === 'rules' || (!forced && !rich && rules)) {
    const blocks: Block[] = [{ lines: [] }];
    for (const line of lines) {
      if (isDivider(line.s)) blocks.push({ lines: [] });
      else blocks[blocks.length - 1].lines.push(line);
    }
    return finish('rules', blocks.map(withContext));
  }
  if (!rich) lines = lines.filter((l) => !LONE_HASH.test(l.s) && !DECORATION.test(l.s));

  // 9. "1." divides when its list starts a paragraph.
  const list = lines.flatMap((l, i) => (LIST_NUMBER.test(l.s) ? [i] : []));
  if (list.length > 0 && (!forced || forced === 'list')) {
    const starts = list[0] === lines.findIndex((l) => l.s.trim()) || blank(lines[list[0] - 1]);
    if (starts || rich || forced) return finish('list', numberedList(lines, list, leave).map(withContext));
  }

  // 10. Bullets.
  if (!forced || forced === 'bullets') {
    const blocks = bulletList(lines, leave);
    if (blocks) return finish('bullets', blocks.map(withContext));
  }

  if (forced === 'lines') {
    return finish('lines', lines.filter((l) => l.s.trim()).map((l) => withContext({ lines: [l] })));
  }
  if (forced === 'one') return finish('one', [withContext({ lines })]);

  // 11 to 13. Paragraphs, single lines, or one lesson.
  const { blocks, split } = paragraphs(lines, leave, forced === 'paragraphs');
  return finish(split, blocks.map(withContext));
}

// ---------------------------------------------------------------
// 1. A saved note
// ---------------------------------------------------------------

function fromNote(raw: string, lines: Line[], reading: Reading): Reading {
  const whole = lines.some((l) => l.s.startsWith('@commonplace:'));
  const start = raw.search(whole ? /^@commonplace:/m : /^@lesson:/m);
  const note = raw.slice(start);
  const year = parseMarkdown(whole ? note : `@commonplace: year\n---\n---\n---\n---\n${note}`);
  if (whole) {
    reading.year = year.year;
    if (year.theme) reading.theme = year.theme;
  }
  const starts = lines.filter((l) => l.s.startsWith('@lesson:')).map((l) => l.n);
  reading.split = 'numbers';
  reading.lessons = year.lessons.map((l, i) => ({
    ...lessonOf(year, l.id),
    lines: [starts[i] ?? 0, (starts[i + 1] ?? lines.length) - 1],
  }));
  const first = whole ? lines.findIndex((l) => l.s.startsWith('@commonplace:')) : (starts[0] ?? 0);
  reading.leftOut = lines.slice(0, first).filter((l) => l.s.trim());
  return reading;
}

/** A lesson of a year in the shape the reader gives. */
export function lessonOf(year: CommonplaceYear, id: string): ReadLesson {
  const l = year.lessons.find((x) => x.id === id)!;
  const people = new Map(year.sources.map((s) => [s.id, s.name]));
  const themes = new Map(year.themes.map((t) => [t.id, t.name]));
  const works = new Map(year.references.map((r) => [r.id, r]));
  const numbers = new Map(year.lessons.map((x) => [x.id, x.number]));
  const names = (ids: string[], from: Map<string, string>) => ids.flatMap((x) => from.get(x) ?? []);
  const slots = l.bodyAttributions?.some((s) => s.length > 0) ? l.bodyAttributions : null;
  const placed = new Set(slots?.flat());
  const also = slots ? names(l.sourceIds.filter((x) => !placed.has(x)), people) : [];
  return {
    ...(l.number ? { number: l.number } : {}),
    ...(l.title ? { title: l.title } : {}),
    important: l.important,
    body: l.body,
    ...(slots ? { whoByQuote: slots.map((s) => names(s, people)) } : l.sourceIds.length > 0 ? { who: names(l.sourceIds, people) } : {}),
    ...(also.length > 0 ? { also } : {}),
    ...(l.referenceIds.length > 0
      ? { from: l.referenceIds.flatMap((x) => { const r = works.get(x); return r ? [{ title: r.title, ...(r.author ? { author: r.author } : {}) }] : []; }) }
      : {}),
    ...(l.themeIds.length > 0 ? { themes: names(l.themeIds, themes) } : {}),
    ...(l.date ? { date: l.date } : {}),
    ...(l.reflection ? { reflection: l.reflection } : {}),
    ...(l.originalText ? { original: l.originalText } : {}),
    ...(l.originalLanguage ? { language: l.originalLanguage } : {}),
    ...(l.linkedLessonIds.length > 0 || l.linkedElsewhere?.length
      ? { links: [...names(l.linkedLessonIds, numbers), ...(l.linkedElsewhere ?? [])] }
      : {}),
    shareable: l.visibility === 'shareable',
    emptied: [],
    guessed: [],
    checks: [],
    lines: [0, 0],
  };
}

// ---------------------------------------------------------------
// 3. Other apps
// ---------------------------------------------------------------

const CLIPPING = /^={6,}$/;
const MESSAGE = /^\[(\d{1,2}[/.]\d{1,2}[/.]\d{2,4}),?\s+\d{1,2}:\d{2}(?::\d{2})?[^\]]*\]\s*[^:]{1,40}:\s*(.*)$/;

function fromApps(lines: Line[], options: ReadOptions): Block[] | null {
  // Kindle's "My Clippings.txt"
  if (lines.some((l) => CLIPPING.test(l.s))) {
    const blocks: Line[][] = [[]];
    for (const l of lines) {
      if (CLIPPING.test(l.s)) blocks.push([]);
      else blocks[blocks.length - 1].push(l);
    }
    return blocks.flatMap((b) => {
      const at = b.findIndex((l) => l.s.trim());
      if (at < 0) return [];
      const work = /^(.*?)\s*\(([^()]+)\)$/.exec(b[at].s);
      const added = /(\d{1,2}) (\p{L}+) (\d{4})|(\p{L}+) (\d{1,2}), (\d{4})/u.exec(b[at + 1]?.s ?? '');
      const date = added ? readDate(added[0], options.year) : null;
      return [{
        lines: b.slice(at + 2),
        context: {
          ...(work ? { who: [personName(work[2])], from: [{ title: work[1], author: personName(work[2]) }] } : {}),
          ...(date ? { date } : {}),
        },
      }];
    });
  }
  // Messages copied out of WhatsApp
  const first = lines.find((l) => l.s.trim());
  if (first && MESSAGE.test(first.s)) {
    const blocks: Block[] = [];
    for (const l of lines) {
      const m = MESSAGE.exec(l.s);
      if (m) {
        const date = readDate(m[1], options.year);
        blocks.push({ lines: [{ s: m[2], n: l.n }], ...(date ? { context: { date } } : {}) });
      } else blocks[blocks.length - 1]?.lines.push(l);
    }
    return blocks;
  }
  return null;
}

/** "Thoreau, Henry David" is Henry David Thoreau. */
const personName = (s: string) => s.trim().replace(/^([^,]+),\s*([^,]+)$/, '$2 $1');

const CITATION = /^([^,.]+),\s*([^.]+)\.\s+(.+?)\s*\(pp?\.\s*[\d–-]+\)\..*Kindle Edition\.?\s*$/;

function kindleCitations(lines: Line[]): Line[] {
  return lines.map((l) => ({ ...l, s: l.s.replace(CITATION, '— $2 $1, $3') }));
}

// ---------------------------------------------------------------
// 4. Around the list
// ---------------------------------------------------------------

/** The same small picture in front of several lines is a bullet. */
function pictureBullets(lines: Line[]): Line[] {
  const picture = /^(\s*)(?![★⭐☆])\p{Extended_Pictographic}\u{fe0f}?\s+/u;
  if (lines.filter((l) => picture.test(l.s)).length < 2) return lines;
  return lines.map((l) => ({ ...l, s: l.s.replace(picture, '$1• ') }));
}

function commonLabels(lines: Line[], options: ReadOptions): { lines: Line[]; common: NonNullable<Block['context']> } {
  // Readwise: a head with author and title, then "## Highlights".
  const highlights = lines.findIndex((l) => /^##\s+highlights\s*$/i.test(l.s));
  if (highlights >= 0) {
    const { context } = readContext(text(lines.slice(0, highlights)).map((s) => s.trim().replace(/^-\s+/, '')), options);
    const works = (context.from ?? []).slice(0, 1).map((w) => ({ ...w, ...(context.who?.[0] ? { author: context.who[0] } : {}) }));
    return {
      lines: lines.slice(highlights + 1).map((l) => ({ ...l, s: l.s.replace(/\s*\(\[Location [^\]]*\]\([^)]*\)\)\s*$/i, '') })),
      common: { ...context, ...(works.length > 0 ? { from: works } : {}) },
    };
  }
  let end = 0;
  while (end < lines.length && (blank(lines[end]) || readLabel(lines[end].s.trim()))) end += 1;
  const { context, used } = readContext(text(lines.slice(0, end)).map((s) => s.trim()), options);
  return used ? { lines: lines.slice(end), common: context } : { lines, common: {} };
}

// ---------------------------------------------------------------
// 9 and 10. Lists
// ---------------------------------------------------------------

type Leave = (...lines: Line[]) => void;

function numberedList(lines: Line[], at: number[], leave: Leave): Block[] {
  leave(...lines.slice(0, at[0]));
  return at.map((i, k) => {
    const m = LIST_NUMBER.exec(lines[i].s)!;
    let body = lines.slice(i + 1, at[k + 1] ?? lines.length);
    // Behind the last item, a paragraph that isn't indented is no longer part of it.
    if (k === at.length - 1 && !m[2]) {
      const cut = body.findIndex((l, x) => l.s.trim() && !/^\s/.test(l.s) && x > 0 && blank(body[x - 1]));
      if (cut >= 0) {
        leave(...body.slice(cut));
        body = body.slice(0, cut);
      }
    }
    const first = { s: m[3], n: lines[i].n };
    return m[2] ? { head: first, lines: body } : { lines: [first, ...body] };
  });
}

function bulletList(lines: Line[], leave: Leave): Block[] | null {
  const bullets = lines.flatMap((l, i) => {
    const m = BULLET.exec(l.s);
    if (!m) return [];
    // "- Name" right under a finished line is the name of that line.
    const above = lines[i - 1]?.s.trim();
    const isName = above && !BULLET.test(lines[i - 1].s) && !!nameLine(l.s.trim()) && SENTENCE_END.test(above);
    return isName ? [] : [{ i, indent: m[1].length, text: m[2] }];
  });
  if (bullets.length === 0) return null;
  const outer = Math.min(...bullets.map((b) => b.indent));
  const tops = bullets.filter((b) => b.indent === outer);
  // One dash in a text of paragraphs is not a list.
  if (tops.length === 1 && lines.slice(0, tops[0].i).some((l) => l.s.trim())) return null;
  const blocks: Block[] = [];
  let who: string[] = [];
  tops.forEach((b, k) => {
    const from = k > 0 ? tops[k - 1].i + 1 : 0;
    const between = lines.slice(from, b.i);
    let at = between.length - 1;
    while (at >= 0 && (blank(between[at]) || /^\s*[-•]/.test(between[at].s))) at -= 1;
    // A line of its own above the bullets: a name for all of them, or not ours.
    if (at >= 0 && !/^\s/.test(between[at].s) && (k === 0 || blank(between[at - 1]))) {
      const heading = between[at];
      if (isOnlyName(heading.s.trim())) who = [heading.s.trim()];
      else {
        who = [];
        leave(heading);
      }
      if (k === 0) leave(...between.slice(0, at));
      else {
        const last = blocks[blocks.length - 1];
        last.lines = last.lines.filter((l) => l.n < heading.n);
      }
    }
    blocks.push({
      lines: [{ s: b.text, n: lines[b.i].n }, ...lines.slice(b.i + 1, tops[k + 1]?.i ?? lines.length)],
      bulleted: true,
      ...(who.length > 0 ? { context: { who } } : {}),
    });
  });
  return blocks;
}

// ---------------------------------------------------------------
// 11 to 13. Paragraphs
// ---------------------------------------------------------------

function paragraphs(lines: Line[], leave: Leave, forced: boolean): { blocks: Block[]; split: Split } {
  const groups: Line[][] = [];
  let group: Line[] = [];
  for (const l of [...lines, { s: '', n: -1 }]) {
    if (l.s.trim()) group.push(l);
    else if (group.length > 0) {
      groups.push(group);
      group = [];
    }
  }
  const merged: Line[][] = [];
  for (const p of groups) {
    const above = merged[merged.length - 1];
    const only = p.length === 1 ? p[0].s.trim() : null;
    const gap = { s: '', n: p[0].n - 1 };
    if (above && isOpenQuotation(above)) above.push(gap, ...p);
    else if (above && ((only && (nameLine(only) || isTagLine(only))) || p.every((l) => readLabel(l.s.trim())))) above.push(...p);
    else if (only && (readHead(only) || (above && /https?:\/\/\S+$/.test(only) && words(only).length <= 8 && !SENTENCE_END.test(only)))) leave(p[0]);
    else merged.push([...p]);
  }

  const blocks: Block[] = [];
  let split: Split = merged.length > 1 ? 'paragraphs' : 'one';
  for (const p of merged) {
    const list = p.map((l) => l.s.trim());
    const own = list.filter((l) => inlineName(unmark(l))).length;
    const sentences = merged.length === 1 && list.every((l) => SENTENCE_END.test(l)) && !list.some((l) => nameLine(l));
    // Lines that each end with their own name, or like a sentence, are lessons of their own.
    if (!forced && list.length > 1 && !brokenByPage(list) && (own >= 2 || sentences)) {
      if (merged.length === 1) split = 'lines';
      blocks.push(...p.map((l) => ({ lines: [l], ...(own >= 2 ? {} : { check: 'Divided line by line' }) })));
      continue;
    }
    // A name line ends a lesson when a quotation opens under it.
    let block: Block = { lines: [] };
    blocks.push(block);
    let named = false;
    for (const l of p) {
      const line = l.s.trim();
      if (named && OPENS_QUOTE.test(line)) {
        block = { lines: [] };
        blocks.push(block);
        named = false;
        if (split === 'one') split = 'paragraphs';
      }
      block.lines.push(l);
      if (block.lines.length > 1 && nameLine(line)) named = true;
    }
  }
  return { blocks, split };
}

/** A quotation that was opened and not closed goes on in the next paragraph. */
function isOpenQuotation(lines: Line[]): boolean {
  const s = text(lines).join(' ').trim();
  if (!/^["“]/.test(s)) return false;
  return s.includes('“') ? s.lastIndexOf('“') > s.lastIndexOf('”') : (s.match(/"/g) ?? []).length % 2 === 1;
}
