import jsPDF from 'jspdf';
import type { CommonplaceYear, Lesson } from '../types/commonplace';
import { dirOf, hasArabic, runsOtherwise } from './arabic';
import { sourcesOfTheWhole, splitSynthesis } from './fragments';
import { scopeSuffix, yearFor, type Scope } from './scope';

export interface PdfExportOptions {
  scope: Scope | 'by-theme' | 'by-source';
  includeReflections: boolean;
  includeSummary: boolean;
  includeIndexes: boolean;
  paperSize: 'a5' | 'letter';
  /** Optional personal dedication printed on the title page. */
  dedication?: string;
}

export const DEFAULT_PDF_OPTIONS: PdfExportOptions = {
  scope: 'all',
  includeReflections: true,
  includeSummary: true,
  includeIndexes: true,
  paperSize: 'a5',
};

// Page layout constants (in mm).
const MARGIN = { top: 18, right: 16, bottom: 20, left: 20 } as const;
const LINE = { body: 4.8, gap: 2, section: 8 } as const;
const FONT = {
  body: 10,
  title: 20,
  subtitle: 12,
  chapter: 16,
  meta: 8,
} as const;

/** How a piece of text is set. */
interface Type {
  family: 'times' | 'helvetica';
  style: 'normal' | 'bold' | 'italic';
  size: number;
  grey: number;
}

interface RenderContext {
  doc: jsPDF;
  y: number;
  pageWidth: number;
  pageHeight: number;
  bodyWidth: number;
  type: Type;
}

export async function exportPdf(
  data: CommonplaceYear,
  options: PdfExportOptions = DEFAULT_PDF_OPTIONS,
) {
  const doc = await makePdf(data, options);
  const { scope } = options;
  doc.save(`commonplace-${data.year}${scope === 'by-theme' || scope === 'by-source' ? '' : scopeSuffix(scope)}.pdf`);
}

