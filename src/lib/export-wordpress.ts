import type { CommonplaceYear, Lesson, Reference, Theme } from '../types/commonplace';
import { dirOf, runsOtherwise } from './arabic';
import { MONTHS_LONG, dateParts } from './dates';
import { sourcesOfTheWhole, splitSynthesis } from './fragments';
import { yearFor, type Scope } from './scope';

/**
 * The year as blocks of the WordPress editor, to paste into a page or a post.
 * Only blocks and settings every WordPress has, and no styles of its own: the
 * free plan of WordPress.com strips those, and the site's theme is the better
 * judge. Each lesson is one group, so it can be moved or deleted whole there.
 */
export interface WordPressOptions {
  scope: Scope;
  includeSummary: boolean;
  includeReflections: boolean;
  /** Number, date and themes, in small type under each lesson. */
  includeDetails: boolean;
  /** Headings by theme instead of one run by number. */
  byTheme: boolean;
}

export const DEFAULT_WORDPRESS_OPTIONS: WordPressOptions = {
  scope: 'all',
  includeSummary: true,
  includeReflections: true,
  includeDetails: true,
  byTheme: false,
};

/** For the title field, which pasting cannot fill. */
export const bookTitle = (data: CommonplaceYear): string =>
  `The Commonplace Book of ${data.year}${data.theme ? ` — ${data.theme}` : ''}`;

export function toWordPress(whole: CommonplaceYear, options: WordPressOptions = DEFAULT_WORDPRESS_OPTIONS): string {
  const data = yearFor(whole, options.scope, options.includeSummary);
  const lessons = data.lessons.filter((l) => l.body.trim() || l.title || l.originalText || (options.includeReflections && l.reflection));
  const out: string[] = [];
  if (data.summary?.trim()) out.push(...paragraphs(data.summary));
  const run = (list: Lesson[]) =>
    list.forEach((l, i) => {
      if (i > 0) out.push(DOTS);
      out.push(lessonGroup(l, data, options));
    });
  if (!options.byTheme) {
    if (out.length > 0 && lessons.length > 0) out.push(DOTS);
    run(lessons);
    return `${out.join('\n\n')}\n`;
  }
  // Each lesson once, under the first of its themes.
  const of = (theme: Theme) => lessons.filter((l) => l.themeIds[0] === theme.id);
  const known = new Set(data.themes.map((t) => t.id));
  for (const theme of data.themes) {
    const list = of(theme);
    if (list.length === 0) continue;
    out.push(heading(theme.name, 2));
    run(list);
  }
  const rest = lessons.filter((l) => !known.has(l.themeIds[0]));
  if (rest.length > 0) {
    if (rest.length < lessons.length) out.push(heading('Other lessons', 2));
    run(rest);
  }
  return `${out.join('\n\n')}\n`;
}

/* -------- A lesson -------- */

function lessonGroup(l: Lesson, data: CommonplaceYear, options: WordPressOptions): string {
  const inner: string[] = [];
  if (l.title) inner.push(heading(l.title, 3));
  inner.push(...quotes(l, data));
  if (options.includeReflections && l.reflection) inner.push(...paragraphs(l.reflection));
  if (options.includeDetails) {
    const themes = l.themeIds.map((id) => data.themes.find((t) => t.id === id)?.name).filter((n) => !!n);
    const details = [l.number, l.date ? dateText(l.date, data.year) : '', themes.map((n) => apart(escape(n!))).join(', ')].filter(Boolean);
    const rtl = dirOf(l.body || l.originalText || l.title || l.reflection || '') === 'rtl';
    inner.push(
      block('paragraph', { ...(rtl ? { align: 'right' } : {}), fontSize: 'small' }, `<p class="${rtl ? 'has-text-align-right ' : ''}has-small-font-size">${details.join(' · ')}</p>`),
    );
  }
  return block(
    'group',
    { metadata: { name: [l.number, l.title].filter(Boolean).join(' ') }, layout: { type: 'default' } },
    `<div class="wp-block-group">${inner.join('\n\n')}</div>`,
  );
}

