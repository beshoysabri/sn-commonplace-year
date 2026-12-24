import { describe, expect, it } from 'vitest';
import { createSampleYear } from './data';
import { lostLines, parseMarkdown, serializeMarkdown } from './markdown';
import type { CommonplaceYear } from '../types/commonplace';
import * as old from '../test/markdown-0.1.11';
import { seeded, type Random } from '../test/random';
import { randomYear } from '../test/randomYear';

// A note can be damaged: by another app, by a sync that broke off, or by hand,
// when it was opened as plain text. What can't be placed goes onto the Desk's
// page. Nothing is ever dropped without a word, as the first save would make
// that final.

const sample = () => {
  const y = createSampleYear(2023);
  y.lessons[0].reflection = 'Which pain, though?';
  return y;
};
const NOTE = serializeMarkdown(sample());
const lines = NOTE.split('\n');
/** Everything but the page and the times. */
const says = (y: CommonplaceYear) => {
  const name = new Map([...y.sources.map((s) => [s.id, s.name] as const), ...y.themes.map((t) => [t.id, t.name] as const), ...y.references.map((r) => [r.id, r.title] as const)]);
  const names = (ids: string[]) => ids.map((id) => name.get(id));
  return {
    year: y.year, theme: y.theme, summary: y.summary, settings: y.settings,
    themes: y.themes.map((t) => [t.name, t.color, t.description]),
    sources: y.sources.map((s) => [s.name, s.kind, s.color, s.role, s.lifeYears, s.notes]),
    references: y.references.map((r) => [r.title, r.author, r.year, r.status, r.rating, r.notes]),
    lessons: y.lessons.map((l) => [l.number, l.title, l.body, l.reflection, l.originalText, l.date, l.important, names(l.sourceIds), names(l.themeIds), names(l.referenceIds), l.bodyAttributions?.map(names)]),
  };
};
const WHOLE = says(parseMarkdown(NOTE));

/** Reads the same, and the page holds just this. */
function whole(note: string, page?: string) {
  const y = parseMarkdown(note);
  expect(says(y)).toEqual(WHOLE);
  expect(y.draft?.text).toBe(page);
  expect(lostLines(note, y)).toEqual([]);
}

describe('a damaged note', () => {
  it('as it is, nothing is damaged', () => whole(NOTE));

  it('opens whole when one of its lines of dashes is missing, doubled, or looks different', () => {
    const bars = lines.flatMap((l, i) => (l === '---' ? [i] : []));
    expect(bars).toHaveLength(4);
    for (const i of bars) {
      whole(lines.filter((_, k) => k !== i).join('\n'));
      whole(lines.flatMap((l, k) => (k === i ? ['---', '', '---'] : [l])).join('\n'));
    }
    whole(lines.filter((l) => l !== '---').join('\n'));
    for (const bar of ['—', '***', '———', '- - -', '___', '--- ', '–']) whole(NOTE.replaceAll('\n---\n', `\n${bar}\n`));
  });

  it('opens whole when the spaces in front of the lines are gone, or became tabs', () => {
    whole(lines.map((l) => l.trimStart()).join('\n'));
    whole(lines.map((l) => l.replace(/^ {4}/, '\t\t').replace(/^ {2}/, '\t')).join('\n'));
    whole(NOTE.replaceAll('\n', '\r\n'));
  });

  it('opens whole without its first line', () => whole(lines.slice(1).join('\n')));

  it('a line of its head after a line of dashes too many still counts', () => {
    whole(NOTE.replace('\n@paperMode:', '\n---\n@paperMode:'));
  });

  it('a line jotted anywhere between is on the page', () => {
    const jotted = 'Call the printer on Monday.';
    whole(NOTE.replace('\n@lesson: 23#4', `\n${jotted}\n\n@lesson: 23#4`), jotted);
    whole(`${NOTE}\n${jotted}\n`, jotted);
    whole(NOTE.replace('\n@paperMode:', `\n${jotted}\n@paperMode:`), jotted);
    whole(NOTE.replace('\n---\n', `\n---\n\n${jotted}\nAnd the binder.\n`), `${jotted}\nAnd the binder.`);
    whole(`${NOTE}\n---\n${jotted}\n\n“A second one.” — Kabir\n`, `${jotted}\n\n“A second one.” — Kabir`);
    whole(NOTE.replace('\n@lesson: 23#3', `\n${jotted}\n\n@lesson: 23#3`).concat('\nالصبر مفتاح الفرج\n'), `${jotted}\n\nالصبر مفتاح الفرج`);
  });

  it('a line jotted below names for single quotes makes no person', () => {
    const y = parseMarkdown(NOTE.slice(0, NOTE.indexOf('@lesson: 23#3')) + 'Patience is bitter, but its fruit is sweet.\n');
    expect(y.sources).toHaveLength(9);
    expect(y.lessons[1].bodyAttributions).toHaveLength(5);
    expect(y.draft?.text).toBe('Patience is bitter, but its fruit is sweet.');
  });

  it('a lesson typed by hand below the year has its text, with or without fields', () => {
    const by = (text: string) => parseMarkdown(`${NOTE}\n${text}\n`);
    const bare = by('@lesson: 23#6\nWhoever is patient has great understanding.\n— Proverbs');
    expect(bare.lessons).toHaveLength(6);
    expect(bare.lessons[5]).toMatchObject({ number: '23#6', body: 'Whoever is patient has great understanding.\n— Proverbs' });
    expect(bare.draft).toBeUndefined();
    const some = by('@lesson: 23#6\n@title: Patience\n@themes: path\n@body:\nWhoever is patient.\n@reflection: Proverbs,\nI think.');
    expect(some.lessons[5]).toMatchObject({ title: 'Patience', body: 'Whoever is patient.', reflection: 'Proverbs,\nI think.', themeIds: [some.themes[0].id] });
  });

  it('a field nobody knows is on the page, with what stands below it', () => {
    whole(NOTE.replace('\n@lesson: 23#4\n', '\n@lesson: 23#4\n  @mood: quiet\n    and grateful\n'), '@mood: quiet\nand grateful');
    whole(NOTE.replace('\n@paperMode:', '\n@weather: rain all year\n@paperMode:'), '@weather: rain all year');
  });

  it('an original of two lines that version 0.1 wrote is whole again', () => {
    const y = sample();
    y.lessons[1].originalText = 'AUT VIAM INVENIAM\nAUT FACIAM';
    const back = parseMarkdown(old.serializeMarkdown(y));
    expect(back.lessons[1].originalText).toBe('AUT VIAM INVENIAM\nAUT FACIAM');
    expect(back.draft).toBeUndefined();
  });

  it('two lessons run together when the line of the second is gone: they stay two', () => {
    const y = parseMarkdown(NOTE.replace('@lesson: 23#4\n', ''));
    expect(y.lessons.map((l) => l.number)).toEqual(['23#1', '23#2', '23#3', '', '23#5']);
    expect(y.lessons.map((l) => l.body)).toEqual(sample().lessons.map((l) => l.body));
  });

  it('what is on the page already stays above what is found', () => {
    const note = serializeMarkdown({ ...sample(), draft: { text: '“Half a thought', loaded: ['23#1'] } });
    expect(parseMarkdown(`${note}\nJotted.\n`).draft).toEqual({ text: '“Half a thought\n\nJotted.', loaded: ['23#1'] });
  });
});

