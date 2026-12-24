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
const LINE_END = '  \n> ';

function toReadableMarkdown(data: CommonplaceYear): string {
  const out: string[] = [];
  out.push(`# The Commonplace Book of ${data.year}${data.theme ? ` — ${data.theme}` : ''}`);
  out.push('');
  if (data.summary) {
    out.push(data.summary.trim());
    out.push('');
  }
  const sourceById = new Map(data.sources.map((s) => [s.id, s]));
  const themeById = new Map(data.themes.map((t) => [t.id, t]));
  const refById = new Map(data.references.map((r) => [r.id, r]));

  for (const l of data.lessons) {
    out.push(`## ${l.number}${l.title ? ' · ' + l.title : ''}`);
    if (l.date) out.push(`_${l.date}_`);
    out.push('');
    const fragments = splitSynthesis(l.body);
    for (let i = 0; i < fragments.length; i++) {
      const frag = fragments[i].split('\n').join(LINE_END);
      const fragIds = l.bodyAttributions?.[i] ?? [];
      const fragNames = fragIds
        .map((id) => sourceById.get(id)?.name)
        .filter((n): n is string => !!n);
      if (fragNames.length > 0) {
        out.push(`> ${frag} — *${fragNames.join(', ')}*`);
      } else {
        out.push(`> ${frag}`);
      }
      if (i < fragments.length - 1) out.push('>');
    }
    const names = sourcesOfTheWhole(l)
      .map((id) => sourceById.get(id)?.name)
      .filter((n): n is string => !!n);
    if (names.length > 0) {
      out.push('');
      out.push(`${hasPerFragmentAttribution(l) ? 'Also' : '—'} *${names.join(' / ')}*`);
    }
    const themeNames = l.themeIds
      .map((id) => themeById.get(id)?.name)
      .filter((n): n is string => !!n);
    if (themeNames.length > 0) {
      out.push('');
      out.push(`Themes: ${themeNames.map((n) => `_${n}_`).join(', ')}`);
    }
    if (l.referenceIds.length > 0) {
      const citations = l.referenceIds
        .map((id) => refById.get(id))
        .filter((r): r is NonNullable<typeof r> => !!r)
        .map((r) => `_${r.title}_${r.author ? `, ${r.author}` : ''}`);
      if (citations.length > 0) {
        if (themeNames.length === 0) out.push('');
        else out[out.length - 1] += '  ';
        out.push(`From: ${citations.join(' · ')}`);
      }
    }
    if (l.originalText) {
      // As the Write page writes it, so that the file can be pasted back.
      out.push('', `Original${l.originalLanguage ? ` (${l.originalLanguage})` : ''}: ${l.originalText.trim().split('\n').join('  \n')}`);
    }
    if (l.reflection) {
      out.push('');
      out.push(`**Reflection:** ${l.reflection.split('\n').join('  \n')}`);
    }
    out.push('');
    out.push('---');
    out.push('');
  }
  return out.join('\n');
}

function hasPerFragmentAttribution(l: Lesson): boolean {
  return (
    !!l.bodyAttributions &&
    l.bodyAttributions.some((ids) => ids.length > 0)
  );
}
