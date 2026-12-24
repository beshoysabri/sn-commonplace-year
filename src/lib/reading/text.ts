import type { Line } from './types';

export { readDate } from './dates';

/** Line ends of every kind, invisible marks and odd spaces, as copied text brings them. */
export function cleanLines(raw: string): Line[] {
  return normalizeBreaks(raw)
    .replace(/[\u{a0}\u{2007}\u{202f}]/gu, ' ')
    .replace(
      /[\u{ad}\u{61c}\u{200b}\u{200e}\u{200f}\u{202a}-\u{202e}\u{2060}\u{2066}-\u{2069}\u{feff}]/gu,
      '',
    )
    .split('\n')
    .map((s, n) => ({ s: s.trimEnd(), n }));
}

export function normalizeBreaks(raw: string): string {
  return raw.replace(/\r\n?|[\v\f\u{85}\u{2028}\u{2029}]/gu, '\n');
}

export const words = (s: string): string[] => s.trim().split(/\s+/).filter(Boolean);

/** With a backslash in front it is text, whatever it looks like. */
export const isEscaped = (s: string) => s.trimStart().startsWith('\\');

/** Markdown's bold and italics, taken off. The "***" between the halves of a verse stays. */
export function unmark(s: string): string {
  if (!/[*_]/.test(s)) return s;
  return s
    .replace(/(^|\s)(\*{2,}|_{2,})(?=\s|$)|\*\*|__/g, (_, before?: string, alone?: string) => (alone ? before + alone : ''))
    .replace(/(^|[\s(,])[*_]([^*_]+)[*_](?=$|[\s),.;:])/g, '$1$2');
}

/** Links of a notes app and of Markdown, down to their words. */
export const unlink = (s: string): string =>
  s.replace(/\[\[(?:[^[\]|]*\|)?([^[\]]+)\]\]/g, '$1').replace(/\[([^[\]]+)\]\((?:https?:|obsidian:|www\.)[^)\s]*\)/gi, '$1');

