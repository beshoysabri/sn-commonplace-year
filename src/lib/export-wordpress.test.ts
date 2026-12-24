import { describe, expect, it } from 'vitest';
import { demoYear } from '../sample/demo';
import { seeded } from '../test/random';
import { randomYear } from '../test/randomYear';
import { createEmptyYear } from './data';
import { bookTitle, DEFAULT_WORDPRESS_OPTIONS, toWordPress } from './export-wordpress';
import { splitSynthesis } from './fragments';
import { applyPlan, makePlan } from './plan';

/**
 * The shapes here were pasted into a real WordPress 6.9 editor (24 Dec 2026)
 * and accepted block by block. A changed shape has to be tried there again.
 */
const yearOf = (text: string, more = {}) => {
  const empty = { ...createEmptyYear(2026), ...more };
  return applyPlan(empty, makePlan(text, empty)).data;
};

/** Every block that opens closes, in order; returns their names. */
function blocks(html: string): string[] {
  const open: string[] = [];
  const names: string[] = [];
  for (const m of html.matchAll(/<!-- (\/?)wp:([a-z]+)( \{.*?\})? -->/g)) {
    if (m[1]) expect(open.pop()).toBe(m[2]);
    else {
      open.push(m[2]);
      names.push(m[2]);
      if (m[3]) expect(() => JSON.parse(m[3])).not.toThrow();
    }
  }
  expect(open).toEqual([]);
  return names;
}

