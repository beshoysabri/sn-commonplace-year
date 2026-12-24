import { describe, expect, it } from 'vitest';
import { yearOf } from '../test/openApp';
import { csvText } from './export-csv';
import { markdownText } from './export-md';
import { toWordPress, DEFAULT_WORDPRESS_OPTIONS } from './export-wordpress';
import { yearFor } from './scope';

const year = () => {
  const y = yearOf('26#1\nFor everyone.\n— Lao Tzu\nThemes: open\nFrom: Tao Te Ching\nShareable: yes\nSee also: 26#2, 25#11\n\n26#2\nFor me.\n— My grandmother\nThemes: family\nFrom: Kitchen notes');
  y.summary = 'A letter to my future self.';
  y.sources[0].notes = 'SECRET about Lao Tzu';
  y.sources[0].lifeYears = '6th c. BC';
  y.themes[0].description = 'SECRET about being open';
  y.references[0].notes = 'SECRET about the book';
  y.references[0].rating = 5;
  return y;
};

describe('a file for others', () => {
  it('holds the lessons meant for them and what those name, and nothing he wrote for himself', () => {
    const y = year();
    const files = [
      markdownText(y, { scope: 'shareable', variant: 'canonical' }),
      markdownText(y, { scope: 'shareable', variant: 'readable' }),
      csvText(y, { scope: 'shareable' }),
      toWordPress(y, { ...DEFAULT_WORDPRESS_OPTIONS, scope: 'shareable', includeSummary: false }),
    ];
    for (const file of files) {
      expect(file).toContain('For everyone.');
      for (const word of ['SECRET', 'future self', 'For me', 'grandmother', 'Kitchen', 'family', '26#2', '25#11']) expect(file).not.toContain(word);
    }
    expect(files[0]).toContain('6th c. BC');
    // The letter goes along when he says so.
    expect(yearFor(y, 'shareable', true).summary).toBe('A letter to my future self.');
  });

  it('while his own file holds everything, the links to other years too', () => {
    const y = year();
    expect(markdownText(y, { scope: 'all', variant: 'canonical' }).match(/SECRET/g)).toHaveLength(3);
    expect(csvText(y, { scope: 'all' })).toContain('"26#2, 25#11"');
    expect(yearFor({ ...y, draft: { text: 'unfinished' } }, 'all').draft).toBeUndefined();
  });
});