/** Ends like a sentence. */
export const SENTENCE_END = /[.!?…؟]["”“»’')]*$/;

// ---------------------------------------------------------------
// Quotation marks
// ---------------------------------------------------------------

/** A single mark is also an apostrophe: it opens only what is closed again. */
const SINGLE = /^['‘](?=\S)(.*\S)['’](?!\p{L})/u;

/** Starts with an opening quotation mark, of whatever language. */
export const opensQuote = (s: string): boolean => /^["“„«‹「『]/.test(s) || SINGLE.test(s);

/** Where the last quotation of a line ends: the place behind its closing mark, or 0. */
export function quoteEnd(line: string): number {
  let at = Math.max(...['"', '”', '»', '›', '」', '』'].map((c) => line.lastIndexOf(c)));
  if (/„/.test(line)) at = Math.max(at, line.lastIndexOf('“'));
  if (/^['‘]/.test(line)) {
    for (const m of line.matchAll(/['’](?!\p{L})/gu)) if (m.index > 0) at = Math.max(at, m.index);
  }
  return at > 0 ? at + 1 : 0;
}

/** The whole text stands in quotation marks. */
export const isQuotation = (s: string): boolean => {
  const t = s.trim();
  return opensQuote(t) && quoteEnd(t) > 1 && !/[\p{L}\p{N}]/u.test(t.slice(quoteEnd(t)));
};

/** A quotation that was opened and not closed goes on in the next paragraph. */
export function isOpenQuotation(text: string): boolean {
  const s = text.trim();
  if (s.startsWith('«')) return s.lastIndexOf('«') > s.lastIndexOf('»');
  if (!/^["“]/.test(s)) return false;
  return s.includes('“') ? s.lastIndexOf('“') > s.lastIndexOf('”') : (s.match(/"/g) ?? []).length % 2 === 1;
}

/** A dash as people type it in front of a name. */
export const DASH = '(?:[—―–]+|--+|[-~ـ])';

/** Western and Arabic digits. */
export const DIGIT = '[\\d٠-٩]';

export const westernDigits = (s: string): string => s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - '٠'.charCodeAt(0)));

/** Arabic digits and punctuation in labels, dates and numbers. Names keep theirs. */
export function western(s: string): string {
  return westernDigits(s).replace(/،/g, ',').replace(/؛/g, ';').replace(/؟/g, '?');
}

export const isArabic = (s: string): boolean => /^[^\p{L}]*\p{Script=Arabic}/u.test(s);

// ---------------------------------------------------------------
// Hashtags
// ---------------------------------------------------------------

const TAG = '#\\p{L}[\\p{L}\\p{N}_/-]*';
const TAG_LINE = new RegExp(`^(?:${TAG}[,،;]?\\s*)+$`, 'u');
const ONE_TAG = new RegExp(`^${TAG}$`, 'u');

export const tagsIn = (s: string): string[] => [...s.matchAll(new RegExp(TAG, 'gu'))].map((m) => m[0].slice(1));
export const isTagLine = (s: string): boolean => TAG_LINE.test(s);

/** Hashtags at the end of a line are its themes; inside a sentence they are words. */
export function tagsBehind(line: string): { text: string; tags: string[] } {
  if (!line.includes('#')) return { text: line, tags: [] };
  // Words, and what is between them.
  const parts = line.trimEnd().split(/(\s+)/);
  let at = parts.length;
  while (at > 1 && ONE_TAG.test(parts[at - 1])) at -= 2;
  const text = parts.slice(0, at).join('');
  // "— #self" is a name, not a dash with a theme.
  if (at === parts.length || !/[\p{L}\p{N}]/u.test(text) || isTagLine(line)) return { text: line, tags: [] };
  return { text, tags: tagsIn(parts.slice(at).join('')) };
}

// ---------------------------------------------------------------
// Labels: "Themes: path, method"
// ---------------------------------------------------------------

export type LabelKey =
  | 'title'
  | 'who'
  | 'also'
  | 'from'
  | 'themes'
  | 'date'
  | 'original'
  | 'reflection'
  | 'links'
  | 'star'
  | 'shareable'
  | 'text'
  | 'number'
  | 'other';

/**
 * Our own words, and those that other people and programs use. The borrowed
 * ones are also how sentences begin ("Note: buy less, choose well.").
 */
const LABELS: Array<{ key: LabelKey; names: string; borrowed?: true; source?: true }> = [
  { key: 'title', names: 'title|العنوان' },
  { key: 'who', names: 'who|authors?|said by|القائل|المؤلف|الكاتب' },
  { key: 'who', names: 'speaker|by|بقلم', borrowed: true },
  { key: 'who', names: 'sources?', borrowed: true, source: true },
  { key: 'also', names: 'also', borrowed: true },
  { key: 'from', names: 'from' },
  { key: 'from', names: 'books?|references?|work|full title|الكتاب|من كتاب|المصدر|المرجع', borrowed: true },
  { key: 'themes', names: 'themes?|tags?|topics?|keywords?|المواضيع|الموضوع|الوسوم' },
  { key: 'date', names: 'date|التاريخ' },
  { key: 'original', names: 'original|الأصل' },
  { key: 'reflection', names: 'reflections?|my notes?|my thoughts?|تأمل' },
  { key: 'reflection', names: 'notes?|thoughts?|comments?|ملاحظة|ملاحظات|خاطرة|تعليق', borrowed: true },
  { key: 'links', names: 'see also' },
  { key: 'star', names: 'important|star(?:red)?' },
  { key: 'shareable', names: 'shareable' },
  { key: 'text', names: 'text|quote|quotation|النص|الاقتباس|المقولة' },
  { key: 'number', names: 'number|الرقم' },
  { key: 'other', names: 'category|url|link|pages?|location|chapter|الصفحة|صفحة|الفصل', borrowed: true },
];
const LABEL_LINES = LABELS.map(({ key, names, borrowed, source }) => ({
  key,
  borrowed,
  source,
  pattern: new RegExp(
    `^\\s*(?:[-*•●◦○▪‣·+]\\s+)?[*_]*(?:${names})(?:\\s*\\(([^)]*)\\))?[*_]*\\s*[:：][*_]*(?:\\s+(.*)|\\s*)$`,
    'i',
  ),
}));

export interface Label {
  key: LabelKey;
  value: string;
  /** "latin" in "Original (latin): …" */
  detail?: string;
  /** Not our word: "Note:" and "Work:" also begin sentences. */
  borrowed?: boolean;
  /** "Source:" is somebody, or the book beside an "Author:". */
  source?: boolean;
}

export function readLabel(written: string): Label | null {
  if (!/[:：]/.test(written)) return null;
  // "*Theme: control*", the whole line in italics
  const line = written.replace(/^(\s*(?:[-*•]\s+)?)([*_]{1,3})([^*_]+)\2\s*$/, '$1$3');
  for (const { key, borrowed, source, pattern } of LABEL_LINES) {
    const m = pattern.exec(line);
    if (!m) continue;
    const value = (m[2] ?? '').trim();
    const detail = m[1]?.trim();
    // "Important: call the bank." is a sentence, and so is "Note (to Karim): …".
    if ((key === 'star' || key === 'shareable') && value && !isYes(value) && !isNo(value)) return null;
    if (detail && key !== 'original' && !/^s$/i.test(detail)) return null;
    // "Number: 42 is the answer."
    if (key === 'number' && value && !/^#?\s?\S*[\d٠-٩]\S*$/.test(value)) return null;
    return { key, value, ...(detail ? { detail } : {}), ...(borrowed ? { borrowed } : {}), ...(source ? { source } : {}) };
  }
  return null;
}

/** "Source: Walden" names a book: one the year knows, or one beside the name of its author. An address is never somebody. */
export const isBookSource = (label: Label, named: boolean, isKnown?: (name: string) => boolean, isWork?: (title: string) => boolean): boolean =>
  !!label.source && !isKnown?.(label.value) && (named || /^(?:https?:\/\/|www\.)\S+$/i.test(label.value) || !!isWork?.(label.value));

export const isYes = (s: string) => /^(yes|true|y|1|x|★|⭐|starred|shareable|نعم)$/i.test(s.trim());
const isNo = (s: string) => /^(no|false|n|0|private|لا)$/i.test(s.trim());

// ---------------------------------------------------------------
// Lists of names: `path, "fear, trembling"`
// ---------------------------------------------------------------

export interface Item {
  text: string;
  /** It stood in quotation marks: take it as it is. */
  quoted: boolean;
}

/** Splits at any of these signs, except inside quotation marks that wrap a whole item. */
export function splitMarked(text: string, signs: string): Item[] {
  const out: Item[] = [];
  const at = new RegExp(`[${signs}]`);
  const wrapped = new RegExp(`^"((?:[^"]|"")*)"\\s*(?:[${signs}]|$)`);
  let rest = text.trim();
  while (rest) {
    const quoted = wrapped.exec(rest);
    if (quoted) {
      out.push({ text: quoted[1].replace(/""/g, '"').trim(), quoted: true });
      rest = rest.slice(quoted[0].length).trim();
      continue;
    }
    const stop = rest.search(at);
    out.push({ text: (stop < 0 ? rest : rest.slice(0, stop)).trim(), quoted: false });
    rest = stop < 0 ? '' : rest.slice(stop + 1).trim();
  }
  return out.filter((x) => x.text);
}

export const splitItems = (text: string, signs: string): string[] => splitMarked(text, signs).map((x) => x.text);

/** Themes as people write them after a label: with commas, semicolons or hash signs. */
export function splitThemes(text: string): string[] {
  // "_fear, trembling_, _path_", as our readable file writes them.
  if (/^(?:_[^_]+_\s*(?:[,،]\s*|$))+$/.test(text.trim())) return [...text.matchAll(/_([^_]+)_/g)].map((m) => m[1].trim());
  const signs = /[,،;؛]/.test(text) ? ',،;؛' : /\s[|/]\s/.test(text) ? '|/' : ',';
  return splitMarked(text, signs).flatMap(({ text: item, quoted }) => {
    if (quoted) return [item];
    return item
      .replace(/\s#(?=\p{L})/gu, '\n#')
      .split('\n')
      .map((t) => unmark(unlink(t)).replace(/^#(?=\p{L})/u, '').replace(/^_|_$|\.$/g, '').trim())
      .filter(Boolean);
  });
}