describe('random years', () => {
  it('undamaged, leave nothing on the page and lose no word, in the old format and the new', () => {
    for (let seed = 1; seed <= 400; seed++) {
      const y = randomYear(seeded(seed));
      for (const write of [serializeMarkdown, old.serializeMarkdown]) {
        const note = write(y);
        const back = parseMarkdown(note);
        // Version 0.1 let a second line of an original look like a mark of the note.
        if (write !== serializeMarkdown && y.lessons.some((l) => /\n/.test(l.originalText ?? ''))) continue;
        expect(back.draft, `seed ${seed}`).toBeUndefined();
        expect(lostLines(note, back), `seed ${seed}`).toEqual([]);
      }
    }
  });

  const damages: Record<string, (note: string[], r: Random) => string[]> = {
    'a line is gone': (l, r) => l.filter((_, i) => i !== at(r, l)),
    'ten lines are gone': (l, r) => { const from = at(r, l); return l.filter((_, i) => i < from || i >= from + 10); },
    'the end is gone': (l, r) => l.join('\n').slice(0, 200 + r.int(l.join('\n').length)).split('\n'),
    'the beginning is gone': (l, r) => l.slice(r.int(8)),
    'a line stands twice': (l, r) => { const i = at(r, l); return [...l.slice(0, i), l[i], ...l.slice(i)]; },
    'no line of dashes is left': (l) => l.filter((x) => x !== '---'),
    'other bars': (l, r) => { const bar = r.pick(['—', '***', '___', '- - -']); return l.map((x) => (x === '---' ? bar : x)); },
    'no spaces in front': (l) => l.map((x) => x.trimStart()),
    'tabs in front': (l) => l.map((x) => x.replace(/^ {4}/, '\t\t').replace(/^ {2}/, '\t')),
    'a line jotted somewhere': (l, r) => { const i = at(r, l); return [...l.slice(0, i), 'Call the printer on Monday, zebra.', ...l.slice(i)]; },
    'an empty line somewhere': (l, r) => { const i = at(r, l); return [...l.slice(0, i), '', ...l.slice(i)]; },
    'two lines change places': (l, r) => { const i = at(r, l); return l.map((x, k) => (k === i ? (l[i + 1] ?? x) : k === i + 1 ? l[i] : x)); },
  };
  const at = (r: Random, l: string[]) => r.int(l.length);

  for (const [name, damage] of Object.entries(damages)) {
    it(`${name}: every word that is left is still there after the first save`, () => {
      for (let seed = 1; seed <= 250; seed++) {
        const r = seeded(seed);
        const y = randomYear(r);
        for (const write of [serializeMarkdown, old.serializeMarkdown]) {
          const note = damage(write(y).split('\n'), r).join('\n');
          const back = parseMarkdown(note);
          if (back.rawFallback !== undefined) continue; // shown as plain text, and never saved over
          expect(lostLines(note, back), `seed ${seed}\n${note}`).toEqual([]);
          if (name === 'a line jotted somewhere') expect(serializeMarkdown(back), `seed ${seed}`).toContain('Call the printer on Monday, zebra.');
          // And once it is saved it is a note like any other.
          const saved = serializeMarkdown(back);
          expect(serializeMarkdown(parseMarkdown(saved)), `seed ${seed}`).toBe(saved);
        }
      }
    });
  }
});
