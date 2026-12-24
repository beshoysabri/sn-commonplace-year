import type { ISODate } from '../../types/commonplace';
import type { Line } from './types';

/** Line ends of every kind, invisible marks and odd spaces, as copied text brings them. */
export function cleanLines(raw: string): Line[] {
  return normalizeBreaks(raw)
    .replace(/[\u{a0}\u{2007}\u{202f}]/gu, ' ')
    .replace(
      /[\u{ad}\u{61c}\u{200b}\u{200e}\u{200f}\u{202a}-\u{202e}\u{2060}\u{2066}-\u{2069}\u{feff}]/gu,
      '',
    )
    .split('\n')
    .map((s, n) => ({ s: s.replace(/\s+$/, ''), n }));
}

export function normalizeBreaks(raw: string): string {
  return raw.replace(/\r\n?|[\v\f\u{85}\u{2028}\u{2029}]/gu, '\n');
}

export const words = (s: string): string[] => s.trim().split(/\s+/).filter(Boolean);

/** Markdown's bold and italics, taken off. */
export function unmark(s: string): string {
  return s
    .replace(/\*\*|__/g, '')
    .replace(/(^|[\s(,])[*_]([^*_]+)[*_](?=$|[\s),.;:])/g, '$1$2');
}

/** Ends like a sentence. */
export const SENTENCE_END = /[.!?…؟]["”»)]*$/;
export const OPENS_QUOTE = /^["“„«]/;

/** A dash as people type it in front of a name. */
export const DASH = '(?:[—―–]+|--+|[-~ـ])';

/** Arabic digits and punctuation in names, labels, dates and numbers. */
export function western(s: string): string {
  return s
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - '٠'.charCodeAt(0)))
    .replace(/،/g, ',')
    .replace(/؛/g, ';')
    .replace(/؟/g, '?');
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

function month(name: string): number {
  const at = MONTHS.indexOf(name.slice(0, 3).toLowerCase());
  return at >= 0 ? at + 1 : MONTHS_AR.indexOf(name.replace('ابريل', 'أبريل')) + 1;
}

function iso(y: number, m: number, d: number): ISODate | null {
  const date = new Date(y, m - 1, d);
  if (m < 1 || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  const two = (n: number) => String(n).padStart(2, '0');
  return `${y}-${two(m)}-${two(d)}`;
}

/**
 * A text that is nothing but a date: "12 Mar", "March 12, 2024", "5/4/2024"
 * (day first), "2024-02-29". With `loose`, "12 3" too, for a date field.
 */
export function readDate(text: string, year: number, loose = false): ISODate | null {
  const t = western(unmark(text)).replace(/^_|_$/g, '').trim();
  const full = (y: string | undefined) => (y ? (y.length === 2 ? 2000 + Number(y) : Number(y)) : year);
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (m) return iso(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})[/.](\d{1,2})(?:[/.](\d{4}|\d{2}))?$/.exec(t);
  if (!m && loose) m = /^(\d{1,2})[\s-](\d{1,2})(?:[\s-](\d{4}|\d{2}))?$/.exec(t);
  if (m) return iso(full(m[3]), Number(m[2]), Number(m[1]));
  m = /^(\d{1,2})(?:st|nd|rd|th)?\s*([\p{L}]{3,9})\.?,?(?:\s+(\d{4}))?$/iu.exec(t);
  if (m && month(m[2])) return iso(full(m[3]), month(m[2]), Number(m[1]));
  m = /^([\p{L}]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?(?:\s+(\d{4}))?$/iu.exec(t);
  if (m && month(m[1])) return iso(full(m[3]), month(m[1]), Number(m[2]));
  return null;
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
  | 'other';

/** Our own word first, then the words other people and programs use. */
const LABELS: Array<[LabelKey, string]> = [
  ['title', 'title'],
  ['who', 'who|authors?|sources?|said by'],
  ['also', 'also'],
  ['from', 'from|books?|references?|work|full title'],
  ['themes', 'themes?|tags?'],
  ['date', 'date'],
  ['original', 'original'],
  ['reflection', 'reflections?|notes?|my notes?|thoughts?|my thoughts?'],
  ['links', 'see also'],
  ['star', 'important|star(?:red)?'],
  ['shareable', 'shareable'],
  ['other', 'category|url|link'],
];
const LABEL_LINES = LABELS.map(
  ([key, names]) =>
    [key, new RegExp(`^[*_]*(?:${names})(?:\\s*\\(([^)]*)\\))?[*_]*\\s*:[*_]*(?:\\s+(.*)|\\s*)$`, 'i')] as const,
);

export interface Label {
  key: LabelKey;
  value: string;
  /** "latin" in "Original (latin): …" */
  detail?: string;
}

export function readLabel(line: string): Label | null {
  for (const [key, pattern] of LABEL_LINES) {
    const m = pattern.exec(line);
    if (m) return { key, value: (m[2] ?? '').trim(), ...(m[1] ? { detail: m[1].trim() } : {}) };
  }
  return null;
}

export const isYes = (s: string) => /^(yes|true|y|1|x|★|⭐|starred|shareable|نعم)$/i.test(s.trim());

// ---------------------------------------------------------------
// Lists of names: `path, "fear, trembling"`
// ---------------------------------------------------------------

export interface Item {
  text: string;
  /** It stood in quotation marks: take it as it is. */
  quoted: boolean;
}

/** Splits at a sign, except inside quotation marks that wrap a whole item. */
export function splitMarked(text: string, sign: ',' | ';'): Item[] {
  const out: Item[] = [];
  let rest = text.trim();
  while (rest) {
    const quoted = new RegExp(`^"((?:[^"]|"")*)"\\s*(?:${sign}|$)`).exec(rest);
    if (quoted) {
      out.push({ text: quoted[1].replace(/""/g, '"').trim(), quoted: true });
      rest = rest.slice(quoted[0].length).trim();
      continue;
    }
    const at = rest.indexOf(sign);
    out.push({ text: (at < 0 ? rest : rest.slice(0, at)).trim(), quoted: false });
    rest = at < 0 ? '' : rest.slice(at + 1).trim();
  }
  return out.filter((x) => x.text);
}

export const splitItems = (text: string, sign: ',' | ';'): string[] => splitMarked(text, sign).map((x) => x.text);