export async function makePdf(whole: CommonplaceYear, options: PdfExportOptions): Promise<jsPDF> {
  const { scope } = options;
  const data = yearFor(whole, scope === 'by-theme' || scope === 'by-source' ? 'all' : scope, options.includeSummary);
  await loadArabic(data);
  const scoped = inOrder(data, scope);
  const doc = new jsPDF({
    unit: 'mm',
    format: options.paperSize === 'letter' ? 'letter' : 'a5',
    orientation: 'portrait',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const bodyWidth = pageWidth - MARGIN.left - MARGIN.right;

  const ctx: RenderContext = {
    doc,
    y: MARGIN.top,
    pageWidth,
    pageHeight,
    bodyWidth,
    type: { family: 'times', style: 'normal', size: FONT.body, grey: 30 },
  };

  // --- Front matter ---
  renderTitlePage(ctx, data, options, scoped.length);
  if (data.summary) {
    newPage(ctx);
    renderSummary(ctx, data);
  }

  // --- Body ---
  newPage(ctx);
  for (const lesson of scoped) {
    renderLesson(ctx, lesson, data, options);
  }

  // --- Back matter ---
  if (options.includeIndexes) {
    renderIndexes(ctx, data, scoped, scope !== 'important');
  }
  return doc;
}

function inOrder(
  data: CommonplaceYear,
  scope: PdfExportOptions['scope'],
): Lesson[] {
  switch (scope) {
    case 'by-theme':
      return [...data.lessons].sort((a, b) => {
        const aTheme = data.themes.find((t) => t.id === a.themeIds[0])?.name ?? '';
        const bTheme = data.themes.find((t) => t.id === b.themeIds[0])?.name ?? '';
        return aTheme.localeCompare(bTheme);
      });
    case 'by-source':
      return [...data.lessons].sort((a, b) => {
        const aSource = data.sources.find((s) => s.id === a.sourceIds[0])?.name ?? '';
        const bSource = data.sources.find((s) => s.id === b.sourceIds[0])?.name ?? '';
        return aSource.localeCompare(bSource);
      });
    default:
      return data.lessons;
  }
}

function newPage(ctx: RenderContext) {
  ctx.doc.addPage();
  ctx.y = MARGIN.top;
}

function ensureRoom(ctx: RenderContext, needed: number) {
  if (ctx.y + needed > ctx.pageHeight - MARGIN.bottom) newPage(ctx);
}

/* -------- Text --------
 * The fonts every PDF reader has know Western European letters only. Text with
 * any other letter in it (Arabic, Greek, Chinese) is drawn by the browser, in
 * the editor's own Arabic face, joined, vowelled and ordered as on screen, and
 * goes into the page as a sharp picture, line by line.
 */

const WESTERN = /^[\n\r\t\u0020-\u007E\u00A0-\u00FF€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]*$/;
/** 400 dots to the inch: sharp in print and on screen, and half the file of 600. */
const DOTS = 400 / 25.4;
const MM = 25.4 / 72;
const LATIN = { times: '"Times New Roman", Times, serif', helvetica: 'Helvetica, Arial, sans-serif' } as const;

/** Each paragraph runs its own way, as on the screen. */
interface Line {
  text: string;
  rtl: boolean;
}
interface Passage {
  lines: Line[];
  pen: CanvasRenderingContext2D | null;
}

function setType(ctx: RenderContext, family: Type['family'], style: Type['style'], size: number, grey: number) {
  ctx.type = { family, style, size, grey };
  ctx.doc.setFont(family, style);
  ctx.doc.setFontSize(size);
  ctx.doc.setTextColor(grey);
}

/** A canvas set like the page, or nothing where there is none (tests). */
function penFor(type: Type): CanvasRenderingContext2D | null {
  const pen = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  if (pen) pen.font = fontOf(type);
  return pen;
}

const fontOf = (t: Type) =>
  `${t.style === 'italic' ? 'italic' : 'normal'} ${t.style === 'bold' ? 700 : 400} ${(t.size * MM * DOTS).toFixed(1)}px "Commonplace Arabic", ${LATIN[t.family]}`;

async function loadArabic(data: CommonplaceYear) {
  if (typeof document === 'undefined' || !document.fonts || !hasArabic(JSON.stringify(data))) return;
  const faces = ['normal 400', 'normal 700', 'italic 400'].map((f) => document.fonts.load(`${f} 40px "Commonplace Arabic"`, 'أ'));
  await Promise.allSettled(faces);
}

/** Text broken into lines of the current type, no wider than `width`. */
function passage(ctx: RenderContext, text: string, width: number): Passage {
  const pen = WESTERN.test(text) ? null : penFor(ctx.type);
  if (!pen) return { lines: (ctx.doc.splitTextToSize(text, width) as string[]).map((t) => ({ text: t, rtl: dirOf(t) === 'rtl' })), pen };
  const limit = width * DOTS;
  const lines: Line[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    const rtl = dirOf(paragraph) === 'rtl';
    let line = '';
    // Between words; and anywhere in a word that is wider than the page, which is how Chinese breaks.
    for (const word of paragraph.split(/\s+/).flatMap((w) => (pen.measureText(w).width > limit ? [...` ${w}`] : [` ${w}`]))) {
      const longer = line ? line + word : word.trim();
      if (line && pen.measureText(longer).width > limit) {
        lines.push({ text: line, rtl });
        line = word.trim();
      } else line = longer;
    }
    lines.push({ text: line, rtl });
  }
  return { lines, pen };
}

/** One line with its baseline at `y`: starting, centred or ending at `x`. */
function put(ctx: RenderContext, p: Passage, { text: line, rtl }: Line, x: number, align: 'left' | 'center' | 'right' = 'left', y = ctx.y) {
  if (!p.pen) {
    ctx.doc.text(line, x, y, { align });
    return;
  }
  if (!line) return;
  const { grey, size } = ctx.type;
  const em = size * MM * DOTS;
  const pad = Math.ceil(em * 0.15);
  const canvas = p.pen.canvas;
  canvas.width = Math.ceil(p.pen.measureText(line).width) + pad * 2;
  canvas.height = Math.ceil(em * 1.75);
  // A canvas forgets its settings when its size is set.
  const pen = p.pen;
  pen.font = fontOf(ctx.type);
  pen.fillStyle = `rgb(${grey}, ${grey}, ${grey})`;
  pen.direction = rtl ? 'rtl' : 'ltr';
  pen.textAlign = 'left';
  pen.fillText(line, pad, em * 1.2);
  const w = canvas.width / DOTS;
  const edge = pad / DOTS;
  const left = align === 'left' ? x - edge : align === 'right' ? x - w + edge : x - w / 2;
  ctx.doc.addImage(canvas.toDataURL('image/png'), 'PNG', left, y - (em * 1.2) / DOTS, w, canvas.height / DOTS, undefined, 'FAST');
}

const VOWELS = /[\u{64B}-\u{652}\u{670}]/u;

/** From line to line. Arabic letters reach higher and lower, and vowel marks above and below them. */
const stepOf = (ctx: RenderContext, text: string, step: number): number =>
  hasArabic(text) ? Math.max(step, ctx.type.size * MM * (VOWELS.test(text) ? 1.75 : 1.5)) : step;

/**
 * Lines one under the other from the side the text starts, over as many pages
 * as it takes. The last two stay with what stands `below` them: a name alone at
 * the head of a page belongs to nobody.
 */
function write(ctx: RenderContext, text: string, least: number, room = least, below = 0) {
  const p = passage(ctx, text, ctx.bodyWidth);
  const step = stepOf(ctx, text, least);
  p.lines.forEach((line, i) => {
    const left = p.lines.length - i;
    ensureRoom(ctx, Math.max(room, step - 1, below > 0 && left <= 2 ? left * step + below : 0));
    if (line.rtl) put(ctx, p, line, ctx.pageWidth - MARGIN.right, 'right');
    else put(ctx, p, line, MARGIN.left);
    ctx.y += step;
  });
}

/** A name inside a line of another script keeps to itself, so that what follows does not move into it. */
const apart = (name: string, line: 'rtl' | 'ltr' = 'ltr') => (runsOtherwise(name, line) ? `\u{2068}${name}\u{2069}` : name);

function renderTitlePage(
  ctx: RenderContext,
  data: CommonplaceYear,
  options: PdfExportOptions,
  count: number,
) {
  const { doc, pageWidth, pageHeight } = ctx;
  const middle = pageWidth / 2;
  setType(ctx, 'times', 'italic', FONT.subtitle, 90);
  doc.text('The Commonplace Book of', middle, pageHeight / 2 - 30, { align: 'center' });

  setType(ctx, 'times', 'bold', FONT.title + 20, 30);
  doc.text(String(data.year), middle, pageHeight / 2, { align: 'center' });

  if (data.theme) {
    setType(ctx, 'times', 'normal', FONT.subtitle, 100);
    const p = passage(ctx, data.theme, ctx.bodyWidth);
    p.lines.forEach((line, i) => put(ctx, p, line, middle, 'center', pageHeight / 2 + 12 + i * 6));
  }

  if (options.dedication) {
    setType(ctx, 'times', 'italic', FONT.meta + 2, 120);
    const p = passage(ctx, options.dedication, ctx.bodyWidth * 0.7);
    p.lines.forEach((line, i) => put(ctx, p, line, middle, 'center', pageHeight - 40 + i * 4.2));
  }

  setType(ctx, 'times', 'normal', FONT.meta, 150);
  doc.text(`${count} lesson${count === 1 ? '' : 's'}`, middle, pageHeight - 20, { align: 'center' });
}

function heading(ctx: RenderContext, text: string) {
  setType(ctx, 'times', 'bold', FONT.chapter, 30);
  ctx.doc.text(text, MARGIN.left, ctx.y);
  ctx.y += 10;
}

function renderSummary(ctx: RenderContext, data: CommonplaceYear) {
  heading(ctx, 'Foreword');
  setType(ctx, 'times', 'normal', FONT.body + 1, 40);
  write(ctx, data.summary ?? '', LINE.body + 1, LINE.body);
}

/** About how much of the page a lesson takes. */
function heightOf(ctx: RenderContext, lesson: Lesson, data: CommonplaceYear, options: PdfExportOptions): number {
  const lines = (style: Type['style'], size: number, text: string, step: number, width = ctx.bodyWidth) => {
    setType(ctx, 'times', style, size, 0);
    return passage(ctx, text, width).lines.length * stepOf(ctx, text, step);
  };
  let height = 6;
  if (lesson.title) height += lines('bold', FONT.body + 4, lesson.title, 6) + 1;
  if (lesson.originalText) height += lines('italic', FONT.body + 2, lesson.originalText, 5.5, ctx.bodyWidth * 0.85) + 6;
  splitSynthesis(lesson.body).forEach((frag, i) => {
    const names = (lesson.bodyAttributions?.[i] ?? []).map((id) => data.sources.find((s) => s.id === id)?.name ?? '');
    height += lines('normal', FONT.body + 1, `${frag}  — ${names.join(', ')}`, LINE.body + 0.5) + (i ? 6.5 : 0);
  });
  if (lesson.sourceIds.length > 0) height += 5;
  if (options.includeReflections && lesson.reflection) height += lines('normal', FONT.body, lesson.reflection, LINE.body - 0.5, ctx.bodyWidth - 8) + 14;
  return height;
}

function renderLesson(
  ctx: RenderContext,
  lesson: Lesson,
  data: CommonplaceYear,
  options: PdfExportOptions,
) {
  const { doc } = ctx;
  const middle = ctx.pageWidth / 2;
  const foot = ctx.pageHeight - MARGIN.bottom;
  const height = heightOf(ctx, lesson, data, options);
  // A lesson that fits on half a page is not torn over two, and none begins at the very foot.
  const torn = ctx.y + height > foot && height < (foot - MARGIN.top) / 2;
  if (torn || ctx.y > foot - 20) newPage(ctx);

  // Running header / number
  setType(ctx, 'helvetica', 'normal', FONT.meta, 130);
  doc.text(lesson.number, MARGIN.left, ctx.y);
  ctx.y += 6;

  if (lesson.title) {
    ensureRoom(ctx, 10);
    setType(ctx, 'times', 'bold', FONT.body + 4, 20);
    write(ctx, lesson.title, 6);
    ctx.y += 1;
  }

  if (lesson.originalText) {
    ensureRoom(ctx, 10);
    setType(ctx, 'times', 'italic', FONT.body + 2, 50);
    const p = passage(ctx, lesson.originalText, ctx.bodyWidth * 0.85);
    const step = stepOf(ctx, lesson.originalText, 5.5);
    for (const line of p.lines) {
      ensureRoom(ctx, 6);
      put(ctx, p, line, middle, 'center');
      ctx.y += step;
    }
    if (lesson.originalLanguage) {
      setType(ctx, 'helvetica', 'normal', FONT.meta - 1, 140);
      const name = passage(ctx, lesson.originalLanguage.toUpperCase(), ctx.bodyWidth);
      put(ctx, name, name.lines[0], middle, 'center');
      ctx.y += 4;
    }
    ctx.y += 2;
  }

  // Body fragments
  const fragments = splitSynthesis(lesson.body);
  const sourceById = new Map(data.sources.map((s) => [s.id, s]));
  const namesOf = (ids: readonly string[], line?: string) => {
    const names = ids.map((id) => sourceById.get(id)?.name).filter((n): n is string => !!n);
    return names.map((n) => apart(n, dirOf(line ?? names[0])));
  };
  // Whoever is not credited with a quote of their own
  const hasPerFragment = !!lesson.bodyAttributions?.some((ids) => ids.length > 0);
  const names = namesOf(sourcesOfTheWhole(lesson));
  setType(ctx, 'times', 'normal', FONT.body + 1, 30);
  fragments.forEach((frag, i) => {
    const own = namesOf(lesson.bodyAttributions?.[i] ?? [], frag);
    const below = names.length > 0 && i === fragments.length - 1 ? LINE.body + 1 : 0;
    write(ctx, own.length ? `${frag}  — ${own.join(', ')}` : frag, LINE.body + 0.5, LINE.body, below);
    if (i < fragments.length - 1) {
      ctx.y += 1;
      doc.setDrawColor(180);
      doc.line(middle - 8, ctx.y, middle + 8, ctx.y);
      ctx.y += 5.5;
    }
  });

  if (names.length > 0) {
    ctx.y += 1;
    ensureRoom(ctx, LINE.body);
    setType(ctx, 'times', 'italic', FONT.body, 100);
    const p = passage(ctx, `${hasPerFragment ? 'also' : '—'} ${names.join(' / ')}`, ctx.bodyWidth);
    for (const line of p.lines) {
      put(ctx, p, line, ctx.pageWidth - MARGIN.right, 'right');
      ctx.y += 4;
    }
  }

  if (options.includeReflections && lesson.reflection) renderReflection(ctx, lesson.reflection);

  ctx.y += LINE.section;
}

/** A tinted box; a long one goes on in a second box on the next page. */
function renderReflection(ctx: RenderContext, text: string) {
  const { doc } = ctx;
  const left = MARGIN.left;
  const right = ctx.pageWidth - MARGIN.right;
  const set = () => setType(ctx, 'times', 'normal', FONT.body, 40);
  set();
  const step = stepOf(ctx, text, LINE.body - 0.5);
  const p = passage(ctx, text, ctx.bodyWidth - 8);
  ctx.y += 3;
  let at = 0;
  let first = true;
  while (at < p.lines.length) {
    const head = first ? 8 : 4;
    const rest = p.lines.length - at;
    let fits = Math.floor((ctx.pageHeight - MARGIN.bottom - ctx.y - head) / step);
    // Not a box with one line at the foot of the page.
    if (fits < Math.min(2, rest)) {
      newPage(ctx);
      fits = Math.floor((ctx.pageHeight - MARGIN.bottom - ctx.y - head) / step);
    }
    const n = Math.min(rest, fits);
    doc.setFillColor(245, 245, 242);
    doc.rect(left, ctx.y - 1, ctx.bodyWidth, n * step + head + 1, 'F');
    if (first) {
      setType(ctx, 'helvetica', 'bold', FONT.meta, 140);
      doc.text('— REFLECTION', left + 4, ctx.y + 4);
      set();
    }
    ctx.y += head + (first ? 1 : 0);
    for (const line of p.lines.slice(at, at + n)) {
      if (line.rtl) put(ctx, p, line, right - 4, 'right');
      else put(ctx, p, line, left + 4);
      ctx.y += step;
    }
    at += n;
    first = false;
    if (at < p.lines.length) newPage(ctx);
  }
  ctx.y += 2;
}

function renderIndexes(
  ctx: RenderContext,
  data: CommonplaceYear,
  scoped: Lesson[],
  all: boolean,
) {
  const byName = <T extends { name: string }>(list: readonly T[]) => [...list].sort((a, b) => a.name.localeCompare(b.name));
  const cited = (has: (l: Lesson) => boolean) => scoped.filter(has).map((l) => l.number);
  const list = (title: string, entries: Array<{ label: string; numbers: string[] }>) => {
    const used = entries.filter((e) => e.numbers.length > 0);
    if (used.length === 0) return;
    newPage(ctx);
    heading(ctx, title);
    setType(ctx, 'times', 'normal', FONT.body, 40);
    for (const e of used) {
      // One column from the left, whatever the script of the name.
      const p = passage(ctx, `${e.label} — ${e.numbers.join(', ')}`, ctx.bodyWidth);
      for (const line of p.lines) {
        ensureRoom(ctx, LINE.body + 1);
        put(ctx, p, { ...line, rtl: false }, MARGIN.left);
        ctx.y += LINE.body + 0.5;
      }
    }
  };

  list(
    'Index of People',
    byName(data.sources).map((s) => ({
      label: `${apart(s.name)}${s.lifeYears ? ` (${s.lifeYears})` : ''}`,
      numbers: cited((l) => l.sourceIds.includes(s.id)),
    })),
  );
  list(
    'Index of Themes',
    byName(data.themes).map((t) => ({ label: apart(t.name), numbers: cited((l) => l.themeIds.includes(t.id)) })),
  );

  // Of the starred lessons, only the books they name; of the whole year, all.
  const works = data.references
    .filter((r) => all || scoped.some((l) => l.referenceIds.includes(r.id)))
    .sort((a, b) => (a.author ?? '').localeCompare(b.author ?? ''));
  if (works.length === 0) return;
  newPage(ctx);
  heading(ctx, 'Bibliography');
  setType(ctx, 'times', 'normal', FONT.body, 40);
  for (const r of works) {
    write(ctx, `${r.author ? `${apart(r.author)}. ` : ''}${apart(r.title)}${r.year ? ` (${r.year})` : ''}.`, LINE.body - 0.5, LINE.body);
    ctx.y += 1;
  }
}
