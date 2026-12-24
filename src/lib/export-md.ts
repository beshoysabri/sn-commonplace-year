import type { CommonplaceYear, Lesson } from '../types/commonplace';
import { saveText } from './download';
import { serializeMarkdown } from './markdown';
import { sourcesOfTheWhole, splitSynthesis } from './fragments';
import { scopeSuffix, yearFor, type Scope } from './scope';

export interface MarkdownExportOptions {
  scope: Scope;
  /** 'canonical' round-trips the @commonplace format; 'readable' is bloggable. */
  variant: 'canonical' | 'readable';
}

export function markdownText(data: CommonplaceYear, options: MarkdownExportOptions): string {
  const scoped = yearFor(data, options.scope);
  if (options.variant === 'readable') return toReadableMarkdown(scoped);
  // Whoever keeps the note itself keeps all of it, the unfinished page too.
  return serializeMarkdown(options.scope === 'all' && data.draft ? { ...scoped, draft: data.draft } : scoped);
}

export function exportMarkdown(
  data: CommonplaceYear,
  options: MarkdownExportOptions = { scope: 'all', variant: 'canonical' },
) {
  saveText(markdownText(data, options), `commonplace-${data.year}${scopeSuffix(options.scope)}.md`, 'text/markdown');
}

/** Two spaces keep the end of a line, which verse needs. */
const LINE_END = '  \n';

/** A line of a text that would end it, or begin something else in the file, gets a backslash, which Markdown doesn't show. */
const long = (text: string) => text.trim().split('\n').map((l) => (/^\\*(?:-{3,}\s*$|#{1,6}\s|\*\*Reflection:|Original\b)/.test(l) ? `\\${l}` : l)).join(LINE_END);

/**
 * For a blog, or anybody who reads Markdown. `reading/readable.ts` reads it back
 * line by line: what is changed here has to be changed there.
 */
function toReadableMarkdown(data: CommonplaceYear): string {
  const out: string[] = [`# The Commonplace Book of ${data.year}${data.theme ? ` — ${data.theme}` : ''}`, ''];
  if (data.summary?.trim()) out.push(...data.summary.trim().split('\n').map((l) => (/^\\*#{1,6}\s/.test(l) ? `\\${l}` : l)), '');
  const nameIn = <T extends { id: string }>(list: T[], name: (x: T) => string) => {
    const names = new Map(list.map((x) => [x.id, name(x)]));
    return (ids: readonly string[]) => ids.flatMap((id) => names.get(id) ?? []);
  };
  const people = nameIn(data.sources, (s) => s.name);
  const themes = nameIn(data.themes, (t) => t.name);
  const works = nameIn(data.references, (r) => `_${r.title}_${r.author ? `, ${r.author}` : ''}`);
  // Names may hold commas; one with a semicolon stands in quotation marks.
  const credit = (names: string[]) => `*${names.map((n) => (/;|^"/.test(n) ? `"${n.replace(/"/g, '""')}"` : n)).join('; ')}*`;

  for (const l of data.lessons) {
    out.push(`## ${l.number}${l.important ? ' ★' : ''}${l.title ? ` · ${l.title}` : ''}`);
    if (l.date) out.push(`_${l.date}_`);
    out.push('');
    // A quotation for each quote. An empty line inside one is a paragraph of the same.
    splitSynthesis(l.body).forEach((quote, i) => {
      const names = people(l.bodyAttributions?.[i] ?? []);
      const lines = quote.split('\n').map((x) => (x.trim() ? `> ${x}` : '>'));
      out.push(`${lines.map((x, k) => (k < lines.length - 1 && x !== '>' && lines[k + 1] !== '>' ? `${x}  ` : x)).join('\n')}${names.length > 0 ? ` — ${credit(names)}` : ''}`, '');
    });
    const whole = people(sourcesOfTheWhole(l));
    if (whole.length > 0) out.push(`${hasPerFragmentAttribution(l) ? 'Also' : '—'} ${credit(whole)}`, '');
    const small = [
      l.themeIds.length > 0 ? `Themes: ${themes(l.themeIds).map((n) => `_${n}_`).join(', ')}` : '',
      l.referenceIds.length > 0 ? `From: ${works(l.referenceIds).join(' · ')}` : '',
    ].filter(Boolean);
    if (small.length > 0) out.push(small.join(LINE_END), '');
    if (l.originalText?.trim()) out.push(`Original${l.originalLanguage ? ` (${l.originalLanguage})` : ''}: ${long(l.originalText)}`, '');
    if (l.reflection?.trim()) out.push(`**Reflection:** ${long(l.reflection)}`, '');
    out.push('---', '');
  }
  return out.join('\n');
}

function hasPerFragmentAttribution(l: Lesson): boolean {
  return (
    !!l.bodyAttributions &&
    l.bodyAttributions.some((ids) => ids.length > 0)
  );
}
