/** Headings of a document that was copied: its plain text doesn't show them, the HTML beside it does. */
import { opensQuote } from './text';

const flat = (s: string) => s.replace(/[\s\u{a0}]+/gu, ' ').trim();

/** The plain text with "## " in front of what is a heading in the HTML, as in Markdown. */
export function withHeadings(plain: string, html: string): string {
  if (!/<h[1-6][\s>]/i.test(html)) return plain;
  const found = [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('h1, h2, h3, h4, h5, h6')]
    .map((h) => ({ level: Number(h.tagName[1]), text: flat(h.textContent ?? '') }))
    .filter((h) => h.text && h.text.length < 80 && !opensQuote(h.text));
  let next = 0;
  return plain
    .split('\n')
    .map((line) => {
      // In the order of the page: the same words further down may be text.
      const at = found.findIndex((h, i) => i >= next && h.text === flat(line));
      if (at < 0) return line;
      next = at + 1;
      return `${'#'.repeat(found[at].level)} ${line.trim()}`;
    })
    .join('\n');
}
