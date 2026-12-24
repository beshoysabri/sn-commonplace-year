import { describe, expect, it } from 'vitest';
import { yearOf } from '../test/openApp';
import { DEFAULT_PDF_OPTIONS, makePdf } from './export-pdf';

const YEAR = yearOf(`26#1
A quote for everyone.
— Lao Tzu
Themes: open
From: Tao Te Ching
Shareable: yes
See also: 26#2

26#2
A private thought.
— My grandmother
Themes: family
From: Kitchen notes
Reflection: ${'Nobody else needs to read this. '.repeat(80)}`);

/** The words on the pages; there is no canvas here, so all of them are written as text. */
async function words(options: Partial<typeof DEFAULT_PDF_OPTIONS>) {
  const doc = await makePdf(YEAR, { ...DEFAULT_PDF_OPTIONS, ...options });
  const text = [...doc.output().matchAll(/\(((?:[^()\\]|\\.)*)\) Tj/g)].map((m) => m[1]).join('\n');
  return { text, pages: doc.getNumberOfPages() };
}

describe('the PDF', () => {
  it('for others holds nothing of the lessons that are not shareable, indexes included', async () => {
    const { text } = await words({ scope: 'shareable' });
    expect(text).toContain('A quote for everyone.');
    expect(text).toContain('Lao Tzu');
    expect(text).toContain('Tao Te Ching');
    expect(text).toContain('1 lesson');
    for (const secret of ['private', 'grandmother', 'family', 'Kitchen', 'Nobody']) expect(text).not.toContain(secret);
  });

  it('carries a long reflection on to the next page, and loses none of it', async () => {
    const { text, pages } = await words({});
    expect(text.replace(/\n/g, ' ').match(/Nobody else needs to read this\./g)!.length).toBe(80);
    // Cover, two pages of lessons, two indexes, the bibliography.
    expect(pages).toBe(6);
  });
});