/** One quote block for each quote of the lesson, credited to whoever said it. */
function quotes(l: Lesson, data: CommonplaceYear): string[] {
  const parts = splitSynthesis(l.body);
  const nameOf = (id: string) => data.sources.find((s) => s.id === id)?.name;
  const works = l.referenceIds.map((id) => data.references.find((r) => r.id === id)).filter((r): r is Reference => !!r);
  const placed = new Set<string>();
  const slots = parts.map((_, i) => l.bodyAttributions?.[i] ?? []);
  const several = slots.some((s) => s.length > 0);
  if (!several && slots.length > 0) slots[slots.length - 1] = l.sourceIds;

  const blocks = parts.map((text, i) => {
    const names = slots[i].map(nameOf).filter((n): n is string => !!n);
    // A book goes with its author; where there is one quote, all books go with it.
    const own = works.filter((w) => !placed.has(w.id) && (parts.length === 1 || (!!w.author && names.includes(w.author)) || (!several && i === parts.length - 1)));
    own.forEach((w) => placed.add(w.id));
    const original = i === 0 && l.originalText ? originalParagraphs(l.originalText) : [];
    return quote([...original, ...paragraphs(text)], names, own.map((w) => w.title), dirOf(text) === 'rtl');
  });
  if (blocks.length === 0 && l.originalText) {
    const names = l.sourceIds.map(nameOf).filter((n): n is string => !!n);
    works.forEach((w) => placed.add(w.id));
    blocks.push(quote(originalParagraphs(l.originalText), names, works.map((w) => w.title), dirOf(l.originalText) === 'rtl'));
  }
  // What belongs to the lesson and to none of its quotes.
  const left = works.filter((w) => !placed.has(w.id)).map((w) => `<em>${apart(escape(w.title))}</em>`);
  const also = several ? sourcesOfTheWhole(l).map(nameOf).filter((n): n is string => !!n) : [];
  const rest = [left.length > 0 ? `From ${left.join(' · ')}` : '', also.length > 0 ? `Also ${also.map((n) => apart(escape(n))).join(', ')}` : ''].filter(Boolean);
  if (rest.length > 0) blocks.push(paragraph(rest.join('. '), false));
  return blocks;
}

function quote(inner: string[], names: string[], works: string[], rtl: boolean): string {
  // The credit runs with the quote, unless every word of it is Arabic.
  const arabic = rtl || [...names, ...works].every((w) => dirOf(w) === 'rtl');
  const comma = arabic ? '، ' : ', ';
  const word = (w: string) => apart(escape(w), arabic ? 'rtl' : 'ltr');
  const credit = [names.map(word).join(' / '), works.map((w) => `<em>${word(w)}</em>`).join(comma)].filter(Boolean).join(comma);
  // No dash in front: many themes put one there themselves.
  const cite = credit ? `<cite>${arabic ? `<span dir="rtl">${credit}</span>` : credit}</cite>` : '';
  return block(
    'quote',
    rtl ? { textAlign: 'right' } : {},
    `<blockquote class="wp-block-quote${rtl ? ' has-text-align-right' : ''}">${inner.join('\n\n')}${cite}</blockquote>`,
  );
}

/* -------- Blocks, written exactly as the WordPress editor writes them -------- */

const DOTS = `<!-- wp:separator {"className":"is-style-dots"} -->
<hr class="wp-block-separator has-alpha-channel-opacity is-style-dots"/>
<!-- /wp:separator -->`;

function block(name: string, attrs: Record<string, unknown>, html: string): string {
  const json = Object.keys(attrs).length > 0 ? ` ${attributes(attrs)}` : '';
  return `<!-- wp:${name}${json} -->\n${html}\n<!-- /wp:${name} -->`;
}

/** The editor keeps these out of its comments, where they could end one early. */
function attributes(attrs: Record<string, unknown>): string {
  return JSON.stringify(attrs)
    .replace(/\\\\/g, unicode('\\'))
    .replace(/--/g, unicode('-').repeat(2))
    .replace(/[<>&]/g, unicode)
    .replace(/\\"/g, unicode('"'));
}
const unicode = (c: string) => `${String.fromCharCode(92)}u${c.charCodeAt(0).toString(16).padStart(4, '0')}`;

function heading(text: string, level: 2 | 3): string {
  const rtl = dirOf(text) === 'rtl';
  return block(
    'heading',
    { ...(rtl ? { textAlign: 'right' } : {}), ...(level === 2 ? {} : { level }) },
    `<h${level} class="wp-block-heading${rtl ? ' has-text-align-right' : ''}">${sided(inline(text), text)}</h${level}>`,
  );
}

function paragraph(html: string, rtl: boolean): string {
  return rtl
    ? block('paragraph', { align: 'right', direction: 'rtl' }, `<p class="has-text-align-right" dir="rtl">${html}</p>`)
    : block('paragraph', {}, `<p>${html}</p>`);
}

/** An empty line starts a new paragraph; other line ends are kept, as in verse. */
const pieces = (text: string) => text.split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean);
const paragraphs = (text: string) => pieces(text).map((t) => paragraph(inline(t), dirOf(t) === 'rtl'));
const originalParagraphs = (text: string) => pieces(text).map((t) => paragraph(`<em>${inline(t)}</em>`, dirOf(t) === 'rtl'));

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = (text: string) => escape(text).replace(/\s*\n\s*/g, '<br>');
/** Blocks with no direction of their own (headings, credits) carry it on the words. */
const sided = (html: string, text: string) => (dirOf(text) === 'rtl' ? `<span dir="rtl">${html}</span>` : html);
/** A name in the other direction, inside a line: it keeps to itself, down to the dot at its end. */
const apart = (html: string, line: 'rtl' | 'ltr' = 'ltr') => (runsOtherwise(html, line) ? `<span dir="${dirOf(html)}">${html}</span>` : html);

function dateText(iso: string, year: number): string {
  const d = dateParts(iso);
  return `${d.day} ${MONTHS_LONG[d.month]}${d.year === year ? '' : ` ${d.year}`}`;
}