describe('the year as WordPress blocks', () => {
  it('sets a lesson as a group: title, quote with its credit, reflection, small print', () => {
    const y = yearOf('26#01 Begin before the map\n“The road is made by walking.”\n— Antonio Machado\nThemes: path\nFrom: Campos de Castilla\nDate: 3 Jan\nOriginal (spanish): Se hace camino al andar.\nReflection: The first step is the map.');
    expect(toWordPress(y)).toBe(`<!-- wp:group {"metadata":{"name":"26#01 Begin before the map"},"layout":{"type":"default"}} -->
<div class="wp-block-group"><!-- wp:heading {"level":3} -->
<h3 class="wp-block-heading">Begin before the map</h3>
<!-- /wp:heading -->

<!-- wp:quote -->
<blockquote class="wp-block-quote"><!-- wp:paragraph -->
<p><em>Se hace camino al andar.</em></p>
<!-- /wp:paragraph -->

<!-- wp:paragraph -->
<p>“The road is made by walking.”</p>
<!-- /wp:paragraph --><cite>Antonio Machado, <em>Campos de Castilla</em></cite></blockquote>
<!-- /wp:quote -->

<!-- wp:paragraph -->
<p>The first step is the map.</p>
<!-- /wp:paragraph -->

<!-- wp:paragraph {"fontSize":"small"} -->
<p class="has-small-font-size">26#01 · 3 January · path</p>
<!-- /wp:paragraph --></div>
<!-- /wp:group -->
`);
  });

  it('runs Arabic from the right, bar and credit included', () => {
    const html = toWordPress(yearOf('26#01 العزم\nعلى قدر أهل العزم تأتي العزائم\nوتأتي على قدر الكرام المكارم\n— المتنبي\nFrom: ديوان المتنبي'));
    expect(html).toContain('<h3 class="wp-block-heading has-text-align-right"><span dir="rtl">العزم</span></h3>');
    expect(html).toContain('<!-- wp:quote {"textAlign":"right"} -->\n<blockquote class="wp-block-quote has-text-align-right"><!-- wp:paragraph {"align":"right","direction":"rtl"} -->\n<p class="has-text-align-right" dir="rtl">على قدر أهل العزم تأتي العزائم<br>وتأتي على قدر الكرام المكارم</p>');
    expect(html).toContain('<cite><span dir="rtl">المتنبي، <em>ديوان المتنبي</em></span></cite>');
  });

  it('gives each quote of a lesson its own speaker, and a book to its author', () => {
    const y = yearOf('26#01\nOne. /\nTwo.\n— Marcus Aurelius / Seneca');
    y.references.push({ ...yearOf('26#02\nx\nFrom: Meditations').references[0], id: 'r1', author: 'Marcus Aurelius' }, { ...yearOf('26#02\nx\nFrom: Letters').references[0], id: 'r2' });
    y.lessons[0].referenceIds = ['r1', 'r2'];
    const html = toWordPress(y);
    expect(html.match(/<cite>.*?<\/cite>/g)).toEqual(['<cite>Marcus Aurelius, <em>Meditations</em></cite>', '<cite>Seneca</cite>']);
    expect(html).toContain('<p>From <em>Letters</em></p>');
    expect(toWordPress(yearOf('26#01\nOne. /\nTwo.\n— Marcus Aurelius / Seneca\nAlso: Epictetus'))).toContain('<p>Also Epictetus</p>');
  });

  it('keeps words as words, whatever they look like', () => {
    const y = yearOf('26#01\nA < B & <script>alert(1)</script> --> done\n— A "quoted" -- name');
    y.lessons[0].title = '--> <b>"x"</b> & \\';
    const html = toWordPress(y);
    expect(html).toContain('A &lt; B &amp; &lt;script&gt;alert(1)&lt;/script&gt; --&gt; done');
    expect(html).not.toMatch(/<script|<b>/);
    const first = /<!-- wp:group (\{.*?\}) -->/.exec(html)![1];
    expect(first).not.toMatch(/--|<|>|&/);
    expect(JSON.parse(first).metadata.name).toBe('26#01 --> <b>"x"</b> & \\');
    blocks(html);
  });

  it('groups by theme, each lesson once', () => {
    const y = yearOf('26#01\nOne.\nThemes: path, work\n\n26#02\nTwo.\nThemes: work\n\n26#03\nThree.\n\n26#04\nFour.\nThemes: path');
    const html = toWordPress(y, { ...DEFAULT_WORDPRESS_OPTIONS, byTheme: true });
    expect([...html.matchAll(/<h2[^>]*>(.*?)<\/h2>|<p>(One|Two|Three|Four)\.<\/p>/g)].map((m) => m[1] ?? m[2])).toEqual(['path', 'One', 'Four', 'work', 'Two', 'Other lessons', 'Three']);
  });

  it('takes only what was asked for', () => {
    const y = yearOf('26#01 ★\nOne.\nReflection: Mine.\n\n26#02\nTwo.\nShareable: yes', { summary: 'Dear me.\n\nIt was a year.' });
    const all = toWordPress(y);
    expect(blocks(all).filter((b) => b === 'group')).toHaveLength(2);
    expect(all.startsWith('<!-- wp:paragraph -->\n<p>Dear me.</p>\n<!-- /wp:paragraph -->\n\n<!-- wp:paragraph -->\n<p>It was a year.</p>')).toBe(true);
    const bare = toWordPress(y, { scope: 'important', includeSummary: false, includeReflections: false, includeDetails: false, byTheme: false });
    expect(blocks(bare)).toEqual(['group', 'quote', 'paragraph']);
    expect(toWordPress(y, { ...DEFAULT_WORDPRESS_OPTIONS, scope: 'shareable' })).not.toContain('One.');
  });

  it('holds together for any year, and leaves no quote out', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const y = randomYear(seeded(seed));
      const names = blocks(toWordPress(y));
      const quotes = y.lessons.reduce((n, l) => n + Math.max(splitSynthesis(l.body).filter((t) => t.trim()).length, l.originalText ? 1 : 0), 0);
      expect(names.filter((n) => n === 'quote')).toHaveLength(quotes);
    }
  });

  it('names the page', () => {
    expect(bookTitle(demoYear())).toBe('The Commonplace Book of 2026 — PATH');
    expect(bookTitle(createEmptyYear(2025))).toBe('The Commonplace Book of 2025');
  });
});
